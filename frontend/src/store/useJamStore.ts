'use client';

import type { RealtimeChannel } from '@supabase/supabase-js';
import { create } from 'zustand';
import { getOrCreateDeviceIdentity } from '@/lib/deviceSession';
import { getSupabaseClient } from '@/lib/supabaseClient';
import type { SongItem } from '@/lib/types';
import { usePlayerStore } from './usePlayerStore';
import { useUiStore } from './useUiStore';

export interface JamParticipant {
  id: string;
  name: string;
  joinedAt: number;
  requestedHost: boolean;
}

export interface JamEmojiReaction {
  id: string;
  emoji: string;
  senderName: string;
  xPct: number;
}

interface JamSyncPayload {
  senderId: string;
  track: SongItem | null;
  queue: SongItem[];
  isPlaying: boolean;
  currentTime: number;
  sentAtMs: number;
}

interface JamState {
  roomId: string | null;
  selfId: string;
  selfName: string;
  hostId: string | null;
  isHost: boolean;
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'error';
  error: string | null;
  participants: JamParticipant[];
  jamQueue: SongItem[];
  reactions: JamEmojiReaction[];

  joinRoom: (
    roomId: string,
    opts?: { hostHint?: boolean; userEmail?: string | null },
  ) => Promise<void>;
  leaveRoom: () => void;
  addSongToJam: (song: SongItem) => void;
  sendReaction: (emoji: string) => void;
  broadcastSeek: (timeSec: number) => void;
  broadcastTogglePlay: () => void;
  broadcastTrackChange: (song: SongItem, queue: SongItem[], timeSec?: number) => void;
}

let activeChannel: RealtimeChannel | null = null;
let heartbeatInterval: number | null = null;
let unsubscribePlayer: (() => void) | null = null;
let suppressHostBroadcastUntil = 0;

