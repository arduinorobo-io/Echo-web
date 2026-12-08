export interface ArtistRef {
  name: string;
  id: string | null;
}

export interface AlbumRef {
  name: string;
  id: string;
}

export interface WatchEndpoint {
  videoId?: string | null;
  playlistId?: string | null;
  playlistSetVideoId?: string | null;
  index?: number | null;
  params?: string | null;
  watchEndpointMusicSupportedConfigs?: {
    watchEndpointMusicConfig?: {
      musicVideoType?: string | null;
    };
  };
}

export interface BrowseEndpoint {
  browseId: string;
  params?: string | null;
}

export interface SongItem {
  type: 'song';
  id: string;
  title: string;
  artists: ArtistRef[];
  album?: AlbumRef | null;
  duration: number | null; // seconds
  thumbnail: string;
  explicit: boolean;
  musicVideoType?: string | null;
  setVideoId?: string | null;
  libraryAddToken?: string | null;
  libraryRemoveToken?: string | null;
  endpoint?: WatchEndpoint | null;
  chartPosition?: number | null;
  chartChange?: string | null;
}

export interface AlbumItem {
  type: 'album';
  browseId: string;
  playlistId: string;
  title: string;
  artists?: ArtistRef[] | null;
  year?: number | null;
  thumbnail: string;
  explicit: boolean;
}

export interface ArtistItem {
  type: 'artist';
  id: string;
  title: string;
  thumbnail: string | null;
  channelId?: string | null;
  playEndpoint?: WatchEndpoint | null;
  shuffleEndpoint?: WatchEndpoint | null;
  radioEndpoint?: WatchEndpoint | null;
}

export interface PlaylistItem {
  type: 'playlist';
  id: string;
  title: string;
  author?: ArtistRef | null;
  songCountText?: string | null;
  thumbnail: string | null;
  playEndpoint?: WatchEndpoint | null;
  shuffleEndpoint?: WatchEndpoint | null;
  radioEndpoint?: WatchEndpoint | null;
  isEditable?: boolean;
  isPodcast?: boolean;
}

export type YTItem = SongItem | AlbumItem | ArtistItem | PlaylistItem;

export interface SearchResult {
  items: YTItem[];
  continuation: string | null;
}

export interface SearchSummary {
  title: string;
  items: YTItem[];
}

export interface SearchSummaryPage {
  summaries: SearchSummary[];
  ranked: YTItem[];
}

export interface HomeChip {
  title: string;
  endpoint: BrowseEndpoint | null;
  deselectEndpoint: BrowseEndpoint | null;
}

export interface HomeSection {
  title: string;
  label: string | null;
  thumbnail: string | null;
  endpoint: BrowseEndpoint | null;
  items: YTItem[];
}

export interface HomePage {
  chips: HomeChip[] | null;
  sections: HomeSection[];
  continuation: string | null;
}

export interface AlbumPage {
  album: AlbumItem;
  songs: SongItem[];
  otherVersions: AlbumItem[];
  releasesForYou: AlbumItem[];
  description: string | null;
}

export interface ArtistSection {
  title: string;
  items: YTItem[];
  moreEndpoint: BrowseEndpoint | null;
}

export interface ArtistPage {
  artist: ArtistItem;
  sections: ArtistSection[];
  description: string | null;
  subscriberCountText: string | null;
  monthlyListenerCount: string | null;
}

export interface PlaylistPage {
  playlist: PlaylistItem;
  songs: SongItem[];
  songsContinuation: string | null;
  continuation: string | null;
  related?: YTItem[] | null;
}

export interface NextResult {
  title: string | null;
  items: SongItem[];
  currentIndex: number | null;
  lyricsEndpoint: BrowseEndpoint | null;
  relatedEndpoint: BrowseEndpoint | null;
  continuation: string | null;
  endpoint: WatchEndpoint;
}

export interface RelatedPage {
  songs: SongItem[];
  albums: AlbumItem[];
  artists: ArtistItem[];
  playlists: PlaylistItem[];
}

export interface ExtractedStream {
  videoId: string;
  url: string;
  itag: number;
  mimeType: string;
  codecs: string;
  bitrate: number;
  kbps: number;
  sampleRate: number | null;
  contentLength: number | null;
  loudnessDb: number | null;
  perceptualLoudnessDb: number | null;
  clientName: string;
  headers: Record<string, string>;
  expiresInSeconds: number;
  expiresAtMs: number;
  title?: string;
  artist?: string;
  thumbnail?: string;
  durationSeconds?: number;
}
