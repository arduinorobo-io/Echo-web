interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

/**
 * Bounded in-memory TTL cache with in-flight request deduplication.
 * Prevents slow repeated scraping and concurrent stampedes on cold start.
 */
export class TtlCache<V> {
  private readonly store = new Map<string, CacheEntry<V>>();
  private readonly inflight = new Map<string, Promise<V>>();

  constructor(
    private readonly defaultTtlMs: number,
    private readonly maxEntries = 500,
  ) {}

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: V, ttlMs = this.defaultTtlMs): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      this.evictOldestOrExpired();
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  deleteByPrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }

  async getOrLoad(
    key: string,
    loader: () => Promise<V>,
    options: {
      ttlMs?: number;
      bypass?: boolean;
      shouldCache?: (value: V) => boolean;
    } = {},
  ): Promise<V> {
    if (!options.bypass) {
      const hit = this.get(key);
      if (hit !== undefined) {
        return hit;
      }
    }

    const existingPromise = this.inflight.get(key);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = loader()
      .then((value) => {
        if (!options.shouldCache || options.shouldCache(value)) {
          this.set(key, value, options.ttlMs ?? this.defaultTtlMs);
        }
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  private evictOldestOrExpired(): void {
    const now = Date.now();
    for (const [k, entry] of this.store) {
      if (now > entry.expiresAt) {
        this.store.delete(k);
      }
    }
    if (this.store.size >= this.maxEntries) {
      const firstKey = this.store.keys().next().value;
      if (firstKey !== undefined) {
        this.store.delete(firstKey);
      }
    }
  }
}

export const CACHE_TTL_15_MIN = 15 * 60_000;
export const CACHE_TTL_10_MIN = 10 * 60_000;
export const CACHE_TTL_60_MIN = 60 * 60_000;

export const homeRouteCache = new TtlCache<unknown>(CACHE_TTL_15_MIN, 150);
export const recommendationsHomeCache = new TtlCache<unknown>(CACHE_TTL_15_MIN, 200);
export const searchRouteCache = new TtlCache<unknown>(CACHE_TTL_10_MIN, 400);
export const lyricsMemoryCache = new TtlCache<unknown>(CACHE_TTL_10_MIN, 500);
export const lyricsTranslateCache = new TtlCache<unknown>(CACHE_TTL_60_MIN, 300);
