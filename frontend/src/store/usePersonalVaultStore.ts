'use client';

import { create } from 'zustand';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { formatArtists, type SongItem } from '@/lib/types';

export interface SongNoteRecord {
  id: string;
  user_id?: string | null;
  video_id: string;
  track_title: string;
  artist: string;
  note_text: string;
  timestamp_sec: number | null;
  created_at: string;
}

export interface LyricHighlightRecord {
  id: string;
  user_id?: string | null;
  video_id: string;
  track_title: string;
  artist: string;
  thumbnail: string;
  lyric_line: string;
  created_at: string;
}

export interface SnoozedItemRecord {
  id: string;
  user_id?: string | null;
  item_type: 'song' | 'artist';
  item_key: string;
  label: string;
  snoozed_until: string;
  created_at: string;
}

const STORAGE_KEY = 'auralis_personal_vault_v1';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function normalizeSnoozeKey(itemType: 'song' | 'artist', raw: string): string {
  const trimmed = raw.trim();
  return itemType === 'artist' ? trimmed.toLowerCase() : trimmed;
}

function isFutureIso(iso: string): boolean {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms > Date.now();
}

interface PersistedVault {
  notes: SongNoteRecord[];
  highlights: LyricHighlightRecord[];
  snoozed: SnoozedItemRecord[];
}

function persistLocal(data: PersistedVault) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

interface PersonalVaultState {
  hydrated: boolean;
  userId: string | null;
  notes: SongNoteRecord[];
  highlights: LyricHighlightRecord[];
  snoozed: SnoozedItemRecord[];

  hydrate: () => void;
  syncWithSupabase: (userId: string | null) => Promise<void>;

  // Song Memory Notes
  getNoteForTrack: (videoId: string) => SongNoteRecord | null;
  upsertNote: (payload: {
    videoId: string;
    trackTitle: string;
    artist: string;
    noteText: string;
    timestampSec: number | null;
  }) => Promise<void>;
  deleteNote: (noteId: string) => Promise<void>;

  // Lyric Highlights Vault
  isLineHighlighted: (videoId: string, lyricLine: string) => boolean;
  addHighlight: (payload: {
    videoId: string;
    trackTitle: string;
    artist: string;
    thumbnail: string;
    lyricLine: string;
  }) => Promise<void>;
  toggleHighlight: (payload: {
    videoId: string;
    trackTitle: string;
    artist: string;
    thumbnail: string;
    lyricLine: string;
  }) => Promise<'added' | 'removed'>;
  removeHighlight: (highlightId: string) => Promise<void>;

  // 30-Day Snooze
  snoozeItem: (payload: {
    itemType: 'song' | 'artist';
    itemKey: string;
    label: string;
    days?: number;
  }) => Promise<SnoozedItemRecord>;
  unsnoozeItem: (snoozeId: string) => Promise<void>;
  getActiveSnoozed: () => SnoozedItemRecord[];
  isSongSnoozed: (song: SongItem | null | undefined) => boolean;
  filterSongs: <T extends SongItem>(songs: T[]) => T[];
}

