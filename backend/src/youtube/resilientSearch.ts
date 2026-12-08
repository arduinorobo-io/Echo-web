import yts from 'yt-search';
import {
  API_URL_YOUTUBE_WWW,
  ORIGIN_YOUTUBE_WWW,
  YOUTUBE_CONSENT_COOKIE,
  YouTubeClients,
  buildClientContext,
  type YouTubeClientConfig,
  type YouTubeLocale,
} from './clients.js';
import type { HomeSection, SongItem, YTItem } from './types.js';

type AnyJson = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function parseDurationText(text?: string | null): number | null {
  if (!text) return null;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return null;
}

function makeFallbackSong(params: {
  videoId: string;
  title: string;
  artist?: string | null;
  duration?: number | null;
  thumbnail?: string | null;
}): SongItem {
  const thumb =
    params.thumbnail || `https://i.ytimg.com/vi/${params.videoId}/hqdefault.jpg`;
  return {
    type: 'song',
    id: params.videoId,
    title: params.title,
    artists: [{ name: params.artist?.trim() || 'YouTube Music', id: null }],
    album: null,
    duration:
      params.duration && Number.isFinite(params.duration) && params.duration > 0
        ? Math.round(params.duration)
        : null,
    thumbnail: thumb,
    explicit: false,
    musicVideoType: 'MUSIC_VIDEO_TYPE_ATV',
  };
}

function extractVideoRenderers(node: unknown, out: SongItem[], seen: Set<string>): void {
  if (!node || typeof node !== 'object' || out.length >= 25) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      extractVideoRenderers(item, out, seen);
      if (out.length >= 25) break;
    }
    return;
  }

  const obj = node as AnyJson;
  const vr = obj.videoRenderer ?? obj.compactVideoRenderer ?? obj.gridVideoRenderer;
  if (vr && typeof vr.videoId === 'string' && !seen.has(vr.videoId)) {
    const title: string =
      vr.title?.runs?.map((r: AnyJson) => r?.text ?? '').join('') ||
      vr.title?.simpleText ||
      '';
    if (title) {
      const artist: string =
        vr.longBylineText?.runs?.[0]?.text ||
        vr.ownerText?.runs?.[0]?.text ||
        vr.shortBylineText?.runs?.[0]?.text ||
        'YouTube';
      const thumbs: AnyJson[] = vr.thumbnail?.thumbnails ?? [];
      const thumbnail = thumbs[thumbs.length - 1]?.url ?? null;
      const durationText =
        vr.lengthText?.simpleText ?? vr.lengthText?.runs?.[0]?.text ?? null;

      seen.add(vr.videoId);
      out.push(
        makeFallbackSong({
          videoId: vr.videoId,
          title,
          artist,
          duration: parseDurationText(durationText),
          thumbnail,
        }),
      );
    }
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      extractVideoRenderers(val, out, seen);
      if (out.length >= 25) break;
    }
  }
}

export async function searchWithAlternateClients(
  query: string,
  locale: YouTubeLocale,
  visitorData: string | null,
): Promise<YTItem[]> {
  const alternateClients: YouTubeClientConfig[] = [
    YouTubeClients.WEB,
    YouTubeClients.MWEB,
    YouTubeClients.TVHTML5_SIMPLY_EMBEDDED_PLAYER,
  ];

  for (const client of alternateClients) {
    try {
      const context = buildClientContext(client, locale, visitorData, null);
      const body: AnyJson = {
        context: client.isEmbedded
          ? { ...context, thirdParty: { embedUrl: `${ORIGIN_YOUTUBE_WWW}/` } }
          : context,
        query,
      };

      const url = new URL('search', API_URL_YOUTUBE_WWW);
      url.searchParams.set('prettyPrint', 'false');

      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Accept-Language': `${locale.hl},${locale.gl};q=0.9,en;q=0.8`,
          'User-Agent': client.userAgent,
          'X-Goog-Api-Format-Version': '1',
          'X-YouTube-Client-Name': client.clientId,
          'X-YouTube-Client-Version': client.clientVersion,
          'X-Origin': ORIGIN_YOUTUBE_WWW,
          Referer: `${ORIGIN_YOUTUBE_WWW}/`,
          Cookie: YOUTUBE_CONSENT_COOKIE,
          ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        console.warn(
          `[YouTubeSearch Fallback:${client.clientName}] HTTP ${res.status} for query="${query}"`,
        );
        continue;
      }

      const data = (await res.json()) as AnyJson;
      const items: SongItem[] = [];
      extractVideoRenderers(data, items, new Set<string>());
      if (items.length > 0) {
        return items;
      }
      console.warn(
        `[YouTubeSearch Fallback:${client.clientName}] returned 0 items for query="${query}"`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[YouTubeSearch Fallback:${client.clientName}] failed for query="${query}": ${msg}`,
      );
    }
  }

  return [];
}

export async function searchWithYtSearch(query: string): Promise<YTItem[]> {
  try {
    const res = await yts(query);
    const videos = Array.isArray(res?.videos) ? res.videos : [];
    const mapped = videos
      .filter((v) => Boolean(v?.videoId && v?.title))
      .slice(0, 20)
      .map((v) =>
        makeFallbackSong({
          videoId: v.videoId,
          title: v.title,
          artist: v.author?.name ?? 'YouTube',
          duration: v.seconds || null,
          thumbnail: v.thumbnail || v.image || null,
        }),
      );
    if (mapped.length === 0) {
      console.warn(`[YouTubeSearch Fallback:yt-search] returned 0 videos for query="${query}"`);
    }
    return mapped;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[YouTubeSearch Fallback:yt-search] failed for query="${query}": ${msg}`);
    return [];
  }
}

