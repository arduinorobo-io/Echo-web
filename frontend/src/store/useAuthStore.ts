'use client';

import type { Session, User } from '@supabase/supabase-js';
import { create } from 'zustand';
import { getSupabaseClient } from '@/lib/supabaseClient';

interface AuthState {
  user: User | null;
  session: Session | null;
  initialized: boolean;
  authModalOpen: boolean;
  feedbackModalOpen: boolean;
  commandPaletteOpen: boolean;

  initAuth: () => () => void;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string) => Promise<{ error: string | null; needsVerification?: boolean }>;
  signOut: () => Promise<void>;
  setAuthModalOpen: (open: boolean) => void;
  setFeedbackModalOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  session: null,
  initialized: false,
  authModalOpen: false,
  feedbackModalOpen: false,
  commandPaletteOpen: false,

  initAuth: () => {
    const sb = getSupabaseClient();
    if (!sb) {
      set({ initialized: true });
      return () => {};
    }

    sb.auth.getSession().then(({ data }) => {
      set({
        session: data.session ?? null,
        user: data.session?.user ?? null,
        initialized: true,
      });
    });

    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      set({
        session: session ?? null,
        user: session?.user ?? null,
        initialized: true,
      });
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
    return { error: null };
  },

  signUp: async (email, password) => {
    const sb = getSupabaseClient();
    if (!sb) return { error: 'Supabase client is not configured' };
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) return { error: error.message };
    if (data.session) {
      set({ session: data.session, user: data.user, authModalOpen: false });
      return { error: null, needsVerification: false };
    }
    return { error: null, needsVerification: true };
  },

  signOut: async () => {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut();
    }
    set({ session: null, user: null });
  },

  setAuthModalOpen: (open) => set({ authModalOpen: open }),
  setFeedbackModalOpen: (open) => set({ feedbackModalOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
}));
