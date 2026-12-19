'use client';

import type { Session, User } from '@supabase/supabase-js';
import { create } from 'zustand';
import { api } from '@/lib/api';
import { getSupabaseClient } from '@/lib/supabaseClient';

interface AuthState {
  user: User | null;
  session: Session | null;
  isAdmin: boolean;
  initialized: boolean;
  authModalOpen: boolean;
  feedbackModalOpen: boolean;
  commandPaletteOpen: boolean;
  shortcutsModalOpen: boolean;

  initAuth: () => () => void;
  refreshAdminFlag: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string) => Promise<{ error: string | null; needsVerification?: boolean }>;
  signOut: () => Promise<void>;
  setAuthModalOpen: (open: boolean) => void;
  setFeedbackModalOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  session: null,
  isAdmin: false,
  initialized: false,
  authModalOpen: false,
  feedbackModalOpen: false,
  commandPaletteOpen: false,
  shortcutsModalOpen: false,

  refreshAdminFlag: async () => {
    try {
      const me = await api.authMe();
      set({ isAdmin: Boolean(me.isAdmin) });
    } catch {
      set({ isAdmin: false });
    }
  },

  initAuth: () => {
    const sb = getSupabaseClient();
    if (!sb) {
      set({ initialized: true, isAdmin: false });
      return () => {};
    }

    sb.auth.getSession().then(({ data }) => {
      const u = data.session?.user ?? null;
      set({
        session: data.session ?? null,
        user: u,
        initialized: true,
      });
      if (u) {
        void get().refreshAdminFlag();
      }
    });

    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      set({
        session: session ?? null,
        user: u,
        initialized: true,
        ...(u ? {} : { isAdmin: false }),
      });
      if (u) {
        void get().refreshAdminFlag();
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  },

  signIn: async (email, password) => {
    const sb = getSupabaseClient();
    if (!sb) return { error: 'Supabase client is not configured' };
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    set({ session: data.session, user: data.user, authModalOpen: false });
    void get().refreshAdminFlag();
    void api.telemetrySession('login').catch(() => {});
    return { error: null };
  },

  signUp: async (email, password) => {
    const sb = getSupabaseClient();
    if (!sb) return { error: 'Supabase client is not configured' };
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) return { error: error.message };
    if (data.session) {
      set({ session: data.session, user: data.user, authModalOpen: false });
      void get().refreshAdminFlag();
      void api.telemetrySession('signup').catch(() => {});
      return { error: null, needsVerification: false };
    }
    return { error: null, needsVerification: true };
  },

  signOut: async () => {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut();
    }
    set({ session: null, user: null, isAdmin: false });
  },

  setAuthModalOpen: (open) => set({ authModalOpen: open }),
  setFeedbackModalOpen: (open) => set({ feedbackModalOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setShortcutsModalOpen: (open) => set({ shortcutsModalOpen: open }),
}));
