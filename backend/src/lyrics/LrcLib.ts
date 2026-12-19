import { getCachedLyrics, upsertLyrics } from '../db/supabase.js';
import { CACHE_TTL_10_MIN, lyricsMemoryCache } from '../lib/ttlCache.js';
import { youtube } from '../youtube/innertube.js';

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

const NOISE_LABEL_RE =
  /\s*(?:\||—|–|-)\s*(?:t-?series|sony music(?:\s+india)?|zee music(?:\s+company)?|tips(?:\s+official)?|saregama(?:\s+music)?|yrf|eros now|speed records|desire music factory|white hill music|vevo|official(?:\s+(?:music\s+)?video)?|full\s+(?:video|song|audio)|lyrical(?:\s+video)?|lyrics|audio|video|hd|4k|8k|topic)\b.*$/i;

const NOISY_PARENS_RE =
  /\s*[\(\[](?:[^()\[\]]*(?:official|video|audio|lyrical|lyrics|full\s*song|full\s*video|hd|4k|8k|hq|visualizer|teaser|promo|slowed|reverb|lofi|lo-fi|unplugged|live|from\s+["']?[^()\[\]]+|feat\.?|ft\.?|featuring|reprise|remix|version|cover|karaoke|instrumental|explicit|clean|bonus\s+track|\d{4})[^()\[\]]*)[\)\]]/gi;

const FT_SPLIT_RE = /\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i;
const ARTIST_SUFFIX_RE = /\s*(?:-\s*topic|vevo|official|music\s+india|records)$/i;

/**
 * Normalizes noisy YouTube titles and artist strings into clean search pairs.
 * Strips parenthetical tags, bracketed qualifiers, feature credits, and label suffixes.
 */
export function normalizeLyricsMetadata(rawTrack: string, rawArtist: string): {
  track: string;
  artist: string;
  candidates: Array<{ track: string; artist: string }>;
} {
  const cleanTitleString = (input: string): string => {
    let s = input.trim();
    // Strip everything after pipe `|`
    const pipeIdx = s.indexOf('|');
    if (pipeIdx > 0) s = s.slice(0, pipeIdx);
    // Strip noisy label/video suffixes after `-`
    s = s.replace(NOISE_LABEL_RE, '');
    // Repeatedly strip noisy parentheses/brackets
    let prev = '';
    while (prev !== s) {
      prev = s;
      s = s.replace(NOISY_PARENS_RE, '');
    }
    // Strip empty leftover brackets/quotes and ft./feat.
    s = s.replace(FT_SPLIT_RE, '');
    s = s.replace(/\(\s*\)|\[\s*\]/g, '');
    // Strip standalone noise keywords left at the end
    s = s.replace(/\s+(?:official\s+(?:video|audio)|full\s+(?:song|video)|lyrical|4k|8k|audio)\s*$/i, '');
    return s.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  };

  const cleanArtistString = (input: string): string => {
    let s = input.trim();
    const pipeIdx = s.indexOf('|');
    if (pipeIdx > 0) s = s.slice(0, pipeIdx);
    s = s.replace(FT_SPLIT_RE, '');
    s = s.replace(ARTIST_SUFFIX_RE, '');
    return s.replace(/\s+/g, ' ').trim();
  };

  let track = cleanTitleString(rawTrack) || rawTrack.trim();
  let artist = cleanArtistString(rawArtist) || rawArtist.trim();

  const looksLikeLabel =
    /^(?:t-?series|sony music|zee music|tips|saregama|yrf|eros|speed records|youtube|various artists)/i.test(
      artist,
    );

  // If title is formatted "Artist - Song", also capture parsed pair
  const dashSplit = track.split(/\s+[-–—]\s+/);
  let extractedPair: { track: string; artist: string } | null = null;
  if (dashSplit.length >= 2) {
    const left = dashSplit[0].trim();
    const right = dashSplit.slice(1).join(' ').trim();
    if (left && right) {
      if (looksLikeLabel || artist.toLowerCase() === 'unknown artist') {
        artist = left;
        track = right;
      } else {
        extractedPair = { artist: left, track: right };
      }
    }
  }

  const candidateMap = new Map<string, { track: string; artist: string }>();
  const addCandidate = (t: string, a: string) => {
    const ct = t.trim();
    const ca = a.trim();
    if (!ct || !ca) return;
    const key = `${ct.toLowerCase()}::${ca.toLowerCase()}`;
    if (!candidateMap.has(key)) {
      candidateMap.set(key, { track: ct, artist: ca });
    }
  };

  addCandidate(track, artist);
  if (extractedPair) {
    addCandidate(extractedPair.track, extractedPair.artist);
  }

  // Also try primary solo artist when multiple artists are comma/ampersand joined
  const primaryArtist = artist.split(/[,&/]|\band\b/i)[0]?.trim();
  if (primaryArtist && primaryArtist.toLowerCase() !== artist.toLowerCase()) {
    addCandidate(track, primaryArtist);
  }

  // Also try track with ALL remaining trailing parentheticals stripped
  const ultraCleanTrack = track.replace(/\s*[\(\[][^()\[\]]*[\)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (ultraCleanTrack && ultraCleanTrack !== track) {
    addCandidate(ultraCleanTrack, artist);
    if (primaryArtist) addCandidate(ultraCleanTrack, primaryArtist);
  }

  return {
    track,
    artist,
    candidates: [...candidateMap.values()],
  };
}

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
      'User-Agent': 'AuralisWeb/1.0 (https://github.com/arduinorobox-code/Echo-web)',
    },
    signal: AbortSignal.timeout(6_000),
  });

  if (res.status === 404 || !res.ok) return null;
  return (await res.json()) as LrcLibTrackPayload;
}

async function fetchLrcLibSearch(params: {
  track?: string;
  artist?: string;
  q?: string;
  album?: string;
  durationSec?: number;
}): Promise<LrcLibTrackPayload | null> {
  const qs = new URLSearchParams();
  if (params.q) {
    qs.set('q', params.q);
  } else {
    if (params.track) qs.set('track_name', params.track);
    if (params.artist) qs.set('artist_name', params.artist);
    if (params.album) qs.set('album_name', params.album);
  }

  const res = await fetch(`https://lrclib.net/api/search?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'AuralisWeb/1.0 (https://github.com/arduinorobox-code/Echo-web)',
    },
    signal: AbortSignal.timeout(6_000),
  });

  if (!res.ok) return null;
  const list = (await res.json()) as LrcLibTrackPayload[];
  if (!Array.isArray(list) || list.length === 0) return null;

  const syncedList = list.filter((item) => Boolean(item.syncedLyrics?.trim()));
  const plainList = list.filter((item) => Boolean(item.plainLyrics?.trim()));
  const pool = syncedList.length > 0 ? syncedList : plainList;
  if (pool.length === 0) return null;

  if (params.durationSec && params.durationSec > 0) {
    const target = params.durationSec;
    const withinWindow = pool
      .filter((item) => typeof item.duration === 'number' && Math.abs(item.duration - target) <= 6)
      .sort((a, b) => Math.abs((a.duration ?? 0) - target) - Math.abs((b.duration ?? 0) - target));
    if (withinWindow.length > 0) return withinWindow[0];
  }

  return pool[0];
}

async function fetchLyricsOvh(track: string, artist: string): Promise<string | null> {
  try {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(track)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { lyrics?: string };
    const text = data.lyrics?.trim();
    if (!text) return null;
    // Lyrics.ovh sometimes prepends "Paroles de la chanson ... par ..."
    return text.replace(/^Paroles de la chanson[^\n]*\r?\n?/i, '').trim() || null;
  } catch {
    return null;
  }
}

export async function getLyrics(params: {
  track: string;
  artist: string;
  duration?: number;
  album?: string;
  videoId?: string;
}): Promise<LyricsLookupResult | null> {
  const normalized = normalizeLyricsMetadata(params.track, params.artist);
  const cacheId = buildCacheId(normalized.track, normalized.artist, params.videoId);
  const memKey = `lyrics:${cacheId}::${normalized.track.toLowerCase()}::${normalized.artist.toLowerCase()}`;

  const memHit = lyricsMemoryCache.get(memKey) as LyricsLookupResult | undefined;
  if (memHit) {
    return { ...memHit, cached: true };
  }

  // Check persistent Supabase lyrics table
  try {
    const cached = await getCachedLyrics(cacheId);
    if (cached?.lyrics && cached.lyrics !== 'LYRICS_NOT_FOUND') {
      const lines = parseLrc(cached.lyrics);
      const res: LyricsLookupResult = {
        id: cacheId,
        track: normalized.track,
        artist: normalized.artist,
        synced: lines.length > 0,
        provider: cached.provider ?? 'LrcLib',
        rawLrc: cached.lyrics,
        lines,
        plainLyrics: lines.length === 0 ? cached.lyrics : null,
        cached: true,
      };
      lyricsMemoryCache.set(memKey, res, CACHE_TTL_10_MIN);
      return res;
    }
  } catch {
    // Non-fatal: proceed to live lookup
  }

  const saveAndReturn = async (result: LyricsLookupResult): Promise<LyricsLookupResult> => {
    lyricsMemoryCache.set(memKey, result, CACHE_TTL_10_MIN);
    try {
      await upsertLyrics({
        id: cacheId,
        lyrics: result.rawLrc || result.plainLyrics || '',
        provider: result.provider,
      });
    } catch {
      // Non-fatal
    }
    return result;
  };

  // ── Tier 1: LRCLIB (Synced `.lrc` first, then plain lyrics) ──────────────────
  let bestPlainFallback: LrcLibTrackPayload | null = null;
  for (const cand of normalized.candidates) {
    try {
      const exact = await fetchLrcLibGet({
        track: cand.track,
        artist: cand.artist,
        album: params.album,
        durationSec: params.duration,
      });
      if (exact?.syncedLyrics?.trim()) {
        const rawLrc = exact.syncedLyrics.trim();
        return saveAndReturn({
          id: cacheId,
          track: exact.trackName ?? cand.track,
          artist: exact.artistName ?? cand.artist,
          synced: true,
          provider: 'LrcLib',
          rawLrc,
          lines: parseLrc(rawLrc),
          plainLyrics: exact.plainLyrics?.trim() || null,
          cached: false,
        });
      }
      if (!bestPlainFallback && exact?.plainLyrics?.trim()) {
        bestPlainFallback = exact;
      }

      const searched = await fetchLrcLibSearch({
        track: cand.track,
        artist: cand.artist,
        album: params.album,
        durationSec: params.duration,
      });
      if (searched?.syncedLyrics?.trim()) {
        const rawLrc = searched.syncedLyrics.trim();
        return saveAndReturn({
          id: cacheId,
          track: searched.trackName ?? cand.track,
          artist: searched.artistName ?? cand.artist,
          synced: true,
          provider: 'LrcLib',
          rawLrc,
          lines: parseLrc(rawLrc),
          plainLyrics: searched.plainLyrics?.trim() || null,
          cached: false,
        });
      }
      if (!bestPlainFallback && searched?.plainLyrics?.trim()) {
        bestPlainFallback = searched;
      }
    } catch {
      // Continue through candidates / waterfall tiers
    }
  }

  if (bestPlainFallback?.plainLyrics?.trim()) {
    const plain = bestPlainFallback.plainLyrics.trim();
    return saveAndReturn({
      id: cacheId,
      track: bestPlainFallback.trackName ?? normalized.track,
      artist: bestPlainFallback.artistName ?? normalized.artist,
      synced: false,
      provider: 'LrcLib',
      rawLrc: plain,
      lines: [],
      plainLyrics: plain,
      cached: false,
    });
  }

  // ── Tier 2: YouTube Music Innertube Lyrics via videoId ──────────────────────
  if (params.videoId) {
    const ytLyrics = await youtube.lyricsByVideoId(params.videoId);
    if (ytLyrics?.syncedLrc) {
      const lines = parseLrc(ytLyrics.syncedLrc);
      if (lines.length > 0) {
        return saveAndReturn({
          id: cacheId,
          track: normalized.track,
          artist: normalized.artist,
          synced: true,
          provider: 'YouTube Music',
          rawLrc: ytLyrics.syncedLrc,
          lines,
          plainLyrics: ytLyrics.plainText,
          cached: false,
        });
      }
    }
    if (ytLyrics?.plainText) {
      return saveAndReturn({
        id: cacheId,
        track: normalized.track,
        artist: normalized.artist,
        synced: false,
        provider: 'YouTube Music',
        rawLrc: ytLyrics.plainText,
        lines: [],
        plainLyrics: ytLyrics.plainText,
        cached: false,
      });
    }
  }

  // ── Tier 3: Plain-text fallback (Lyrics.ovh + relaxed LRCLIB keyword search) ─
  for (const cand of normalized.candidates.slice(0, 2)) {
    const ovhText = await fetchLyricsOvh(cand.track, cand.artist);
    if (ovhText) {
      return saveAndReturn({
        id: cacheId,
        track: cand.track,
        artist: cand.artist,
        synced: false,
        provider: 'Lyrics.ovh',
        rawLrc: ovhText,
        lines: [],
        plainLyrics: ovhText,
        cached: false,
      });
    }
  }

  try {
    const relaxed = await fetchLrcLibSearch({
      q: `${normalized.track} ${normalized.artist}`.trim(),
      durationSec: params.duration,
    });
    const raw = relaxed?.syncedLyrics?.trim() || relaxed?.plainLyrics?.trim() || '';
    if (raw) {
      const lines = relaxed?.syncedLyrics ? parseLrc(raw) : [];
      return saveAndReturn({
        id: cacheId,
        track: relaxed?.trackName ?? normalized.track,
        artist: relaxed?.artistName ?? normalized.artist,
        synced: lines.length > 0,
        provider: 'LrcLib',
        rawLrc: raw,
        lines,
        plainLyrics: lines.length === 0 ? raw : relaxed?.plainLyrics?.trim() ?? null,
        cached: false,
      });
    }
  } catch {
    // Exhausted all 3 tiers
  }

  return null;
}