function makeSelfId(): string {
  const dev = getOrCreateDeviceIdentity();
  const base = dev?.deviceId?.slice(0, 12) ?? 'tab';
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base}-${rand}`;
}

function deriveName(email?: string | null): string {
  if (email && email.includes('@')) {
    return email.split('@')[0];
  }
  const dev = getOrCreateDeviceIdentity();
  return dev ? `${dev.deviceLabel} Listener` : 'Listener';
}

function teardownChannel(): void {
  if (heartbeatInterval !== null && typeof window !== 'undefined') {
    window.clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
  if (unsubscribePlayer) {
    unsubscribePlayer();
    unsubscribePlayer = null;
  }
  if (activeChannel) {
    const sb = getSupabaseClient();
    if (sb) {
      void sb.removeChannel(activeChannel);
    }
    activeChannel = null;
  }
}

export function createJamRoomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

export const useJamStore = create<JamState>((set, get) => ({
  roomId: null,
  selfId: '',
  selfName: 'Listener',
  hostId: null,
  isHost: false,
  connectionStatus: 'idle',
  error: null,
  participants: [],
  jamQueue: [],
  reactions: [],

  joinRoom: async (roomId, opts) => {
    if (typeof window === 'undefined') return;
    const cleanRoomId = roomId.trim();
    if (!cleanRoomId) return;

    if (get().roomId === cleanRoomId && activeChannel && get().connectionStatus === 'connected') {
      return;
    }

    teardownChannel();

    const sb = getSupabaseClient();
    if (!sb) {
      set({
        roomId: cleanRoomId,
        connectionStatus: 'error',
        error: 'Realtime Jam requires Supabase configuration.',
      });
      return;
    }

    const selfId = get().selfId || makeSelfId();
    const selfName = deriveName(opts?.userEmail);
    const joinedAt = Date.now();
    const requestedHost = Boolean(opts?.hostHint);

    set({
      roomId: cleanRoomId,
      selfId,
      selfName,
      connectionStatus: 'connecting',
      error: null,
      participants: [{ id: selfId, name: selfName, joinedAt, requestedHost }],
      isHost: requestedHost,
      hostId: requestedHost ? selfId : null,
      jamQueue: usePlayerStore.getState().queue,
      reactions: [],
    });

    const channel = sb.channel(`auralis-jam:${cleanRoomId}`, {
      config: {
        presence: { key: selfId },
        broadcast: { self: false },
      },
    });
    activeChannel = channel;

    const sendStateSnapshot = (eventName: string = 'sync_state', overrideTime?: number) => {
      if (!activeChannel || !get().isHost) return;
      const player = usePlayerStore.getState();
      const payload: JamSyncPayload = {
        senderId: get().selfId,
        track: player.currentTrack,
        queue: player.queue.slice(0, 40),
        isPlaying: player.isPlaying,
        currentTime: overrideTime ?? player.currentTime,
        sentAtMs: Date.now(),
      };
      void activeChannel.send({
        type: 'broadcast',
        event: eventName,
        payload,
      });
    };

    const applyRemoteSync = (payload: JamSyncPayload, forceSeek = false) => {
      if (!payload || payload.senderId === get().selfId) return;
      if (get().isHost) return;

      suppressHostBroadcastUntil = Date.now() + 900;
      const player = usePlayerStore.getState();
      const driftCompensation = payload.isPlaying
        ? Math.min(2.5, Math.max(0, (Date.now() - payload.sentAtMs) / 1000))
        : 0;
      const targetTime = Math.max(0, (payload.currentTime || 0) + driftCompensation);

      if (payload.queue && payload.queue.length > 0) {
        set({ jamQueue: payload.queue });
      }

      if (payload.track && payload.track.id !== player.currentTrack?.id) {
        const q = payload.queue.length > 0 ? payload.queue : [payload.track];
        const idx = Math.max(0, q.findIndex((s) => s.id === payload.track!.id));
        void player.playTrack(payload.track, q, idx, targetTime).then(() => {
          if (!payload.isPlaying && usePlayerStore.getState().isPlaying) {
            usePlayerStore.getState().togglePlay();
          }
        });
        return;
      }

      if (forceSeek || Math.abs(player.currentTime - targetTime) > 1.5) {
        player.seekTo(targetTime);
      }
      if (payload.track && payload.isPlaying !== player.isPlaying) {
        player.togglePlay();
      }
    };

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<JamParticipant>();
        const flat: JamParticipant[] = [];
        for (const key of Object.keys(state)) {
          const entries = state[key];
          if (Array.isArray(entries) && entries.length > 0) {
            flat.push(entries[0]);
          }
        }
        flat.sort((a, b) => a.joinedAt - b.joinedAt);

        const explicitHost = flat.find((p) => p.requestedHost);
        const resolvedHost = explicitHost ?? flat[0] ?? null;
        const amHost = resolvedHost ? resolvedHost.id === get().selfId : requestedHost;

        set({
          participants: flat,
          hostId: resolvedHost?.id ?? null,
          isHost: amHost,
        });

        if (amHost && usePlayerStore.getState().currentTrack) {
          sendStateSnapshot('sync_state');
        }
      })
      .on('broadcast', { event: 'sync_state' }, ({ payload }) => {
        applyRemoteSync(payload as JamSyncPayload, false);
      })
      .on('broadcast', { event: 'play' }, ({ payload }) => {
        applyRemoteSync({ ...(payload as JamSyncPayload), isPlaying: true }, false);
      })
      .on('broadcast', { event: 'pause' }, ({ payload }) => {
        applyRemoteSync({ ...(payload as JamSyncPayload), isPlaying: false }, true);
      })
      .on('broadcast', { event: 'seek' }, ({ payload }) => {
        applyRemoteSync(payload as JamSyncPayload, true);
      })
      .on('broadcast', { event: 'change_track' }, ({ payload }) => {
        applyRemoteSync(payload as JamSyncPayload, true);
      })
      .on('broadcast', { event: 'queue_add' }, ({ payload }) => {
        const data = payload as { senderId?: string; senderName?: string; track?: SongItem };
        if (!data?.track || data.senderId === get().selfId) return;
        const player = usePlayerStore.getState();
        const exists = player.queue.some((q) => q.id === data.track!.id);
        if (!exists) {
          player.addToQueue(data.track);
        }
        set((s) => ({
          jamQueue: s.jamQueue.some((q) => q.id === data.track!.id)
            ? s.jamQueue
            : [...s.jamQueue, data.track!],
        }));
        useUiStore
          .getState()
          .showToast(`${data.senderName || 'Friend'} queued "${data.track.title}"`);
      })
      .on('broadcast', { event: 'emoji_reaction' }, ({ payload }) => {
        const data = payload as {
          id?: string;
          emoji?: string;
          senderName?: string;
          xPct?: number;
        };
        if (!data?.emoji) return;
        const id = data.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const entry: JamEmojiReaction = {
          id,
          emoji: data.emoji,
          senderName: data.senderName || 'Listener',
          xPct: typeof data.xPct === 'number' ? data.xPct : 20 + Math.random() * 60,
        };
        set((s) => ({ reactions: [...s.reactions.slice(-14), entry] }));
        window.setTimeout(() => {
          set((s) => ({ reactions: s.reactions.filter((r) => r.id !== id) }));
        }, 2400);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            id: selfId,
            name: selfName,
            joinedAt,
            requestedHost,
          });
          set({ connectionStatus: 'connected', error: null });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          set({
            connectionStatus: 'error',
            error: 'Lost connection to Auralis Jam room. Trying again...',
          });
        }
      });

    // Subscribe host playback transitions automatically across PlayerBar, Cinema & Jam
    let prevTrackId = usePlayerStore.getState().currentTrack?.id ?? null;
    let prevPlaying = usePlayerStore.getState().isPlaying;
    let prevQueueLen = usePlayerStore.getState().queue.length;

    unsubscribePlayer = usePlayerStore.subscribe((state) => {
      if (Date.now() < suppressHostBroadcastUntil) return;
      if (!get().isHost || !activeChannel) return;

      const curId = state.currentTrack?.id ?? null;
      if (curId && curId !== prevTrackId) {
        prevTrackId = curId;
        prevPlaying = state.isPlaying;
        set({ jamQueue: state.queue });
        sendStateSnapshot('change_track', state.currentTime);
        return;
      }

      if (state.isPlaying !== prevPlaying) {
        prevPlaying = state.isPlaying;
        sendStateSnapshot(state.isPlaying ? 'play' : 'pause', state.currentTime);
        return;
      }

      if (state.queue.length !== prevQueueLen) {
        prevQueueLen = state.queue.length;
        set({ jamQueue: state.queue });
        sendStateSnapshot('sync_state', state.currentTime);
      }
    });

    // Gentle drift sync from host every 3.5 seconds while playing
    heartbeatInterval = window.setInterval(() => {
      if (get().isHost && usePlayerStore.getState().isPlaying) {
        sendStateSnapshot('sync_state');
      }
    }, 3500);
  },

  leaveRoom: () => {
    teardownChannel();
    set({
      roomId: null,
      hostId: null,
      isHost: false,
      connectionStatus: 'idle',
      error: null,
      participants: [],
      reactions: [],
    });
  },

  addSongToJam: (song) => {
    const player = usePlayerStore.getState();
    const exists = player.queue.some((q) => q.id === song.id);
    if (!exists) {
      player.addToQueue(song);
    }
    set((s) => ({
      jamQueue: s.jamQueue.some((q) => q.id === song.id) ? s.jamQueue : [...s.jamQueue, song],
    }));

    if (activeChannel) {
      void activeChannel.send({
        type: 'broadcast',
        event: 'queue_add',
        payload: {
          senderId: get().selfId,
          senderName: get().selfName,
          track: song,
        },
      });
    }
    useUiStore.getState().showToast(`Added "${song.title}" to Jam queue`, 'success');
  },

  sendReaction: (emoji) => {
    if (typeof window === 'undefined') return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const xPct = 15 + Math.random() * 70;
    const senderName = get().selfName || 'You';
    set((s) => ({
      reactions: [...s.reactions.slice(-14), { id, emoji, senderName, xPct }],
    }));
    window.setTimeout(() => {
      set((s) => ({ reactions: s.reactions.filter((r) => r.id !== id) }));
    }, 2400);

    if (activeChannel) {
      void activeChannel.send({
        type: 'broadcast',
        event: 'emoji_reaction',
        payload: { id, emoji, senderName, xPct },
      });
    }
  },

  broadcastSeek: (timeSec) => {
    if (!activeChannel || !get().isHost) return;
    const player = usePlayerStore.getState();
    void activeChannel.send({
      type: 'broadcast',
      event: 'seek',
      payload: {
        senderId: get().selfId,
        track: player.currentTrack,
        queue: player.queue.slice(0, 40),
        isPlaying: player.isPlaying,
        currentTime: timeSec,
        sentAtMs: Date.now(),
      } satisfies JamSyncPayload,
    });
  },

  broadcastTogglePlay: () => {
    const player = usePlayerStore.getState();
    if (!activeChannel || !get().isHost) return;
    const nextPlaying = !player.isPlaying;
    void activeChannel.send({
      type: 'broadcast',
      event: nextPlaying ? 'play' : 'pause',
      payload: {
        senderId: get().selfId,
        track: player.currentTrack,
        queue: player.queue.slice(0, 40),
        isPlaying: nextPlaying,
        currentTime: player.currentTime,
        sentAtMs: Date.now(),
      } satisfies JamSyncPayload,
    });
  },

  broadcastTrackChange: (song, queue, timeSec = 0) => {
    if (!activeChannel || !get().isHost) return;
    void activeChannel.send({
      type: 'broadcast',
      event: 'change_track',
      payload: {
        senderId: get().selfId,
        track: song,
        queue: queue.slice(0, 40),
        isPlaying: true,
        currentTime: timeSec,
        sentAtMs: Date.now(),
      } satisfies JamSyncPayload,
    });
  },
}));
