import { getSupabase } from '../db/supabase.js';
import { trackKeyOf } from '../generate/SongPlayStatsRepository.js';
import { youtube } from '../youtube/innertube.js';
import type { SongItem, WatchEndpoint } from '../youtube/types.js';
import {
  createMusicFlowItem,
  type MusicFlowItem,
  type MusicFlowSignals,
  type MusicFlowSource,
} from './MusicFlowModels.js';
import {
  INITIAL_TARGET,
  LIKED_POOL,
  MAX_FETCHES_PER_LOAD,
  MusicFlowQueue,
  RECENT_EXCLUSION_LIMIT,
  SEEDS_PER_BATCH,
  SEED_LIMIT,
} from './MusicFlowQueue.js';
import {
  DEFAULT_MUSIC_FLOW_RANKING_CONFIG,
  filterMusicFlowCandidates,
  rankMusicFlowCandidates,
} from './MusicFlowRanking.js';

interface Seed {
  song: SongItem;
  source: MusicFlowSource;
}

export interface MusicFlowNextRequest {
  userId?: string | null;
  sessionId?: string | null;
  nowPlayingVideoId?: string | null;
  seenSongIds?: string[];
  seenTrackKeys?: string[];
  feedTailArtists?: Array<string | null>;
  limit?: number;
  reset?: boolean;
}

export interface MusicFlowNextResponse {
  sessionId: string;
  items: MusicFlowItem[];
  hasMore: boolean;
  feedTailArtists: Array<string | null>;
}

export interface MusicFlowFeedbackRequest {
  userId?: string | null;
  sessionId?: string | null;
  action: 'less_like_this' | 'not_interested' | 'exclude' | 'like';
  songId: string;
  title: string;
  artist: string;
  artistId?: string | null;
}

interface SessionCursorState {
  queue: MusicFlowQueue;
  seeds: Seed[];
  tailEndpoint: WatchEndpoint | null;
  tailContinuation: string | null;
  tailSource: MusicFlowSource;
  exhausted: boolean;
  updatedAt: number;
}

function interleave<T>(sources: T[][]): T[] {
  const maxLen = sources.reduce((m, arr) => Math.max(m, arr.length), 0);
  const out: T[] = [];
  for (let i = 0; i < maxLen; i += 1) {
    for (const arr of sources) {
      if (i < arr.length) out.push(arr[i]);
    }
  }
  return out;
}

function applyContentFilters(
  songs: SongItem[],
  hideExplicit: boolean,
  hideVideos: boolean,
): SongItem[] {
  return songs.filter((song) => {
    if (hideExplicit && song.explicit) return false;
    if (hideVideos && song.musicVideoType && song.musicVideoType !== 'MUSIC_VIDEO_TYPE_ATV') {
      return false;
    }
    return true;
  });
}

export class MusicFlowCoordinator {
  private readonly sessions = new Map<string, SessionCursorState>();

  async loadSignals(userId?: string | null): Promise<MusicFlowSignals> {
    const supabase = getSupabase();
    if (!supabase || !userId) {
      return {
        filter: {
          seenSongIds: new Set(),
          seenTrackKeys: new Set(),
          excludedTrackKeys: new Set(),
          hiddenSongIds: new Set(),
          recentSongIds: new Set(),
        },
        likedArtists: new Set(),
        lessLikeArtists: new Set(),
        hideExplicit: false,
        hideVideos: false,
      };
    }

    const [prefsRes, exclRes, hiddenRes, likedRes, recentRes] = await Promise.all([
      supabase
        .from('user_preferences')
        .select('hide_explicit, hide_video_songs, data_saver, music_flow_prefs')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase.from('recommendation_exclusions').select('track_key').eq('user_id', userId),
      supabase
        .from('user_songs')
        .select('song_id')
        .eq('user_id', userId)
        .eq('hide_from_quick_picks', true),
      supabase
        .from('user_songs')
        .select('song_id, songs(song_artist_map(artist_id, artists(name)))')
        .eq('user_id', userId)
        .eq('liked', true),
      supabase
        .from('play_events')
        .select('song_id')
        .eq('user_id', userId)
        .order('played_at', { ascending: false })
        .limit(RECENT_EXCLUSION_LIMIT),
    ]);

    const prefs = prefsRes.data as
      | {
          hide_explicit?: boolean;
          hide_video_songs?: boolean;
          data_saver?: boolean;
          music_flow_prefs?: {
            hideRecent?: boolean;
            lessLikeArtists?: string[];
          };
        }
      | null;

    const hideRecent = prefs?.music_flow_prefs?.hideRecent ?? true;
    const lessLikeArtists = new Set<string>(
      (prefs?.music_flow_prefs?.lessLikeArtists ?? []).map((a) => a.toLowerCase()),
    );

    const likedArtists = new Set<string>();
    for (const row of likedRes.data ?? []) {
      const songRel = (row as Record<string, unknown>).songs as {
        song_artist_map?: Array<{ artist_id: string; artists?: { name?: string } | null }>;
      } | null;
      for (const mapRow of songRel?.song_artist_map ?? []) {
        if (mapRow.artist_id) likedArtists.add(mapRow.artist_id);
        if (mapRow.artists?.name) likedArtists.add(mapRow.artists.name.toLowerCase());
      }
    }

    return {
      filter: {
        seenSongIds: new Set(),
        seenTrackKeys: new Set(),
        excludedTrackKeys: new Set(
          (exclRes.data ?? []).map((r: { track_key: string }) => r.track_key),
        ),
        hiddenSongIds: new Set((hiddenRes.data ?? []).map((r: { song_id: string }) => r.song_id)),
        recentSongIds: hideRecent
          ? new Set((recentRes.data ?? []).map((r: { song_id: string }) => r.song_id))
          : new Set(),
      },
      likedArtists,
      lessLikeArtists,
      hideExplicit: Boolean(prefs?.hide_explicit),
      hideVideos: Boolean(prefs?.hide_video_songs) || Boolean(prefs?.data_saver),
    };
  }

