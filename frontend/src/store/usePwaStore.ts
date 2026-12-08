'use client';

import { create } from 'zustand';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  installPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  initPwa: () => () => void;
  promptInstall: () => Promise<boolean>;
}

export const usePwaStore = create<PwaState>((set, get) => ({
  installPrompt: null,
  isInstalled: false,

  initPwa: () => {
    if (typeof window === 'undefined') return () => {};

    if (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone
    ) {
      set({ isInstalled: true });
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      set({ installPrompt: e as BeforeInstallPromptEvent });
    };
    const onAppInstalled = () => {
      set({ isInstalled: true, installPrompt: null });
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  },

  promptInstall: async () => {
    const evt = get().installPrompt;
    if (!evt) return false;
    await evt.prompt();
    const res = await evt.userChoice;
    if (res.outcome === 'accepted') {
      set({ installPrompt: null, isInstalled: true });
      return true;
    }
    return false;
  },
}));
