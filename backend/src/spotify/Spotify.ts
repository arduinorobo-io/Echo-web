import { SpotifyException } from './SpotifyAuth.js';
import { SpotifyHashProvider } from './SpotifyHashProvider.js';

export interface SpotifyImage {
  url: string;
  height?: number | null;
  width?: number | null;
}

export interface SpotifySimpleArtist {
  id: string;
  name: string;
  uri?: string | null;
}

export interface SpotifySimpleAlbum {
  id: string;
  name: string;
  images: SpotifyImage[];
  releaseDate?: string | null;
  albumType?: string | null;
  artists?: SpotifySimpleArtist[];
  uri?: string | null;
}

export interface SpotifyTrack {
  id: string;
  name: string;
  artists: SpotifySimpleArtist[];
  album?: SpotifySimpleAlbum | null;
  durationMs: number;
  explicit?: boolean;
  uri?: string | null;
}

export interface SpotifyArtist {
  id: string;
  name: string;
  images: SpotifyImage[];
  uri?: string | null;
}

export interface SpotifyAlbum {
  id: string;
  name: string;
  albumType?: string | null;
  artists: SpotifySimpleArtist[];
  images: SpotifyImage[];
  releaseDate?: string | null;
  totalTracks?: number;
  tracks?: SpotifyPaging<SpotifyTrack>;
  uri?: string | null;
}

export interface SpotifyPlaylistOwner {
  id: string;
  displayName?: string | null;
  uri?: string | null;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description?: string | null;
  images: SpotifyImage[];
  owner?: SpotifyPlaylistOwner | null;
  tracks?: { total?: number | null } | null;
  collaborative?: boolean;
  uri?: string | null;
}

export interface SpotifyPlaylistTrack {
  track: SpotifyTrack;
  uid?: string | null;
}

export interface SpotifyUser {
  id: string;
  displayName?: string | null;
  email?: string | null;
  images: SpotifyImage[];
}

export interface SpotifyPaging<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface SpotifyHomeFeedSection {
  sectionUri: string;
  title: string | null;
  typename: string;
  totalCount: number;
  items: Array<
    | {
        kind: 'playlist';
        uri: string;
        id: string;
        name: string;
        description: string | null;
        format: string | null;
        totalCount: number;
        imageUrl: string | null;
        extractedColorHex: string | null;
        ownerName: string | null;
        madeForUsername: string | null;
      }
    | {
        kind: 'album';
        uri: string;
        id: string;
        name: string;
        albumType: string | null;
        artists: SpotifySimpleArtist[];
        imageUrl: string | null;
      }
    | {
        kind: 'artist';
        uri: string;
        id: string;
        name: string;
        imageUrl: string | null;
      }
  >;
}

export interface SpotifyHomeFeed {
  greeting: string | null;
  sections: SpotifyHomeFeedSection[];
}

const GQL_URL = 'https://api-partner.spotify.com/pathfinder/v2/query';
const REST_BASE = 'https://api.spotify.com/v1/';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyJson = Record<string, any>;

function randomUserAgent(): string {
  const osOptions = [
    'Windows NT 10.0; Win64; x64',
    'Macintosh; Intel Mac OS X 10_15_7',
    'X11; Linux x86_64',
  ];
  const chromeMajor = 140 - Math.floor(Math.random() * 5);
  const chromePatch = Math.floor(Math.random() * 500);
  const os = osOptions[Math.floor(Math.random() * osOptions.length)];
  return `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.${chromePatch}.0 Safari/537.36`;
}

function defaultHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'User-Agent': randomUserAgent(),
    'app-platform': 'WebPlayer',
    Origin: 'https://open.spotify.com',
    Referer: 'https://open.spotify.com/',
    Accept: 'application/json',
  };
}

