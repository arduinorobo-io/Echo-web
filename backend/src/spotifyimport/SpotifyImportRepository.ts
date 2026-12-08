import {
  clearSpotifyIntegration,
  getUserIntegration,
  upsertSpotifyIntegration,
} from '../db/supabase.js';
import {
  fetchAccessToken,
  fetchAnonymousToken,
  SpotifyException,
  type SpotifyInternalToken,
} from '../spotify/SpotifyAuth.js';
import {
  Spotify,
  type SpotifyArtist,
  type SpotifyHomeFeedSection,
  type SpotifyPlaylist,
  type SpotifyPlaylistTrack,
  type SpotifyTrack,
  type SpotifyUser,
} from '../spotify/Spotify.js';
import { SpotifyMapper } from '../spotify/SpotifyMapper.js';
import {
  spotifyPlaybackResolver,
  type ResolvedTrackResult,
} from '../spotify/SpotifyPlaybackResolver.js';

const TOKEN_EXPIRY_GRACE_MS = 60_000;
const MAX_CONCURRENT_MATCHES = 4;

export interface SpotifySessionInput {
  userId?: string | null;
  spDc?: string | null;
  spKey?: string | null;
}

export interface SpotifySourceSummary {
  id: string;
  name: string;
  type: 'liked' | 'playlist';
  trackCount: number;
  thumbnailUrl: string | null;
  ownerName: string | null;
}

export interface ImportedSpotifyTrack {
  spotifyId: string;
  title: string;
  artists: string[];
  album: string | null;
  durationMs: number;
  explicit: boolean;
  thumbnailUrl: string | null;
  youtube: ResolvedTrackResult | null;
}

export interface ImportPlaylistResult {
  playlist: {
    id: string;
    name: string;
    description: string | null;
    ownerName: string | null;
    thumbnailUrl: string | null;
    totalTracks: number;
  };
  matchedCount: number;
  unmatchedCount: number;
  tracks: ImportedSpotifyTrack[];
}

export class SpotifyImportRepository {
  /**
   * Parses a Spotify playlist ID from a URL, URI, or raw base62 ID.
   * Mirrors `SpotifyImportRepository.parsePlaylistId`.
   */
  parsePlaylistId(input: string): string | null {
    const trimmed = input.trim();
    if (!trimmed) return null;

    if (/^[a-zA-Z0-9]{22}$/.test(trimmed)) {
      return trimmed;
    }

    const uriMatch = /spotify:playlist:([a-zA-Z0-9]{22})/i.exec(trimmed);
    if (uriMatch) return uriMatch[1];

    const urlMatch = /open\.spotify\.com\/(?:intl-[a-zA-Z-]+\/)?playlist\/([a-zA-Z0-9]{22})/i.exec(
      trimmed,
    );
    if (urlMatch) return urlMatch[1];

    const genericMatch = /playlist\/([a-zA-Z0-9]+)/i.exec(trimmed);
    return genericMatch ? genericMatch[1] : null;
  }

  /**
   * Verifies a user's `sp_dc` (and optional `sp_key`) cookie by requesting a token
   * and profile, persisting the session in `user_integrations` if `userId` is provided.
   */
  async connectSession(
    spDc: string,
    spKey?: string | null,
    userId?: string | null,
  ): Promise<{
    connected: boolean;
    profile: SpotifyUser;
    expiresAtMs: number;
    persisted: boolean;
  }> {
    const cleanSpDc = spDc.trim();
    if (!cleanSpDc) {
      throw new SpotifyException(400, 'sp_dc cookie is required');
    }

    const token = await fetchAccessToken(cleanSpDc, spKey?.trim() || undefined);
    const profile = await Spotify.me(token.accessToken);
    const displayName = profile.displayName || profile.id || 'Spotify User';
    const avatarUrl = profile.images?.[0]?.url ?? null;

    let persisted = false;
    if (userId) {
      await upsertSpotifyIntegration(userId, {
        spotify_sp_dc: cleanSpDc,
        spotify_sp_key: spKey?.trim() || null,
        spotify_access_token: token.accessToken,
        spotify_expires_at: token.accessTokenExpirationTimestampMs,
        spotify_account_name: displayName,
        spotify_avatar_url: avatarUrl,
      });
      persisted = true;
    }

    return {
      connected: true,
      profile,
      expiresAtMs: token.accessTokenExpirationTimestampMs,
      persisted,
    };
  }

