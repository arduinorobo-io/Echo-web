'use client';

import { ShieldCheck, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { BetaFeedbackRow } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';

const STATUS_OPTIONS = ['open', 'in_progress', 'resolved', 'closed'];

export default function AdminFeedbackPage() {
  const user = useAuthStore((s) => s.user);
  const [items, setItems] = useState<BetaFeedbackRow[]>([]);
  const [filterStatus, setFilterStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (status?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminListFeedback(status || undefined);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin feedback');
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      void load(filterStatus);
    } else {
      setLoading(false);
    }
  }, [user?.id, filterStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateStatus = async (id: string, status: string) => {
    try {
      const res = await api.adminUpdateFeedback(id, status);
      setItems((prev) => prev.map((it) => (it.id === id ? res.feedback : it)));
    } catch {
      // Ignore error
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/45">
            <ShieldCheck size={14} />
            <span>Owner Console</span>
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
            Beta Tester Feedback
          </h1>
        </div>

        <div className="flex gap-2">
          {['', ...STATUS_OPTIONS].map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition ${
                filterStatus === st
                  ? 'bg-white text-black'
                  : 'border border-white/12 bg-white/[0.05] text-white/70 hover:bg-white/10'
              }`}
            >
              {st ? st.replace('_', ' ') : 'All'}
            </button>
          ))}
        </div>
      </div>

      {!user ? (
        <div className="rounded-3xl border border-white/12 bg-white/[0.04] p-10 text-center text-sm text-white/60">
          Sign in with the owner `ADMIN_EMAIL` account to view beta feedback reports.
        </div>
      ) : error ? (
        <div className="rounded-3xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
          {error}
        </div>
      ) : loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-3xl bg-white/[0.05] animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-12 text-center text-sm text-white/50">
          No feedback reports in this view.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((fb) => (
            <div
              key={fb.id}
              className="rounded-3xl border border-white/12 bg-white/[0.045] p-5 backdrop-blur-xl space-y-3"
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
                  onChange={(e) => void updateStatus(fb.id, e.target.value)}
                  className="rounded-full border border-white/15 bg-black/50 px-3 py-1 text-xs text-white outline-none"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-sm text-white/90 leading-relaxed">{fb.message}</p>

              <div className="flex flex-wrap gap-4 text-[11px] text-white/40">
                {fb.page_url && <span>Page: {fb.page_url}</span>}
                {fb.current_track_id && <span>Track ID: {fb.current_track_id}</span>}
                {fb.device_info && <span className="truncate max-w-md">{fb.device_info}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
