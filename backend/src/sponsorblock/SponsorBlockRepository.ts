export interface Segment {
  category: string;
  start: number;
  end: number;
}

const SPONSOR_BLOCK_CATEGORIES = [
  'sponsor',
  'intro',
  'outro',
  'interaction',
  'selfpromo',
  'music_offtopic',
] as const;

interface SponsorBlockApiSegment {
  category?: string;
  segment?: number[];
}

export class SponsorBlockRepository {
  private readonly cache = new Map<string, Segment[]>();

  async getSkipSegments(videoId: string): Promise<Segment[]> {
    const cached = this.cache.get(videoId);
    if (cached) return cached;

    const categoriesParam = JSON.stringify(SPONSOR_BLOCK_CATEGORIES);
    const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(
      videoId,
    )}&categories=${encodeURIComponent(categoriesParam)}`;

    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (res.status === 404) {
      this.cache.set(videoId, []);
      return [];
    }

    if (!res.ok) {
      throw new Error(`SponsorBlock API returned HTTP ${res.status}`);
    }

    const raw = (await res.json()) as SponsorBlockApiSegment[];
    const segments: Segment[] = [];
    for (const item of raw) {
      if (item.category && Array.isArray(item.segment) && item.segment.length >= 2) {
        const start = Number(item.segment[0]);
        const end = Number(item.segment[1]);
        if (Number.isFinite(start) && Number.isFinite(end)) {
          segments.push({ category: item.category, start, end });
        }
      }
    }

    this.cache.set(videoId, segments);
    return segments;
  }

  clearCache(videoId?: string): void {
    if (videoId) {
      this.cache.delete(videoId);
    } else {
      this.cache.clear();
    }
  }
}

export const sponsorBlockRepository = new SponsorBlockRepository();