  private async loadSeeds(
    userId?: string | null,
    nowPlayingVideoId?: string | null,
    hideExplicit = false,
    hideVideos = false,
  ): Promise<Seed[]> {
    const supabase = getSupabase();
    const recentSeeds: Seed[] = [];
    const likedSeeds: Seed[] = [];
    const quickPickSeeds: Seed[] = [];

    if (nowPlayingVideoId) {
      recentSeeds.push({
        song: {
          type: 'song',
          id: nowPlayingVideoId,
          title: nowPlayingVideoId,
          artists: [],
          duration: null,
          thumbnail: '',
          explicit: false,
        },
        source: 'NOW_PLAYING',
      });
    }

    if (supabase && userId) {
      const [recentRes, likedRes, quickRes] = await Promise.all([
        supabase
          .from('song_play_stats')
          .select('video_id, title, artist, artwork_url')
          .eq('user_id', userId)
          .not('video_id', 'is', null)
          .order('last_played_at_millis', { ascending: false })
          .limit(SEED_LIMIT),
        supabase
          .from('user_songs')
          .select('song_id, songs(id, title, duration, thumbnail_url, explicit, is_video)')
          .eq('user_id', userId)
          .eq('liked', true)
          .order('liked_date', { ascending: false })
          .limit(LIKED_POOL),
        supabase
          .from('song_play_stats')
          .select('video_id, title, artist, artwork_url')
          .eq('user_id', userId)
          .not('video_id', 'is', null)
          .order('play_count', { ascending: false })
          .limit(SEED_LIMIT),
      ]);

      for (const row of recentRes.data ?? []) {
        const r = row as { video_id: string; title: string; artist: string; artwork_url: string | null };
        if (!r.video_id) continue;
        recentSeeds.push({
          song: {
            type: 'song',
            id: r.video_id,
            title: r.title,
            artists: [{ name: r.artist, id: null }],
            duration: null,
            thumbnail: r.artwork_url ?? '',
            explicit: false,
          },
          source: 'HISTORY',
        });
      }

      const likedPool: Seed[] = [];
      for (const row of likedRes.data ?? []) {
        const songRel = (row as Record<string, unknown>).songs as {
          id?: string;
          title?: string;
          duration?: number;
          thumbnail_url?: string | null;
          explicit?: boolean;
          is_video?: boolean;
        } | null;
        if (!songRel?.id || !songRel.title) continue;
        likedPool.push({
          song: {
            type: 'song',
            id: songRel.id,
            title: songRel.title,
            artists: [],
            duration: songRel.duration && songRel.duration > 0 ? songRel.duration : null,
            thumbnail: songRel.thumbnail_url ?? '',
            explicit: Boolean(songRel.explicit),
            musicVideoType: songRel.is_video ? 'MUSIC_VIDEO_TYPE_OMV' : 'MUSIC_VIDEO_TYPE_ATV',
          },
          source: 'LIKED',
        });
      }
      // Shuffle liked pool and take SEED_LIMIT
      for (let i = likedPool.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [likedPool[i], likedPool[j]] = [likedPool[j], likedPool[i]];
      }
      likedSeeds.push(...likedPool.slice(0, SEED_LIMIT));

      for (const row of quickRes.data ?? []) {
        const r = row as { video_id: string; title: string; artist: string; artwork_url: string | null };
        if (!r.video_id) continue;
        quickPickSeeds.push({
          song: {
            type: 'song',
            id: r.video_id,
            title: r.title,
            artists: [{ name: r.artist, id: null }],
            duration: null,
            thumbnail: r.artwork_url ?? '',
            explicit: false,
          },
          source: 'QUICK_PICKS',
        });
      }
    }

    let combined = interleave([recentSeeds, likedSeeds, quickPickSeeds]);

    if (combined.length === 0) {
      const home = await youtube.home().catch(() => null);
      const catalogSongs = applyContentFilters(
        (home?.sections ?? []).flatMap((sec) =>
          sec.items.filter((item): item is SongItem => item.type === 'song'),
        ),
        hideExplicit,
        hideVideos,
      ).slice(0, SEED_LIMIT);

      combined = catalogSongs.map((song) => ({ song, source: 'CATALOG' as MusicFlowSource }));
    }

    const dedup = new Map<string, Seed>();
    for (const seed of combined) {
      if (!dedup.has(seed.song.id)) {
        dedup.set(seed.song.id, seed);
      }
    }
    return [...dedup.values()];
  }

