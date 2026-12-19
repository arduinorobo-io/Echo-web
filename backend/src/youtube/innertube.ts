import crypto from 'node:crypto';
import yts from 'yt-search';
import {
  API_URL_YOUTUBE_MUSIC,
  ORIGIN_YOUTUBE_MUSIC,
  REFERER_YOUTUBE_MUSIC,
  YOUTUBE_CONSENT_COOKIE,
  YouTubeClients,
  buildClientContext,
  type YouTubeClientConfig,
  type YouTubeLocale,
} from './clients.js';
import {
  getResilientDefaultHomeSections,
  searchWithAlternateClients,
  searchWithPipedAndInvidious,
  searchWithYtSearch,
} from './resilientSearch.js';
import type {
  AlbumItem,
  AlbumPage,
  ArtistItem,
  ArtistPage,
  ArtistRef,
  ArtistSection,
  BrowseEndpoint,
  HomeChip,
  HomePage,
  HomeSection,
  NextResult,
  PlaylistItem,
  PlaylistPage,
  RelatedPage,
  SearchResult,
  SearchSummary,
  SearchSummaryPage,
  SongItem,
  WatchEndpoint,
  YTItem,
} from './types.js';

export const SearchFilter = {
  SONG: 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D',
  VIDEO: 'EgWKAQIQAWoKEAkQChAFEAMQBA%3D%3D',
  ALBUM: 'EgWKAQIYAWoKEAkQChAFEAMQBA%3D%3D',
  ARTIST: 'EgWKAQIgAWoKEAkQChAFEAMQBA%3D%3D',
  FEATURED_PLAYLIST: 'EgeKAQQoADgBagwQDhAKEAMQBRAJEAQ%3D',
  COMMUNITY_PLAYLIST: 'EgeKAQQoAEABagoQAxAEEAoQCRAF',
  PODCAST: 'EgWKAQJQAWoKEAkQBRAKEAMQBA%3D%3D',
  EPISODE: 'EgWKAQJIAWoKEAkQBRAKEAMQBA%3D%3D',
} as const;

export type SearchFilterValue = (typeof SearchFilter)[keyof typeof SearchFilter];

const HEX_ENTITY_RE = /&#x([0-9a-fA-F]+);/g;
const DEC_ENTITY_RE = /&#(\d+);/g;
const ORPHAN_ENTITY_RE = /(?:^|(?<=\s))(?:amp|quot|apos|lt|gt|nbsp);\s*/g;

export function cleanApiText(raw: string): string {
  let text = raw
    .replace(HEX_ENTITY_RE, (m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : m;
    })
    .replace(DEC_ENTITY_RE, (m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : m;
    })
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&');
  text = text.replace(ORPHAN_ENTITY_RE, '');
  return text;
}