export async function searchWithPipedAndInvidious(query: string): Promise<YTItem[]> {
  const pipedInstances = ['https://pipedapi.kavin.rocks', 'https://api.piped.private.coffee'];

  for (const base of pipedInstances) {
    try {
      const url = `${base}/search?q=${encodeURIComponent(query)}&filter=music_songs`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(7_000),
      });
      if (!res.ok) {
        console.warn(`[YouTubeSearch Fallback:Piped ${base}] HTTP ${res.status}`);
        continue;
      }
      const data = (await res.json()) as {
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          duration?: number;
          thumbnail?: string;
        }>;
      };
      const items: SongItem[] = [];
      for (const item of data.items ?? []) {
        const match = item.url?.match(/[?&]v=([a-zA-Z0-9_-]{11})/) || item.url?.match(/\/([a-zA-Z0-9_-]{11})$/);
        const videoId = match?.[1];
        if (!videoId || !item.title) continue;
        items.push(
          makeFallbackSong({
            videoId,
            title: item.title,
            artist: item.uploaderName ?? 'YouTube',
            duration: item.duration ?? null,
            thumbnail: item.thumbnail ?? null,
          }),
        );
      }
      if (items.length > 0) return items.slice(0, 20);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[YouTubeSearch Fallback:Piped ${base}] failed: ${msg}`);
    }
  }

  const invidiousInstances = ['https://invidious.fdn.fr', 'https://yewtu.be'];
  for (const base of invidiousInstances) {
    try {
      const url = `${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(7_000),
      });
      if (!res.ok) {
        console.warn(`[YouTubeSearch Fallback:Invidious ${base}] HTTP ${res.status}`);
        continue;
      }
      const list = (await res.json()) as Array<{
        videoId?: string;
        title?: string;
        author?: string;
        lengthSeconds?: number;
        videoThumbnails?: Array<{ url?: string; width?: number }>;
      }>;
      if (!Array.isArray(list)) continue;
      const items: SongItem[] = [];
      for (const item of list) {
        if (!item.videoId || !item.title) continue;
        const bestThumb =
          item.videoThumbnails?.find((t) => (t.width ?? 0) >= 320)?.url ??
          item.videoThumbnails?.[0]?.url ??
          null;
        items.push(
          makeFallbackSong({
            videoId: item.videoId,
            title: item.title,
            artist: item.author ?? 'YouTube',
            duration: item.lengthSeconds ?? null,
            thumbnail: bestThumb,
          }),
        );
      }
      if (items.length > 0) return items.slice(0, 20);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[YouTubeSearch Fallback:Invidious ${base}] failed: ${msg}`);
    }
  }

  return [];
}

interface DefaultHomeCacheEntry {
  sections: HomeSection[];
  expiresAt: number;
}

const DEFAULT_HOME_TTL_MS = 15 * 60_000;
let defaultHomeCache: DefaultHomeCacheEntry | null = null;

const DEFAULT_HOME_SHELVES: Array<{ title: string; label: string; query: string }> = [
  {
    title: 'Trending Bollywood Hits',
    label: 'India Charts & New Releases',
    query: 'Latest Bollywood songs Arijit Singh 2025',
  },
  {
    title: 'Indian Indie & Soul',
    label: 'Acoustic & Warm Vocals',
    query: 'Indian indie acoustic songs Prateek Kuhad Anuv Jain',
  },
  {
    title: 'Late Night Lo-Fi & Chill',
    label: 'Calm Evening Vibes',
    query: 'Bollywood lofi chill slowed reverb',
  },
  {
    title: 'Global Top Hits',
    label: 'Worldwide Essentials',
    query: 'Global Top 50 hits pop',
  },
];

export async function getResilientDefaultHomeSections(
  resilientSearch: (query: string) => Promise<YTItem[]>,
): Promise<HomeSection[]> {
  if (defaultHomeCache && Date.now() < defaultHomeCache.expiresAt && defaultHomeCache.sections.length > 0) {
    return defaultHomeCache.sections;
  }

  const results = await Promise.all(
    DEFAULT_HOME_SHELVES.map(async (shelf): Promise<HomeSection | null> => {
      try {
        const items = await resilientSearch(shelf.query);
        const songs = items.filter((i): i is SongItem => i.type === 'song').slice(0, 12);
        if (songs.length === 0) return null;
        return {
          title: shelf.title,
          label: shelf.label,
          thumbnail: songs[0]?.thumbnail ?? null,
          endpoint: null,
          items: songs,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[DefaultHome] failed loading shelf "${shelf.title}": ${msg}`);
        return null;
      }
    }),
  );

  const sections = results.filter((s): s is HomeSection => s !== null);
  if (sections.length > 0) {
    defaultHomeCache = {
      sections,
      expiresAt: Date.now() + DEFAULT_HOME_TTL_MS,
    };
  }
  return sections;
}
