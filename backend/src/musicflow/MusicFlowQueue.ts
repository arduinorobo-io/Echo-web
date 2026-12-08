import {
  createMusicFlowItem,
  type MusicFlowItem,
  type MusicFlowSource,
} from './MusicFlowModels.js';
import {
  DEFAULT_MUSIC_FLOW_RANKING_CONFIG,
  filterMusicFlowCandidates,
  rankMusicFlowCandidates,
} from './MusicFlowRanking.js';
import type { SongItem } from '../youtube/types.js';

export const BROWSE_SKIP_THRESHOLD_MS = 10_000;
export const INITIAL_TARGET = 12;
export const PREFETCH_THRESHOLD = 4;
export const MAX_FETCHES_PER_LOAD = 3;
export const MAX_FEED_SIZE = 300;
export const SEEDS_PER_BATCH = 2;
export const SEED_LIMIT = 6;
export const LIKED_POOL = 40;
export const RECENT_EXCLUSION_LIMIT = 30;

export class MusicFlowQueue {
  readonly generation: number;
  readonly items: MusicFlowItem[] = [];
  readonly seenSongIds = new Set<string>();
  readonly seenTrackKeys = new Set<string>();
  readonly hiddenSongIds = new Set<string>();
  readonly lessLikeArtists = new Set<string>();
  hasMore = true;

  constructor(generation = Date.now(), nowPlaying?: SongItem | null) {
    this.generation = generation;
    if (nowPlaying) {
      const first = createMusicFlowItem(nowPlaying, 'NOW_PLAYING');
      this.items.push(first);
      this.markSeen(first);
    }
  }

  markSeen(item: MusicFlowItem): void {
    this.seenSongIds.add(item.songId);
    this.seenTrackKeys.add(item.trackKey);
  }

  appendRanked(
    raw: MusicFlowItem[],
    signals: {
      excludedTrackKeys: Set<string>;
      hiddenSongIds: Set<string>;
      recentSongIds: Set<string>;
      likedArtists: Set<string>;
      lessLikeArtists: Set<string>;
    },
  ): MusicFlowItem[] {
    const room = MAX_FEED_SIZE - this.items.length;
    if (room <= 0) {
      this.hasMore = false;
      return [];
    }

    const mergedHidden = new Set([...signals.hiddenSongIds, ...this.hiddenSongIds]);
    const mergedLessLike = new Set([...signals.lessLikeArtists, ...this.lessLikeArtists]);

    const filtered = filterMusicFlowCandidates(raw, {
      seenSongIds: this.seenSongIds,
      seenTrackKeys: this.seenTrackKeys,
      excludedTrackKeys: signals.excludedTrackKeys,
      hiddenSongIds: mergedHidden,
      recentSongIds: signals.recentSongIds,
    });

    const tailArtists = this.items
      .slice(-DEFAULT_MUSIC_FLOW_RANKING_CONFIG.artistSpacing)
      .map((item) => item.primaryArtistKey);

    const ranked = rankMusicFlowCandidates(filtered, {
      feedTailArtists: tailArtists,
      likedArtists: signals.likedArtists,
      lessLikeArtists: mergedLessLike,
      config: DEFAULT_MUSIC_FLOW_RANKING_CONFIG,
    }).slice(0, room);

    for (const item of ranked) {
      this.markSeen(item);
      this.items.push(item);
    }
    if (this.items.length >= MAX_FEED_SIZE) {
      this.hasMore = false;
    }

    return ranked;
  }

  hide(songId: string): void {
    this.hiddenSongIds.add(songId);
  }

  lessLikeArtist(artistKey: string): void {
    if (artistKey) this.lessLikeArtists.add(artistKey);
  }

  applyExternalSeeds(songs: Array<{ song: SongItem; source: MusicFlowSource }>): MusicFlowItem[] {
    return songs.map((s) => createMusicFlowItem(s.song, s.source));
  }
}
