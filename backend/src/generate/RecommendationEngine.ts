import { spotifyImportRepository } from '../spotifyimport/SpotifyImportRepository.js';
import { spotifyPlaybackResolver } from '../spotify/SpotifyPlaybackResolver.js';
import { SearchFilter, youtube } from '../youtube/innertube.js';
import type { HomeSection, SongItem } from '../youtube/types.js';
import { genresRepository } from './GenresRepository.js';
import { lastFmTasteApi } from './LastFmTasteApi.js';
import {
  MAX_SUGGESTIONS,
  LocalTasteEngine,
  applyCandidateFilter,
  currentTimeOfDay,
  getExcludedTrackKeys,
  getLikedTrackKeys,
  persistGeneratedPlaylist,
  scoreStats,
  type GeneratedMixResult,
} from './LocalTasteEngine.js';
import { songPlayStatsRepository, trackKeyOf } from './SongPlayStatsRepository.js';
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

export interface HomeRecommendationsResponse {
  personalized: boolean;
  timeOfDay: string;
  tasteMix: GeneratedMixResult | null;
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

export class RecommendationEngine extends LocalTasteEngine {
  override async generate(
    userId: string,
    count = MAX_SUGGESTIONS,
  ): Promise<GeneratedMixResult | null> {
    try {
      const exclusions = await getExcludedTrackKeys(userId);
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
        .filter((s) => !exclusions.has(s.track_key) && applyCandidateFilter(s))
        .sort((a, b) => scoreStats(b, likedKeys, timeOfDay, now) - scoreStats(a, likedKeys, timeOfDay, now));

      if (eligibleSeeds.length === 0) return null;

      // 1. Fetch taste profile (cached 1hr) and top genres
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

          for (const track of tracks.slice(0, 5)) {
            const key = trackKeyOf(track.name, track.artist);
            if (exclusions.has(key)) continue;
            const searchRes = await youtube
              .search(`${track.artist} ${track.name}`, SearchFilter.SONG)
              .catch(() => null);
            const songItem = searchRes?.items.find((i): i is SongItem => i.type === 'song');
            if (songItem) externalCandidates.push(songItem);
          }
        }
      } catch {
        // Continue with local candidates
      }

      // 3. Local YouTube related expansion from up to 5 distinct seed videoIds
      const seedVideoIds: string[] = [];
      for (const seed of eligibleSeeds) {
        if (seed.video_id && !seedVideoIds.includes(seed.video_id)) {
          seedVideoIds.push(seed.video_id);
          if (seedVideoIds.length >= 5) break;
        }
      }

      const localCandidates: SongItem[] = [];
      for (const videoId of seedVideoIds) {
        const nextResult = await youtube.next({ videoId }).catch(() => null);
        if (nextResult?.items) localCandidates.push(...nextResult.items);
        if (nextResult?.relatedEndpoint) {
          const related = await youtube.related(nextResult.relatedEndpoint).catch(() => null);
          if (related?.songs) localCandidates.push(...related.songs);
        }
      }

      // 4. Merge candidates, deduplicate, and cap at max(count * 3, 30)
      const seenKeys = new Set<string>(exclusions);
      const seenIds = new Set<string>();
      const maxCandidatesToScore = Math.max(count * 3, 30);
      const combinedCandidates: SongItem[] = [];

      for (const songItem of [...externalCandidates, ...localCandidates]) {
        if (seenIds.has(songItem.id)) continue;
        seenIds.add(songItem.id);
        const artistName = songItem.artists.map((a) => a.name).join(', ').trim();
        const key = trackKeyOf(songItem.title, artistName);
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        combinedCandidates.push(songItem);
        if (combinedCandidates.length >= maxCandidatesToScore) break;
      }

      const candidateKeys = combinedCandidates.map((s) =>
        trackKeyOf(s.title, s.artists.map((a) => a.name).join(', ').trim()),
      );
      const statsRows = await songPlayStatsRepository.findByKeys(userId, candidateKeys);
      const statsByKey = new Map(statsRows.map((r) => [r.track_key, r]));

      const distinctArtists = [
        ...new Set(
          combinedCandidates
            .map((s) => s.artists[0]?.name?.trim())
            .filter((a): a is string => Boolean(a)),
        ),
      ];

      const genresByArtist = new Map<string, string[]>();
      if (distinctArtists.length > 0) {
        await Promise.race([
          Promise.all(
            distinctArtists.map(async (artist) => {
              const g = await genresRepository
                .genresForTrack(`track|${artist.toLowerCase()}`)
                .catch(() => []);
              genresByArtist.set(artist.toLowerCase(), g);
            }),
          ),
          new Promise<void>((resolve) => setTimeout(resolve, 2000)),
        ]);
      }

