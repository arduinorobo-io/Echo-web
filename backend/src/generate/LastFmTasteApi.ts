import { config } from '../config.js';

export interface SimilarTrack {
  name: string;
  artist: string;
  match?: number | null;
}

export interface SimilarArtist {
  name: string;
  match?: number | null;
}

export interface LastFmTag {
  name: string;
  count: number;
}

const LASTFM_API_URL = 'https://ws.audioscrobbler.com/2.0/';

function asObjectList(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  }
  if (value && typeof value === 'object') {
    return [value as Record<string, unknown>];
  }
  return [];
}

function extractArtistName(artistField: unknown): string | null {
  if (typeof artistField === 'string') return artistField;
  if (artistField && typeof artistField === 'object') {
    const name = (artistField as Record<string, unknown>).name;
    return typeof name === 'string' ? name : null;
  }
  return null;
}

async function fetchLastFmJson(params: Record<string, string>): Promise<Record<string, unknown> | null> {
  const apiKey = config.lastFmApiKey.trim();
  if (!apiKey) return null;

  const qs = new URLSearchParams({
    ...params,
    api_key: apiKey,
    format: 'json',
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${LASTFM_API_URL}?${qs.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    if ('error' in data) return null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class LastFmTasteApi {
  async getSimilarTracks(artist: string, track: string): Promise<SimilarTrack[]> {
    if (!artist.trim() || !track.trim()) return [];
    const root = await fetchLastFmJson({
      method: 'track.getsimilar',
      artist,
      track,
      limit: '30',
    });
    if (!root) return [];

    const container = root.similartracks as Record<string, unknown> | undefined;
    return asObjectList(container?.track)
      .map((item): SimilarTrack | null => {
        const name = typeof item.name === 'string' ? item.name : null;
        const artistName = extractArtistName(item.artist);
        if (!name || !artistName) return null;
        const matchNum = item.match !== undefined ? Number(item.match) : null;
        return {
          name,
          artist: artistName,
          match: matchNum !== null && Number.isFinite(matchNum) ? matchNum : null,
        };
      })
      .filter((x): x is SimilarTrack => x !== null);
  }

  async getSimilarArtists(artist: string): Promise<SimilarArtist[]> {
    if (!artist.trim()) return [];
    const root = await fetchLastFmJson({
      method: 'artist.getsimilar',
      artist,
      limit: '20',
    });
    if (!root) return [];

    const container = root.similarartists as Record<string, unknown> | undefined;
    return asObjectList(container?.artist)
      .map((item): SimilarArtist | null => {
        const name = typeof item.name === 'string' ? item.name : null;
        if (!name) return null;
        const matchNum = item.match !== undefined ? Number(item.match) : null;
        return {
          name,
          match: matchNum !== null && Number.isFinite(matchNum) ? matchNum : null,
        };
      })
      .filter((x): x is SimilarArtist => x !== null);
  }

  async getTopTags(artist: string): Promise<LastFmTag[]> {
    if (!artist.trim()) return [];
    const root = await fetchLastFmJson({
      method: 'artist.gettoptags',
      artist,
    });
    if (!root) return [];

    const container = root.toptags as Record<string, unknown> | undefined;
    return asObjectList(container?.tag)
      .map((item) => {
        const name = typeof item.name === 'string' ? item.name : null;
        if (!name) return null;
        const count = item.count !== undefined ? Number(item.count) : 0;
        return { name, count: Number.isFinite(count) ? count : 0 };
      })
      .filter((x): x is LastFmTag => x !== null);
  }

  async getUserTopArtists(user: string, limit = 30): Promise<string[]> {
    if (!user.trim()) return [];
    const root = await fetchLastFmJson({
      method: 'user.gettopartists',
      user,
      period: 'overall',
      limit: String(limit),
    });
    if (!root) return [];

    const container = root.topartists as Record<string, unknown> | undefined;
    return asObjectList(container?.artist)
      .map((item) => (typeof item.name === 'string' ? item.name : null))
      .filter((x): x is string => x !== null);
  }

  async getUserTopTracks(user: string, limit = 50): Promise<SimilarTrack[]> {
    if (!user.trim()) return [];
    const root = await fetchLastFmJson({
      method: 'user.gettoptracks',
      user,
      period: 'overall',
      limit: String(limit),
    });
    if (!root) return [];

    const container = root.toptracks as Record<string, unknown> | undefined;
    return asObjectList(container?.track)
      .map((item) => {
        const name = typeof item.name === 'string' ? item.name : null;
        const artistName = extractArtistName(item.artist);
        if (!name || !artistName) return null;
        return { name, artist: artistName };
      })
      .filter((x): x is SimilarTrack => x !== null);
  }

  async getUserTopTags(user: string, limit = 15): Promise<LastFmTag[]> {
    if (!user.trim()) return [];
    const root = await fetchLastFmJson({
      method: 'user.gettoptags',
      user,
      limit: String(limit),
    });
    if (!root) return [];

    const container = root.toptags as Record<string, unknown> | undefined;
    return asObjectList(container?.tag)
      .map((item) => {
        const name = typeof item.name === 'string' ? item.name : null;
        if (!name) return null;
        const count = item.count !== undefined ? Number(item.count) : 0;
        return { name, count: Number.isFinite(count) ? count : 0 };
      })
      .filter((x): x is LastFmTag => x !== null);
  }
}

export const lastFmTasteApi = new LastFmTasteApi();
