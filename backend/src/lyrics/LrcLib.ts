import { getCachedLyrics, upsertLyrics } from '../db/supabase.js';

export interface ParsedLyricLine {
  timeMs: number;
  text: string;
}

export interface LyricsLookupResult {
  id: string;
  track: string;
  artist: string;
  synced: boolean;
  provider: string;
  rawLrc: string;
  lines: ParsedLyricLine[];
  plainLyrics: string | null;
  cached: boolean;
}

interface LrcLibTrackPayload {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const TIMESTAMP_REGEX = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/g;

/**
 * Parses standard LRC timestamps (`[mm:ss.xx]` or `[mm:ss.xxx]`) into sorted
 * `{ timeMs, text }` entries.
 */
export function parseLrc(rawLrc: string): ParsedLyricLine[] {
  const result: ParsedLyricLine[] = [];
  if (!rawLrc) return result;

  for (const rawLine of rawLrc.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const matches = [...line.matchAll(TIMESTAMP_REGEX)];
    if (matches.length === 0) continue;

    // Strip all timestamp tags to get the lyric text
    const text = line.replace(TIMESTAMP_REGEX, '').trim();
    for (const match of matches) {
      const minutes = Number.parseInt(match[1], 10);
      const seconds = Number.parseInt(match[2], 10);
      const fracStr = match[3];
      const fracMs =
        fracStr.length === 2
          ? Number.parseInt(fracStr, 10) * 10
          : Number.parseInt(fracStr, 10);
      const timeMs = minutes * 60_000 + seconds * 1_000 + fracMs;
      if (Number.isFinite(timeMs)) {
        result.push({ timeMs, text });
      }
    }
  }

  result.sort((a, b) => a.timeMs - b.timeMs);
  return result;
}

function buildCacheId(track: string, artist: string, videoId?: string | null): string {
  if (videoId && videoId.trim()) return videoId.trim();
  const norm = `${artist.trim().toLowerCase()}::${track.trim().toLowerCase()}`;
  return `lrclib:${norm.slice(0, 120)}`;
}

async function fetchLrcLibGet(params: {
  track: string;
  artist: string;
  album?: string;
  durationSec?: number;
}): Promise<LrcLibTrackPayload | null> {
  const qs = new URLSearchParams({
    track_name: params.track,
    artist_name: params.artist,
  });
  if (params.album) qs.set('album_name', params.album);
  if (params.durationSec && params.durationSec > 0) {
    qs.set('duration', String(Math.round(params.durationSec)));
  }

  const res = await fetch(`https://lrclib.net/api/get?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'EchoMusicWeb/1.0 (https://github.com/echo-music)',
    },
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`LRCLib /api/get returned HTTP ${res.status}`);
  }
  return (await res.json()) as LrcLibTrackPayload;
}

async function fetchLrcLibSearchBest(params: {
  track: string;
  artist: string;
  album?: string;
  durationSec?: number;
}): Promise<LrcLibTrackPayload | null> {
  const qs = new URLSearchParams({
    track_name: params.track,
    artist_name: params.artist,
  });
  if (params.album) qs.set('album_name', params.album);

  const res = await fetch(`https://lrclib.net/api/search?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'EchoMusicWeb/1.0 (https://github.com/echo-music)',
    },
  });

  if (!res.ok) return null;
  const list = (await res.json()) as LrcLibTrackPayload[];
  if (!Array.isArray(list) || list.length === 0) return null;

  const syncedList = list.filter((item) => Boolean(item.syncedLyrics?.trim()));
  const pool = syncedList.length > 0 ? syncedList : list;

  if (params.durationSec && params.durationSec > 0) {
    const target = params.durationSec;
    const withinWindow = pool
      .filter((item) => typeof item.duration === 'number' && Math.abs(item.duration - target) <= 4)
      .sort((a, b) => Math.abs((a.duration ?? 0) - target) - Math.abs((b.duration ?? 0) - target));
    if (withinWindow.length > 0) return withinWindow[0];
  }

  return pool[0];
}

export async function getLyrics(params: {
  track: string;
  artist: string;
  duration?: number;
  album?: string;
  videoId?: string;
}): Promise<LyricsLookupResult | null> {
  const cacheId = buildCacheId(params.track, params.artist, params.videoId);

  try {
    const cached = await getCachedLyrics(cacheId);
    if (cached?.lyrics) {
      const lines = parseLrc(cached.lyrics);
      return {
        id: cacheId,
        track: params.track,
        artist: params.artist,
        synced: lines.length > 0,
        provider: cached.provider ?? 'LrcLib',
        rawLrc: cached.lyrics,
        lines,
        plainLyrics: lines.length === 0 ? cached.lyrics : null,
        cached: true,
      };
    }
  } catch {
    // Non-fatal: proceed to live lookup if DB is unavailable.
  }

  let payload = await fetchLrcLibGet({
    track: params.track,
    artist: params.artist,
    album: params.album,
    durationSec: params.duration,
  });

  if (!payload || (!payload.syncedLyrics && !payload.plainLyrics)) {
    payload = await fetchLrcLibSearchBest({
      track: params.track,
      artist: params.artist,
      album: params.album,
      durationSec: params.duration,
    });
  }

  if (!payload) return null;

  const rawLrc = payload.syncedLyrics?.trim() || payload.plainLyrics?.trim() || '';
  if (!rawLrc) return null;

  const lines = payload.syncedLyrics ? parseLrc(payload.syncedLyrics) : [];

  try {
    await upsertLyrics({
      id: cacheId,
      lyrics: rawLrc,
      provider: 'LrcLib',
    });
  } catch {
    // Non-fatal cache write failure.
  }

  return {
    id: cacheId,
    track: payload.trackName ?? params.track,
    artist: payload.artistName ?? params.artist,
    synced: lines.length > 0,
    provider: 'LrcLib',
    rawLrc,
    lines,
    plainLyrics: payload.plainLyrics ?? null,
    cached: false,
  };
}