  async getStatus(userId: string): Promise<{
    connected: boolean;
    accountName: string | null;
    avatarUrl: string | null;
    expiresAt: number | null;
  }> {
    const row = await getUserIntegration(userId);
    if (!row || !row.spotify_sp_dc) {
      return {
        connected: false,
        accountName: null,
        avatarUrl: null,
        expiresAt: null,
      };
    }

    return {
      connected: true,
      accountName: row.spotify_account_name,
      avatarUrl: row.spotify_avatar_url,
      expiresAt: row.spotify_expires_at,
    };
  }

  async disconnect(userId: string): Promise<void> {
    await clearSpotifyIntegration(userId);
  }

  /**
   * Resolves an authenticated Spotify access token using explicit cookies, stored
   * `user_integrations`, or throws 401 if `allowAnonymous` is false.
   */
  async resolveAccessToken(
    session: SpotifySessionInput,
    options: { allowAnonymous?: boolean; forceRefresh?: boolean } = {},
  ): Promise<{ accessToken: string; isAnonymous: boolean; expiresAtMs: number }> {
    const now = Date.now();
    const explicitSpDc = session.spDc?.trim();

    if (explicitSpDc) {
      const token = await fetchAccessToken(
        explicitSpDc,
        session.spKey?.trim() || undefined,
        options.forceRefresh,
      );
      if (session.userId) {
        await upsertSpotifyIntegration(session.userId, {
          spotify_sp_dc: explicitSpDc,
          spotify_sp_key: session.spKey?.trim() || null,
          spotify_access_token: token.accessToken,
          spotify_expires_at: token.accessTokenExpirationTimestampMs,
        });
      }
      return {
        accessToken: token.accessToken,
        isAnonymous: false,
        expiresAtMs: token.accessTokenExpirationTimestampMs,
      };
    }

    if (session.userId) {
      const stored = await getUserIntegration(session.userId);
      if (stored?.spotify_sp_dc) {
        const storedExpiresMs = stored.spotify_expires_at ?? 0;
        if (
          !options.forceRefresh &&
          stored.spotify_access_token &&
          storedExpiresMs - now > TOKEN_EXPIRY_GRACE_MS
        ) {
          return {
            accessToken: stored.spotify_access_token,
            isAnonymous: false,
            expiresAtMs: storedExpiresMs,
          };
        }

        const refreshed: SpotifyInternalToken = await fetchAccessToken(
          stored.spotify_sp_dc,
          stored.spotify_sp_key ?? undefined,
          options.forceRefresh,
        );
        await upsertSpotifyIntegration(session.userId, {
          spotify_access_token: refreshed.accessToken,
          spotify_expires_at: refreshed.accessTokenExpirationTimestampMs,
        });
        return {
          accessToken: refreshed.accessToken,
          isAnonymous: false,
          expiresAtMs: refreshed.accessTokenExpirationTimestampMs,
        };
      }
    }

    if (options.allowAnonymous) {
      const anon = await fetchAnonymousToken(options.forceRefresh);
      return {
        accessToken: anon.accessToken,
        isAnonymous: true,
        expiresAtMs: anon.accessTokenExpirationTimestampMs,
      };
    }

    throw new SpotifyException(
      401,
      'Spotify session not connected. Provide sp_dc or connect your account first.',
    );
  }