async function executeGqlWithRetries(
  operationName: string,
  token: string,
  body: AnyJson,
): Promise<{ json: AnyJson | null; isPersistedQueryNotFound: boolean }> {
  const maxRetries = 3;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const res = await fetch(GQL_URL, {
      method: 'POST',
      headers: {
        ...defaultHeaders(token),
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });

    if (res.status === 401) {
      throw new SpotifyException(401, 'Token expired or invalid');
    }
    if (res.status === 429) {
      const retryAfter = Number.parseInt(res.headers.get('retry-after') ?? '', 10) || 2 * (attempt + 1);
      if (attempt < maxRetries - 1) {
        await new Promise((r) => setTimeout(r, retryAfter * 1000));
        continue;
      }
      throw new SpotifyException(429, 'Rate limited', retryAfter);
    }
    if (res.status === 412) {
      return { json: null, isPersistedQueryNotFound: true };
    }
    if (!res.ok) {
      const text = await res.text();
      throw new SpotifyException(res.status, `GraphQL error ${res.status}: ${text}`);
    }

    const responseJson = (await res.json()) as AnyJson;
    if (Array.isArray(responseJson.errors) && responseJson.errors.length > 0) {
      const msg: string = responseJson.errors[0]?.message ?? 'Unknown GraphQL error';
      if (msg.toLowerCase().includes('persistedquerynotfound')) {
        return { json: null, isPersistedQueryNotFound: true };
      }
      throw new SpotifyException(400, `GraphQL: ${msg}`);
    }
    return { json: responseJson, isPersistedQueryNotFound: false };
  }
  throw new SpotifyException(429, `Rate limited after ${maxRetries} retries`);
}

async function graphqlPost(
  token: string,
  operationName: string,
  variables: AnyJson = {},
): Promise<AnyJson> {
  if (!token) throw new SpotifyException(401, 'Not authenticated');

  const primaryHash = SpotifyHashProvider.getHash(operationName);
  const previousHash = SpotifyHashProvider.getPreviousHash(operationName);
  const candidates = previousHash && previousHash !== primaryHash ? [primaryHash, previousHash] : [primaryHash];

  for (let i = 0; i < candidates.length; i++) {
    const sha256Hash = candidates[i];
    const body = {
      variables,
      operationName,
      extensions: {
        persistedQuery: {
          version: 1,
          sha256Hash,
        },
      },
    };
    const result = await executeGqlWithRetries(operationName, token, body);
    if (result.isPersistedQueryNotFound) {
      if (i < candidates.length - 1) continue;
      throw new SpotifyException(
        412,
        `PersistedQueryNotFound for ${operationName} — hash may have rotated`,
      );
    }
    return result.json!;
  }

  throw new SpotifyException(412, `No valid hash found for ${operationName}`);
}

async function authenticatedGet<T>(
  token: string,
  endpoint: string,
  params: Record<string, string | number | undefined> = {},
  failFastOn429 = false,
): Promise<T> {
  if (!token) throw new SpotifyException(401, 'Not authenticated');

  const url = new URL(endpoint, REST_BASE);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) url.searchParams.set(k, String(v));
  }

  const maxRetries = failFastOn429 ? 1 : 3;
  const maxRetryDelaySec = 3;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: defaultHeaders(token),
      signal: AbortSignal.timeout(20_000),
    });

    if (res.status === 401) {
      throw new SpotifyException(401, 'Token expired or invalid');
    }
    if (res.status === 429) {
      const retryAfter = Number.parseInt(res.headers.get('retry-after') ?? '', 10) || 2 * (attempt + 1);
      if (failFastOn429 || retryAfter > maxRetryDelaySec) {
        throw new SpotifyException(429, 'Rate limited', retryAfter);
      }
      if (attempt < maxRetries - 1) {
        await new Promise((r) => setTimeout(r, retryAfter * 1000));
        continue;
      }
      throw new SpotifyException(429, 'Rate limited', retryAfter);
    }
    if (!res.ok) {
      const text = await res.text();
      throw new SpotifyException(res.status, `Spotify API error ${res.status}: ${text}`);
    }
    return (await res.json()) as T;
  }

  throw new SpotifyException(429, `Rate limited after ${maxRetries} retries`);
}

function parseImages(sources?: AnyJson[] | null): SpotifyImage[] {
  if (!Array.isArray(sources)) return [];
  return sources
    .filter((s) => typeof s?.url === 'string')
    .map((s) => ({
      url: s.url as string,
      height: typeof s.height === 'number' ? s.height : null,
      width: typeof s.width === 'number' ? s.width : null,
    }));
}

function parsePlaylistImages(imagesObj?: AnyJson | null): SpotifyImage[] {
  if (!Array.isArray(imagesObj?.items)) return [];
  const out: SpotifyImage[] = [];
  for (const group of imagesObj.items) {
    out.push(...parseImages(group?.sources));
  }
  return out;
}

