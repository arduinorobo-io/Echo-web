import { spotifyImportRepository } from '../spotifyimport/SpotifyImportRepository.js';
import { spotifyPlaybackResolver } from '../spotify/SpotifyPlaybackResolver.js';
import { SearchFilter, youtube } from '../youtube/innertube.js';
import type { HomeSection, SongItem } from '../youtube/types.js';
import { genresRepository } from './GenresRepository.js';
import { lastFmTasteApi } from './LastFmTasteApi.js';
import {
  LocalTasteEngine,
  MAX_SUGGESTIONS,
  SIGNAL_WEIGHTS,
  applyCandidateFilter,
  currentTimeOfDay,
  getExcludedTrackKeys,
  getLikedTrackKeys,
  getUserSignalLog,
  persistGeneratedPlaylist,
  scoreStats,
  timeDecayMultiplier,
  type GeneratedMixResult,
} from './LocalTasteEngine.js';
import {
  songPlayStatsRepository,
  trackKeyOf,
  type SongPlayStatsRow,
} from './SongPlayStatsRepository.js';
import { tasteProfileProvider } from './TasteProfileProvider.js';

export const SIMILAR_TRACK_BONUS = 2.0;
export const SIMILAR_ARTIST_BONUS = 1.0;
export const TAG_MATCH_BONUS = 1.5;
export const GENRE_MATCH_BONUS = 1.0;
export const DISCOVERY_BASE_SCORE = 5.0;