  /**
   * Lists the user's Spotify library sources (Liked Songs + all user playlists).
   */
  async loadSources(session: SpotifySessionInput): Promise<{
    likedTotal: number;
    sources: SpotifySourceSummary[];
    playlists: SpotifyPlaylist[];
  }> {
    const { accessToken } = await this.resolveAccessToken(session, { allowAnonymous: false });
    const likedPage = await Spotify.likedSongs(accessToken, 1, 0);

    const playlists: SpotifyPlaylist[] = [];
    let offset = 0;
    const limit = 50;
    while (true) {
      const page = await Spotify.myPlaylists(accessToken, limit, offset);
      playlists.push(...page.items);
      offset += page.items.length;
      if (offset >= page.total || page.items.length < limit || offset >= 500) break;
    }

    const sources: SpotifySourceSummary[] = [
      {
        id: 'liked',
        name: 'Liked Songs',
        type: 'liked',
        trackCount: likedPage.total,
        thumbnailUrl: null,
        ownerName: 'You',
      },
      ...playlists.map((pl) => ({
        id: pl.id,
        name: pl.name,
        type: 'playlist' as const,
        trackCount: pl.tracks?.total ?? 0,
        thumbnailUrl: SpotifyMapper.getPlaylistThumbnail(pl),
        ownerName: pl.owner?.displayName ?? null,
      })),
    ];

    return { likedTotal: likedPage.total, sources, playlists };
  }

  async getHomeFeed(
    session: SpotifySessionInput,
    options: { sectionItemsLimit?: number; timeZone?: string } = {},
  ): Promise<{ greeting: string | null; sections: SpotifyHomeFeedSection[] }> {
    const { accessToken } = await this.resolveAccessToken(session, { allowAnonymous: false });
    return Spotify.home(accessToken, options.sectionItemsLimit ?? 10, options.timeZone);
  }

  /**
   * Mirrors `LoadSpotifyRecommendationsUseCase`: uses top artists/tracks (fallback to
   * Liked Songs seeds) to call `Spotify.recommendations`.
   */
  async getRecommendations(
    session: SpotifySessionInput,
    limit = 20,
  ): Promise<{
    seeds: { artists: string[]; tracks: string[] };
    tracks: SpotifyTrack[];
  }> {
    const { accessToken } = await this.resolveAccessToken(session, { allowAnonymous: false });

    const [topTracksPage, topArtistsPage] = await Promise.all([
      Spotify.topTracks(accessToken, 'short_term', 5, 0).catch(() => ({
        items: [] as SpotifyTrack[],
      })),
      Spotify.topArtists(accessToken, 'short_term', 5, 0).catch(() => ({
        items: [] as SpotifyArtist[],
      })),
    ]);

    const seedArtistIds = topArtistsPage.items.slice(0, 2).map((a) => a.id).filter(Boolean);
    let seedTrackIds = topTracksPage.items.slice(0, 3).map((t) => t.id).filter(Boolean);

    if (seedArtistIds.length === 0 && seedTrackIds.length === 0) {
      const liked = await Spotify.likedSongs(accessToken, 5, 0);
      seedTrackIds = liked.items
        .map((item) => item.track?.id)
        .filter((id): id is string => Boolean(id))
        .slice(0, 5);
    }

    if (seedArtistIds.length === 0 && seedTrackIds.length === 0) {
      return { seeds: { artists: [], tracks: [] }, tracks: [] };
    }

    const recs = await Spotify.recommendations(accessToken, {
      seedArtistIds,
      seedTrackIds,
      limit,
    });

    return {
      seeds: { artists: seedArtistIds, tracks: seedTrackIds },
      tracks: recs.tracks,
    };
  }