function parseSimpleArtist(obj: AnyJson): SpotifySimpleArtist | null {
  const uri: string | undefined = obj?.uri;
  if (!uri) return null;
  return {
    id: uri.split(':').pop() ?? '',
    name: obj?.profile?.name ?? '',
    uri,
  };
}

function parseDurationMs(trackData: AnyJson): number {
  const candidates = [
    trackData?.trackDuration?.totalMilliseconds,
    trackData?.duration?.totalMilliseconds,
    trackData?.track?.trackDuration?.totalMilliseconds,
    trackData?.track?.duration?.totalMilliseconds,
    trackData?.durationMs,
    trackData?.duration_ms,
    trackData?.track?.duration_ms,
    trackData?.track?.durationMs,
  ];
  for (const c of candidates) {
    if (typeof c === 'number' && c > 0) return c;
  }
  const secCandidates = [trackData?.duration, trackData?.track?.duration];
  for (const s of secCandidates) {
    if (typeof s === 'number' && s > 0) return s * 1000;
  }
  return 0;
}

function parseGqlTrack(
  trackData: AnyJson,
  albumOverride?: SpotifySimpleAlbum | null,
  uriOverride?: string | null,
): SpotifyTrack {
  const uri: string = uriOverride ?? trackData?.uri ?? trackData?._uri ?? '';
  const id = uri.split(':').pop() ?? '';
  const artists: SpotifySimpleArtist[] = (trackData?.artists?.items ?? [])
    .map(parseSimpleArtist)
    .filter((a: SpotifySimpleArtist | null): a is SpotifySimpleArtist => a !== null);

  const album: SpotifySimpleAlbum =
    albumOverride ??
    (() => {
      const ad = trackData?.albumOfTrack;
      const aUri: string = ad?.uri ?? '';
      return {
        id: aUri.split(':').pop() ?? '',
        name: ad?.name ?? '',
        images: parseImages(ad?.coverArt?.sources),
        uri: aUri || null,
      };
    })();

  const contentRatingLabel = trackData?.contentRating?.label;
  const explicit =
    contentRatingLabel === 'EXPLICIT' || Boolean(trackData?.explicit);

  return {
    id,
    name: trackData?.name ?? '',
    artists,
    album,
    durationMs: parseDurationMs(trackData),
    explicit,
    uri: uri || null,
  };
}

function parsePlaylistTrackCount(data: AnyJson): number | null {
  return (
    data?.content?.totalCount ??
    data?.contents?.totalCount ??
    data?.tracks?.totalCount ??
    data?.tracksV2?.totalCount ??
    data?.totalCount ??
    data?.trackCount ??
    data?.numTracks ??
    null
  );
}

function parsePlaylistWrapper(wrapper: AnyJson): SpotifyPlaylist | null {
  const data = wrapper?.data;
  if (!data || data.__typename !== 'Playlist') return null;
  const uri: string | undefined = wrapper._uri;
  if (!uri) return null;
  const ownerData = data.ownerV2?.data;
  const ownerId = ownerData?.uri?.split(':').pop() ?? ownerData?.id ?? '';
  return {
    id: uri.split(':').pop() ?? '',
    name: data.name ?? '',
    description: data.description ?? null,
    images: parsePlaylistImages(data.images),
    owner: {
      id: ownerId,
      displayName: ownerData?.name ?? null,
      uri: ownerData?.uri ?? null,
    },
    tracks: { total: parsePlaylistTrackCount(data) },
    uri,
  };
}

