import { getCachedTrackMapping, getSong, upsertSong, upsertTrackMapping } from '../db/supabase.js';
import { SearchFilter, youtube } from '../youtube/innertube.js';
import type { SongItem } from '../youtube/types.js';
import type { SpotifyTrack } from './Spotify.js';
import { SpotifyMapper } from './SpotifyMapper.js';

const TRACK_CACHE_MAX = 1000;
const MAX_CONCURRENT_RESOLUTIONS = 6;

class Semaphore {
  private queue: Array<() => void> = [];
  private active = 0;

  constructor(private readonly max: number) {}

  async withPermit<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

export interface ResolvedTrackResult {
  song: SongItem;
  matchScore: number;
  cached: boolean;
}

class SpotifyPlaybackResolverImpl {
  private trackCache = new Map<string, SongItem>();
  private semaphore = new Semaphore(MAX_CONCURRENT_RESOLUTIONS);

  private getLru(trackId: string): SongItem | null {
    const hit = this.trackCache.get(trackId);
    if (!hit) return null;
    this.trackCache.delete(trackId);
    this.trackCache.set(trackId, hit);
    return hit;
  }

  private setLru(trackId: string, song: SongItem): void {
    if (!trackId) return;
    if (this.trackCache.size >= TRACK_CACHE_MAX) {
      const oldest = this.trackCache.keys().next().value;
      if (oldest) this.trackCache.delete(oldest);
    }
    this.trackCache.set(trackId, song);
  }

  async resolveTrack(
    track: SpotifyTrack,
    hideExplicit = false,
  ): Promise<ResolvedTrackResult | null> {
    if (track.id) {
      const fastCached = this.getLru(track.id);
      if (fastCached && (!hideExplicit || !fastCached.explicit)) {
        return { song: fastCached, matchScore: 1, cached: true };
      }
    }

    return this.semaphore.withPermit(async () => {
      if (track.id) {
        const lruHit = this.getLru(track.id);
        if (lruHit && (!hideExplicit || !lruHit.explicit)) {
          return { song: lruHit, matchScore: 1, cached: true };
        }

        const dbMapping = await getCachedTrackMapping(track.id, hideExplicit);
        if (dbMapping?.youtube_video_id) {
          const cachedSong = await getSong(dbMapping.youtube_video_id);
          if (cachedSong && (!hideExplicit || !cachedSong.explicit)) {
            const song: SongItem = {
              type: 'song',
              id: cachedSong.id,
              title: cachedSong.title,
              artists: [{ name: dbMapping.spotify_artist, id: null }],
              album: cachedSong.album_id
                ? { id: cachedSong.album_id, name: cachedSong.album_name ?? '' }
                : null,
              duration: cachedSong.duration > 0 ? cachedSong.duration : null,
              thumbnail: cachedSong.thumbnail_url ?? '',
              explicit: Boolean(cachedSong.explicit),
            };
            this.setLru(track.id, song);
            return { song, matchScore: dbMapping.match_score, cached: true };
          }
        }
      }

      const best = await this.findBestMatch(track, hideExplicit);
      if (!best) return null;

      if (track.id) {
        this.setLru(track.id, best.song);
        void this.persistMatch(track, best.song, best.matchScore, hideExplicit);
      }

      return { song: best.song, matchScore: best.matchScore, cached: false };
    });
  }

  private async persistMatch(
    track: SpotifyTrack,
    song: SongItem,
    matchScore: number,
    hideExplicit: boolean,
  ): Promise<void> {
    await upsertSong({
      id: song.id,
      title: song.title,
      duration: song.duration ?? -1,
      thumbnail_url: song.thumbnail || SpotifyMapper.getTrackThumbnail(track),
      album_id: song.album?.id ?? null,
      album_name: song.album?.name ?? null,
      explicit: song.explicit,
      is_video: false,
    });

    await upsertTrackMapping({
      spotify_track_id: track.id,
      youtube_video_id: song.id,
      spotify_title: track.name,
      spotify_artist: track.artists.map((a) => a.name).join(', '),
      spotify_duration_ms: track.durationMs,
      isrc: null,
      match_score: matchScore,
      hide_explicit: hideExplicit,
    });
  }

  private async findBestMatch(
    track: SpotifyTrack,
    hideExplicit: boolean,
  ): Promise<{ song: SongItem; matchScore: number } | null> {
    const artistNames = track.artists.map((a) => a.name).join(' ').trim();
    const firstArtist = (track.artists[0]?.name ?? '').trim();

    const rawQueries = [
      SpotifyMapper.buildSearchQuery(track).trim(),
      `${track.name} ${firstArtist}`.trim(),
      track.name.trim(),
    ].filter((q) => q.length > 0);
    const queries = Array.from(new Set(rawQueries));

    let bestSong: SongItem | null = null;
    let bestScore = 0;

    for (const query of queries) {
      let searchRes = await youtube
        .search(query, SearchFilter.SONG, false)
        .catch(() => null);
      let candidates = (searchRes?.items ?? [])
        .filter((item): item is SongItem => item.type === 'song')
        .filter((s) => !hideExplicit || !s.explicit);

      if (candidates.length === 0) {
        searchRes = await youtube
          .search(query, SearchFilter.SONG, null)
          .catch(() => null);
        candidates = (searchRes?.items ?? [])
          .filter((item): item is SongItem => item.type === 'song')
          .filter((s) => !hideExplicit || !s.explicit);
      }

      for (const candidate of candidates) {
        const titleSim = SpotifyMapper.titleSimilarity(track.name, candidate.title);
        if (titleSim < 0.25) continue;

        const score = SpotifyMapper.matchScore({
          spotifyTitle: track.name,
          spotifyArtist: artistNames,
          spotifyDurationMs: track.durationMs,
          candidateTitle: candidate.title,
          candidateArtist: candidate.artists.map((a) => a.name).join(' '),
          candidateDurationSec: candidate.duration,
        });

        if (score > bestScore) {
          bestScore = score;
          bestSong = candidate;
        }
        if (bestScore >= 0.85) {
          return { song: bestSong!, matchScore: bestScore };
        }
      }

      if (bestScore >= 0.55) {
        return { song: bestSong!, matchScore: bestScore };
      }
    }

    return bestScore >= 0.35 && bestSong ? { song: bestSong, matchScore: bestScore } : null;
  }

  async resolveTracks(
    tracks: SpotifyTrack[],
    hideExplicit = false,
  ): Promise<Map<string, ResolvedTrackResult>> {
    const unique = new Map<string, SpotifyTrack>();
    for (const t of tracks) {
      if (t.id && !unique.has(t.id)) unique.set(t.id, t);
    }

    const resultMap = new Map<string, ResolvedTrackResult>();
    await Promise.all(
      Array.from(unique.values()).map(async (track) => {
        const resolved = await this.resolveTrack(track, hideExplicit);
        if (resolved) resultMap.set(track.id, resolved);
      }),
    );
    return resultMap;
  }
}

export const spotifyPlaybackResolver = new SpotifyPlaybackResolverImpl();