export function scoreCandidateWithExternals(params: {
  baseScore: number;
  isSimilarTrack?: boolean;
  isSimilarArtist?: boolean;
  matchesTopGenre?: boolean;
  matchesGenrePreference?: boolean;
}): number {
  let score = params.baseScore;
  if (params.isSimilarTrack) score += SIMILAR_TRACK_BONUS;
  if (params.isSimilarArtist) score += SIMILAR_ARTIST_BONUS;
  if (params.matchesTopGenre) score += TAG_MATCH_BONUS;
  if (params.matchesGenrePreference) score += GENRE_MATCH_BONUS;
  return score;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface DailyMixCluster {
  id: string;
  title: string;
  subtitle: string;
  vibe: string;
  songs: SongItem[];
}

export interface SongRadioResponse {
  seedVideoId: string;
  title: string;
  items: SongItem[];
  familiarCount: number;
  discoveryCount: number;
}

export interface HomeRecommendationsResponse {
  personalized: boolean;
  timeOfDay: string;
  tasteMix: GeneratedMixResult | null;
  dailyMixes: DailyMixCluster[];
  topGenres: Array<{ genre: string; weight: number }>;
  youtubeSections: HomeSection[];
  spotify: {
    connected: boolean;
    greeting: string | null;
    sections: unknown[];
    recommendedTracks: SongItem[];
  };
  charts: {
    india: SongItem[];
    global: SongItem[];
  };
}

type VibeBucketKey = 'romantic' | 'chill' | 'energetic' | 'melancholic' | 'dreamy';

function classifySeedVibe(title: string, artist: string, genres: string[] = []): VibeBucketKey {
  const hay = `${title} ${artist} ${genres.join(' ')}`.toLowerCase();
  if (
    /\b(ishq|pyaar|pyar|love|mohabbat|dil|tum|tere|sanam|heart|romantic|darshan|arijit|shreya|atif)\b/.test(
      hay,
    )
  ) {
    return 'romantic';
  }
  if (
    /\b(sad|tanhai|dard|juda|broken|cry|alone|hurt|bewafa|melanchol|channa|khairiyat)\b/.test(
      hay,
    )
  ) {
    return 'melancholic';
  }
  if (
    /\b(party|remix|dj|club|dance|bhangra|bass|rap|hip[\s-]?hop|gym|punjabi|badshah|diljit|ap dhillon|karan aujla)\b/.test(
      hay,
    )
  ) {
    return 'energetic';
  }
  if (
    /\b(dream|synth|night|moon|star|shoegaze|ambient|ethereal|midnight|space|electronic)\b/.test(hay)
  ) {
    return 'dreamy';
  }
  return 'chill';
}

const VIBE_LABELS: Record<VibeBucketKey, string> = {
  romantic: 'Romantic & Soul',
  chill: 'Late Night & Chill',
  energetic: 'Upbeat & Energy',
  melancholic: 'Acoustic & Emotional',
  dreamy: 'Dreamy & Atmospheric',
};

function leadArtistName(artist: string): string {
  return artist.split(/[,&]/)[0]?.trim() || 'Featured Artists';
}

async function fetchGraphNeighborsForSeeds(seedVideoIds: string[]): Promise<SongItem[]> {
  const collected: SongItem[] = [];
  await Promise.all(
    seedVideoIds.slice(0, 5).map(async (videoId) => {
      const nextResult = await youtube
        .next({ videoId, playlistId: `RDAMVM${videoId}` })
        .catch(() => null);
      if (nextResult?.items) {
        collected.push(...nextResult.items);
      }
      if (nextResult?.relatedEndpoint) {
        const related = await youtube.related(nextResult.relatedEndpoint).catch(() => null);
        if (related?.songs) {
          collected.push(...related.songs);
        }
      }
    }),
  );
  return collected;
}

/**
 * Applies Layer-3 75/25 Familiar vs Fresh Discovery blend with deduplication by videoId
 * and filtering out recently skipped or excluded songs.
 */
export function blend75_25Candidates(params: {
  scoredCandidates: Array<{ song: SongItem; score: number; isFamiliar: boolean }>;
  limit: number;
  excludeVideoIds?: Set<string>;
  excludeTrackKeys?: Set<string>;
}): { items: SongItem[]; familiarCount: number; discoveryCount: number } {
  const seenVideoIds = new Set<string>(params.excludeVideoIds);
  const seenKeys = new Set<string>(params.excludeTrackKeys);

  const unique: Array<{ song: SongItem; score: number; isFamiliar: boolean }> = [];
  for (const cand of params.scoredCandidates) {
    const id = cand.song.id?.trim();
    if (!id || seenVideoIds.has(id)) continue;
    const key = trackKeyOf(
      cand.song.title,
      cand.song.artists.map((a) => a.name).join(', ').trim(),
    );
    if (seenKeys.has(key)) continue;

    seenVideoIds.add(id);
    seenKeys.add(key);
    unique.push(cand);
  }

  const familiar = unique.filter((c) => c.isFamiliar).sort((a, b) => b.score - a.score);
  const discovery = unique.filter((c) => !c.isFamiliar).sort((a, b) => b.score - a.score);

  const blended: SongItem[] = [];
  let fIdx = 0;
  let dIdx = 0;
  let familiarCount = 0;
  let discoveryCount = 0;

  // Interleave in 3:1 rhythm (~75% familiar/adjacent, ~25% fresh discovery)
  while (blended.length < params.limit && (fIdx < familiar.length || dIdx < discovery.length)) {
    let addedInCycle = 0;
    while (addedInCycle < 3 && fIdx < familiar.length && blended.length < params.limit) {
      blended.push(familiar[fIdx++].song);
      familiarCount++;
      addedInCycle++;
    }
    if (dIdx < discovery.length && blended.length < params.limit) {
      blended.push(discovery[dIdx++].song);
      discoveryCount++;
    } else if (fIdx >= familiar.length && dIdx < discovery.length) {
      blended.push(discovery[dIdx++].song);
      discoveryCount++;
    } else if (dIdx >= discovery.length && fIdx < familiar.length && addedInCycle === 0) {
      blended.push(familiar[fIdx++].song);
      familiarCount++;
    }
  }

  return { items: blended, familiarCount, discoveryCount };
}

export class RecommendationEngine extends LocalTasteEngine {
  private async loadSignalMaps(userId: string): Promise<{
    signalScoreMap: Map<string, number>;
    recentlySkippedKeys: Set<string>;
    recentlySkippedIds: Set<string>;
    recentlyPlayedIds: Set<string>;
  }> {
    const signalScoreMap = new Map<string, number>();
    const recentlySkippedKeys = new Set<string>();
    const recentlySkippedIds = new Set<string>();
    const recentlyPlayedIds = new Set<string>();

    const events = await getUserSignalLog(userId);
    const now = Date.now();
    const sevenDaysMs = 7 * 86_400_000;

    for (const ev of events) {
      const weight = SIGNAL_WEIGHTS[ev.type] ?? 0;
      const decayed = weight * timeDecayMultiplier(ev.timestampMs, now);
      const key = trackKeyOf(ev.title, ev.artist);
      signalScoreMap.set(key, (signalScoreMap.get(key) ?? 0) + decayed);

      if (ev.type === 'early_skip' && now - ev.timestampMs <= sevenDaysMs) {
        recentlySkippedKeys.add(key);
        if (ev.songId) recentlySkippedIds.add(ev.songId);
      }
      if ((ev.type === 'full_play' || ev.type === 'repeat_listen') && now - ev.timestampMs <= 2 * 86_400_000) {
        if (ev.songId) recentlyPlayedIds.add(ev.songId);
      }
    }

    return {
      signalScoreMap,
      recentlySkippedKeys,
      recentlySkippedIds,
      recentlyPlayedIds,
    };
  }

  private async buildDailyMixClusters(params: {
    userId: string;
    eligibleSeeds: SongPlayStatsRow[];
    likedKeys: Set<string>;
    exclusions: Set<string>;
    recentlySkippedKeys: Set<string>;
    recentlySkippedIds: Set<string>;
    timeOfDay: ReturnType<typeof currentTimeOfDay>;
    signalScoreMap: Map<string, number>;
  }): Promise<DailyMixCluster[]> {
    const { eligibleSeeds, likedKeys, timeOfDay, signalScoreMap } = params;
    if (eligibleSeeds.length < 2) return [];

    // Group seeds by vibe first
    const byVibe = new Map<VibeBucketKey, SongPlayStatsRow[]>();
    for (const seed of eligibleSeeds.slice(0, 30)) {
      const vibe = classifySeedVibe(seed.title, seed.artist);
      const list = byVibe.get(vibe) ?? [];
      list.push(seed);
      byVibe.set(vibe, list);
    }

    const clusters: Array<{
      id: string;
      vibe: VibeBucketKey;
      label: string;
      seeds: SongPlayStatsRow[];
    }> = [];

    if (byVibe.size >= 2) {
      let idx = 1;
      for (const [vibe, list] of [...byVibe.entries()].sort((a, b) => b[1].length - a[1].length)) {
        if (idx > 3) break;
        clusters.push({
          id: `daily_mix_${idx}`,
          vibe,
          label: `Daily Mix ${idx} • ${VIBE_LABELS[vibe]}`,
          seeds: list.slice(0, 4),
        });
        idx++;
      }
    } else {
      // Split single dominant vibe by lead artist clusters so user gets 2-3 Daily Mixes
      const artistGroups = new Map<string, SongPlayStatsRow[]>();
      for (const seed of eligibleSeeds.slice(0, 24)) {
        const artist = leadArtistName(seed.artist).toLowerCase();
        const arr = artistGroups.get(artist) ?? [];
        arr.push(seed);
        artistGroups.set(artist, arr);
      }

      const sortedGroups = [...artistGroups.values()].sort((a, b) => b.length - a.length);
      const numMixes = Math.min(3, Math.max(2, sortedGroups.length >= 3 ? 3 : 2));
      const buckets: SongPlayStatsRow[][] = Array.from({ length: numMixes }, () => []);
      sortedGroups.forEach((group, i) => {
        buckets[i % numMixes].push(...group);
      });

      const baseVibe = [...byVibe.keys()][0] ?? 'chill';
      buckets.forEach((seeds, i) => {
        if (seeds.length === 0) return;
        const primaryArtists = [
          ...new Set(seeds.map((s) => leadArtistName(s.artist)).filter(Boolean)),
        ].slice(0, 2);
        clusters.push({
          id: `daily_mix_${i + 1}`,
          vibe: baseVibe,
          label: `Daily Mix ${i + 1} • ${primaryArtists.join(' & ') || VIBE_LABELS[baseVibe]}`,
          seeds: seeds.slice(0, 4),
        });
      });
    }

    const mixes = await Promise.all(
      clusters.map(async (cluster): Promise<DailyMixCluster | null> => {
        const seedIds = cluster.seeds
          .map((s) => s.video_id)
          .filter((id): id is string => Boolean(id));
        const seedArtists = new Set(
          cluster.seeds.map((s) => leadArtistName(s.artist).toLowerCase()).filter(Boolean),
        );

        let graphSongs: SongItem[] = [];
        if (seedIds.length > 0) {
          graphSongs = await fetchGraphNeighborsForSeeds(seedIds.slice(0, 2));
        }

        if (graphSongs.length < 8) {
          const fallbackQuery = `${cluster.seeds[0].artist} ${cluster.seeds[0].title} mix`.trim();
          const res = await youtube.search(fallbackQuery, SearchFilter.SONG).catch(() => null);
          if (res?.items) {
            graphSongs.push(...res.items.filter((i): i is SongItem => i.type === 'song'));
          }
        }

        const now = Date.now();
        const scored = graphSongs.map((song) => {
          const artistName = song.artists.map((a) => a.name).join(', ').trim();
          const key = trackKeyOf(song.title, artistName);
          const lead = leadArtistName(artistName).toLowerCase();
          const isFamiliar = seedArtists.has(lead) || likedKeys.has(key);
          const stats = cluster.seeds.find((s) => s.track_key === key);
          const base = stats
            ? scoreStats(stats, likedKeys, timeOfDay, now, signalScoreMap)
            : DISCOVERY_BASE_SCORE;
          return {
            song,
            score: base + (isFamiliar ? SIMILAR_ARTIST_BONUS : 0),
            isFamiliar,
          };
        });

        const excludeKeys = new Set([...params.exclusions, ...params.recentlySkippedKeys]);
        const blended = blend75_25Candidates({
          scoredCandidates: scored,
          limit: 16,
          excludeVideoIds: params.recentlySkippedIds,
          excludeTrackKeys: excludeKeys,
        });

        if (blended.items.length === 0) return null;

        const artistSubtitle = [
          ...new Set(cluster.seeds.map((s) => leadArtistName(s.artist)).filter(Boolean)),
        ]
          .slice(0, 3)
          .join(', ');

        return {
          id: cluster.id,
          title: cluster.label,
          subtitle: artistSubtitle ? `${artistSubtitle} & fresh discoveries` : VIBE_LABELS[cluster.vibe],
          vibe: VIBE_LABELS[cluster.vibe],
          songs: blended.items,
        };
      }),
    );

    return mixes.filter((m): m is DailyMixCluster => m !== null);
  }

  override async generate(
    userId: string,
    count = MAX_SUGGESTIONS,
  ): Promise<GeneratedMixResult | null> {
    try {
      const exclusions = await getExcludedTrackKeys(userId);
      const { signalScoreMap, recentlySkippedKeys, recentlySkippedIds, recentlyPlayedIds } =
        await this.loadSignalMaps(userId);
      const timeOfDay = currentTimeOfDay();
      const now = Date.now();
      const thirtyDaysAgo = now - 30 * 86_400_000;

      let recentStats = await songPlayStatsRepository.mostPlayedSince(userId, thirtyDaysAgo, 100);
      if (recentStats.length === 0) {
        recentStats = await songPlayStatsRepository.recentlyPlayed(userId, 20);
      }
      if (recentStats.length === 0) return null;

      const likedKeys = await getLikedTrackKeys(userId);
      const eligibleSeeds = recentStats
        .filter(
          (s) =>
            !exclusions.has(s.track_key) &&
            !recentlySkippedKeys.has(s.track_key) &&
            applyCandidateFilter(s),
        )
        .sort(
          (a, b) =>
            scoreStats(b, likedKeys, timeOfDay, now, signalScoreMap) -
            scoreStats(a, likedKeys, timeOfDay, now, signalScoreMap),
        );

      if (eligibleSeeds.length === 0) return null;

      const knownArtists = new Set(
        eligibleSeeds.map((s) => leadArtistName(s.artist).toLowerCase()).filter(Boolean),
      );

      // 1. Taste profile + genres
      const tasteProfile = await tasteProfileProvider.get(userId).catch(() => null);
      const userTopGenres = new Set<string>();
      for (const g of tasteProfile?.topGenres ?? []) {
        userTopGenres.add(g.toLowerCase());
      }
      const repoGenres = await genresRepository.topGenres(userId, 15).catch(() => []);
      for (const g of repoGenres) {
        userTopGenres.add(g.genre.toLowerCase());
      }

      // 2. External Last.fm signals for top 3 seeds
      const topSeeds = eligibleSeeds.slice(0, 3);
      const similarTrackKeys = new Set<string>();
      const similarArtistNames = new Set<string>();
      const externalCandidates: SongItem[] = [];

      try {
        const externalResults = await Promise.all(
          topSeeds.map(async (seed) => {
            const [tracks, artists] = await Promise.all([
              lastFmTasteApi.getSimilarTracks(seed.artist, seed.title),
              lastFmTasteApi.getSimilarArtists(seed.artist),
            ]);
            return { tracks, artists };
          }),
        );

        for (const { tracks, artists } of externalResults) {
          for (const t of tracks) {
            similarTrackKeys.add(trackKeyOf(t.name, t.artist));
          }
          for (const a of artists) {
            similarArtistNames.add(a.name.trim().toLowerCase());
          }

          await Promise.all(
            tracks.slice(0, 4).map(async (track) => {
              const key = trackKeyOf(track.name, track.artist);
              if (exclusions.has(key) || recentlySkippedKeys.has(key)) return;
              const searchRes = await youtube
                .search(`${track.artist} ${track.name}`, SearchFilter.SONG)
                .catch(() => null);
              const songItem = searchRes?.items.find((i): i is SongItem => i.type === 'song');
              if (songItem) externalCandidates.push(songItem);
            }),
          );
        }
      } catch {
        // Continue with Innertube graph candidates
      }

      // 3. YouTube Music / Innertube Graph Discovery ("Up Next" + Related) from top 5 seeds
      const seedVideoIds: string[] = [];
      for (const seed of eligibleSeeds) {
        if (seed.video_id && !seedVideoIds.includes(seed.video_id)) {
          seedVideoIds.push(seed.video_id);
          if (seedVideoIds.length >= 5) break;
        }
      }

      const graphCandidates = await fetchGraphNeighborsForSeeds(seedVideoIds);

      // 4. Deduplicate & score candidates
      const allRawCandidates = [...externalCandidates, ...graphCandidates];
      const excludeKeys = new Set([...exclusions, ...recentlySkippedKeys]);
      const excludeIds = new Set([...recentlySkippedIds, ...recentlyPlayedIds]);

      const candidateKeys = allRawCandidates.map((s) =>
        trackKeyOf(s.title, s.artists.map((a) => a.name).join(', ').trim()),
      );
      const statsRows = await songPlayStatsRepository.findByKeys(userId, candidateKeys);
      const statsByKey = new Map(statsRows.map((r) => [r.track_key, r]));

      const genreRegexes = [...userTopGenres].map(
        (g) => new RegExp(`\\b${escapeRegExp(g)}\\b`, 'i'),
      );

      const scoredCandidates = allRawCandidates.map((songItem) => {
        const artistName = songItem.artists.map((a) => a.name).join(', ').trim();
        const leadArtist = leadArtistName(artistName).toLowerCase();
        const key = trackKeyOf(songItem.title, artistName);
        const localStats = statsByKey.get(key);
        const baseScore = localStats
          ? scoreStats(localStats, likedKeys, timeOfDay, now, signalScoreMap)
          : DISCOVERY_BASE_SCORE + (signalScoreMap.get(key) ?? 0);

        const isSimilarTrack = similarTrackKeys.has(key);
        const isSimilarArtist =
          similarArtistNames.has(artistName.toLowerCase()) ||
          similarArtistNames.has(leadArtist) ||
          knownArtists.has(leadArtist);

        const matchesGenrePreference =
          userTopGenres.size > 0 &&
          genreRegexes.some((rx) => rx.test(songItem.title) || rx.test(artistName));

        const finalScore = scoreCandidateWithExternals({
          baseScore,
          isSimilarTrack,
          isSimilarArtist,
          matchesTopGenre: matchesGenrePreference,
          matchesGenrePreference,
        });

        return {
          song: songItem,
          score: finalScore,
          isFamiliar: isSimilarArtist || isSimilarTrack || likedKeys.has(key),
        };
      });

      const blended = blend75_25Candidates({
        scoredCandidates,
        limit: count,
        excludeVideoIds: excludeIds,
        excludeTrackKeys: excludeKeys,
      });

      let finalSongs = blended.items;
      if (finalSongs.length < 5) {
        // Relax recentlyPlayed filter if user has very fresh catalog
        const relaxed = blend75_25Candidates({
          scoredCandidates,
          limit: count,
          excludeVideoIds: recentlySkippedIds,
          excludeTrackKeys: excludeKeys,
        });
        finalSongs = relaxed.items;
      }

      if (finalSongs.length === 0) {
        return super.generate(userId, count);
      }

      const capTimeOfDay = timeOfDay.charAt(0).toUpperCase() + timeOfDay.slice(1);
      const playlistId = `local_taste_${Date.now()}`;
      const playlistName = `Taste Mix (${capTimeOfDay})`;

      await persistGeneratedPlaylist(userId, playlistId, playlistName, finalSongs);

      return {
        playlistId,
        playlistName,
        timeOfDay,
        songs: finalSongs,
        source: 'hybrid_taste',
      };
    } catch {
      return super.generate(userId, count);
    }
  }

  /**
   * Tailored Song Radio endpoint (`GET /api/recommendations/radio?videoId=...`)
   * Uses Graph Discovery ("Up Next" + Related + Last.fm/Search fallback) + 75/25 blend,
   * deduplicated and filtered against skipped/excluded songs.
   */
  async getSongRadio(params: {
    videoId: string;
    userId?: string | null;
    title?: string;
    artist?: string;
    limit?: number;
  }): Promise<SongRadioResponse> {
    const limit = Math.min(Math.max(params.limit ?? 20, 5), 40);
    const excludeVideoIds = new Set<string>([params.videoId]);
    const excludeTrackKeys = new Set<string>();
    let likedKeys = new Set<string>();
    const familiarArtists = new Set<string>();
    let signalScoreMap = new Map<string, number>();

    if (params.artist) {
      familiarArtists.add(leadArtistName(params.artist).toLowerCase());
    }

    if (params.userId) {
      const [exclusions, liked, signalState, topRecent] = await Promise.all([
        getExcludedTrackKeys(params.userId).catch(() => new Set<string>()),
        getLikedTrackKeys(params.userId).catch(() => new Set<string>()),
        this.loadSignalMaps(params.userId).catch(() => ({
          signalScoreMap: new Map<string, number>(),
          recentlySkippedKeys: new Set<string>(),
          recentlySkippedIds: new Set<string>(),
          recentlyPlayedIds: new Set<string>(),
        })),
        songPlayStatsRepository.recentlyPlayed(params.userId, 20).catch(() => []),
      ]);

      exclusions.forEach((k) => excludeTrackKeys.add(k));
      signalState.recentlySkippedKeys.forEach((k) => excludeTrackKeys.add(k));
      signalState.recentlySkippedIds.forEach((id) => excludeVideoIds.add(id));
      likedKeys = liked;
      signalScoreMap = signalState.signalScoreMap;
      topRecent.forEach((r) => familiarArtists.add(leadArtistName(r.artist).toLowerCase()));
    }

    const nextResult = await youtube
      .next({ videoId: params.videoId, playlistId: `RDAMVM${params.videoId}` })
      .catch(() => null);

    const candidates: SongItem[] = [...(nextResult?.items ?? [])];
    if (nextResult?.relatedEndpoint) {
      const related = await youtube.related(nextResult.relatedEndpoint).catch(() => null);
      if (related?.songs) {
        candidates.push(...related.songs);
      }
    }

    // Resilient supplemental search if graph returned too few tracks
    if (candidates.length < 10 && (params.title || params.artist)) {
      const q = `${params.artist ?? ''} ${params.title ?? ''} mix`.trim();
      const extra = await youtube.search(q, SearchFilter.SONG).catch(() => null);
      if (extra?.items) {
        candidates.push(...extra.items.filter((i): i is SongItem => i.type === 'song'));
      }
    }

    const seedTitle = params.title || nextResult?.items[0]?.title || 'Song Radio';
    const seedArtist =
      params.artist || nextResult?.items[0]?.artists?.map((a) => a.name).join(', ') || '';
    if (seedArtist) {
      familiarArtists.add(leadArtistName(seedArtist).toLowerCase());
    }

    const scored = candidates.map((song, idx) => {
      const artistName = song.artists.map((a) => a.name).join(', ').trim();
      const lead = leadArtistName(artistName).toLowerCase();
      const key = trackKeyOf(song.title, artistName);
      const isFamiliar =
        familiarArtists.has(lead) || likedKeys.has(key) || idx < Math.ceil(candidates.length * 0.6);
      const positionScore = Math.max(1, 12 - idx * 0.25);
      const sigBonus = signalScoreMap.get(key) ?? 0;

      return {
        song,
        score: positionScore + sigBonus + (isFamiliar ? 1.5 : 0),
        isFamiliar,
      };
    });

    const blended = blend75_25Candidates({
      scoredCandidates: scored,
      limit,
      excludeVideoIds,
      excludeTrackKeys,
    });

    return {
      seedVideoId: params.videoId,
      title: params.title ? `${params.title} Radio` : nextResult?.title || 'Song Radio',
      items: blended.items,
      familiarCount: blended.familiarCount,
      discoveryCount: blended.discoveryCount,
    };
  }

  /**
   * Builds the full Home recommendations payload (`GET /api/recommendations/home`).
   * Merges personalized Taste Mix + 2-3 Daily Mix Taste Clusters + YouTube Music Home + Spotify
   * and cleanly falls back to trending Indian & Global charts + Starter Mixes for guests.
   */
  async getHomeRecommendations(params: {
    userId?: string | null;
    spDc?: string | null;
    spKey?: string | null;
  }): Promise<HomeRecommendationsResponse> {
    const timeOfDay = currentTimeOfDay();
    const { userId, spDc, spKey } = params;

    const [tasteMix, topGenres, ytHome] = await Promise.all([
      userId
        ? this.generate(userId, MAX_SUGGESTIONS).catch((err) => {
            console.warn(
              '[RecommendationEngine] generate() failed:',
              err instanceof Error ? err.message : err,
            );
            return null;
          })
        : Promise.resolve(null),
      userId
        ? genresRepository.topGenres(userId, 10).catch((err) => {
            console.warn(
              '[RecommendationEngine] topGenres() failed:',
              err instanceof Error ? err.message : err,
            );
            return [];
          })
        : Promise.resolve([]),
      youtube.home().catch(async (err) => {
        console.warn(
          '[RecommendationEngine] youtube.home() failed, using resilient sections:',
          err instanceof Error ? err.message : err,
        );
        const sections = await youtube.getDefaultSections().catch(() => []);
        return { sections, chips: null, continuation: null };
      }),
    ]);

    const resolvedHomeSections =
      ytHome.sections.length > 0
        ? ytHome.sections
        : await youtube.getDefaultSections().catch(() => []);

    // Build 2-3 Daily Mix Taste Clusters for personalized users
    let dailyMixes: DailyMixCluster[] = [];
    if (userId) {
      try {
        const [exclusions, likedKeys, signalMaps, stats] = await Promise.all([
          getExcludedTrackKeys(userId),
          getLikedTrackKeys(userId),
          this.loadSignalMaps(userId),
          songPlayStatsRepository.mostPlayedSince(userId, 0, 50),
        ]);
        const eligibleSeeds = stats.filter(
          (s) =>
            !exclusions.has(s.track_key) &&
            !signalMaps.recentlySkippedKeys.has(s.track_key) &&
            applyCandidateFilter(s),
        );
        dailyMixes = await this.buildDailyMixClusters({
          userId,
          eligibleSeeds,
          likedKeys,
          exclusions,
          recentlySkippedKeys: signalMaps.recentlySkippedKeys,
          recentlySkippedIds: signalMaps.recentlySkippedIds,
          timeOfDay,
          signalScoreMap: signalMaps.signalScoreMap,
        });
      } catch (err) {
        console.warn(
          '[RecommendationEngine] buildDailyMixClusters() warning:',
          err instanceof Error ? err.message : err,
        );
      }
    }

    // Spotify enrichment if connected
    const spotifyResult: HomeRecommendationsResponse['spotify'] = {
      connected: false,
      greeting: null,
      sections: [],
      recommendedTracks: [],
    };

    if (userId || spDc) {
      const session = { userId, spDc, spKey };
      const [spotifyHome, spotifyRecs] = await Promise.all([
        spotifyImportRepository.getHomeFeed(session, { sectionItemsLimit: 8 }).catch(() => null),
        spotifyImportRepository.getRecommendations(session, 10).catch(() => null),
      ]);

      if (spotifyHome || spotifyRecs) {
        spotifyResult.connected = true;
        spotifyResult.greeting = spotifyHome?.greeting ?? null;
        spotifyResult.sections = spotifyHome?.sections ?? [];

        if (spotifyRecs && spotifyRecs.tracks.length > 0) {
          const resolved = await Promise.all(
            spotifyRecs.tracks.slice(0, 6).map(async (track): Promise<SongItem | null> => {
              const match = await spotifyPlaybackResolver.resolveTrack(track).catch(() => null);
              return match?.song ?? null;
            }),
          );
          spotifyResult.recommendedTracks = resolved.filter((s): s is SongItem => s !== null);
        }
      }
    }

    const personalized = Boolean(tasteMix && tasteMix.songs.length > 0);

    // Cold-start / discovery charts fallback (India & Global) so brand-new users always see rich music
    let indiaCharts: SongItem[] = [];
    let globalCharts: SongItem[] = [];
    if (!personalized || resolvedHomeSections.length === 0 || ytHome.sections.length === 0) {
      const [indiaRes, globalRes] = await Promise.all([
        youtube.search('Top 50 India trending hindi songs', SearchFilter.SONG).catch(() => null),
        youtube.search('Global Top 50 hits', SearchFilter.SONG).catch(() => null),
      ]);
      indiaCharts = (indiaRes?.items ?? [])
        .filter((item): item is SongItem => item.type === 'song')
        .slice(0, 15);
      globalCharts = (globalRes?.items ?? [])
        .filter((item): item is SongItem => item.type === 'song')
        .slice(0, 15);
    }

    // If cold start / guest with no personal dailyMixes, build 2 starter Daily Mix clusters from sections/charts
    if (dailyMixes.length === 0 && resolvedHomeSections.length > 0) {
      const songShelves = resolvedHomeSections
        .map((sec) => ({
          title: sec.title,
          label: sec.label,
          songs: sec.items.filter((i): i is SongItem => i.type === 'song'),
        }))
        .filter((s) => s.songs.length >= 4);

      dailyMixes = songShelves.slice(0, 3).map((s, idx) => ({
        id: `starter_mix_${idx + 1}`,
        title: `Daily Mix ${idx + 1} • ${s.title}`,
        subtitle: s.label || 'Curated acoustic & trending blend',
        vibe: s.label || 'Discovery Mix',
        songs: s.songs.slice(0, 12),
      }));
    }

    return {
      personalized,
      timeOfDay,
      tasteMix,
      dailyMixes,
      topGenres,
      youtubeSections: resolvedHomeSections,
      spotify: spotifyResult,
      charts: {
        india: indiaCharts,
        global: globalCharts,
      },
    };
  }
}

export const recommendationEngine = new RecommendationEngine();
