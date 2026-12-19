export interface Segment {
  category: string;
  start: number;
  end: number;
}

const DEFAULT_CATEGORIES = ['music_offtopic'] as const;
const CACHE_TTL_MS = 30 * 60_000;

interface CacheEntry {
  segments: Segment[];
  expiresAt: number;
}

interface SponsorBlockApiSegment {
  category?: string;
  segment?: number[];
}

export class SponsorBlockRepository {
  private readonly cache = new Map<string, CacheEntry>();

  async getSkipSegments(
    videoId: string,
    categories: readonly string[] = DEFAULT_CATEGORIES,
  ): Promise<Segment[]> {
    const cleanId = videoId.trim();
    if (!cleanId) return [];

    const cacheKey = `${cleanId}::${categories.join(',')}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.segments;
    }

    const categoriesParam = JSON.stringify(categories);
    const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(
      cleanId,
    )}&categories=${encodeURIComponent(categoriesParam)}`;

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(2_500),
      });

      if (res.status === 404 || !res.ok) {
        this.cache.set(cacheKey, {
          segments: [],
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
        return [];
      }

      const raw = (await res.json()) as SponsorBlockApiSegment[];
      const segments: Segment[] = [];
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (item.category && Array.isArray(item.segment) && item.segment.length >= 2) {
            const start = Number(item.segment[0]);
            const end = Number(item.segment[1]);
            if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
              segments.push({ category: item.category, start, end });
            }
          }
        }
      }

      this.cache.set(cacheKey, {
        segments,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return segments;
    } catch {
      return [];
    }
  }

  clearCache(videoId?: string): void {
    if (videoId) {
      for (const k of this.cache.keys()) {
        if (k.startsWith(`${videoId}::`)) {
          this.cache.delete(k);
        }
      }
    } else {
      this.cache.clear();
    }
  }
}

export const sponsorBlockRepository = new SponsorBlockRepository();