  async next(req: MusicFlowNextRequest): Promise<MusicFlowNextResponse> {
    this.pruneOldSessions();
    const sessionKey =
      req.sessionId?.trim() || (req.userId ? `user:${req.userId}` : `anon:${Date.now()}`);

    const signals = await this.loadSignals(req.userId);
    let session = this.sessions.get(sessionKey);

    if (!session || req.reset) {
      const seeds = await this.loadSeeds(
        req.userId,
        req.nowPlayingVideoId,
        signals.hideExplicit,
        signals.hideVideos,
      );
      session = {
        queue: new MusicFlowQueue(Date.now()),
        seeds,
        tailEndpoint: null,
        tailContinuation: null,
        tailSource: 'CATALOG',
        exhausted: false,
        updatedAt: Date.now(),
      };
      this.sessions.set(sessionKey, session);
    }
    session.updatedAt = Date.now();

    for (const id of req.seenSongIds ?? []) {
      session.queue.seenSongIds.add(id);
    }
    for (const key of req.seenTrackKeys ?? []) {
      session.queue.seenTrackKeys.add(key);
    }

    const desiredCount = Math.min(Math.max(req.limit ?? INITIAL_TARGET, 1), 30);
    const collected: MusicFlowItem[] = [];
    let fetches = 0;

    while (
      collected.length < desiredCount &&
      !session.exhausted &&
      fetches < MAX_FETCHES_PER_LOAD
    ) {
      fetches += 1;
      const batch: MusicFlowItem[][] = [];

      for (let i = 0; i < SEEDS_PER_BATCH; i += 1) {
        const seed = session.seeds.shift();
        if (!seed) break;

        const endpoint: WatchEndpoint = {
          videoId: seed.song.id,
          playlistId: `RDAMVM${seed.song.id}`,
        };
        const nextRes = await youtube.next(endpoint).catch(() => null);
        if (nextRes) {
          const filteredSongs = applyContentFilters(
            nextRes.items,
            signals.hideExplicit,
            signals.hideVideos,
          );
          batch.push(filteredSongs.map((s) => createMusicFlowItem(s, seed.source)));
          session.tailEndpoint = nextRes.endpoint;
          session.tailContinuation = nextRes.continuation;
          session.tailSource = seed.source;
        }
      }

      if (batch.length === 0 && session.tailEndpoint && session.tailContinuation) {
        const contRes = await youtube
          .next(session.tailEndpoint, session.tailContinuation)
          .catch(() => null);
        if (contRes) {
          const filteredSongs = applyContentFilters(
            contRes.items,
            signals.hideExplicit,
            signals.hideVideos,
          );
          batch.push(filteredSongs.map((s) => createMusicFlowItem(s, session.tailSource)));
          session.tailEndpoint = contRes.endpoint;
          session.tailContinuation = contRes.continuation;
        } else {
          session.tailContinuation = null;
        }
      }

      if (session.seeds.length === 0 && !session.tailContinuation) {
        session.exhausted = true;
      }

      const rawInterleaved = interleave(batch);
      if (rawInterleaved.length === 0) break;

      const filtered = filterMusicFlowCandidates(rawInterleaved, {
        seenSongIds: session.queue.seenSongIds,
        seenTrackKeys: session.queue.seenTrackKeys,
        excludedTrackKeys: signals.filter.excludedTrackKeys,
        hiddenSongIds: new Set([...signals.filter.hiddenSongIds, ...session.queue.hiddenSongIds]),
        recentSongIds: signals.filter.recentSongIds,
      });

      const tail =
        req.feedTailArtists && collected.length === 0
          ? req.feedTailArtists
          : session.queue.items
              .slice(-DEFAULT_MUSIC_FLOW_RANKING_CONFIG.artistSpacing)
              .map((it) => it.primaryArtistKey);

      const ranked = rankMusicFlowCandidates(filtered, {
        feedTailArtists: tail,
        likedArtists: signals.likedArtists,
        lessLikeArtists: new Set([...signals.lessLikeArtists, ...session.queue.lessLikeArtists]),
        config: DEFAULT_MUSIC_FLOW_RANKING_CONFIG,
      });

      for (const item of ranked) {
        session.queue.markSeen(item);
        session.queue.items.push(item);
        collected.push(item);
      }
    }

    const newTail = session.queue.items
      .slice(-DEFAULT_MUSIC_FLOW_RANKING_CONFIG.artistSpacing)
      .map((it) => it.primaryArtistKey);

    return {
      sessionId: sessionKey,
      items: collected.slice(0, desiredCount),
      hasMore: !session.exhausted && session.queue.hasMore,
      feedTailArtists: newTail,
    };
  }