      // 5. Score candidates
      const genreRegexes = [...userTopGenres].map(
        (g) => new RegExp(`\\b${escapeRegExp(g)}\\b`, 'i'),
      );

      const scoredCandidates = combinedCandidates.map((songItem) => {
        const artistName = songItem.artists.map((a) => a.name).join(', ').trim();
        const key = trackKeyOf(songItem.title, artistName);
        const localStats = statsByKey.get(key);
        const baseScore = localStats
          ? scoreStats(localStats, likedKeys, timeOfDay, now)
          : DISCOVERY_BASE_SCORE;

        const isSimilarTrack = similarTrackKeys.has(key);
        const isSimilarArtist = similarArtistNames.has(artistName.toLowerCase());
        const leadArtist = songItem.artists[0]?.name?.trim().toLowerCase() ?? '';
        const candidateGenres = genresByArtist.get(leadArtist) ?? [];

        const hasGenreIntersection =
          userTopGenres.size > 0 &&
          candidateGenres.some((g) => userTopGenres.has(g.toLowerCase()));

        const matchesTopGenre = hasGenreIntersection;
        const matchesGenrePreference =
          userTopGenres.size > 0 &&
          (hasGenreIntersection ||
            genreRegexes.some((rx) => rx.test(songItem.title) || rx.test(artistName)));

        const finalScore = scoreCandidateWithExternals({
          baseScore,
          isSimilarTrack,
          isSimilarArtist,
          matchesTopGenre,
          matchesGenrePreference,
        });

        return { song: songItem, score: finalScore };
      });

      const sortedSongs = scoredCandidates.sort((a, b) => b.score - a.score).map((x) => x.song);

      let finalSongs: SongItem[];
      if (sortedSongs.length >= 5) {
        finalSongs = sortedSongs.slice(0, count);
      } else {
        const localFallbackItems: SongItem[] = eligibleSeeds
          .filter((s) => Boolean(s.video_id))
          .slice(0, count)
          .map((stats) => ({
            type: 'song',
            id: stats.video_id!,
            title: stats.title,
            artists: [{ name: stats.artist, id: null }],
            album: null,
            duration: null,
            thumbnail: stats.artwork_url ?? '',
            explicit: false,
          }));
        const byId = new Map<string, SongItem>();
        for (const s of [...sortedSongs, ...localFallbackItems]) {
          if (!byId.has(s.id)) byId.set(s.id, s);
        }
        finalSongs = [...byId.values()].slice(0, count);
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
   * Builds the full Home recommendations payload (`GET /api/recommendations/home`).
   * Merges local taste mix + YouTube Music Home + Spotify Home/Recommendations when available,
   * and cleanly falls back to trending Indian & Global charts for new/anonymous users.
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
            console.warn('[RecommendationEngine] generate() failed:', err instanceof Error ? err.message : err);
            return null;
          })
        : Promise.resolve(null),
      userId
        ? genresRepository.topGenres(userId, 10).catch((err) => {
            console.warn('[RecommendationEngine] topGenres() failed:', err instanceof Error ? err.message : err);
            return [];
          })
        : Promise.resolve([]),
      youtube.home().catch(async (err) => {
        console.warn('[RecommendationEngine] youtube.home() failed, using resilient sections:', err instanceof Error ? err.message : err);
        const sections = await youtube.getDefaultSections().catch(() => []);
        return { sections, chips: null, continuation: null };
      }),
    ]);

    const resolvedHomeSections =
      ytHome.sections.length > 0
        ? ytHome.sections
        : await youtube.getDefaultSections().catch(() => []);

    // Spotify enrichment if connected via user_integrations or request headers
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
        youtube.search('Top 50 India trending hindi songs', SearchFilter.SONG).catch((err) => {
          console.warn('[RecommendationEngine] India chart search failed:', err instanceof Error ? err.message : err);
          return null;
        }),
        youtube.search('Global Top 50 hits', SearchFilter.SONG).catch((err) => {
          console.warn('[RecommendationEngine] Global chart search failed:', err instanceof Error ? err.message : err);
          return null;
        }),
      ]);
      indiaCharts = (indiaRes?.items ?? [])
        .filter((item): item is SongItem => item.type === 'song')
        .slice(0, 15);
      globalCharts = (globalRes?.items ?? [])
        .filter((item): item is SongItem => item.type === 'song')
        .slice(0, 15);
    }

    return {
      personalized,
      timeOfDay,
      tasteMix,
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
