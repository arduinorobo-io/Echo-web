'use client';

import { motion } from 'framer-motion';
import {
  BarChart3,
  Compass,
  Disc3,
  Download,
  Flame,
  HelpCircle,
  Home,
  Library,
  LogOut,
  MessageSquarePlus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  User,
  Wand2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import {
  APP_NAME,
  DEVELOPER_EMAIL,
  DEVELOPER_GITHUB,
  DEVELOPER_NAME,
} from '@/config/brand';
import { api } from '@/lib/api';
import { getCircadianTheme } from '@/lib/circadian';
import { formatArtists, upgradeThumbnail } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useDashboardStore } from '@/store/useDashboardStore';
import { useFeedCacheStore } from '@/store/useFeedCacheStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useOfflineStore } from '@/store/useOfflineStore';
import { usePersonalVaultStore } from '@/store/usePersonalVaultStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { usePwaStore } from '@/store/usePwaStore';
import { AmbientMeshLayer } from './AmbientMeshLayer';
import { AmbientMoodCanvas } from './AmbientMoodCanvas';
import { AudioEngine } from './AudioEngine';
import { AuralisIntroSplash } from './AuralisIntroSplash';
import { BrandLogo } from './BrandLogo';
import { DashboardThemeSync } from './DashboardThemeSync';
import { EyesFreeGestureOverlay } from './EyesFreeGestureOverlay';
import { HandoffBanner } from './HandoffBanner';
import { HeartBurstButton } from './HeartBurstButton';
import { AuthModal, CommandPaletteModal, FeedbackModal, KeyboardShortcutsModal } from './Modals';
import { MoodPill } from './MoodPill';
import { NowPlayingCinema } from './NowPlayingCinema';
import { PlayerBar } from './PlayerBar';
import { PomodoroControl } from './PomodoroControl';
import { RepeatToggleButton } from './RepeatButton';
import { RightDrawer } from './RightDrawer';
import { SongActionMenu } from './SongActionMenu';
import { SongMemoryPill, SongNoteModal } from './SongNoteModal';
import { PlaylistPickerModal, ToastViewport } from './ToastViewport';

const MOBILE_NAV_ITEMS = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/flow', label: 'Flow', icon: Flame },
  { href: '/library', label: 'Library', icon: Library },
];

