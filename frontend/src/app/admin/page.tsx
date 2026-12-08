'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Clock,
  Disc3,
  Eye,
  LogOut,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import type {
  AdminActivityEvent,
  AdminOverview,
  AdminUserDetail,
  AdminUserSummary,
  BetaFeedbackRow,
} from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlayerStore } from '@/store/usePlayerStore';

function formatHoursFromMs(ms: number): string {
  const hrs = ms / 3_600_000;
  if (hrs < 0.1) return `${Math.round(ms / 60_000)}m`;
  return `${hrs.toFixed(1)}h`;
}

export default function AdminControlCenterPage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const initialized = useAuthStore((s) => s.initialized);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [tab, setTab] = useState<'users' | 'activity' | 'feedback'>('users');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [activity, setActivity] = useState<AdminActivityEvent[]>([]);
  const [feedback, setFeedback] = useState<BetaFeedbackRow[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inspectedUser, setInspectedUser] = useState<AdminUserDetail | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, usr, act, fb] = await Promise.all([
        api.adminOverview(),
        api.adminUsers(),
        api.adminActivity(),
        api.adminListFeedback(),
      ]);
      setOverview(ov);
      setUsers(usr.users);
      setActivity(act.activity);
      setFeedback(fb.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Owner Admin data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && isAdmin) {
      void loadAll();
    } else if (initialized) {
      setLoading(false);
    }
  }, [user, isAdmin, initialized, loadAll]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        (u.last_device ?? '').toLowerCase().includes(q),
    );
  }, [users, searchQuery]);

  const handleInspect = async (userId: string) => {
    setInspectLoading(true);
    try {
      const detail = await api.adminUserDetail(userId);
      setInspectedUser(detail);
    } catch {
      // Ignore error
    } finally {
      setInspectLoading(false);
    }
  };

  const handleControl = async (
    userId: string,
    action: 'suspend' | 'unsuspend' | 'signout',
  ) => {
    setActionBusyId(userId);
    try {
      const res = await api.adminUserControl(userId, action);
      if (action === 'suspend' || action === 'unsuspend') {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === userId ? { ...u, banned_until: res.banned_until ?? null } : u,
          ),
        );
        if (inspectedUser?.user.id === userId) {
          setInspectedUser((prev) =>
            prev
              ? {
                  ...prev,
                  user: { ...prev.user, banned_until: res.banned_until ?? null },
                }
              : null,
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'User action failed');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleUpdateFeedbackStatus = async (id: string, status: string) => {
    try {
      const res = await api.adminUpdateFeedback(id, status);
      setFeedback((prev) => prev.map((f) => (f.id === id ? res.feedback : f)));
    } catch {
      // Ignore
    }
  };

  if (!user) {
    return (
      <div className="mx-auto my-14 flex max-w-md flex-col items-center rounded-3xl border border-white/12 bg-white/[0.04] p-10 text-center backdrop-blur-2xl">
        <ShieldCheck size={36} className="mb-4 text-white/55" />
        <h1 className="text-xl font-bold text-white">Owner Admin Control Center</h1>
        <p className="mt-2 text-sm text-white/60">
          Sign in with your configured owner `ADMIN_EMAIL` account to view analytics and manage users.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="mt-6 rounded-full bg-white px-6 py-2.5 text-xs font-semibold text-black"
        >
          Sign In
        </button>
      </div>
    );
  }

  if (initialized && !isAdmin && !loading) {
    return (
      <div className="mx-auto my-14 flex max-w-md flex-col items-center rounded-3xl border border-red-500/25 bg-red-500/10 p-10 text-center backdrop-blur-2xl">
        <ShieldAlert size={36} className="mb-4 text-red-300" />
        <h1 className="text-xl font-bold text-white">Access Denied</h1>
        <p className="mt-2 text-sm text-white/70">
          Signed in as <span className="font-semibold text-white">{user.email}</span>, which does not match backend <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">ADMIN_EMAIL</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/45">
            <ShieldCheck size={14} style={{ color: accentColor }} />
            <span>Owner Analytics & Control</span>
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
            Admin Control Center
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white/85 hover:bg-white/[0.12]"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-white/12 bg-white/[0.045] p-5 backdrop-blur-2xl">
          <Users size={18} style={{ color: accentColor }} className="mb-2.5" />
          <div className="text-3xl font-extrabold text-white">
            {overview?.totalUsers ?? '—'}
          </div>
          <div className="mt-1 text-xs text-white/55">
            Total Users • {overview?.spotifyConnectedCount ?? 0} Spotify linked
          </div>
        </div>

        <div className="rounded-3xl border border-white/12 bg-white/[0.045] p-5 backdrop-blur-2xl">
          <UserCheck size={18} className="mb-2.5 text-sky-400" />
          <div className="text-3xl font-extrabold text-white">
            {overview ? `${overview.newSignups24h} / ${overview.newSignups7d}` : '—'}
          </div>
          <div className="mt-1 text-xs text-white/55">
            New Sign-Ups (24h / 7d) • {overview?.signInsToday ?? 0} logins today
          </div>
        </div>

        <div className="rounded-3xl border border-white/12 bg-white/[0.045] p-5 backdrop-blur-2xl">
          <span className="mb-3 inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Live
            </span>
          </span>
          <div className="text-3xl font-extrabold text-white">
            {overview?.onlineNow ?? '—'}
          </div>
          <div className="mt-1 text-xs text-white/55">
            Active in last 10 mins
          </div>
        </div>

        <div className="rounded-3xl border border-white/12 bg-white/[0.045] p-5 backdrop-blur-2xl">
          <Clock size={18} className="mb-2.5 text-amber-300" />
          <div className="text-3xl font-extrabold text-white">
            {overview ? `${overview.totalListenHours}h` : '—'}
          </div>
          <div className="mt-1 text-xs text-white/55">
            Total Listening • {overview?.totalPlays ?? 0} completed plays
          </div>
        </div>
      </div>

      {/* Global Top Songs Strip */}
      {overview && overview.topSongs.length > 0 && (
        <section className="rounded-3xl border border-white/10 bg-white/[0.035] p-5 backdrop-blur-xl">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Disc3 size={15} style={{ color: accentColor }} />
            <span>Top Played Tracks Across All Users</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {overview.topSongs.slice(0, 5).map((song, idx) => (
              <div
                key={song.track_key}
                className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-black/25 p-2.5"
              >
                <span className="text-xs font-bold text-white/40">{idx + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">{song.title}</div>
                  <div className="truncate text-[11px] text-white/50">
                    {song.artist} • {song.play_count} plays
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.05] p-1">
          {[
            { id: 'users' as const, label: `Users & Usage (${users.length})`, icon: Users },
            { id: 'activity' as const, label: 'Live Activity Feed', icon: Activity },
            {
              id: 'feedback' as const,
              label: `Beta Feedback (${overview?.openFeedbackCount ?? feedback.length})`,
              icon: MessageSquare,
            },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition ${
                  tab === t.id ? 'bg-white text-black' : 'text-white/65 hover:text-white'
                }`}
              >
                <Icon size={13} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'users' && (
          <div className="flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.05] px-3.5 py-1.5">
            <Search size={13} className="text-white/45" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter users by email or ID..."
              className="w-56 bg-transparent text-xs text-white placeholder-white/40 outline-none"
            />
          </div>
        )}
      </div>

      {/* Tab Content */}
      {tab === 'users' && (
        <div className="overflow-x-auto rounded-3xl border border-white/12 bg-white/[0.035] backdrop-blur-2xl">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-white/45">
              <tr>
                <th className="px-4 py-3.5">User</th>
                <th className="px-4 py-3.5">Joined</th>
                <th className="px-4 py-3.5">Last Sign-In</th>
                <th className="px-4 py-3.5">Plays / Time</th>
                <th className="px-4 py-3.5">Library</th>
                <th className="px-4 py-3.5 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredUsers.map((u) => {
                const isBanned = Boolean(u.banned_until && Date.parse(u.banned_until) > Date.now());
                return (
                  <tr key={u.id} className="hover:bg-white/[0.04]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            u.is_online
                              ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                              : 'bg-white/20'
                          }`}
                          title={u.is_online ? 'Online now' : 'Offline'}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-medium text-white">
                            <span className="truncate max-w-[200px]">{u.email}</span>
                            {u.spotify_connected && (
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                                Spotify
                              </span>
                            )}
                            {isBanned && (
                              <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] text-red-300">
                                Suspended
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-white/40 max-w-[220px]">
                            {u.id}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-white/65">
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-white/65">
                      {u.last_sign_in_at
                        ? new Date(u.last_sign_in_at).toLocaleString()
                        : 'Never'}
                    </td>
                    <td className="px-4 py-3 text-white/80">
                      {u.total_plays} plays • {formatHoursFromMs(u.total_listen_ms)}
                    </td>
                    <td className="px-4 py-3 text-white/65">
                      {u.liked_count} likes • {u.playlist_count} playlists
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleInspect(u.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-white hover:bg-white/15"
                        >
                          <Eye size={12} />
                          <span>Inspect</span>
                        </button>
                        {!u.is_self && (
                          <button
                            type="button"
                            disabled={actionBusyId === u.id}
                            onClick={() =>
                              void handleControl(u.id, isBanned ? 'unsuspend' : 'suspend')
                            }
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                              isBanned
                                ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                : 'bg-red-500/15 text-red-200 hover:bg-red-500/30'
                            }`}
                          >
                            <ShieldOff size={12} />
                            <span>{isBanned ? 'Unsuspend' : 'Suspend'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-white/45">
                    No matching users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'activity' && (
        <div className="space-y-2 rounded-3xl border border-white/12 bg-white/[0.035] p-4 backdrop-blur-2xl">
          {activity.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-2.5 text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    ev.type === 'signup'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : ev.type === 'login'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-white/12 text-white/80'
                  }`}
                >
                  {ev.type}
                </span>
                <span className="font-semibold text-white truncate max-w-[180px]">
                  {ev.email}
                </span>
                <span className="text-white/70 truncate">{ev.detail}</span>
              </div>
              <span className="text-[11px] text-white/45">
                {new Date(ev.timestamp).toLocaleString()}
              </span>
            </div>
          ))}
          {activity.length === 0 && (
            <div className="py-10 text-center text-sm text-white/45">No activity logged yet.</div>
          )}
        </div>
      )}

      {tab === 'feedback' && (
        <div className="space-y-3">
          {feedback.map((fb) => (
            <div
              key={fb.id}
              className="rounded-3xl border border-white/12 bg-white/[0.045] p-5 backdrop-blur-xl space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-white">
                    {fb.category}
                  </span>
                  {fb.rating !== null && (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-300">
                      <Star size={12} fill="currentColor" />
                      {fb.rating}/5
                    </span>
                  )}
                  <span className="text-xs text-white/45">
                    {new Date(fb.created_at).toLocaleString()}
                  </span>
                </div>
                <select
                  value={fb.status}
                  onChange={(e) => void handleUpdateFeedbackStatus(fb.id, e.target.value)}
                  className="rounded-full border border-white/15 bg-black/50 px-3 py-1 text-xs text-white outline-none"
                >
                  {['open', 'in_progress', 'resolved', 'closed'].map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-sm text-white/90">{fb.message}</p>
            </div>
          ))}
          {feedback.length === 0 && (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-10 text-center text-sm text-white/45">
              No beta feedback submitted yet.
            </div>
          )}
        </div>
      )}

      {/* Inspect User Side Drawer */}
      <AnimatePresence>
        {(inspectedUser || inspectLoading) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setInspectedUser(null)}
            className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
          >
            <motion.div
              initial={{ x: 420 }}
              animate={{ x: 0 }}
              exit={{ x: 420 }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="h-full w-full max-w-lg overflow-y-auto border-l border-white/15 bg-[#111117]/95 p-6 shadow-2xl backdrop-blur-2xl space-y-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-white/45">
                    User Inspector
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-white">
                    {inspectedUser?.user.email ?? 'Loading...'}
                  </h2>
                  {inspectedUser && (
                    <p className="text-xs text-white/45">{inspectedUser.user.id}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedUser(null)}
                  className="rounded-full p-1.5 text-white/55 hover:bg-white/10 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              {inspectedUser && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleControl(inspectedUser.user.id, 'signout')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs text-white hover:bg-white/15"
                    >
                      <LogOut size={12} />
                      <span>Force Sign Out</span>
                    </button>
                    {inspectedUser.user.id !== user.id && (
                      <button
                        type="button"
                        onClick={() => {
                          const banned = Boolean(
                            inspectedUser.user.banned_until &&
                              Date.parse(inspectedUser.user.banned_until) > Date.now(),
                          );
                          void handleControl(
                            inspectedUser.user.id,
                            banned ? 'unsuspend' : 'suspend',
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-3.5 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/30"
                      >
                        <ShieldOff size={12} />
                        <span>
                          {inspectedUser.user.banned_until &&
                          Date.parse(inspectedUser.user.banned_until) > Date.now()
                            ? 'Unsuspend Account'
                            : 'Suspend Account'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Session Logs */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white/50">
                      Recent Sessions ({inspectedUser.sessions.length})
                    </h3>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {inspectedUser.sessions.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                        >
                          <div className="flex justify-between text-white/85">
                            <span className="font-semibold uppercase text-[10px]">
                              {s.event_type}
                            </span>
                            <span className="text-white/45">
                              {new Date(s.created_at).toLocaleString()}
                            </span>
                          </div>
                          {s.device_info && (
                            <p className="mt-1 truncate text-[10px] text-white/40">
                              {s.device_info}
                            </p>
                          )}
                        </div>
                      ))}
                      {inspectedUser.sessions.length === 0 && (
                        <p className="text-xs text-white/40">No session telemetry yet.</p>
                      )}
                    </div>
                  </div>

                  {/* Recent Played Tracks */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white/50">
                      Recent Played Tracks ({inspectedUser.recentTracks.length})
                    </h3>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {inspectedUser.recentTracks.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                        >
                          <span className="truncate font-medium text-white max-w-[240px]">
                            {t.title}
                          </span>
                          <span className="text-[11px] text-white/45">
                            {new Date(t.played_at).toLocaleString()}
                          </span>
                        </div>
                      ))}
                      {inspectedUser.recentTracks.length === 0 && (
                        <p className="text-xs text-white/40">No tracks played yet.</p>
                      )}
                    </div>
                  </div>

                  {/* User Playlists */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white/50">
                      Playlists ({inspectedUser.playlists.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {inspectedUser.playlists.map((p) => (
                        <span
                          key={p.id}
                          className="rounded-full border border-white/12 bg-white/[0.05] px-3 py-1 text-xs text-white/80"
                        >
                          {p.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
