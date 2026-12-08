import { trackKeyOf } from '../generate/SongPlayStatsRepository.js';
import type { SongItem } from '../youtube/types.js';

export type MusicFlowSource =
  | 'NOW_PLAYING'
  | 'HISTORY'
  | 'LIKED'
  | 'QUICK_PICKS'
  | 'CATALOG'
  | 'OFFLINE';

export interface MusicFlowItem {
  song: SongItem;
  source: MusicFlowSource;
  songId: string;
  primaryArtistKey: string | null;
  trackKey: string;
}

export function createMusicFlowItem(song: SongItem, source: MusicFlowSource): MusicFlowItem {
  const firstArtist = song.artists[0];
  const primaryArtistKey = firstArtist
    ? (firstArtist.id ?? (firstArtist.name ? firstArtist.name.toLowerCase() : null))
    : null;
  const artistJoined = song.artists.map((a) => a.name).join(', ');

  return {
    song,
    source,
    songId: song.id,
    primaryArtistKey,
    trackKey: trackKeyOf(song.title, artistJoined),
  };
}

export interface MusicFlowCandidateFilter {
  seenSongIds: Set<string>;
  seenTrackKeys: Set<string>;
  excludedTrackKeys: Set<string>;
  hiddenSongIds: Set<string>;
  recentSongIds: Set<string>;
}

export interface MusicFlowSignals {
  filter: MusicFlowCandidateFilter;
  likedArtists: Set<string>;
  lessLikeArtists: Set<string>;
  hideExplicit: boolean;
  hideVideos: boolean;
}
