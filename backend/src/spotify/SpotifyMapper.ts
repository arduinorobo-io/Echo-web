import type { SpotifyPlaylist, SpotifyTrack } from './Spotify.js';

const FEAT_PATTERN = /\(feat\..*?\)/g;
const FT_PATTERN = /\(ft\..*?\)/g;
const BRACKET_PATTERN = /\[.*?\]/g;
const REMASTER_PATTERN = /\(.*?remaster.*?\)/gi;
const REMIX_PATTERN = /\(.*?remix.*?\)/gi;
const NON_ALNUM_PATTERN = /[^a-z0-9\s]/g;
const MULTI_SPACE_PATTERN = /\s+/g;

const NORM_CACHE_MAX_SIZE = 256;
export const EARLY_EXIT_THRESHOLD = 0.95;

const normalizeCache = new Map<string, string>();
const bigramCache = new Map<string, Set<string>>();

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(FEAT_PATTERN, '')
    .replace(FT_PATTERN, '')
    .replace(BRACKET_PATTERN, '')
    .replace(REMASTER_PATTERN, '')
    .replace(REMIX_PATTERN, '')
    .replace(NON_ALNUM_PATTERN, '')
    .replace(MULTI_SPACE_PATTERN, ' ')
    .trim();
}

function cachedNormalize(title: string): string {
  const hit = normalizeCache.get(title);
  if (hit !== undefined) {
    normalizeCache.delete(title);
    normalizeCache.set(title, hit);
    return hit;
  }
  if (normalizeCache.size >= NORM_CACHE_MAX_SIZE) {
    const oldest = normalizeCache.keys().next().value;
    if (oldest !== undefined) normalizeCache.delete(oldest);
  }
  const normalized = normalizeTitle(title);
  normalizeCache.set(title, normalized);
  return normalized;
}

function cachedBigrams(normalized: string): Set<string> {
  const hit = bigramCache.get(normalized);
  if (hit !== undefined) {
    bigramCache.delete(normalized);
    bigramCache.set(normalized, hit);
    return hit;
  }
  if (bigramCache.size >= NORM_CACHE_MAX_SIZE) {
    const oldest = bigramCache.keys().next().value;
    if (oldest !== undefined) bigramCache.delete(oldest);
  }
  const bigrams = new Set<string>();
  for (let i = 0; i < normalized.length - 1; i++) {
    bigrams.add(normalized.slice(i, i + 2));
  }
  bigramCache.set(normalized, bigrams);
  return bigrams;
}

function bigramSimilarity(
  a: string,
  bigramsA: Set<string>,
  b: string,
  bigramsB: Set<string>,
): number {
  if (a === b) return 1.0;
  if (bigramsA.size === 0 || bigramsB.size === 0) return 0.0;
  let intersection = 0;
  for (const bg of bigramsA) {
    if (bigramsB.has(bg)) intersection++;
  }
  return (2.0 * intersection) / (bigramsA.size + bigramsB.size);
}

function durationScore(spotifyDurationMs: number, candidateDurationSec: number | null): number {
  if (candidateDurationSec == null || spotifyDurationMs <= 0) return 0.5;
  const diff = Math.abs(Math.floor(spotifyDurationMs / 1000) - candidateDurationSec);
  if (diff <= 2) return 1.0;
  if (diff <= 5) return 0.8;
  if (diff <= 10) return 0.5;
  if (diff <= 30) return 0.2;
  return 0.0;
}

export const SpotifyMapper = {
  buildSearchQuery(track: SpotifyTrack): string {
    const artist = track.artists[0]?.name ?? '';
    const title = track.name;
    return artist ? `${artist} ${title}` : title;
  },

  getPlaylistThumbnail(playlist: SpotifyPlaylist): string | null {
    const imgs = playlist.images ?? [];
    return (
      imgs.find((i) => typeof i.width === 'number' && i.width >= 200 && i.width <= 400)?.url ??
      imgs[0]?.url ??
      null
    );
  },

  getTrackThumbnail(track: SpotifyTrack): string | null {
    const imgs = track.album?.images ?? [];
    return (
      imgs.find((i) => typeof i.width === 'number' && i.width >= 200 && i.width <= 400)?.url ??
      imgs[0]?.url ??
      null
    );
  },

  titleSimilarity(titleA: string, titleB: string): number {
    const normA = cachedNormalize(titleA);
    const normB = cachedNormalize(titleB);
    if (!normA || !normB) return 0.0;
    if (normA === normB) return 1.0;
    const sim = bigramSimilarity(normA, cachedBigrams(normA), normB, cachedBigrams(normB));
    if (normA.includes(normB) || normB.includes(normA)) {
      return Math.max(sim, 0.6);
    }
    return sim;
  },

  matchScore(params: {
    spotifyTitle: string;
    spotifyArtist: string;
    spotifyDurationMs: number;
    candidateTitle: string;
    candidateArtist: string;
    candidateDurationSec: number | null;
  }): number {
    const normSpotifyTitle = cachedNormalize(params.spotifyTitle);
    const normCandidateTitle = cachedNormalize(params.candidateTitle);
    const normSpotifyArtist = cachedNormalize(params.spotifyArtist);
    const normCandidateArtist = cachedNormalize(params.candidateArtist);

    const titleScore = bigramSimilarity(
      normSpotifyTitle,
      cachedBigrams(normSpotifyTitle),
      normCandidateTitle,
      cachedBigrams(normCandidateTitle),
    );
    const artistScore = bigramSimilarity(
      normSpotifyArtist,
      cachedBigrams(normSpotifyArtist),
      normCandidateArtist,
      cachedBigrams(normCandidateArtist),
    );
    const durScore = durationScore(params.spotifyDurationMs, params.candidateDurationSec);

    return titleScore * 0.45 + artistScore * 0.35 + durScore * 0.2;
  },
};