export function parseDurationSeconds(text?: string | null): number | null {
  if (!text) return null;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

interface RawRun {
  text?: string;
  navigationEndpoint?: RawNavEndpoint;
}

interface RawNavEndpoint {
  watchEndpoint?: WatchEndpoint;
  watchPlaylistEndpoint?: WatchEndpoint;
  browseEndpoint?: {
    browseId?: string;
    params?: string;
    browseEndpointContextSupportedConfigs?: {
      browseEndpointContextMusicConfig?: {
        pageType?: string;
      };
    };
  };
}

interface RawBadge {
  musicInlineBadgeRenderer?: {
    icon?: { iconType?: string };
  };
}

interface RawMenu {
  menuRenderer?: {
    items?: Array<{
      menuNavigationItemRenderer?: {
        icon?: { iconType?: string };
        navigationEndpoint?: RawNavEndpoint;
      };
      toggleMenuServiceItemRenderer?: {
        defaultIcon?: { iconType?: string };
        defaultServiceEndpoint?: { feedbackEndpoint?: { feedbackToken?: string } };
        toggledServiceEndpoint?: { feedbackEndpoint?: { feedbackToken?: string } };
      };
    }>;
  };
}

interface RawThumbnailRenderer {
  musicThumbnailRenderer?: {
    thumbnail?: { thumbnails?: Array<{ url?: string; width?: number; height?: number }> };
  };
  croppedSquareThumbnailRenderer?: {
    thumbnail?: { thumbnails?: Array<{ url?: string; width?: number; height?: number }> };
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyJson = Record<string, any>;

function getThumbnailUrl(tr?: RawThumbnailRenderer | null): string | null {
  const thumbs =
    tr?.musicThumbnailRenderer?.thumbnail?.thumbnails ??
    tr?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails;
  if (!thumbs || thumbs.length === 0) return null;
  return thumbs[thumbs.length - 1]?.url ?? null;
}

function splitRunsBySeparator(runs?: RawRun[] | null): RawRun[][] {
  if (!runs) return [];
  const res: RawRun[][] = [];
  let tmp: RawRun[] = [];
  for (const r of runs) {
    if (r.text === ' • ') {
      res.push(tmp);
      tmp = [];
    } else {
      tmp.push(r);
    }
  }
  res.push(tmp);
  return res;
}

function oddElements<T>(arr: T[]): T[] {
  return arr.filter((_, idx) => idx % 2 === 0);
}

function cleanRunsSegments(segments: RawRun[][]): RawRun[][] {
  const first = segments[0]?.[0];
  if (first?.navigationEndpoint != null || (first?.text && /[&,]/.test(first.text))) {
    return segments;
  }
  return segments.slice(1);
}

function getPageType(ep?: RawNavEndpoint | null): string | undefined {
  return ep?.browseEndpoint?.browseEndpointContextSupportedConfigs
    ?.browseEndpointContextMusicConfig?.pageType;
}

function getMusicVideoType(renderer: AnyJson): string | null {
  return (
    renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
      ?.watchEndpointMusicConfig?.musicVideoType ??
    renderer?.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
      ?.watchEndpointMusicConfig?.musicVideoType ??
    renderer?.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
      ?.watchEndpointMusicConfig?.musicVideoType ??
    null
  );
}

function extractLibraryTokens(menu?: RawMenu | null): {
  addToken: string | null;
  removeToken: string | null;
} {
  const items = menu?.menuRenderer?.items;
  if (!items) return { addToken: null, removeToken: null };
  const addIcons = new Set(['LIBRARY_ADD', 'BOOKMARK_BORDER']);
  const savedIcons = new Set(['LIBRARY_SAVED', 'BOOKMARK', 'LIBRARY_REMOVE']);
  let addToken: string | null = null;
  let removeToken: string | null = null;

  for (const item of items) {
    const tr = item.toggleMenuServiceItemRenderer;
    if (!tr) continue;
    const iconType = tr.defaultIcon?.iconType;
    if (!iconType || iconType === 'KEEP' || iconType === 'KEEP_OFF') continue;
    const isLib = addIcons.has(iconType) || savedIcons.has(iconType) || iconType.startsWith('LIBRARY_');
    if (!isLib) continue;
    const defTok = tr.defaultServiceEndpoint?.feedbackEndpoint?.feedbackToken ?? null;
    const togTok = tr.toggledServiceEndpoint?.feedbackEndpoint?.feedbackToken ?? null;
    if (addIcons.has(iconType)) {
      if (!addToken) addToken = defTok;
      if (!removeToken) removeToken = togTok;
    } else if (savedIcons.has(iconType)) {
      if (!removeToken) removeToken = defTok;
      if (!addToken) addToken = togTok;
    }
  }
  return { addToken, removeToken };
}

function isExplicitBadges(badges?: RawBadge[] | null): boolean {
  return (
    badges?.some((b) => b?.musicInlineBadgeRenderer?.icon?.iconType === 'MUSIC_EXPLICIT_BADGE') ??
    false
  );
}

function getContinuationToken(obj: AnyJson | undefined): string | null {
  if (!obj) return null;
  if (Array.isArray(obj)) {
    for (const c of obj) {
      const tok = c?.nextContinuationData?.continuation ?? c?.nextRadioContinuationData?.continuation;
      if (tok) return tok;
    }
    return null;
  }
  return (
    obj?.continuations?.[0]?.nextContinuationData?.continuation ??
    obj?.continuations?.[0]?.nextRadioContinuationData?.continuation ??
    null
  );
}

function parseListItemRenderer(renderer: AnyJson): YTItem | null {
  if (!renderer) return null;
  const navEp: RawNavEndpoint | undefined = renderer.navigationEndpoint;
  const pageType = getPageType(navEp);
  const isPlaylist = pageType === 'MUSIC_PAGE_TYPE_PLAYLIST';
  const isAlbum = pageType === 'MUSIC_PAGE_TYPE_ALBUM' || pageType === 'MUSIC_PAGE_TYPE_AUDIOBOOK';
  const isArtist =
    pageType === 'MUSIC_PAGE_TYPE_ARTIST' || pageType === 'MUSIC_PAGE_TYPE_LIBRARY_ARTIST';
  const isSong = !navEp || Boolean(navEp.watchEndpoint || navEp.watchPlaylistEndpoint);

  const flexCols: AnyJson[] = renderer.flexColumns ?? [];
  const col0Runs: RawRun[] = flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
  const col1Runs: RawRun[] = flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
  const col2Runs: RawRun[] = flexCols[2]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
  const secondaryLine = splitRunsBySeparator(col1Runs);
  const thirdLine = splitRunsBySeparator(col2Runs);
  const thumbnail = getThumbnailUrl(renderer.thumbnail);
  const titleText = col0Runs[0]?.text ? cleanApiText(col0Runs[0].text) : null;

  if (isSong) {
    const videoId =
      renderer.playlistItemData?.videoId ??
      navEp?.watchEndpoint?.videoId ??
      renderer.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
        ?.playNavigationEndpoint?.watchEndpoint?.videoId ??
      col0Runs[0]?.navigationEndpoint?.watchEndpoint?.videoId;
    if (!videoId || !titleText || !thumbnail) return null;

    const cleanedSegments = cleanRunsSegments([...secondaryLine, ...thirdLine]);
    const artistRuns = oddElements(cleanedSegments[0] ?? secondaryLine[0] ?? []);
    const artists: ArtistRef[] = artistRuns
      .filter((r) => Boolean(r.text))
      .map((r) => ({
        name: cleanApiText(r.text ?? ''),
        id: r.navigationEndpoint?.browseEndpoint?.browseId ?? null,
      }));

    const albumRun = cleanedSegments[1]?.[0] ?? secondaryLine[1]?.[0];
    const albumBrowseId = albumRun?.navigationEndpoint?.browseEndpoint?.browseId;
    const album =
      albumRun?.text && albumBrowseId
        ? { name: cleanApiText(albumRun.text), id: albumBrowseId }
        : null;

    const duration =
      parseDurationSeconds(
        renderer.fixedColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text,
      ) ?? parseDurationSeconds(secondaryLine[secondaryLine.length - 1]?.[0]?.text);

    const tokens = extractLibraryTokens(renderer.menu);

    return {
      type: 'song',
      id: videoId,
      title: titleText,
      artists,
      album,
      duration,
      thumbnail,
      explicit: isExplicitBadges(renderer.badges),
      musicVideoType: getMusicVideoType(renderer),
      setVideoId: renderer.playlistItemData?.playlistSetVideoId ?? null,
      libraryAddToken: tokens.addToken,
      libraryRemoveToken: tokens.removeToken,
    };
  }

  if (isArtist) {
    const browseId = navEp?.browseEndpoint?.browseId;
    if (!browseId || !titleText) return null;
    const menuItems: AnyJson[] = renderer.menu?.menuRenderer?.items ?? [];
    const shuffleEndpoint =
      menuItems.find((i) => i?.menuNavigationItemRenderer?.icon?.iconType === 'MUSIC_SHUFFLE')
        ?.menuNavigationItemRenderer?.navigationEndpoint?.watchPlaylistEndpoint ?? null;
    const radioEndpoint =
      menuItems.find((i) => i?.menuNavigationItemRenderer?.icon?.iconType === 'MIX')
        ?.menuNavigationItemRenderer?.navigationEndpoint?.watchPlaylistEndpoint ?? null;
    return {
      type: 'artist',
      id: browseId,
      title: titleText,
      thumbnail,
      shuffleEndpoint,
      radioEndpoint,
    };
  }

  if (isAlbum) {
    const browseId = navEp?.browseEndpoint?.browseId;
    const playEp =
      renderer.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
        ?.playNavigationEndpoint;
    const playlistId =
      playEp?.watchPlaylistEndpoint?.playlistId ?? playEp?.watchEndpoint?.playlistId ?? '';
    if (!browseId || !titleText || !thumbnail) return null;
    const artists: ArtistRef[] = oddElements(secondaryLine[1] ?? [])
      .filter((r) => Boolean(r.text))
      .map((r) => ({
        name: cleanApiText(r.text ?? ''),
        id: r.navigationEndpoint?.browseEndpoint?.browseId ?? null,
      }));
    const yearStr = secondaryLine[2]?.[0]?.text;
    const year = yearStr ? Number.parseInt(yearStr, 10) : null;
    return {
      type: 'album',
      browseId,
      playlistId,
      title: titleText,
      artists,
      year: year && !Number.isNaN(year) ? year : null,
      thumbnail,
      explicit: isExplicitBadges(renderer.badges),
    };
  }

  if (isPlaylist) {
    const rawId = navEp?.browseEndpoint?.browseId;
    if (!rawId || !titleText) return null;
    const authorRun = secondaryLine[0]?.[0] ?? secondaryLine[1]?.[0];
    const menuItems: AnyJson[] = renderer.menu?.menuRenderer?.items ?? [];
    return {
      type: 'playlist',
      id: rawId.replace(/^VL/, ''),
      title: titleText,
      author: authorRun?.text
        ? {
            name: cleanApiText(authorRun.text),
            id: authorRun.navigationEndpoint?.browseEndpoint?.browseId ?? null,
          }
        : null,
      songCountText: col1Runs[col1Runs.length - 1]?.text ?? null,
      thumbnail,
      playEndpoint:
        renderer.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
          ?.playNavigationEndpoint?.watchPlaylistEndpoint ?? null,
      shuffleEndpoint:
        menuItems.find((i) => i?.menuNavigationItemRenderer?.icon?.iconType === 'MUSIC_SHUFFLE')
          ?.menuNavigationItemRenderer?.navigationEndpoint?.watchPlaylistEndpoint ?? null,
      radioEndpoint:
        menuItems.find((i) => i?.menuNavigationItemRenderer?.icon?.iconType === 'MIX')
          ?.menuNavigationItemRenderer?.navigationEndpoint?.watchPlaylistEndpoint ?? null,
    };
  }

  return null;
}

function parseTwoRowRenderer(renderer: AnyJson): YTItem | null {
  if (!renderer) return null;
  const navEp: RawNavEndpoint | undefined = renderer.navigationEndpoint;
  const pageType = getPageType(navEp);
  const titleText = renderer.title?.runs?.[0]?.text
    ? cleanApiText(renderer.title.runs[0].text)
    : null;
  const thumbnail = getThumbnailUrl(renderer.thumbnailRenderer);
  if (!titleText) return null;

  if (navEp?.watchEndpoint?.videoId) {
    const subtitleRuns = oddElements((renderer.subtitle?.runs ?? []) as RawRun[]);
    const artists: ArtistRef[] = subtitleRuns
      .filter((r) => {
        const bid = r.navigationEndpoint?.browseEndpoint?.browseId;
        return bid && !bid.startsWith('MPREb_');
      })
      .map((r) => ({
        name: cleanApiText(r.text ?? ''),
        id: r.navigationEndpoint?.browseEndpoint?.browseId ?? null,
      }));
    if (artists.length === 0 && subtitleRuns[0]?.text) {
      artists.push({ name: cleanApiText(subtitleRuns[0].text), id: null });
    }
    const albumRun = subtitleRuns.find((r) =>
      r.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('MPREb_'),
    );
    return {
      type: 'song',
      id: navEp.watchEndpoint.videoId,
      title: titleText,
      artists,
      album:
        albumRun?.text && albumRun.navigationEndpoint?.browseEndpoint?.browseId
          ? {
              name: cleanApiText(albumRun.text),
              id: albumRun.navigationEndpoint.browseEndpoint.browseId,
            }
          : null,
      duration: null,
      thumbnail: thumbnail ?? '',
      explicit: isExplicitBadges(renderer.subtitleBadges),
      musicVideoType: getMusicVideoType(renderer),
    };
  }

  if (pageType === 'MUSIC_PAGE_TYPE_ALBUM' || pageType === 'MUSIC_PAGE_TYPE_AUDIOBOOK') {
    const browseId = navEp?.browseEndpoint?.browseId;
    const playEp =
      renderer.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
        ?.playNavigationEndpoint;
    const playlistId =
      playEp?.watchPlaylistEndpoint?.playlistId ?? playEp?.watchEndpoint?.playlistId ?? '';
    if (!browseId || !thumbnail) return null;
    const artists = oddElements((renderer.subtitle?.runs ?? []) as RawRun[])
      .slice(1)
      .filter((r) => Boolean(r.text))
      .map((r) => ({
        name: cleanApiText(r.text ?? ''),
        id: r.navigationEndpoint?.browseEndpoint?.browseId ?? null,
      }));
    const lastSub = renderer.subtitle?.runs?.[renderer.subtitle?.runs?.length - 1]?.text;
    const year = lastSub ? Number.parseInt(lastSub, 10) : null;
    return {
      type: 'album',
      browseId,
      playlistId,
      title: titleText,
      artists,
      year: year && !Number.isNaN(year) ? year : null,
      thumbnail,
      explicit: isExplicitBadges(renderer.subtitleBadges),
    };
  }

  if (pageType === 'MUSIC_PAGE_TYPE_PLAYLIST') {
    const rawId = navEp?.browseEndpoint?.browseId;
    if (!rawId || !thumbnail) return null;
    const authorText = renderer.subtitle?.runs?.[0]?.text;
    const menuItems: AnyJson[] = renderer.menu?.menuRenderer?.items ?? [];
    return {
      type: 'playlist',
      id: rawId.replace(/^VL/, ''),
      title: titleText,
      author: authorText ? { name: cleanApiText(authorText), id: null } : null,
      songCountText: null,
      thumbnail,
      playEndpoint:
        renderer.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
          ?.playNavigationEndpoint?.watchPlaylistEndpoint ?? null,
      shuffleEndpoint:
        menuItems.find((i) => i?.menuNavigationItemRenderer?.icon?.iconType === 'MUSIC_SHUFFLE')
          ?.menuNavigationItemRenderer?.navigationEndpoint?.watchPlaylistEndpoint ?? null,
      radioEndpoint:
        menuItems.find((i) => i?.menuNavigationItemRenderer?.icon?.iconType === 'MIX')
          ?.menuNavigationItemRenderer?.navigationEndpoint?.watchPlaylistEndpoint ?? null,
    };
  }

  if (pageType === 'MUSIC_PAGE_TYPE_ARTIST') {
    const browseId = navEp?.browseEndpoint?.browseId;
    if (!browseId) return null;
    const menuItems: AnyJson[] = renderer.menu?.menuRenderer?.items ?? [];
    return {
      type: 'artist',
      id: browseId,
      title: titleText,
      thumbnail,
      shuffleEndpoint:
        menuItems.find((i) => i?.menuNavigationItemRenderer?.icon?.iconType === 'MUSIC_SHUFFLE')
          ?.menuNavigationItemRenderer?.navigationEndpoint?.watchPlaylistEndpoint ?? null,
      radioEndpoint:
        menuItems.find((i) => i?.menuNavigationItemRenderer?.icon?.iconType === 'MIX')
          ?.menuNavigationItemRenderer?.navigationEndpoint?.watchPlaylistEndpoint ?? null,
    };
  }

  return null;
}

function parsePlaylistPanelVideo(renderer: AnyJson): { song: SongItem; selected: boolean } | null {
  if (!renderer?.videoId) return null;
  const title = renderer.title?.runs?.[0]?.text ? cleanApiText(renderer.title.runs[0].text) : null;
  const thumbs: Array<{ url?: string }> = renderer.thumbnail?.thumbnails ?? [];
  const thumbnail = thumbs[thumbs.length - 1]?.url ?? '';
  if (!title) return null;

  const segments = splitRunsBySeparator(renderer.longBylineText?.runs);
  const artists: ArtistRef[] = oddElements(segments[0] ?? [])
    .filter((r) => Boolean(r.text))
    .map((r) => ({
      name: cleanApiText(r.text ?? ''),
      id: r.navigationEndpoint?.browseEndpoint?.browseId ?? null,
    }));
  const albumRun = segments[1]?.[0];
  const albumId = albumRun?.navigationEndpoint?.browseEndpoint?.browseId;
  const album =
    albumRun?.text && albumId ? { name: cleanApiText(albumRun.text), id: albumId } : null;
  const duration = parseDurationSeconds(renderer.lengthText?.runs?.[0]?.text);
  const tokens = extractLibraryTokens(renderer.menu);

  return {
    selected: Boolean(renderer.selected),
    song: {
      type: 'song',
      id: renderer.videoId,
      title,
      artists,
      album,
      duration,
      thumbnail,
      explicit: isExplicitBadges(renderer.badges),
      musicVideoType:
        renderer.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
          ?.watchEndpointMusicConfig?.musicVideoType ?? null,
      libraryAddToken: tokens.addToken,
      libraryRemoveToken: tokens.removeToken,
    },
  };
}

function parseAlbumSong(renderer: AnyJson, album?: AlbumItem | null): SongItem | null {
  const parsed = parseListItemRenderer(renderer);
  if (parsed && parsed.type === 'song') {
    if (!parsed.artists.length && album?.artists?.length) {
      parsed.artists = album.artists;
    }
    if (!parsed.album && album) {
      parsed.album = { name: album.title, id: album.browseId };
    }
    if (!parsed.thumbnail && album?.thumbnail) {
      parsed.thumbnail = album.thumbnail;
    }
    return parsed;
  }
  return null;
}

const VISITOR_DATA_REGEX = /^Cg[ts]/;
const VISITOR_TTL_MS = 6 * 60 * 60 * 1000;

export class InnerTubeClient {
  locale: YouTubeLocale = { gl: 'US', hl: 'en' };
  visitorData: string | null = null;
  private visitorFetchedAt = 0;
  dataSyncId: string | null = null;
  cookie: string | null = null;

  private parseCookieMap(cookieStr: string | null): Record<string, string> {
    if (!cookieStr) return {};
    const out: Record<string, string> = {};
    for (const part of cookieStr.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
      }
    }
    return out;
  }

  async ensureVisitorData(): Promise<string | null> {
    const now = Date.now();
    if (this.visitorData && now - this.visitorFetchedAt < VISITOR_TTL_MS) {
      return this.visitorData;
    }
    try {
      const res = await fetch('https://music.youtube.com/sw.js_data', {
        headers: {
          'User-Agent': YouTubeClients.WEB_REMIX.userAgent,
          Accept: '*/*',
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return this.visitorData;
      const text = await res.text();
      const parsed = JSON.parse(text.slice(5)) as unknown[];
      const row = (parsed[0] as unknown[])?.[2] as unknown[];
      const candidate = row?.find(
        (v) => typeof v === 'string' && VISITOR_DATA_REGEX.test(v),
      ) as string | undefined;
      if (candidate) {
        this.visitorData = candidate;
        this.visitorFetchedAt = now;
      }
    } catch {
      // Keep existing visitorData if any
    }
    return this.visitorData;
  }

  buildClientHeaders(
    client: YouTubeClientConfig,
    setLogin: boolean,
    overrideCookie?: string | null,
  ): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Accept-Language': `${this.locale.hl},${this.locale.gl};q=0.9,en;q=0.8`,
      'User-Agent': client.userAgent,
      'X-Goog-Api-Format-Version': '1',
      'X-YouTube-Client-Name': client.clientId,
      'X-YouTube-Client-Version': client.clientVersion,
      'X-Origin': ORIGIN_YOUTUBE_MUSIC,
      Referer: REFERER_YOUTUBE_MUSIC,
    };

    if (this.visitorData) {
      headers['X-Goog-Visitor-Id'] = this.visitorData;
    }

    const activeCookie = overrideCookie ?? this.cookie;
    if (setLogin && client.loginSupported && activeCookie) {
      headers.cookie = activeCookie.includes('SOCS=')
        ? activeCookie
        : `${activeCookie}; ${YOUTUBE_CONSENT_COOKIE}`;
      const cookieMap = this.parseCookieMap(activeCookie);
      const sapisid = cookieMap.SAPISID;
      if (sapisid) {
        const currentTime = Math.floor(Date.now() / 1000);
        const hash = crypto
          .createHash('sha1')
          .update(`${currentTime} ${sapisid} ${ORIGIN_YOUTUBE_MUSIC}`)
          .digest('hex');
        headers.Authorization = `SAPISIDHASH ${currentTime}_${hash}`;
      }
    } else {
      headers.cookie = YOUTUBE_CONSENT_COOKIE;
    }

    return headers;
  }

  async post(
    endpoint: string,
    client: YouTubeClientConfig,
    body: AnyJson,
    options: {
      setLogin?: boolean;
      params?: Record<string, string | undefined>;
      cookie?: string | null;
    } = {},
  ): Promise<AnyJson> {
    await this.ensureVisitorData();
    const url = new URL(endpoint, API_URL_YOUTUBE_MUSIC);
    url.searchParams.set('prettyPrint', 'false');
    if (options.params) {
      for (const [k, v] of Object.entries(options.params)) {
        if (v !== undefined) url.searchParams.set(k, v);
      }
    }

    const setLogin = options.setLogin ?? false;
    const headers = this.buildClientHeaders(client, setLogin, options.cookie);

    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url.toString(), {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) {
          const text = await res.text();
          throw new Error(`InnerTube ${endpoint} HTTP ${res.status}: ${text.slice(0, 200)}`);
        }
        return (await res.json()) as AnyJson;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        }
      }
    }
    throw lastErr;
  }

  async search(
    query: string,
    filter?: SearchFilterValue,
    setLogin: boolean | null = null,
  ): Promise<SearchResult> {
    const effectiveLogin = (setLogin ?? false) && Boolean(this.cookie);
    const body = {
      context: buildClientContext(
        YouTubeClients.WEB_REMIX,
        this.locale,
        this.visitorData,
        effectiveLogin ? this.dataSyncId : null,
      ),
      query,
      ...(filter ? { params: decodeURIComponent(filter) } : {}),
    };

    try {
      const data = await this.post('search', YouTubeClients.WEB_REMIX, body, {
        setLogin: effectiveLogin,
      });
      const sections: AnyJson[] =
        data.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content
          ?.sectionListRenderer?.contents ?? [];
      const shelf = sections.find((s) => s?.musicShelfRenderer)?.musicShelfRenderer;
      const items: YTItem[] = (shelf?.contents ?? [])
        .map((c: AnyJson) => parseListItemRenderer(c?.musicResponsiveListItemRenderer))
        .filter((i: YTItem | null): i is YTItem => i !== null);

      if (items.length > 0) {
        return {
          items,
          continuation: getContinuationToken(shelf),
        };
      }
      console.warn(
        `[YouTubeSearch Tier 1 WEB_REMIX] returned 0 items for query="${query}", running fallbacks`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[YouTubeSearch Tier 1 WEB_REMIX] failed for query="${query}": ${msg}`,
      );
    }

    // Tier 2: Alternate YouTube InnerTube clients (WEB, MWEB, TVHTML5_SIMPLY_EMBEDDED_PLAYER) with explicit consent cookies
    const altItems = await searchWithAlternateClients(query, this.locale, this.visitorData);
    if (altItems.length > 0) {
      return { items: altItems, continuation: null };
    }

    // Tier 3: yt-search scraper fallback
    const ytsItems = await searchWithYtSearch(query);
    if (ytsItems.length > 0) {
      return { items: ytsItems, continuation: null };
    }

    // Tier 4: Public Piped / Invidious search APIs
    const proxyItems = await searchWithPipedAndInvidious(query);
    if (proxyItems.length === 0) {
      console.warn(
        `[YouTubeSearch] All search tiers exhausted with 0 items for query="${query}"`,
      );
    }
    return { items: proxyItems, continuation: null };
  }

  async searchSummary(query: string): Promise<SearchSummaryPage> {
    const effectiveLogin = Boolean(this.cookie);
    try {
      const data = await this.post(
        'search',
        YouTubeClients.WEB_REMIX,
        {
          context: buildClientContext(
            YouTubeClients.WEB_REMIX,
            this.locale,
            this.visitorData,
            effectiveLogin ? this.dataSyncId : null,
          ),
          query,
        },
        { setLogin: effectiveLogin },
      );

      const contents: AnyJson[] =
        data.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content
          ?.sectionListRenderer?.contents ?? [];

      const summaries: SearchSummary[] = [];
      const rankedMap = new Map<string, YTItem>();
      const addRanked = (item: YTItem) => {
        const key = item.type === 'album' ? item.browseId : item.id;
        if (!rankedMap.has(key)) rankedMap.set(key, item);
      };

      for (const section of contents) {
        if (section?.musicCardShelfRenderer) {
          const card = section.musicCardShelfRenderer;
          const cardTitle =
            card.header?.musicCardShelfHeaderBasicRenderer?.title?.runs?.[0]?.text ?? 'Top result';
          const items: YTItem[] = [];
          const topWatchId = card.onTap?.watchEndpoint?.videoId;
          if (topWatchId) {
            const topTitle = card.title?.runs?.[0]?.text ? cleanApiText(card.title.runs[0].text) : '';
            const subSegs = splitRunsBySeparator(card.subtitle?.runs);
            const artists: ArtistRef[] = oddElements(subSegs[1] ?? [])
              .filter((r) => Boolean(r.text))
              .map((r) => ({
                name: cleanApiText(r.text ?? ''),
                id: r.navigationEndpoint?.browseEndpoint?.browseId ?? null,
              }));
            const thumb = getThumbnailUrl(card.thumbnail) ?? '';
            if (topTitle && thumb) {
              items.push({
                type: 'song',
                id: topWatchId,
                title: topTitle,
                artists,
                album: null,
                duration: parseDurationSeconds(subSegs[subSegs.length - 1]?.[0]?.text),
                thumbnail: thumb,
                explicit: isExplicitBadges(card.subtitleBadges),
                musicVideoType:
                  card.onTap?.watchEndpoint?.watchEndpointMusicSupportedConfigs
                    ?.watchEndpointMusicConfig?.musicVideoType ?? null,
              });
            }
          }
          for (const c of card.contents ?? []) {
            const parsed = parseListItemRenderer(c?.musicResponsiveListItemRenderer);
            if (parsed) items.push(parsed);
          }
          if (items.length > 0) {
            summaries.push({ title: cardTitle, items });
            items.forEach(addRanked);
          }
        } else if (section?.musicShelfRenderer) {
          const shelf = section.musicShelfRenderer;
          const title = shelf.title?.runs?.[0]?.text ?? 'Other results';
          const items: YTItem[] = (shelf.contents ?? [])
            .map((c: AnyJson) => parseListItemRenderer(c?.musicResponsiveListItemRenderer))
            .filter((i: YTItem | null): i is YTItem => i !== null);
          if (items.length > 0) {
            summaries.push({ title, items });
            items.forEach(addRanked);
          }
        }
      }

      if (rankedMap.size > 0) {
        return { summaries, ranked: Array.from(rankedMap.values()) };
      }
      console.warn(
        `[YouTubeSearchSummary WEB_REMIX] returned 0 items for query="${query}", falling back to search()`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[YouTubeSearchSummary WEB_REMIX] failed for query="${query}": ${msg}`);
    }

    const fallback = await this.search(query, SearchFilter.SONG);
    return {
      summaries:
        fallback.items.length > 0 ? [{ title: 'Top Results', items: fallback.items }] : [],
      ranked: fallback.items,
    };
  }

  async searchContinuation(continuation: string): Promise<SearchResult> {
    const data = await this.post(
      'search',
      YouTubeClients.WEB_REMIX,
      {
        context: buildClientContext(YouTubeClients.WEB_REMIX, this.locale, this.visitorData, null),
      },
      { params: { continuation, ctoken: continuation } },
    );
    const shelf = data.continuationContents?.musicShelfContinuation;
    const items: YTItem[] = (shelf?.contents ?? [])
      .map((c: AnyJson) => parseListItemRenderer(c?.musicResponsiveListItemRenderer))
      .filter((i: YTItem | null): i is YTItem => i !== null);

    return {
      items,
      continuation: items.length > 0 ? getContinuationToken(shelf) : null,
    };
  }

  async getDefaultSections(): Promise<HomeSection[]> {
    return getResilientDefaultHomeSections(async (q) => {
      const res = await this.search(q, SearchFilter.SONG);
      return res.items;
    });
  }

  async home(
    continuation?: string,
    browseId = 'FEmusic_home',
    params?: string,
  ): Promise<HomePage> {
    try {
      const body = {
        context: buildClientContext(YouTubeClients.WEB_REMIX, this.locale, this.visitorData, null),
        ...(continuation ? { continuation } : { browseId, ...(params ? { params } : {}) }),
      };
      const data = await this.post('browse', YouTubeClients.WEB_REMIX, body);

      const sectionList = continuation
        ? data.continuationContents?.sectionListContinuation
        : data.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content
            ?.sectionListRenderer;

      const sections: HomeSection[] = [];
      for (const content of sectionList?.contents ?? []) {
        const shelf = content?.musicCarouselShelfRenderer;
        if (!shelf) continue;
        const title = shelf.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs?.[0]?.text;
        if (!title) continue;
        const items: YTItem[] = [];
        for (const c of shelf.contents ?? []) {
          const item =
            (c?.musicTwoRowItemRenderer && parseTwoRowRenderer(c.musicTwoRowItemRenderer)) ||
            (c?.musicResponsiveListItemRenderer &&
              parseListItemRenderer(c.musicResponsiveListItemRenderer));
          if (item) items.push(item);
        }
        if (items.length === 0) continue;

        const moreEp =
          shelf.header?.musicCarouselShelfBasicHeaderRenderer?.moreContentButton?.buttonRenderer
            ?.navigationEndpoint?.browseEndpoint;
        sections.push({
          title,
          label:
            shelf.header?.musicCarouselShelfBasicHeaderRenderer?.strapline?.runs?.[0]?.text ?? null,
          thumbnail:
            getThumbnailUrl(shelf.header?.musicCarouselShelfBasicHeaderRenderer?.thumbnail) ??
            getThumbnailUrl(shelf.contents?.[0]?.musicTwoRowItemRenderer?.thumbnailRenderer) ??
            null,
          endpoint: moreEp?.browseId
            ? { browseId: moreEp.browseId, params: moreEp.params ?? null }
            : null,
          items,
        });
      }

      const chips: HomeChip[] | null = continuation
        ? null
        : (sectionList?.header?.chipCloudRenderer?.chips ?? [])
            .map((c: AnyJson): HomeChip | null => {
              const chip = c?.chipCloudChipRenderer;
              const title = chip?.text?.runs?.[0]?.text;
              if (!title) return null;
              return {
                title,
                endpoint: chip?.navigationEndpoint?.browseEndpoint?.browseId
                  ? {
                      browseId: chip.navigationEndpoint.browseEndpoint.browseId,
                      params: chip.navigationEndpoint.browseEndpoint.params ?? null,
                    }
                  : null,
                deselectEndpoint: chip?.onDeselectedCommand?.browseEndpoint?.browseId
                  ? {
                      browseId: chip.onDeselectedCommand.browseEndpoint.browseId,
                      params: chip.onDeselectedCommand.browseEndpoint.params ?? null,
                    }
                  : null,
              };
            })
            .filter((c: HomeChip | null): c is HomeChip => c !== null);

      if (sections.length > 0 || continuation) {
        return {
          chips,
          sections,
          continuation: getContinuationToken(sectionList),
        };
      }
      console.warn(
        `[YouTubeHome WEB_REMIX] returned 0 sections for browseId="${browseId}", building resilient default shelves`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[YouTubeHome WEB_REMIX] failed for browseId="${browseId}": ${msg}`);
    }

    if (continuation) {
      return { chips: null, sections: [], continuation: null };
    }

    const fallbackSections = await this.getDefaultSections();
    return {
      chips: null,
      sections: fallbackSections,
      continuation: null,
    };
  }

  async album(browseId: string, withSongs = true): Promise<AlbumPage> {
    const data = await this.post(
      'browse',
      YouTubeClients.WEB_REMIX,
      {
        context: buildClientContext(
          YouTubeClients.WEB_REMIX,
          this.locale,
          this.visitorData,
          this.dataSyncId,
        ),
        browseId,
      },
      { setLogin: Boolean(this.cookie) },
    );

    const twoCol = data.contents?.twoColumnBrowseResultsRenderer;
    const header =
      twoCol?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]
        ?.musicResponsiveHeaderRenderer;
    const playlistId: string =
      data.microformat?.microformatDataRenderer?.urlCanonical?.split('=')?.pop() ?? '';
    const title = header?.title?.runs?.[0]?.text ? cleanApiText(header.title.runs[0].text) : '';
    const artists: ArtistRef[] = oddElements((header?.straplineTextOne?.runs ?? []) as RawRun[])
      .filter((r) => Boolean(r.text))
      .map((r) => ({
        name: cleanApiText(r.text ?? ''),
        id: r.navigationEndpoint?.browseEndpoint?.browseId ?? null,
      }));
    const yearStr = header?.subtitle?.runs?.[header?.subtitle?.runs?.length - 1]?.text;
    const year = yearStr ? Number.parseInt(yearStr, 10) : null;
    const thumbnail = getThumbnailUrl(header?.thumbnail) ?? '';

    const albumItem: AlbumItem = {
      type: 'album',
      browseId,
      playlistId,
      title,
      artists,
      year: year && !Number.isNaN(year) ? year : null,
      thumbnail,
      explicit: false,
    };

    const songs = withSongs && playlistId ? await this.albumSongs(playlistId, albumItem) : [];

    const descriptionRuns: RawRun[] =
      twoCol?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.find(
        (c: AnyJson) => c?.musicDescriptionShelfRenderer,
      )?.musicDescriptionShelfRenderer?.description?.runs ??
      header?.description?.runs ??
      [];
    const description =
      descriptionRuns.length > 0
        ? descriptionRuns.map((r) => cleanApiText(r.text ?? '')).join('')
        : null;

    return {
      album: albumItem,
      songs,
      otherVersions: [],
      releasesForYou: [],
      description,
    };
  }

  async albumSongs(playlistId: string, album?: AlbumItem | null): Promise<SongItem[]> {
    let data = await this.post('browse', YouTubeClients.WEB_REMIX, {
      context: buildClientContext(YouTubeClients.WEB_REMIX, this.locale, this.visitorData, null),
      browseId: `VL${playlistId}`,
    });

    const shelf =
      data.contents?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer
        ?.contents?.[0]?.musicPlaylistShelfRenderer;
    const songs: SongItem[] = (shelf?.contents ?? [])
      .map((c: AnyJson) => parseAlbumSong(c?.musicResponsiveListItemRenderer, album))
      .filter((s: SongItem | null): s is SongItem => s !== null);

    let continuation = getContinuationToken(shelf?.contents) ?? getContinuationToken(shelf);
    const seen = new Set<string>();
    let count = 0;

    while (continuation && count < 50 && !seen.has(continuation)) {
      seen.add(continuation);
      count++;
      data = await this.post('browse', YouTubeClients.WEB_REMIX, {
        context: buildClientContext(YouTubeClients.WEB_REMIX, this.locale, this.visitorData, null),
        continuation,
      });
      const appended: AnyJson[] =
        data.onResponseReceivedActions?.[0]?.appendContinuationItemsAction?.continuationItems ??
        data.continuationContents?.musicPlaylistShelfContinuation?.contents ??
        [];
      for (const c of appended) {
        const s = parseAlbumSong(c?.musicResponsiveListItemRenderer, album);
        if (s) songs.push(s);
      }
      continuation = getContinuationToken(data.continuationContents?.musicPlaylistShelfContinuation);
    }

    return songs;
  }

  async artist(browseId: string): Promise<ArtistPage> {
    const data = await this.post('browse', YouTubeClients.WEB_REMIX, {
      context: buildClientContext(YouTubeClients.WEB_REMIX, this.locale, this.visitorData, null),
      browseId,
    });

    const h =
      data.header?.musicImmersiveHeaderRenderer ??
      data.header?.musicVisualHeaderRenderer ??
      data.header?.musicHeaderRenderer;
    const title = h?.title?.runs?.[0]?.text ? cleanApiText(h.title.runs[0].text) : '';
    const thumbnail =
      getThumbnailUrl(h?.thumbnail) ?? getThumbnailUrl(h?.foregroundThumbnail) ?? null;

    const rawContents: AnyJson[] =
      data.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content
        ?.sectionListRenderer?.contents ?? [];

    const sections: ArtistSection[] = [];
    for (const c of rawContents) {
      if (c?.musicShelfRenderer) {
        const ms = c.musicShelfRenderer;
        const items = (ms.contents ?? [])
          .map((item: AnyJson) => parseListItemRenderer(item?.musicResponsiveListItemRenderer))
          .filter((x: YTItem | null): x is YTItem => x !== null);
        if (items.length > 0) {
          const moreEp = ms.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint;
          sections.push({
            title: ms.title?.runs?.[0]?.text ? cleanApiText(ms.title.runs[0].text) : '',
            items,
            moreEndpoint: moreEp?.browseId
              ? { browseId: moreEp.browseId, params: moreEp.params ?? null }
              : null,
          });
        }
      } else if (c?.musicCarouselShelfRenderer) {
        const cs = c.musicCarouselShelfRenderer;
        const secTitle = cs.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs?.[0]?.text;
        if (!secTitle) continue;
        const items: YTItem[] = [];
        for (const item of cs.contents ?? []) {
          const parsed =
            (item?.musicTwoRowItemRenderer && parseTwoRowRenderer(item.musicTwoRowItemRenderer)) ||
            (item?.musicResponsiveListItemRenderer &&
              parseListItemRenderer(item.musicResponsiveListItemRenderer));
          if (parsed) items.push(parsed);
        }
        if (items.length > 0) {
          const moreEp =
            cs.header?.musicCarouselShelfBasicHeaderRenderer?.moreContentButton?.buttonRenderer
              ?.navigationEndpoint?.browseEndpoint;
          sections.push({
            title: cleanApiText(secTitle),
            items,
            moreEndpoint: moreEp?.browseId
              ? { browseId: moreEp.browseId, params: moreEp.params ?? null }
              : null,
          });
        }
      }
    }

    const descriptionRuns: RawRun[] =
      rawContents.find((c) => c?.musicDescriptionShelfRenderer)?.musicDescriptionShelfRenderer
        ?.description?.runs ??
      h?.description?.runs ??
      [];
    const description =
      descriptionRuns.length > 0
        ? descriptionRuns.map((r) => cleanApiText(r.text ?? '')).join('')
        : null;

    const artistItem: ArtistItem = {
      type: 'artist',
      id: browseId,
      title,
      thumbnail,
      channelId: h?.subscriptionButton?.subscribeButtonRenderer?.channelId ?? null,
      shuffleEndpoint: h?.playButton?.buttonRenderer?.navigationEndpoint?.watchEndpoint ?? null,
      radioEndpoint: h?.startRadioButton?.buttonRenderer?.navigationEndpoint?.watchEndpoint ?? null,
    };

    return {
      artist: artistItem,
      sections,
      description,
      subscriberCountText:
        h?.subscriptionButton2?.subscribeButtonRenderer?.subscriberCountWithSubscribeText
          ?.runs?.[0]?.text ??
        h?.subscriptionButton?.subscribeButtonRenderer?.shortSubscriberCountText?.runs?.[0]?.text ??
        null,
      monthlyListenerCount: h?.monthlyListenerCount?.runs?.[0]?.text ?? null,
    };
  }

  async playlist(playlistId: string): Promise<PlaylistPage> {
    const browseId = playlistId.startsWith('VL') ? playlistId : `VL${playlistId}`;
    const data = await this.post(
      'browse',
      YouTubeClients.WEB_REMIX,
      {
        context: buildClientContext(
          YouTubeClients.WEB_REMIX,
          this.locale,
          this.visitorData,
          this.dataSyncId,
        ),
        browseId,
      },
      { setLogin: Boolean(this.cookie) },
    );

    const twoCol = data.contents?.twoColumnBrowseResultsRenderer;
    const base =
      twoCol?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0];
    const header =
      base?.musicResponsiveHeaderRenderer ??
      base?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicResponsiveHeaderRenderer;
    const shelfContent = twoCol?.secondaryContents?.sectionListRenderer?.contents?.[0];
    const shelf = shelfContent?.musicPlaylistShelfRenderer ?? shelfContent?.musicShelfRenderer;

    const songs: SongItem[] = (shelf?.contents ?? [])
      .map((c: AnyJson) => parseListItemRenderer(c?.musicResponsiveListItemRenderer))
      .filter((x: YTItem | null): x is SongItem => x !== null && x.type === 'song');

    const playlistItem: PlaylistItem = {
      type: 'playlist',
      id: playlistId.replace(/^VL/, ''),
      title: header?.title?.runs?.[0]?.text ? cleanApiText(header.title.runs[0].text) : '',
      author: header?.straplineTextOne?.runs?.[0]?.text
        ? {
            name: cleanApiText(header.straplineTextOne.runs[0].text),
            id:
              header.straplineTextOne.runs[0].navigationEndpoint?.browseEndpoint?.browseId ?? null,
          }
        : null,
      songCountText: header?.secondSubtitle?.runs?.[0]?.text ?? null,
      thumbnail: getThumbnailUrl(header?.thumbnail),
      isEditable: Boolean(base?.musicEditablePlaylistDetailHeaderRenderer),
    };

    return {
      playlist: playlistItem,
      songs,
      songsContinuation: getContinuationToken(shelf?.contents) ?? getContinuationToken(shelf),
      continuation: getContinuationToken(twoCol?.secondaryContents?.sectionListRenderer),
    };
  }

  async next(endpoint: WatchEndpoint, continuation?: string): Promise<NextResult> {
    try {
      const data = await this.post(
        'next',
        YouTubeClients.WEB_REMIX,
        {
          context: buildClientContext(
            YouTubeClients.WEB_REMIX,
            this.locale,
            this.visitorData,
            this.dataSyncId,
          ),
          videoId: endpoint.videoId ?? undefined,
          playlistId: endpoint.playlistId ?? undefined,
          playlistSetVideoId: endpoint.playlistSetVideoId ?? undefined,
          index: endpoint.index ?? undefined,
          params: endpoint.params ?? undefined,
          ...(continuation ? { continuation } : {}),
        },
        { setLogin: Boolean(this.cookie) },
      );

      const watchNext =
        data.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer
          ?.watchNextTabbedResultsRenderer;
      const panelRenderer =
        data.continuationContents?.playlistPanelContinuation ??
        watchNext?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content
          ?.playlistPanelRenderer;

      const contents: AnyJson[] = panelRenderer?.contents ?? [];
      const parsedEntries = contents
        .map((c) => parsePlaylistPanelVideo(c?.playlistPanelVideoRenderer))
        .filter((x): x is { song: SongItem; selected: boolean } => x !== null);

      const songs = parsedEntries.map((e) => e.song);
      const selectedIdx = parsedEntries.findIndex((e) => e.selected);
      const currentIndex = selectedIdx >= 0 ? selectedIdx : null;

      const title: string | null =
        watchNext?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.header
          ?.musicQueueHeaderRenderer?.subtitle?.runs?.[0]?.text ?? null;

      const lyricsEp = watchNext?.tabs?.[1]?.tabRenderer?.endpoint?.browseEndpoint;
      const relatedEp = watchNext?.tabs?.[2]?.tabRenderer?.endpoint?.browseEndpoint;

      const automixEp =
        contents[contents.length - 1]?.automixPreviewVideoRenderer?.content
          ?.automixPlaylistVideoRenderer?.navigationEndpoint?.watchPlaylistEndpoint;
      if (automixEp) {
        const automixResult = await this.next(automixEp);
        return {
          ...automixResult,
          title: title ?? automixResult.title,
          items: [...songs, ...automixResult.items],
          lyricsEndpoint: lyricsEp?.browseId ? { browseId: lyricsEp.browseId } : automixResult.lyricsEndpoint,
          relatedEndpoint: relatedEp?.browseId
            ? { browseId: relatedEp.browseId }
            : automixResult.relatedEndpoint,
          currentIndex,
          endpoint: automixEp,
        };
      }

      if (songs.length > 0) {
        return {
          title,
          items: songs,
          currentIndex,
          lyricsEndpoint: lyricsEp?.browseId ? { browseId: lyricsEp.browseId } : null,
          relatedEndpoint: relatedEp?.browseId ? { browseId: relatedEp.browseId } : null,
          continuation: getContinuationToken(panelRenderer),
          endpoint,
        };
      }
      console.warn(
        `[YouTubeNext WEB_REMIX] returned 0 songs for videoId="${endpoint.videoId ?? ''}", falling back to search mix`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[YouTubeNext WEB_REMIX] failed for videoId="${endpoint.videoId ?? ''}": ${msg}`);
    }

    // Cloud-resilient fallback for Radio / Up Next when /next blocks
    let seedQuery = 'Trending Bollywood Chill Hits';
    if (endpoint.videoId) {
      try {
        const video = (await yts({ videoId: endpoint.videoId })) as {
          title?: string;
          author?: { name?: string };
        };
        if (video?.title) {
          seedQuery = `${video.title} ${video.author?.name ?? ''} mix`.trim();
        }
      } catch {
        // Use generic seed query
      }
    }
    const fallbackSearch = await this.search(seedQuery, SearchFilter.SONG);
    const items = fallbackSearch.items
      .filter((i): i is SongItem => i.type === 'song' && i.id !== endpoint.videoId)
      .slice(0, 15);
    return {
      title: 'Up Next Mix',
      items,
      currentIndex: null,
      lyricsEndpoint: null,
      relatedEndpoint: null,
      continuation: null,
      endpoint,
    };
  }

  async related(endpoint: BrowseEndpoint): Promise<RelatedPage> {
    const data = await this.post('browse', YouTubeClients.WEB_REMIX, {
      context: buildClientContext(YouTubeClients.WEB_REMIX, this.locale, this.visitorData, null),
      browseId: endpoint.browseId,
      ...(endpoint.params ? { params: endpoint.params } : {}),
    });

    const songs: SongItem[] = [];
    const albums: AlbumItem[] = [];
    const artists: ArtistItem[] = [];
    const playlists: PlaylistItem[] = [];

    const addItem = (item: YTItem | null, renderer?: AnyJson) => {
      if (!item) return;
      if (item.type === 'song') {
        const mvt =
          renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
            ?.playNavigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
            ?.watchEndpointMusicConfig?.musicVideoType;
        if (!mvt || mvt === 'MUSIC_VIDEO_TYPE_ATV') songs.push(item);
      } else if (item.type === 'album') {
        albums.push(item);
      } else if (item.type === 'artist') {
        artists.push(item);
      } else if (item.type === 'playlist') {
        playlists.push(item);
      }
    };

    for (const sc of data.contents?.sectionListRenderer?.contents ?? []) {
      for (const c of sc?.musicCarouselShelfRenderer?.contents ?? []) {
        const item =
          (c?.musicResponsiveListItemRenderer &&
            parseListItemRenderer(c.musicResponsiveListItemRenderer)) ||
          (c?.musicTwoRowItemRenderer && parseTwoRowRenderer(c.musicTwoRowItemRenderer)) ||
          null;
        addItem(item, c?.musicResponsiveListItemRenderer);
      }
      for (const c of sc?.musicShelfRenderer?.contents ?? []) {
        addItem(
          parseListItemRenderer(c?.musicResponsiveListItemRenderer),
          c?.musicResponsiveListItemRenderer,
        );
      }
      for (const c of sc?.itemSectionRenderer?.contents ?? []) {
        addItem(
          parseListItemRenderer(c?.musicResponsiveListItemRenderer),
          c?.musicResponsiveListItemRenderer,
        );
      }
    }

    return { songs, albums, artists, playlists };
  }

  private extractTimedLyricsLrc(node: unknown): string | null {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = this.extractTimedLyricsLrc(item);
        if (found) return found;
      }
      return null;
    }

    const obj = node as AnyJson;
    if (Array.isArray(obj.timedLyricsData)) {
      const lines: string[] = [];
      for (const entry of obj.timedLyricsData as Array<{
        lyricLine?: string;
        cueRange?: { startTimeMilliseconds?: string | number };
      }>) {
        const text = typeof entry.lyricLine === 'string' ? entry.lyricLine.trim() : '';
        const msRaw = Number(entry.cueRange?.startTimeMilliseconds ?? NaN);
        if (!Number.isFinite(msRaw) || msRaw < 0) continue;
        const totalSec = Math.floor(msRaw / 1000);
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        const cs = Math.floor((msRaw % 1000) / 10);
        const tag = `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
        lines.push(`${tag} ${text}`);
      }
      if (lines.length > 0) return lines.join('\n');
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        const found = this.extractTimedLyricsLrc(val);
        if (found) return found;
      }
    }
    return null;
  }

  async lyrics(endpoint: BrowseEndpoint): Promise<{ syncedLrc: string | null; plainText: string | null }> {
    const data = await this.post('browse', YouTubeClients.WEB_REMIX, {
      context: buildClientContext(YouTubeClients.WEB_REMIX, this.locale, this.visitorData, null),
      browseId: endpoint.browseId,
      ...(endpoint.params ? { params: endpoint.params } : {}),
    });

    const syncedLrc = this.extractTimedLyricsLrc(data);

    const contents: AnyJson[] = data.contents?.sectionListRenderer?.contents ?? [];
    const descRuns: RawRun[] =
      contents.find((c) => c?.musicDescriptionShelfRenderer)?.musicDescriptionShelfRenderer
        ?.description?.runs ?? [];
    const plainText =
      descRuns.length > 0
        ? descRuns
            .map((r) => cleanApiText(r.text ?? ''))
            .join('')
            .trim()
        : null;

    return {
      syncedLrc: syncedLrc || null,
      plainText: plainText || null,
    };
  }

  async lyricsByVideoId(
    videoId: string,
  ): Promise<{ syncedLrc: string | null; plainText: string | null } | null> {
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
    try {
      const data = await this.post('next', YouTubeClients.WEB_REMIX, {
        context: buildClientContext(
          YouTubeClients.WEB_REMIX,
          this.locale,
          this.visitorData,
          this.dataSyncId,
        ),
        videoId,
      });

      const tabs: AnyJson[] =
        data.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer
          ?.watchNextTabbedResultsRenderer?.tabs ?? [];
      const lyricsBrowseId = tabs[1]?.tabRenderer?.endpoint?.browseEndpoint?.browseId as
        | string
        | undefined;
      if (!lyricsBrowseId) return null;

      return await this.lyrics({ browseId: lyricsBrowseId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[InnerTube Lyrics] failed for videoId="${videoId}": ${msg}`);
      return null;
    }
  }

  async player(
    videoId: string,
    client: YouTubeClientConfig,
    options: {
      playlistId?: string;
      signatureTimestamp?: number | null;
      poToken?: string | null;
      cookie?: string | null;
    } = {},
  ): Promise<AnyJson> {
    const effectiveLogin = client.loginSupported && Boolean(options.cookie ?? this.cookie);
    const context = buildClientContext(
      client,
      this.locale,
      this.visitorData,
      effectiveLogin ? this.dataSyncId : null,
    );
    const body: AnyJson = {
      context: client.isEmbedded
        ? {
            ...context,
            thirdParty: { embedUrl: `https://www.youtube.com/watch?v=${videoId}` },
          }
        : context,
      videoId,
      ...(options.playlistId ? { playlistId: options.playlistId } : {}),
      ...(client.useSignatureTimestamp && options.signatureTimestamp
        ? {
            playbackContext: {
              contentPlaybackContext: {
                signatureTimestamp: options.signatureTimestamp,
              },
            },
          }
        : {}),
      ...(client.useWebPoTokens && options.poToken
        ? {
            serviceIntegrityDimensions: {
              poToken: options.poToken,
            },
          }
        : {}),
    };

    return this.post('player', client, body, {
      setLogin: effectiveLogin,
      cookie: options.cookie,
    });
  }
}

export const youtube = new InnerTubeClient();
