import type {
  MusicFlowCandidateFilter,
  MusicFlowItem,
  MusicFlowSource,
} from './MusicFlowModels.js';

export interface MusicFlowRankingConfig {
  artistSpacing: number;
  likedArtistBoost: number;
  lessLikeThisPenalty: number;
  positionDecay: number;
  sourceWeights: Record<MusicFlowSource, number>;
}

export const DEFAULT_MUSIC_FLOW_RANKING_CONFIG: MusicFlowRankingConfig = {
  artistSpacing: 2,
  likedArtistBoost: 1.0,
  lessLikeThisPenalty: 2.5,
  positionDecay: 0.02,
  sourceWeights: {
    NOW_PLAYING: 0.0,
    HISTORY: 0.6,
    LIKED: 0.8,
    QUICK_PICKS: 0.5,
    CATALOG: 0.2,
    OFFLINE: 0.4,
  },
};

export function filterMusicFlowCandidates(
  candidates: MusicFlowItem[],
  filter: MusicFlowCandidateFilter,
): MusicFlowItem[] {
  const batchIds = new Set<string>();
  const batchKeys = new Set<string>();

  return candidates.filter((item) => {
    if (!item.songId.trim()) return false;
    if (filter.seenSongIds.has(item.songId)) return false;
    if (filter.seenTrackKeys.has(item.trackKey)) return false;
    if (filter.excludedTrackKeys.has(item.trackKey)) return false;
    if (filter.hiddenSongIds.has(item.songId)) return false;
    if (filter.recentSongIds.has(item.songId)) return false;
    if (batchIds.has(item.songId) || batchKeys.has(item.trackKey)) return false;
    batchIds.add(item.songId);
    batchKeys.add(item.trackKey);
    return true;
  });
}

/**
 * Scores candidates by source weight, position decay, liked-artist affinity, and
 * "less like this" feedback, then reorders greedily so the same primary artist never
 * lands within `config.artistSpacing` pages of itself, including across the boundary
 * with `feedTailArtists`.
 */
export function rankMusicFlowCandidates(
  candidates: MusicFlowItem[],
  options: {
    feedTailArtists?: Array<string | null>;
    likedArtists?: Set<string>;
    lessLikeArtists?: Set<string>;
    config?: MusicFlowRankingConfig;
  } = {},
): MusicFlowItem[] {
  const cfg = options.config ?? DEFAULT_MUSIC_FLOW_RANKING_CONFIG;
  const likedArtists = options.likedArtists ?? new Set<string>();
  const lessLikeArtists = options.lessLikeArtists ?? new Set<string>();
  const feedTailArtists = options.feedTailArtists ?? [];

  const scored = candidates
    .map((item, index) => {
      const artist = item.primaryArtistKey;
      let score = cfg.sourceWeights[item.source] ?? 0.0;
      score -= index * cfg.positionDecay;
      if (artist !== null && likedArtists.has(artist)) {
        score += cfg.likedArtistBoost;
      }
      if (artist !== null && lessLikeArtists.has(artist)) {
        score -= cfg.lessLikeThisPenalty;
      }
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);

  const recent: Array<string | null> =
    cfg.artistSpacing > 0 ? feedTailArtists.slice(-cfg.artistSpacing) : [];
  const result: MusicFlowItem[] = [];

  while (scored.length > 0) {
    let pickIndex = scored.findIndex(
      (item) => item.primaryArtistKey === null || !recent.includes(item.primaryArtistKey),
    );
    if (pickIndex < 0) pickIndex = 0;

    const [picked] = scored.splice(pickIndex, 1);
    result.push(picked);
    recent.push(picked.primaryArtistKey);
    while (recent.length > cfg.artistSpacing) {
      recent.shift();
    }
  }

  return result;
}
