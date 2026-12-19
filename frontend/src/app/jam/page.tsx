'use client';

import { ArrowRight, Plus, Radio, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createJamRoomId, useJamStore } from '@/store/useJamStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export default function JamLandingPage() {
  const router = useRouter();
  const accentColor = usePlayerStore((s) => s.getAccentColor());
  const activeRoomId = useJamStore((s) => s.roomId);
  const participants = useJamStore((s) => s.participants);
  const [joinInput, setJoinInput] = useState('');

  const handleStartNew = () => {
    const newId = createJamRoomId();
    router.push(`/jam/${encodeURIComponent(newId)}?host=1`);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) return;
    // Extract roomId if user pasted a full URL
    let code = raw;
    try {
      if (raw.includes('/jam/')) {
        const parts = raw.split('/jam/');
        code = parts[parts.length - 1].split('?')[0].replace(/\/+$/, '');
      }
    } catch {
      code = raw;
    }
    if (!code) return;
    router.push(`/jam/${encodeURIComponent(code)}`);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16">
      <div className="rounded-[2rem] border border-white/12 bg-white/[0.045] p-8 backdrop-blur-2xl">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/50">
          <Radio size={14} style={{ color: accentColor }} />
          <span>Live Listening Rooms</span>
        </div>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Auralis Jam
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/65">
          Listen together in real time. Share one link with friends to sync tracks, add songs to the live Jam queue, and drop emoji reactions together.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleStartNew}
            className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-black shadow-lg transition hover:brightness-110"
            style={{ backgroundColor: accentColor }}
          >
            <Plus size={16} />
            <span>Start a Live Jam</span>
          </button>

          {activeRoomId && (
            <button
              type="button"
              onClick={() => router.push(`/jam/${encodeURIComponent(activeRoomId)}`)}
              className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-5 py-3 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              <Users size={15} />
              <span>
                Return to Active Jam ({activeRoomId}) • {participants.length} online
              </span>
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={handleJoin}
        className="flex flex-col gap-3 rounded-3xl border border-white/12 bg-white/[0.04] p-6 backdrop-blur-xl sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={joinInput}
          onChange={(e) => setJoinInput(e.target.value)}
          placeholder="Paste a Jam link or room code to join..."
          className="flex-1 rounded-2xl border border-white/12 bg-black/30 px-4 py-3 text-sm text-white placeholder-white/40 outline-none focus:border-white/35"
        />
        <button
          type="submit"
          disabled={!joinInput.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-45"
        >
          <span>Join Room</span>
          <ArrowRight size={14} />
        </button>
      </form>
    </div>
  );
}