const SIDEBAR_ITEMS = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/library', label: 'Library', icon: Library },
  { href: '/flow', label: 'Music Flow', icon: Flame },
  { href: '/jam', label: 'Start Jam', icon: Radio },
  { href: '/spotify', label: 'Spotify Sync', icon: Disc3 },
  { href: '/ai', label: 'AI Playlists', icon: Wand2 },
  { href: '/stats', label: 'Stats', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const initAuth = useAuthStore((s) => s.initAuth);
  const user = useAuthStore((s) => s.user);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const signOut = useAuthStore((s) => s.signOut);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const setFeedbackModalOpen = useAuthStore((s) => s.setFeedbackModalOpen);
  const setCommandPaletteOpen = useAuthStore((s) => s.setCommandPaletteOpen);

  const refreshLibrary = useLibraryStore((s) => s.refreshAll);
  const clearLocalState = useLibraryStore((s) => s.clearLocalState);

  const initPwa = usePwaStore((s) => s.initPwa);
  const installPrompt = usePwaStore((s) => s.installPrompt);
  const isInstalled = usePwaStore((s) => s.isInstalled);
  const promptInstall = usePwaStore((s) => s.promptInstall);

  const refreshOffline = useOfflineStore((s) => s.refreshOffline);

  const sidebarCollapsed = usePlayerStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = usePlayerStore((s) => s.setSidebarCollapsed);
  useDashboardStore((s) => s.moodTheme); // Re-evaluate accentColor immediately on theme change
  const circadianMoodEnabled = useDashboardStore((s) => s.circadianMoodEnabled);
  const manualThemeTouched = useDashboardStore((s) => s.manualThemeTouched);
  const moodTheme = useDashboardStore((s) => s.moodTheme);
  const circadianPillDismissed = useDashboardStore((s) => s.circadianPillDismissed);
  const dismissCircadianPill = useDashboardStore((s) => s.dismissCircadianPill);
  const setActiveMoodChip = useDashboardStore((s) => s.setActiveMoodChip);
  const moodOverride = usePlayerStore((s) => s.moodOverride);
  const hasManualMoodOverride = usePlayerStore((s) => s.hasManualMoodOverride);
  const setMoodOverride = usePlayerStore((s) => s.setMoodOverride);
  const tabSize = useDashboardStore((s) => s.tabSize);
  const iconScale = useDashboardStore((s) => s.iconScale);
  const editMode = useDashboardStore((s) => s.editMode);
  const toggleEditMode = useDashboardStore((s) => s.toggleEditMode);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const expandedBaseWidth =
    tabSize === 'sm' ? 214 : tabSize === 'lg' ? 258 : tabSize === 'xl' ? 286 : 234;
  const sidebarWidth = sidebarCollapsed
    ? Math.round(72 + Math.max(0, iconScale - 1) * 28)
    : expandedBaseWidth + Math.round(Math.max(0, iconScale - 1) * 32);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const setFullscreen = usePlayerStore((s) => s.setFullscreen);

  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  useEffect(() => {
    useFeedCacheStore.getState().hydrateFromStorage();
    useDashboardStore.getState().hydrateFromStorage();
    usePlayerStore.getState().hydratePreferences();
    usePersonalVaultStore.getState().hydrate();
    const unsubAuth = initAuth();
    const unsubPwa = initPwa();
    void refreshOffline();
    const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '');
    if (apiUrl) {
      void fetch(`${apiUrl}/health`).catch(() => {});
    }
    return () => {
      unsubAuth();
      unsubPwa();
    };
  }, [initAuth, initPwa, refreshOffline]);

  useEffect(() => {
    void usePersonalVaultStore.getState().syncWithSupabase(user?.id ?? null);
    if (user) {
      void refreshLibrary();
      // Periodic 3-minute heartbeat for live admin analytics
      const sendHeartbeat = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        void api.telemetrySession('heartbeat').catch(() => {});
      };
      sendHeartbeat();
      const timer = window.setInterval(sendHeartbeat, 3 * 60_000);
      return () => window.clearInterval(timer);
    } else {
      clearLocalState();
    }
  }, [user, refreshLibrary, clearLocalState]);

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#09090d] text-white selection:bg-white/25">
      <AuralisIntroSplash />
      <DashboardThemeSync />
      <AmbientMoodCanvas />
      <AmbientMeshLayer variant="workspace" />
      <AudioEngine />

      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        {/* Slim Collapsible Left Sidebar */}
        <motion.aside
          animate={{ width: sidebarWidth }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className="hidden h-full shrink-0 flex-col border-r border-white/10 bg-black/28 px-3 py-4 backdrop-blur-2xl md:flex"
        >
          <div className="mb-6 flex items-center justify-between px-2">
            <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
              <BrandLogo size={32} accentColor={accentColor} />
              {!sidebarCollapsed && (
                <span className="truncate text-base font-bold tracking-tight text-white">
                  {APP_NAME}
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
                  className={`auralis-nav-tab relative flex items-center rounded-2xl font-medium transition-colors ${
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
                    className="auralis-nav-icon relative z-10 shrink-0"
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
            <button
              type="button"
              onClick={() => {
                toggleEditMode(pathname === '/' ? !editMode : true);
                if (pathname !== '/') {
                  router.push('/');
                }
              }}
              title="Customise Dashboard Layout & Sizes"
              className={`auralis-nav-tab flex w-full items-center rounded-2xl font-medium transition ${
                editMode && pathname === '/'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-white/65 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <SlidersHorizontal
                className="auralis-nav-icon shrink-0"
                style={{ color: editMode && pathname === '/' ? '#34d399' : accentColor }}
              />
              {!sidebarCollapsed && <span className="truncate">Customise</span>}
            </button>

            {installPrompt && !isInstalled && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                title="Install App"
                className="auralis-nav-tab flex w-full items-center rounded-2xl font-medium text-emerald-300 transition hover:bg-emerald-500/15"
              >
                <Download className="auralis-nav-icon shrink-0" />
                {!sidebarCollapsed && <span className="truncate">Install App</span>}
              </button>
            )}

            {isAdmin && (
              <Link
                href="/admin"
                title="Owner Admin"
                className={`auralis-nav-tab flex items-center rounded-2xl font-medium transition ${
                  pathname.startsWith('/admin')
                    ? 'bg-white/12 text-white'
                    : 'text-white/55 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <ShieldCheck className="auralis-nav-icon shrink-0" style={{ color: accentColor }} />
                {!sidebarCollapsed && <span className="truncate">Owner Admin</span>}
              </Link>
            )}

            <button
              type="button"
              onClick={() => setFeedbackModalOpen(true)}
              title="Give Feedback"
              className="auralis-nav-tab flex w-full items-center rounded-2xl font-medium text-white/65 transition hover:bg-white/[0.08] hover:text-white"
            >
              <MessageSquarePlus
                className="auralis-nav-icon shrink-0"
                style={{ color: accentColor }}
              />
              {!sidebarCollapsed && <span className="truncate">Give Feedback</span>}
            </button>

            {!sidebarCollapsed && (
              <div className="px-3 pt-2 text-[11px] text-white/35">
                <div className="truncate">Built by {DEVELOPER_NAME}</div>
                {(DEVELOPER_GITHUB || DEVELOPER_EMAIL) && (
                  <div className="mt-0.5 flex items-center gap-2 text-[10px] text-white/45">
                    {DEVELOPER_GITHUB && (
                      <a
                        href={DEVELOPER_GITHUB}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:text-white hover:underline"
                      >
                        GitHub
                      </a>
                    )}
                    {DEVELOPER_EMAIL && (
                      <a
                        href={`mailto:${DEVELOPER_EMAIL}`}
                        className="hover:text-white hover:underline"
                      >
                        Email
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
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

            <div className="flex items-center gap-2 sm:gap-2.5">
              <PomodoroControl compact />
              <div className="hidden sm:block">
                <MoodPill />
              </div>

              <button
                type="button"
                onClick={() => useAuthStore.getState().setShortcutsModalOpen(true)}
                title="Keyboard Shortcuts (?)"
                aria-label="Keyboard Shortcuts"
                className="hidden h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/65 transition hover:bg-white/[0.12] hover:text-white sm:inline-flex"
              >
                <HelpCircle size={15} />
              </button>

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
          <main className="flex-1 overflow-y-auto px-4 pt-5 pb-40 sm:px-8 md:py-6">
            {(() => {
              const circadian =
                circadianMoodEnabled &&
                moodTheme === 'adaptive' &&
                !manualThemeTouched &&
                moodOverride === null &&
                !hasManualMoodOverride &&
                !circadianPillDismissed
                  ? getCircadianTheme()
                  : null;
              if (!circadian || circadian.period !== 'late_night' || !circadian.pillText) {
                return null;
              }
              return (
                <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-indigo-400/20 bg-indigo-950/35 px-3.5 py-2 text-xs text-indigo-100 backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMoodOverride('chill');
                      setActiveMoodChip('late_night');
                      dismissCircadianPill();
                      if (pathname !== '/') router.push('/');
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-white"
                  >
                    <Moon size={14} className="shrink-0 text-indigo-300" />
                    <span className="truncate font-medium">{circadian.pillText}</span>
                    <span className="hidden rounded-full bg-indigo-400/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-200 sm:inline">
                      Play Late Night Chill
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={dismissCircadianPill}
                    aria-label="Dismiss late night banner"
                    className="rounded-full p-1 text-indigo-200/70 hover:bg-white/10 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })()}
            {children}
          </main>
        </div>

        {/* Collapsible Right Drawer (Queue + Synced Lyrics) */}
        <RightDrawer />
      </div>

      {/* Floating Mobile Mini-Player (< md) */}
      {currentTrack && (
        <div className="fixed inset-x-3 bottom-[4.65rem] z-30 md:hidden">
          <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#101118]/85 px-3 py-2 shadow-2xl backdrop-blur-2xl">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setFullscreen(true)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <img
                  src={upgradeThumbnail(currentTrack.thumbnail, 120)}
                  alt={currentTrack.title}
                  className="h-10 w-10 shrink-0 rounded-xl bg-white/10 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">
                    {currentTrack.title}
                  </div>
                  <div className="truncate text-[11px] text-white/55">
                    {formatArtists(currentTrack.artists)}
                  </div>
                </div>
              </button>

              <HeartBurstButton
                liked={likedIds.has(currentTrack.id)}
                accentColor={accentColor}
                size={16}
                onClick={() => void toggleLike(currentTrack)}
              />
              <RepeatToggleButton size={14} className="p-1.5" />
              <button
                type="button"
                onClick={togglePlay}
                aria-label="Play or Pause"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black"
              >
                {isPlaying ? (
                  <Pause size={15} fill="currentColor" />
                ) : (
                  <Play size={15} fill="currentColor" className="ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void nextTrack()}
                aria-label="Next Track"
                className="p-1.5 text-white/80"
              >
                <SkipForward size={16} fill="currentColor" />
              </button>
              <SongActionMenu track={currentTrack} size={15} />
            </div>
            {/* Thin live progress bar */}
            <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${
                    (duration || currentTrack.duration || 0) > 0
                      ? Math.min(100, (currentTime / (duration || currentTrack.duration || 1)) * 100)
                      : 0
                  }%`,
                  backgroundColor: accentColor,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Mobile Navigation"
        className="auralis-bottom-nav fixed inset-x-0 bottom-0 z-30 flex items-center justify-around overflow-hidden border-t border-white/10 bg-[#0b0b11]/85 px-1.5 backdrop-blur-2xl md:hidden"
      >
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`auralis-bottom-tab relative flex flex-col items-center gap-1 rounded-2xl font-medium transition ${
                isActive ? 'text-white' : 'text-white/55'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-nav-pill"
                  transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                  className="absolute inset-0 rounded-2xl bg-white/[0.09]"
                />
              )}
              <Icon
                className="auralis-nav-icon relative z-10 max-h-7 max-w-7"
                style={isActive ? { color: accentColor } : undefined}
              />
              <span className="relative z-10 max-w-[64px] truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Bottom Persistent Player Bar (Desktop >= md) */}
      <PlayerBar />

      {/* Overlays */}
      <NowPlayingCinema />
      <EyesFreeGestureOverlay />
      <HandoffBanner />
      <CommandPaletteModal />
      <KeyboardShortcutsModal />
      <AuthModal />
      <FeedbackModal />
      <SongMemoryPill />
      <SongNoteModal />
      <PlaylistPickerModal />
      <ToastViewport />
    </div>
  );
}