  /**
   * Imports any public (or accessible) Spotify playlist URL and resolves each track
   * to YouTube via `SpotifyPlaybackResolver` with concurrency <= 4 and `track_mappings` caching.
   */
  async importPlaylistByUrl(
    urlOrId: string,
    session: SpotifySessionInput = {},
    options: { hideExplicit?: boolean; resolveTracks?: boolean; maxTracks?: number } = {},
  ): Promise<ImportPlaylistResult> {
    const playlistId = this.parsePlaylistId(urlOrId);
    if (!playlistId) {
      throw new SpotifyException(400, `Invalid Spotify playlist URL or ID: ${urlOrId}`);
    }

    const { accessToken } = await this.resolveAccessToken(session, { allowAnonymous: true });
    const playlist = await Spotify.playlist(accessToken, playlistId);

    const rawItems: SpotifyPlaylistTrack[] = [];
    const totalExpected = playlist.tracks?.total ?? 500;
    const maxTracks = options.maxTracks ?? 500;

    let offset = 0;
    while (rawItems.length < maxTracks) {
      const page = await Spotify.playlistTracks(accessToken, playlistId, 100, offset);
      if (page.items.length === 0) break;
      rawItems.push(...page.items);
      offset += page.items.length;
      if (offset >= page.total || offset >= totalExpected || page.items.length < 100) break;
    }

    const validTracks = rawItems
      .map((item) => item.track)
      .filter((t): t is SpotifyTrack => Boolean(t && t.id && t.name))
      .slice(0, maxTracks);

    const shouldResolve = options.resolveTracks ?? true;
    const hideExplicit = options.hideExplicit ?? false;

    const resolvedMap = shouldResolve
      ? await this.resolveTracksWithConcurrency(validTracks, hideExplicit, MAX_CONCURRENT_MATCHES)
      : new Map<string, ResolvedTrackResult>();

    let matchedCount = 0;
    const tracks: ImportedSpotifyTrack[] = validTracks.map((t) => {
      const yt = resolvedMap.get(t.id) ?? null;
      if (yt) matchedCount += 1;
      return {
        spotifyId: t.id,
        title: t.name,
        artists: t.artists.map((a) => a.name).filter(Boolean),
        album: t.album?.name ?? null,
        durationMs: t.durationMs,
        explicit: Boolean(t.explicit),
        thumbnailUrl: SpotifyMapper.getTrackThumbnail(t),
        youtube: yt,
      };
    });

    return {
      playlist: {
        id: playlist.id,
        name: playlist.name,
        description: playlist.description ?? null,
        ownerName: playlist.owner?.displayName ?? null,
        thumbnailUrl: SpotifyMapper.getPlaylistThumbnail(playlist),
        totalTracks: playlist.tracks?.total ?? tracks.length,
      },
      matchedCount,
      unmatchedCount: tracks.length - matchedCount,
      tracks,
    };
  }

  /**
   * Matches tracks against local candidates using the exact > 0.80 threshold fix
   * documented in PORTING_MAP.md (fixing upstream `< 0.80` logic).
   */
  filterHighConfidenceMatches(
    track: SpotifyTrack,
    candidates: Array<{ title: string; artist: string; durationSec?: number }>,
  ): Array<{ index: number; score: number }> {
    const artistJoined = track.artists.map((a) => a.name).join(' ');
    const results: Array<{ index: number; score: number }> = [];
    candidates.forEach((cand, index) => {
      const score = SpotifyMapper.matchScore({
        spotifyTitle: track.name,
        spotifyArtist: artistJoined,
        spotifyDurationMs: track.durationMs,
        candidateTitle: cand.title,
        candidateArtist: cand.artist,
        candidateDurationSec: cand.durationSec ?? 0,
      });
      if (score > 0.8) {
        results.push({ index, score });
      }
    });
    results.sort((a, b) => b.score - a.score);
    return results;
  }

  private async resolveTracksWithConcurrency(
    tracks: SpotifyTrack[],
    hideExplicit: boolean,
    concurrency: number,
  ): Promise<Map<string, ResolvedTrackResult>> {
    const map = new Map<string, ResolvedTrackResult>();
    if (tracks.length === 0) return map;

    const queue = [...tracks];
    const workerCount = Math.min(concurrency, queue.length);

    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (queue.length > 0) {
          const track = queue.shift();
          if (!track) break;
          try {
            const resolved = await spotifyPlaybackResolver.resolveTrack(track, hideExplicit);
            if (resolved) {
              map.set(track.id, resolved);
            }
          } catch {
            // Leave track unmatched so partial playlist imports still succeed cleanly.
          }
        }
      }),
    );

    return map;
  }
}

export const spotifyImportRepository = new SpotifyImportRepository();
