'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  Compass,
  Disc3,
  Heart,
  Home,
  Keyboard,
  Library,
  MessageSquarePlus,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  Wand2,
  X,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { MOOD_THEMES } from '@/lib/moodEngine';
import { formatArtists, upgradeThumbnail, type MoodType, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { APP_NAME } from '@/config/brand';
import { BrandLogo } from './BrandLogo';

const NAV_COMMANDS = [
  { href: '/', label: 'Go to Home', icon: Home },
  { href: '/explore', label: 'Go to Explore Charts', icon: Compass },
  { href: '/search', label: 'Go to Search', icon: Search },
  { href: '/library', label: 'Go to Library', icon: Library },
  { href: '/flow', label: 'Open Music Flow', icon: Heart },
  { href: '/spotify', label: 'Spotify Sync & URL Import', icon: Disc3 },
  { href: '/ai', label: 'AI Playlist Generator', icon: Wand2 },
  { href: '/stats', label: 'Listening Stats', icon: TrendingUp },
];

export function CommandPaletteModal() {
  const router = useRouter();
  const open = useAuthStore((s) => s.commandPaletteOpen);
  const setOpen = useAuthStore((s) => s.setCommandPaletteOpen);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const setMoodOverride = usePlayerStore((s) => s.setMoodOverride);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SongItem[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    const t = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.search(trimmed, 'SONG');
        setResults(res.items.filter((i): i is SongItem => i.type === 'song').slice(0, 7));
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 260);
    return () => window.clearTimeout(t);
  }, [query, open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 pt-[12vh] px-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-3xl border border-white/15 bg-[#121218]/92 shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
              <Search size={18} className="text-white/50" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false);
                  if (e.key === 'Enter' && query.trim() && results.length === 0) {
                    setOpen(false);
                    router.push(`/search?q=${encodeURIComponent(query.trim())}`);
                  }
                }}
                placeholder="Search any song, artist, or switch mood..."
                className="flex-1 bg-transparent text-sm text-white placeholder-white/40 outline-none"
              />
              {searching && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-white" />
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1 text-white/45 hover:bg-white/10 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-4 space-y-5">
              {results.length > 0 && (
                <div>
                  <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-white/40">
                    Instant Play
                  </div>
                  <div className="space-y-1">
                    {results.map((song, idx) => (
                      <button
                        key={song.id}
                        type="button"
                        onClick={() => {
                          void playTrack(song, results, idx);
                          setOpen(false);
                        }}
                        className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition hover:bg-white/[0.08]"
                      >
                        <img
                          src={upgradeThumbnail(song.thumbnail, 120)}
                          alt={song.title}
                          className="h-10 w-10 rounded-xl object-cover bg-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-white">{song.title}</div>
                          <div className="truncate text-xs text-white/50">
                            {formatArtists(song.artists)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-white/40">
                  Switch Emotional Mood
                </div>
                <div className="flex flex-wrap gap-2 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMoodOverride(null);
                      setOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white/85 hover:bg-white/15"
                  >
                    <Sparkles size={12} style={{ color: accentColor }} />
                    <span>Auto Detect</span>
                  </button>
                  {(Object.keys(MOOD_THEMES) as MoodType[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setMoodOverride(m);
                        setOpen(false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/75 hover:bg-white/12 hover:text-white"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: MOOD_THEMES[m].accentHex }}
                      />
                      <span>{MOOD_THEMES[m].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-white/40">
                  Navigate
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {NAV_COMMANDS.map((cmd) => {
                    const Icon = cmd.icon;
                    return (
                      <button
                        key={cmd.href}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          router.push(cmd.href);
                        }}
                        className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-left text-xs font-medium text-white/75 transition hover:bg-white/[0.08] hover:text-white"
                      >
                        <Icon size={15} className="text-white/50" />
                        <span>{cmd.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function AuthModal() {
  const open = useAuthStore((s) => s.authModalOpen);
  const setOpen = useAuthStore((s) => s.setAuthModalOpen);
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const refreshLibrary = useLibraryStore((s) => s.refreshAll);

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);

    if (mode === 'signin') {
      const res = await signIn(email.trim(), password);
      if (res.error) setError(res.error);
      else void refreshLibrary();
    } else {
      const res = await signUp(email.trim(), password);
      if (res.error) setError(res.error);
      else if (res.needsVerification) {
        setNotice('Account created! Check your inbox to verify your email.');
      } else {
        void refreshLibrary();
      }
    }
    setLoading(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/15 bg-[#121218]/95 p-6 shadow-2xl backdrop-blur-2xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <BrandLogo size={38} />
                <div>
                  <h3 className="text-base font-semibold text-white">
                    {mode === 'signin' ? `Sign in to ${APP_NAME}` : `Create ${APP_NAME} Account`}
                  </h3>
                  <p className="text-xs text-white/50">
                    Sync playlists, liked songs, stats & Spotify session
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1.5 text-white/45 hover:bg-white/10 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-white/65">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@college.edu"
                  className="w-full rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-sm text-white placeholder-white/35 outline-none focus:border-white/35"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-white/65">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-sm text-white placeholder-white/35 outline-none focus:border-white/35"
                />
              </div>

              {error && (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}
              {notice && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-2xl bg-white py-2.5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
              >
                {loading ? 'Please wait...' : mode === 'signin' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <div className="mt-4 text-center text-xs text-white/50">
              {mode === 'signin' ? (
                <>
                  New to Echo?{' '}
                  <button
                    type="button"
                    onClick={() => setMode('signup')}
                    className="font-semibold text-white hover:underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setMode('signin')}
                    className="font-semibold text-white hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function FeedbackModal() {
  const pathname = usePathname();
  const open = useAuthStore((s) => s.feedbackModalOpen);
  const setOpen = useAuthStore((s) => s.setFeedbackModalOpen);
  const user = useAuthStore((s) => s.user);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);

  const [category, setCategory] = useState('bug');
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setOpen(false);
      setAuthModalOpen(true);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.submitFeedback({
        category,
        rating,
        message: message.trim(),
        current_track_id: currentTrack?.id ?? null,
        device_info: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        page_url: pathname,
      });
      setDone(true);
      setMessage('');
      window.setTimeout(() => {
        setDone(false);
        setOpen(false);
      }, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send feedback');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/15 bg-[#121218]/95 p-6 shadow-2xl backdrop-blur-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/10">
                  <MessageSquarePlus size={17} className="text-white" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">Beta Feedback</h3>
                  <p className="text-xs text-white/50">
                    Spot a bug or want a feature? Tell us directly.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1.5 text-white/45 hover:bg-white/10 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {done ? (
              <div className="py-10 text-center">
                <p className="text-base font-semibold text-emerald-300">
                  Thank you! Feedback received.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex gap-2">
                  {[
                    { id: 'bug', label: 'Bug' },
                    { id: 'feature', label: 'Feature' },
                    { id: 'playback', label: 'Audio' },
                    { id: 'ui', label: 'Design' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`flex-1 rounded-2xl py-2 text-xs font-medium transition ${
                        category === cat.id
                          ? 'bg-white text-black'
                          : 'bg-white/[0.06] text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-white/60">Experience Rating</div>
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        className="rounded-xl p-1.5 transition hover:bg-white/10"
                      >
                        <Star
                          size={18}
                          className={star <= rating ? 'text-amber-400 fill-amber-400' : 'text-white/25'}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <textarea
                    required
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="What happened, or what would make Echo feel even better?"
                    className="w-full resize-none rounded-2xl border border-white/12 bg-white/[0.05] p-3.5 text-sm text-white placeholder-white/35 outline-none focus:border-white/35"
                  />
                </div>

                {!user && (
                  <p className="text-xs text-amber-300/90">
                    You will be prompted to sign in before submitting feedback.
                  </p>
                )}

                {error && (
                  <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-2xl bg-white py-2.5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                >
                  {submitting ? 'Sending...' : user ? 'Submit Feedback' : 'Sign In & Submit'}
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const SHORTCUT_ITEMS: Array<{ keys: string; desc: string }> = [
  { keys: 'Space', desc: 'Play / Pause playback' },
  { keys: 'J  or  ←', desc: 'Rewind 10 seconds' },
  { keys: 'L  or  →', desc: 'Forward 10 seconds' },
  { keys: 'Shift + N', desc: 'Next track in queue' },
  { keys: 'Shift + P', desc: 'Previous track / restart' },
  { keys: 'M', desc: 'Mute / Unmute audio' },
  { keys: 'S', desc: 'Toggle Shuffle' },
  { keys: 'R', desc: 'Cycle Repeat mode (Off / All / 1)' },
  { keys: 'F', desc: 'Toggle Full-Screen Cinema Player' },
  { keys: '↑  /  ↓', desc: 'Adjust volume up / down' },
  { keys: 'Ctrl + K', desc: 'Focus Search & Command Palette' },
  { keys: '?', desc: 'Open / Close this shortcuts guide' },
];

export function KeyboardShortcutsModal() {
  const open = useAuthStore((s) => s.shortcutsModalOpen);
  const setOpen = useAuthStore((s) => s.setShortcutsModalOpen);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#12131c]/95 p-6 shadow-2xl backdrop-blur-2xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/10"
                  style={{ color: accentColor }}
                >
                  <Keyboard size={18} />
                </span>
                <div>
                  <h3 className="text-base font-bold text-white">Keyboard Shortcuts</h3>
                  <p className="text-xs text-white/50">Control Auralis at the speed of thought</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1.5 text-white/45 hover:bg-white/10 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {SHORTCUT_ITEMS.map((item) => (
                <div
                  key={item.keys}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5"
                >
                  <span className="text-xs text-white/75">{item.desc}</span>
                  <kbd className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