  async feedback(req: MusicFlowFeedbackRequest): Promise<{
    ok: boolean;
    action: string;
    trackKey: string;
    primaryArtistKey: string | null;
  }> {
    const supabase = getSupabase();
    const trackKey = trackKeyOf(req.title, req.artist);
    const primaryArtistKey = req.artistId ?? (req.artist.trim() ? req.artist.trim().toLowerCase() : null);

    if (req.sessionId && this.sessions.has(req.sessionId)) {
      const sess = this.sessions.get(req.sessionId)!;
      if (req.action === 'not_interested' || req.action === 'exclude') {
        sess.queue.hide(req.songId);
      } else if (req.action === 'less_like_this' && primaryArtistKey) {
        sess.queue.lessLikeArtist(primaryArtistKey);
      }
    }

    if (supabase && req.userId) {
      if (req.action === 'exclude' || req.action === 'not_interested') {
        await supabase.from('recommendation_exclusions').upsert(
          {
            user_id: req.userId,
            track_key: trackKey,
            excluded_at_millis: Date.now(),
            track_name: req.title,
            artist_name: req.artist,
          },
          { onConflict: 'user_id,track_key' },
        );

        await supabase
          .from('user_songs')
          .upsert(
            {
              user_id: req.userId,
              song_id: req.songId,
              hide_from_quick_picks: true,
            },
            { onConflict: 'user_id,song_id' },
          );
      } else if (req.action === 'less_like_this') {
        await supabase.from('recommendation_exclusions').upsert(
          {
            user_id: req.userId,
            track_key: trackKey,
            excluded_at_millis: Date.now(),
            track_name: req.title,
            artist_name: req.artist,
          },
          { onConflict: 'user_id,track_key' },
        );

        if (primaryArtistKey) {
          const { data: prefsRow } = await supabase
            .from('user_preferences')
            .select('music_flow_prefs')
            .eq('user_id', req.userId)
            .maybeSingle();

          const currentPrefs = (prefsRow?.music_flow_prefs as Record<string, unknown> | null) ?? {};
          const existingList = Array.isArray(currentPrefs.lessLikeArtists)
            ? (currentPrefs.lessLikeArtists as string[])
            : [];
          const nextList = [...new Set([...existingList, primaryArtistKey])].slice(-100);

          await supabase.from('user_preferences').upsert(
            {
              user_id: req.userId,
              music_flow_prefs: {
                ...currentPrefs,
                lessLikeArtists: nextList,
              },
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' },
          );
        }
      } else if (req.action === 'like') {
        await supabase.from('user_songs').upsert(
          {
            user_id: req.userId,
            song_id: req.songId,
            liked: true,
            liked_date: new Date().toISOString(),
          },
          { onConflict: 'user_id,song_id' },
        );
      }
    }

    return {
      ok: true,
      action: req.action,
      trackKey,
      primaryArtistKey,
    };
  }

  private pruneOldSessions(): void {
    const cutoff = Date.now() - 30 * 60_000;
    for (const [k, s] of this.sessions) {
      if (s.updatedAt < cutoff) {
        this.sessions.delete(k);
      }
    }
  }
}

export const musicFlowCoordinator = new MusicFlowCoordinator();
