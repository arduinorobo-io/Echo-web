'use client';

import { motion } from 'framer-motion';
import {
  BarChart3,
  Compass,
  Disc3,
  Flame,
  Home,
  Library,
  LogOut,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  User,
  Wand2,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { AmbientMoodCanvas } from './AmbientMoodCanvas';
import { AudioEngine } from './AudioEngine';
import { AuthModal, CommandPaletteModal, FeedbackModal } from './Modals';
import { MoodPill } from './MoodPill';
import { NowPlayingCinema } from './NowPlayingCinema';
import { PlayerBar } from './PlayerBar';
import { RightDrawer } from './RightDrawer';

const SIDEBAR_ITEMS = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/library', label: 'Library', icon: Library },
  { href: '/flow', label: 'Music Flow', icon: Flame },
  { href: '/spotify', label: 'Spotify Sync', icon: Disc3 },
  { href: '/ai', label: 'AI Playlists', icon: Wand2 },
  { href: '/stats', label: 'Stats', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const initAuth = useAuthStore((s) => s.initAuth);
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const setFeedbackModalOpen = useAuthStore((s) => s.setFeedbackModalOpen);
  const setCommandPaletteOpen = useAuthStore((s) => s.setCommandPaletteOpen);

  const refreshLibrary = useLibraryStore((s) => s.refreshAll);
  const clearLocalState = useLibraryStore((s) => s.clearLocalState);

  const sidebarCollapsed = usePlayerStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = usePlayerStore((s) => s.setSidebarCollapsed);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  useEffect(() => {
    return initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (user) {
      void refreshLibrary();
    } else {
      clearLocalState();
    }
  }, [user, refreshLibrary, clearLocalState]);

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#09090d] text-white selection:bg-white/25">
      <AmbientMoodCanvas />
      <AudioEngine />

      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        {/* Slim Collapsible Left Sidebar */}
        <motion.aside
          animate={{ width: sidebarCollapsed ? 76 : 232 }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className="hidden h-full shrink-0 flex-col border-r border-white/10 bg-black/28 px-3 py-4 backdrop-blur-2xl md:flex"
        >
          <div className="mb-6 flex items-center justify-between px-2">
            <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-black shadow-lg"
                style={{ backgroundColor: accentColor }}
              >
                E
              </span>
              {!sidebarCollapsed && (
                <span className="truncate text-base font-bold tracking-tight text-white">
                  Echo
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="rounded-xl p-1.5 text-white/45 transition hover:bg-white/10 hover:text-white"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`relative flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive ? 'text-white' : 'text-white/60 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                      className="absolute inset-0 rounded-2xl border border-white/15 bg-white/[0.11]"
                    />
                  )}
                  <Icon
                    size={18}
                    className="relative z-10 shrink-0"
                    style={isActive ? { color: accentColor } : undefined}
                  />
                  {!sidebarCollapsed && (
                    <span className="relative z-10 truncate">{item.label}</span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Bottom Sidebar Actions */}
          <div className="mt-3 space-y-1 border-t border-white/10 pt-3">
            {user && (
              <Link
                href="/admin/feedback"
                title="Admin Feedback Console"
                className={`flex items-center gap-3 rounded-2xl px-3 py-2 text-xs font-medium transition ${
                  pathname === '/admin/feedback'
                    ? 'bg-white/10 text-white'
                    : 'text-white/45 hover:bg-white/[0.05] hover:text-white/80'
                }`}
              >
                <ShieldCheck size={16} className="shrink-0" />
                {!sidebarCollapsed && <span>Admin Inbox</span>}
              </Link>
            )}

            <button
              type="button"
              onClick={() => setFeedbackModalOpen(true)}
              title="Give Feedback"
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-xs font-medium text-white/65 transition hover:bg-white/[0.08] hover:text-white"
            >
              <MessageSquarePlus size={16} className="shrink-0" style={{ color: accentColor }} />
              {!sidebarCollapsed && <span>Give Feedback</span>}
            </button>
          </div>
        </motion.aside>

        {/* Main Center Workspace */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Clean Top Bar */}
          <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-white/[0.07] bg-black/15 px-6 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="flex w-full max-w-md items-center justify-between rounded-full border border-white/12 bg-white/[0.05] px-4 py-2 text-xs text-white/55 transition hover:border-white/25 hover:bg-white/[0.09] hover:text-white/80"
            >
              <span className="flex items-center gap-2.5">
                <Search size={14} />
                <span>Search songs, artists, albums, or switch mood...</span>
              </span>
              <kbd className="hidden rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/60 sm:inline-block">
                Ctrl K
              </kbd>
            </button>

            <div className="flex items-center gap-3">
              <div className="hidden sm:block">
                <MoodPill />
              </div>

              {user ? (
                <div className="flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] py-1 pl-3 pr-1.5">
                  <span className="max-w-[140px] truncate text-xs font-medium text-white/85">
                    {user.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    title="Sign out"
                    className="rounded-full bg-white/10 p-1.5 text-white/70 transition hover:bg-white/20 hover:text-white"
                  >
                    <LogOut size={13} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition hover:bg-white/90"
                >
                  <User size={13} />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          </header>

          {/* Page Viewport */}
          <main className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">{children}</main>
        </div>

        {/* Collapsible Right Drawer (Queue + Synced Lyrics) */}
        <RightDrawer />
      </div>

      {/* Bottom Persistent Player Bar */}
      <PlayerBar />

      {/* Overlays */}
      <NowPlayingCinema />
      <CommandPaletteModal />
      <AuthModal />
      <FeedbackModal />
    </div>
  );
}
