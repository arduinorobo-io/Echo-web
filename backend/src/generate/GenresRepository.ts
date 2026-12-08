import { lastFmTasteApi } from './LastFmTasteApi.js';
import { songPlayStatsRepository } from './SongPlayStatsRepository.js';
import { tasteProfileProvider } from './TasteProfileProvider.js';

export interface GenreWeight {
  genre: string;
  weight: number;
}

interface CachedTrackGenres {
  genres: string[];
  timestamp: number;
}

export const GENRE_CACHE_TTL_MILLIS = 60 * 60 * 1000; // 1 hour

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export class GenresRepository {
  private readonly trackGenresCache = new Map<string, CachedTrackGenres>();

  async topGenres(userId: string, limit = 10): Promise<GenreWeight[]> {
    const genreScores = new Map<string, number>();

    // 1. Incorporate top genres from cached TasteProfile snapshot
    try {
      const profile = await tasteProfileProvider.get(userId);
      if (profile && profile.topGenres.length > 0) {
        profile.topGenres.forEach((genre, index) => {
          const weight = (profile.topGenres.length - index) * 1000.0;
          const key = genre.toLowerCase();
          genreScores.set(key, (genreScores.get(key) ?? 0) + weight);
        });
      }
    } catch {
      // Non-fatal
    }

    // 2. Sample top 15 played tracks from listening history
    try {
      const topTracks = await songPlayStatsRepository.mostPlayedSince(userId, 0, 15);
      if (topTracks.length > 0) {
        const results = await Promise.all(
          topTracks.map(async (stats) => {
            const genres = await withTimeout(this.genresForTrack(stats.track_key), 2000, []);
            return { stats, genres };
          }),
        );

        for (const { stats, genres } of results) {
          const trackWeight = Math.max(stats.total_play_time_ms, 10.0);
          for (const genre of genres) {
            const key = genre.toLowerCase();
            genreScores.set(key, (genreScores.get(key) ?? 0) + trackWeight);
          }
        }
      }
    } catch {
      // Non-fatal
    }

    return [...genreScores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([genre, weight]) => ({ genre, weight }));
  }

  async genresForTrack(trackKey: string): Promise<string[]> {
    const now = Date.now();
    const cached = this.trackGenresCache.get(trackKey);
    if (cached && now - cached.timestamp < GENRE_CACHE_TTL_MILLIS) {
      return cached.genres;
    }

    const parts = trackKey.split('|');
    const artist = parts.length >= 2 ? parts[1].trim() : '';
    if (!artist) return [];

    try {
      const tags = await lastFmTasteApi.getTopTags(artist);
      if (tags.length > 0) {
        const fetched = [...new Set(tags.map((t) => t.name.trim().toLowerCase()).filter(Boolean))];
        this.trackGenresCache.set(trackKey, { genres: fetched, timestamp: now });
        return fetched;
      }
    } catch {
      // Non-fatal
    }

    return [];
  }

  clearCache(): void {
    this.trackGenresCache.clear();
  }
}

export const genresRepository = new GenresRepository();