export const Spotify = {
  async me(token: string): Promise<SpotifyUser> {
    try {
      const response = await graphqlPost(token, 'profileAttributes');
      const profile = response?.data?.me?.profile;
      if (!profile) throw new SpotifyException(500, 'Invalid profileAttributes response');
      const uri: string = profile.uri ?? '';
      return {
        id: uri.split(':').pop() ?? '',
        displayName: profile.name ?? null,
        email: null,
        images: parseImages(profile.avatar?.sources),
      };
    } catch (err) {
      if (err instanceof SpotifyException && err.statusCode === 401) throw err;
      const restUser = await authenticatedGet<{
        id: string;
        display_name?: string;
        email?: string;
        images?: SpotifyImage[];
      }>(token, 'me');
      return {
        id: restUser.id,
        displayName: restUser.display_name ?? null,
        email: restUser.email ?? null,
        images: restUser.images ?? [],
      };
    }
  },

  async myPlaylists(token: string, limit = 50, offset = 0): Promise<SpotifyPaging<SpotifyPlaylist>> {
    const response = await graphqlPost(token, 'libraryV3', {
      filters: ['Playlists'],
      order: null,
      textFilter: '',
      features: ['LIKED_SONGS', 'YOUR_EPISODES_V2', 'PRERELEASES', 'EVENTS'],
      limit,
      offset,
      flatten: true,
      expandedFolders: [],
      folderUri: null,
      includeFoldersWhenFlattening: false,
    });

    const lib = response?.data?.me?.libraryV3;
    if (!lib) throw new SpotifyException(500, 'Invalid libraryV3 response');
    const items: SpotifyPlaylist[] = (lib.items ?? [])
      .map((el: AnyJson) => {
        const wrapper = el?.item;
        if (wrapper?.__typename !== 'PlaylistResponseWrapper') return null;
        return parsePlaylistWrapper(wrapper);
      })
      .filter((p: SpotifyPlaylist | null): p is SpotifyPlaylist => p !== null);

    return {
      items,
      total: lib.totalCount ?? 0,
      limit: lib.pagingInfo?.limit ?? limit,
      offset: lib.pagingInfo?.offset ?? offset,
    };
  },

  async playlist(token: string, playlistId: string): Promise<SpotifyPlaylist> {
    const response = await graphqlPost(token, 'fetchPlaylist', {
      uri: `spotify:playlist:${playlistId}`,
      offset: 0,
      limit: 25,
      enableWatchFeedEntrypoint: true,
    });
    const pl = response?.data?.playlistV2;
    if (!pl) throw new SpotifyException(500, 'Invalid fetchPlaylist response');
    const ownerData = pl.ownerV2?.data;
    const ownerUri: string = ownerData?.uri ?? '';
    return {
      id: playlistId,
      name: pl.name ?? '',
      description: pl.description ?? null,
      images: parseImages(pl.images?.items?.[0]?.sources),
      owner: {
        id: ownerUri.split(':').pop() ?? '',
        displayName: ownerData?.name ?? null,
        uri: ownerUri || null,
      },
      tracks: { total: parsePlaylistTrackCount(pl) },
      collaborative: (pl.members?.items?.length ?? 0) > 1,
    };
  },

  async playlistTracks(
    token: string,
    playlistId: string,
    limit = 100,
    offset = 0,
  ): Promise<SpotifyPaging<SpotifyPlaylistTrack>> {
    const response = await graphqlPost(token, 'fetchPlaylist', {
      uri: `spotify:playlist:${playlistId}`,
      offset,
      limit,
      enableWatchFeedEntrypoint: false,
    });
    const content = response?.data?.playlistV2?.content;
    if (!content) throw new SpotifyException(500, 'No content in fetchPlaylist response');

    const items: SpotifyPlaylistTrack[] = (content.items ?? [])
      .map((elem: AnyJson): SpotifyPlaylistTrack | null => {
        const itemWrapper = elem?.itemV2;
        const itemData = itemWrapper?.data;
        if (!itemData) return null;
        const wrapperUri = itemWrapper._uri ?? itemWrapper.uri;
        return {
          track: parseGqlTrack(itemData, null, wrapperUri),
          uid: elem.uid ?? itemWrapper.uid ?? null,
        };
      })
      .filter((t: SpotifyPlaylistTrack | null): t is SpotifyPlaylistTrack => t !== null);

    return {
      items,
      total: content.totalCount ?? 0,
      limit,
      offset,
    };
  },

  async likedSongs(
    token: string,
    limit = 50,
    offset = 0,
  ): Promise<SpotifyPaging<{ track: SpotifyTrack }>> {
    const response = await graphqlPost(token, 'fetchLibraryTracks', { offset, limit });
    const tracksData = response?.data?.me?.library?.tracks;
    if (!tracksData) throw new SpotifyException(500, 'Invalid fetchLibraryTracks response');

    const items = (tracksData.items ?? [])
      .map((elem: AnyJson) => {
        const tw = elem?.track;
        const td = tw?.data;
        if (!td) return null;
        return { track: parseGqlTrack(td, null, tw._uri ?? tw.uri) };
      })
      .filter((x: { track: SpotifyTrack } | null): x is { track: SpotifyTrack } => x !== null);

    return {
      items,
      total: tracksData.totalCount ?? 0,
      limit,
      offset,
    };
  },

  async search(
    token: string,
    query: string,
    limit = 20,
    offset = 0,
  ): Promise<{
    tracks: SpotifyPaging<SpotifyTrack>;
    albums: SpotifyPaging<SpotifyAlbum> | null;
    artists: SpotifyPaging<SpotifyArtist> | null;
    playlists: SpotifyPaging<SpotifyPlaylist> | null;
  }> {
    const response = await graphqlPost(token, 'searchDesktop', {
      searchTerm: query,
      offset,
      limit,
      numberOfTopResults: 5,
      includeAudiobooks: false,
      includeArtistHasConcertsField: false,
      includePreReleases: false,
      includeLocalConcertsField: false,
      includeAuthors: false,
    });

    const sd = response?.data?.searchV2;
    if (!sd) throw new SpotifyException(500, 'Invalid searchDesktop response');

    const trackItems: SpotifyTrack[] = (sd.tracksV2?.items ?? [])
      .map((el: AnyJson) => {
        const iw = el?.item;
        if (iw?.__typename !== 'TrackResponseWrapper') return null;
        const data = iw?.data;
        if (data?.__typename !== 'Track') return null;
        return parseGqlTrack(data, null, iw._uri ?? iw.uri);
      })
      .filter((t: SpotifyTrack | null): t is SpotifyTrack => t !== null);

    const albumItems: SpotifyAlbum[] = (sd.albumsV2?.items ?? [])
      .map((w: AnyJson): SpotifyAlbum | null => {
        if (w?.__typename !== 'AlbumResponseWrapper' || w?.data?.__typename !== 'Album') return null;
        const d = w.data;
        const uri: string = d.uri ?? '';
        return {
          id: uri.split(':').pop() ?? '',
          name: d.name ?? '',
          albumType: d.type?.toLowerCase() ?? null,
          artists: (d.artists?.items ?? [])
            .map(parseSimpleArtist)
            .filter((a: SpotifySimpleArtist | null): a is SpotifySimpleArtist => a !== null),
          images: parseImages(d.coverArt?.sources),
          releaseDate: d.date?.year ? String(d.date.year) : null,
          uri: uri || null,
        };
      })
      .filter((a: SpotifyAlbum | null): a is SpotifyAlbum => a !== null);

    const artistItems: SpotifyArtist[] = (sd.artists?.items ?? [])
      .map((w: AnyJson): SpotifyArtist | null => {
        if (w?.__typename !== 'ArtistResponseWrapper' || w?.data?.__typename !== 'Artist')
          return null;
        const d = w.data;
        const uri: string = d.uri ?? '';
        return {
          id: uri.split(':').pop() ?? '',
          name: d.profile?.name ?? '',
          images: parseImages(d.visuals?.avatarImage?.sources),
          uri: uri || null,
        };
      })
      .filter((a: SpotifyArtist | null): a is SpotifyArtist => a !== null);

    const playlistItems: SpotifyPlaylist[] = (sd.playlists?.items ?? [])
      .map((w: AnyJson): SpotifyPlaylist | null => {
        if (w?.__typename !== 'PlaylistResponseWrapper' || w?.data?.__typename !== 'Playlist')
          return null;
        const d = w.data;
        const uri: string = d.uri ?? '';
        const ownerData = d.ownerV2?.data;
        const ownerUri: string = ownerData?.uri ?? '';
        return {
          id: uri.split(':').pop() ?? '',
          name: d.name ?? '',
          description: d.description ?? null,
          images: parsePlaylistImages(d.images),
          owner: {
            id: ownerUri.split(':').pop() ?? '',
            displayName: ownerData?.name ?? null,
            uri: ownerUri || null,
          },
          uri: uri || null,
        };
      })
      .filter((p: SpotifyPlaylist | null): p is SpotifyPlaylist => p !== null);

    return {
      tracks: {
        items: trackItems,
        total: sd.tracksV2?.totalCount ?? 0,
        limit,
        offset,
      },
      albums: albumItems.length
        ? { items: albumItems, total: sd.albumsV2?.totalCount ?? 0, limit, offset }
        : null,
      artists: artistItems.length
        ? { items: artistItems, total: sd.artists?.totalCount ?? 0, limit, offset }
        : null,
      playlists: playlistItems.length
        ? { items: playlistItems, total: sd.playlists?.totalCount ?? 0, limit, offset }
        : null,
    };
  },

  async home(
    token: string,
    sectionItemsLimit = 10,
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  ): Promise<SpotifyHomeFeed> {
    const response = await graphqlPost(token, 'home', {
      homeEndUserIntegration: 'INTEGRATION_WEB_PLAYER',
      timeZone,
      sp_t: '',
      facet: '',
      sectionItemsLimit,
      includeEpisodeContentRatingsV2: false,
    });
    const homeData = response?.data?.home;
    if (!homeData) throw new SpotifyException(500, 'Invalid home response');

    const greeting: string | null = homeData.greeting?.transformedLabel ?? null;
    const rawSections: AnyJson[] = homeData.sectionContainer?.sections?.items ?? [];

    const sections: SpotifyHomeFeedSection[] = [];
    for (const sec of rawSections) {
      const sd = sec?.data;
      const typename: string | undefined = sd?.__typename;
      if (!typename) continue;
      const titleObj = sd.title;
      const title: string | null =
        titleObj?.transformedLabel ?? titleObj?.translatedBaseText ?? titleObj?.text ?? null;
      const itemElements: AnyJson[] = sec.sectionItems?.items ?? [];
      const items: SpotifyHomeFeedSection['items'] = [];

      for (const el of itemElements) {
        const content = el?.content;
        const wrapper = content?.__typename;
        const d = content?.data;
        if (!wrapper || !d?.uri) continue;
        if (wrapper === 'PlaylistResponseWrapper') {
          const imgItem = d.images?.items?.[0];
          items.push({
            kind: 'playlist',
            uri: d.uri,
            id: (d.uri as string).split(':').pop() ?? '',
            name: d.name ?? '',
            description: d.description ?? null,
            format: d.format ?? null,
            totalCount: d.content?.totalCount ?? 0,
            imageUrl: imgItem?.sources?.[0]?.url ?? null,
            extractedColorHex: imgItem?.extractedColors?.colorDark?.hex ?? null,
            ownerName: d.ownerV2?.data?.name ?? null,
            madeForUsername:
              (d.attributes ?? []).find((a: AnyJson) => a?.key === 'madeFor.username')?.value ??
              null,
          });
        } else if (wrapper === 'AlbumResponseWrapper') {
          items.push({
            kind: 'album',
            uri: d.uri,
            id: (d.uri as string).split(':').pop() ?? '',
            name: d.name ?? '',
            albumType: d.type?.toLowerCase() ?? null,
            artists: (d.artists?.items ?? [])
              .map(parseSimpleArtist)
              .filter((a: SpotifySimpleArtist | null): a is SpotifySimpleArtist => a !== null),
            imageUrl: d.coverArt?.sources?.[0]?.url ?? null,
          });
        } else if (wrapper === 'ArtistResponseWrapper') {
          items.push({
            kind: 'artist',
            uri: d.uri,
            id: (d.uri as string).split(':').pop() ?? '',
            name: d.profile?.name ?? '',
            imageUrl: d.visuals?.avatarImage?.sources?.[0]?.url ?? null,
          });
        }
      }

      if (items.length > 0) {
        sections.push({
          sectionUri: sec.uri ?? '',
          title,
          typename,
          totalCount: sec.sectionItems?.totalCount ?? 0,
          items,
        });
      }
    }

    return { greeting, sections };
  },

  async topTracks(token: string, timeRange = 'medium_term', limit = 50, offset = 0) {
    return authenticatedGet<SpotifyPaging<SpotifyTrack>>(
      token,
      'me/top/tracks',
      { time_range: timeRange, limit, offset },
      true,
    );
  },

  async topArtists(token: string, timeRange = 'medium_term', limit = 50, offset = 0) {
    return authenticatedGet<SpotifyPaging<SpotifyArtist>>(
      token,
      'me/top/artists',
      { time_range: timeRange, limit, offset },
      true,
    );
  },

  async recommendations(
    token: string,
    opts: {
      seedTrackIds?: string[];
      seedArtistIds?: string[];
      seedGenres?: string[];
      limit?: number;
    },
  ) {
    return authenticatedGet<{ tracks: SpotifyTrack[] }>(token, 'recommendations', {
      seed_tracks: opts.seedTrackIds?.length ? opts.seedTrackIds.join(',') : undefined,
      seed_artists: opts.seedArtistIds?.length ? opts.seedArtistIds.join(',') : undefined,
      seed_genres: opts.seedGenres?.length ? opts.seedGenres.join(',') : undefined,
      limit: opts.limit ?? 50,
    });
  },
};