export const usePersonalVaultStore = create<PersonalVaultState>((set, get) => ({
  hydrated: false,
  userId: null,
  notes: [],
  highlights: [],
  snoozed: [],

  hydrate: () => {
    if (get().hydrated || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedVault>;
        const notes = Array.isArray(parsed.notes) ? parsed.notes : [];
        const highlights = Array.isArray(parsed.highlights) ? parsed.highlights : [];
        const snoozed = Array.isArray(parsed.snoozed)
          ? parsed.snoozed.filter((item) => item && isFutureIso(item.snoozed_until))
          : [];
        set({ hydrated: true, notes, highlights, snoozed });
        return;
      }
    } catch {
      // Ignore parse failures
    }
    set({ hydrated: true });
  },

  syncWithSupabase: async (userId) => {
    if (!get().hydrated) {
      get().hydrate();
    }
    set({ userId });
    if (!userId) return;

    const sb = getSupabaseClient();
    if (!sb) return;

    const state = get();
    try {
      const [notesRes, highlightsRes, snoozedRes] = await Promise.all([
        sb
          .from('song_notes')
          .select('id, user_id, video_id, track_title, artist, note_text, timestamp_sec, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
        sb
          .from('lyric_highlights')
          .select('id, user_id, video_id, track_title, artist, thumbnail, lyric_line, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
        sb
          .from('snoozed_items')
          .select('id, user_id, item_type, item_key, label, snoozed_until, created_at')
          .eq('user_id', userId)
          .gt('snoozed_until', new Date().toISOString())
          .order('created_at', { ascending: false }),
      ]);

      let nextNotes = state.notes;
      let nextHighlights = state.highlights;
      let nextSnoozed = state.snoozed.filter((item) => isFutureIso(item.snoozed_until));

      if (!notesRes.error && Array.isArray(notesRes.data)) {
        const remoteNotes = notesRes.data as SongNoteRecord[];
        const byVideo = new Map<string, SongNoteRecord>();
        for (const n of remoteNotes) byVideo.set(n.video_id, n);
        for (const localNote of state.notes) {
          if (!byVideo.has(localNote.video_id)) {
            const attached = { ...localNote, user_id: userId };
            byVideo.set(attached.video_id, attached);
            void sb.from('song_notes').upsert(attached, { onConflict: 'id' });
          }
        }
        nextNotes = Array.from(byVideo.values()).sort((a, b) =>
          b.created_at.localeCompare(a.created_at),
        );
      }

      if (!highlightsRes.error && Array.isArray(highlightsRes.data)) {
        const remoteHighlights = highlightsRes.data as LyricHighlightRecord[];
        const byKey = new Map<string, LyricHighlightRecord>();
        for (const h of remoteHighlights) {
          byKey.set(`${h.video_id}::${h.lyric_line.trim().toLowerCase()}`, h);
        }
        for (const localH of state.highlights) {
          const key = `${localH.video_id}::${localH.lyric_line.trim().toLowerCase()}`;
          if (!byKey.has(key)) {
            const attached = { ...localH, user_id: userId };
            byKey.set(key, attached);
            void sb.from('lyric_highlights').upsert(attached, { onConflict: 'id' });
          }
        }
        nextHighlights = Array.from(byKey.values()).sort((a, b) =>
          b.created_at.localeCompare(a.created_at),
        );
      }

      if (!snoozedRes.error && Array.isArray(snoozedRes.data)) {
        const remoteSnoozed = (snoozedRes.data as SnoozedItemRecord[]).filter((s) =>
          isFutureIso(s.snoozed_until),
        );
        const byKey = new Map<string, SnoozedItemRecord>();
        for (const s of remoteSnoozed) {
          byKey.set(`${s.item_type}::${normalizeSnoozeKey(s.item_type, s.item_key)}`, s);
        }
        for (const localS of nextSnoozed) {
          const key = `${localS.item_type}::${normalizeSnoozeKey(localS.item_type, localS.item_key)}`;
          if (!byKey.has(key)) {
            const attached = { ...localS, user_id: userId };
            byKey.set(key, attached);
            void sb.from('snoozed_items').upsert(attached, { onConflict: 'id' });
          }
        }
        nextSnoozed = Array.from(byKey.values()).sort((a, b) =>
          b.created_at.localeCompare(a.created_at),
        );
      }

      set({ notes: nextNotes, highlights: nextHighlights, snoozed: nextSnoozed });
      persistLocal({ notes: nextNotes, highlights: nextHighlights, snoozed: nextSnoozed });
    } catch {
      // Degrade cleanly to localStorage if Supabase tables are unavailable
    }
  },

  getNoteForTrack: (videoId) => {
    if (!videoId) return null;
    return get().notes.find((n) => n.video_id === videoId) ?? null;
  },

  upsertNote: async ({ videoId, trackTitle, artist, noteText, timestampSec }) => {
    const trimmed = noteText.trim();
    if (!trimmed) {
      const existing = get().notes.find((n) => n.video_id === videoId);
      if (existing) {
        await get().deleteNote(existing.id);
      }
      return;
    }

    const existing = get().notes.find((n) => n.video_id === videoId);
    const userId = get().userId;
    const record: SongNoteRecord = {
      id: existing?.id ?? makeUuid(),
      ...(userId ? { user_id: userId } : {}),
      video_id: videoId,
      track_title: trackTitle,
      artist,
      note_text: trimmed.slice(0, 240),
      timestamp_sec:
        typeof timestampSec === 'number' && Number.isFinite(timestampSec) && timestampSec >= 0
          ? Math.round(timestampSec)
          : null,
      created_at: new Date().toISOString(),
    };

    const nextNotes = [record, ...get().notes.filter((n) => n.video_id !== videoId)];
    set({ notes: nextNotes });
    persistLocal({ notes: nextNotes, highlights: get().highlights, snoozed: get().snoozed });

    if (userId) {
      const sb = getSupabaseClient();
      if (sb) {
        try {
          await sb.from('song_notes').upsert(record, { onConflict: 'id' });
        } catch {
          // Safe fallback
        }
      }
    }
  },

  deleteNote: async (noteId) => {
    const nextNotes = get().notes.filter((n) => n.id !== noteId);
    set({ notes: nextNotes });
    persistLocal({ notes: nextNotes, highlights: get().highlights, snoozed: get().snoozed });

    const userId = get().userId;
    if (userId) {
      const sb = getSupabaseClient();
      if (sb) {
        try {
          await sb.from('song_notes').delete().eq('id', noteId).eq('user_id', userId);
        } catch {
          // Safe fallback
        }
      }
    }
  },

  isLineHighlighted: (videoId, lyricLine) => {
    const clean = lyricLine.trim().toLowerCase();
    if (!clean) return false;
    return get().highlights.some(
      (h) => h.video_id === videoId && h.lyric_line.trim().toLowerCase() === clean,
    );
  },

  addHighlight: async ({ videoId, trackTitle, artist, thumbnail, lyricLine }) => {
    const clean = lyricLine.trim();
    if (!clean) return;
    if (get().isLineHighlighted(videoId, clean)) return;

    const userId = get().userId;
    const record: LyricHighlightRecord = {
      id: makeUuid(),
      ...(userId ? { user_id: userId } : {}),
      video_id: videoId,
      track_title: trackTitle,
      artist,
      thumbnail,
      lyric_line: clean,
      created_at: new Date().toISOString(),
    };

    const nextHighlights = [record, ...get().highlights];
    set({ highlights: nextHighlights });
    persistLocal({ notes: get().notes, highlights: nextHighlights, snoozed: get().snoozed });

    if (userId) {
      const sb = getSupabaseClient();
      if (sb) {
        try {
          await sb.from('lyric_highlights').upsert(record, { onConflict: 'id' });
        } catch {
          // Safe fallback
        }
      }
    }
  },

  toggleHighlight: async (payload) => {
    const clean = payload.lyricLine.trim().toLowerCase();
    const existing = get().highlights.find(
      (h) => h.video_id === payload.videoId && h.lyric_line.trim().toLowerCase() === clean,
    );
    if (existing) {
      await get().removeHighlight(existing.id);
      return 'removed';
    }
    await get().addHighlight(payload);
    return 'added';
  },

  removeHighlight: async (highlightId) => {
    const nextHighlights = get().highlights.filter((h) => h.id !== highlightId);
    set({ highlights: nextHighlights });
    persistLocal({ notes: get().notes, highlights: nextHighlights, snoozed: get().snoozed });

    const userId = get().userId;
    if (userId) {
      const sb = getSupabaseClient();
      if (sb) {
        try {
          await sb.from('lyric_highlights').delete().eq('id', highlightId).eq('user_id', userId);
        } catch {
          // Safe fallback
        }
      }
    }
  },

  snoozeItem: async ({ itemType, itemKey, label, days = 30 }) => {
    const normalized = normalizeSnoozeKey(itemType, itemKey);
    const existing = get().snoozed.find(
      (s) => s.item_type === itemType && normalizeSnoozeKey(s.item_type, s.item_key) === normalized,
    );
    const userId = get().userId;
    const record: SnoozedItemRecord = {
      id: existing?.id ?? makeUuid(),
      ...(userId ? { user_id: userId } : {}),
      item_type: itemType,
      item_key: normalized,
      label: label.trim() || itemKey,
      snoozed_until: new Date(Date.now() + days * THIRTY_DAYS_MS / 30).toISOString(),
      created_at: new Date().toISOString(),
    };

    const nextSnoozed = [
      record,
      ...get().snoozed.filter(
        (s) =>
          !(
            s.item_type === itemType &&
            normalizeSnoozeKey(s.item_type, s.item_key) === normalized
          ),
      ),
    ];
    set({ snoozed: nextSnoozed });
    persistLocal({ notes: get().notes, highlights: get().highlights, snoozed: nextSnoozed });

    if (userId) {
      const sb = getSupabaseClient();
      if (sb) {
        try {
          await sb.from('snoozed_items').upsert(record, { onConflict: 'id' });
        } catch {
          // Safe fallback
        }
      }
    }

    return record;
  },

  unsnoozeItem: async (snoozeId) => {
    const nextSnoozed = get().snoozed.filter((s) => s.id !== snoozeId);
    set({ snoozed: nextSnoozed });
    persistLocal({ notes: get().notes, highlights: get().highlights, snoozed: nextSnoozed });

    const userId = get().userId;
    if (userId) {
      const sb = getSupabaseClient();
      if (sb) {
        try {
          await sb.from('snoozed_items').delete().eq('id', snoozeId).eq('user_id', userId);
        } catch {
          // Safe fallback
        }
      }
    }
  },

  getActiveSnoozed: () => get().snoozed.filter((item) => isFutureIso(item.snoozed_until)),

  isSongSnoozed: (song) => {
    if (!song) return false;
    const active = get().snoozed.filter((item) => isFutureIso(item.snoozed_until));
    if (active.length === 0) return false;

    const artistNames = new Set<string>();
    for (const a of song.artists ?? []) {
      const clean = a.name?.trim().toLowerCase();
      if (clean) artistNames.add(clean);
    }
    const joined = formatArtists(song.artists).trim().toLowerCase();
    if (joined && joined !== 'unknown artist') {
      artistNames.add(joined);
      for (const part of joined.split(/[,&]/)) {
        const clean = part.trim();
        if (clean) artistNames.add(clean);
      }
    }

    for (const item of active) {
      if (item.item_type === 'song' && item.item_key === song.id) {
        return true;
      }
      if (item.item_type === 'artist' && artistNames.has(item.item_key)) {
        return true;
      }
    }
    return false;
  },

  filterSongs: (songs) => {
    const active = get().snoozed.filter((item) => isFutureIso(item.snoozed_until));
    if (active.length === 0) return songs;
    return songs.filter((song) => !get().isSongSnoozed(song));
  },
}));
