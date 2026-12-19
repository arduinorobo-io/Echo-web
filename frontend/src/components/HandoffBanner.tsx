'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, MonitorSmartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  fetchOtherDevicePlaybackSession,
  type RemotePlaybackSession,
} from '@/lib/deviceSession';
import { formatDuration, upgradeThumbnail } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlayerStore } from '@/store/usePlayerStore';

const DISMISSED_KEY_PREFIX = 'auralis_handoff_dismissed_v1_';

export function HandoffBanner() {
  const user = useAuthStore((s) => s.user);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [session, setSession] = useState<RemotePlaybackSession | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      setSession(null);
      return;
    }

    let cancelled = false;
    const check = async () => {
      const remote = await fetchOtherDevicePlaybackSession(user.id);
      if (cancelled || !remote) return;

      // Avoid prompting if user already dismissed this exact snapshot
      if (typeof window !== 'undefined') {
        try {
          const prevDismissed = window.sessionStorage.getItem(
            `${DISMISSED_KEY_PREFIX}${remote.device_id}:${remote.updated_at}`
          );
          if (prevDismissed === '1') return;
        } catch {
          // ignore
        }
      }

      setDismissed(false);
      setSession(remote);
    };

    void check();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Hide automatically if user already resumed that same track here
  useEffect(() => {
    if (session && currentTrack?.id === session.current_track.id) {
      setSession(null);
    }
  }, [currentTrack?.id, session]);

  const handleDismiss = () => {
    if (session && typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(
          `${DISMISSED_KEY_PREFIX}${session.device_id}:${session.updated_at}`,
          '1'
        );
      } catch {
        // ignore
      }
    }
    setDismissed(true);
    setSession(null);
  };

  const handleResume = () => {
    if (!session) return;
    const queue =
      Array.isArray(session.queue) && session.queue.length > 0
        ? session.queue
        : [session.current_track];
    const matchIdx = queue.findIndex((t) => t.id === session.current_track.id);
    const startIdx = matchIdx >= 0 ? matchIdx : 0;
    const targetQueue = matchIdx >= 0 ? queue : [session.current_track, ...queue];
    const resumePosition = Math.max(
      0,
      Number(session.position_sec ?? session.current_time ?? 0) || 0,
    );
    void playTrack(session.current_track, targetQueue, startIdx, resumePosition);
    handleDismiss();
  };

  return (
    <AnimatePresence>
      {session && !dismissed && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={{ type: 'spring', damping: 24, stiffness: 280 }}
          className="fixed bottom-36 left-1/2 z-40 w-[min(92vw,430px)] -translate-x-1/2 md:bottom-24"
        >
          <div className="flex items-center gap-3 rounded-full border border-white/20 bg-[#12141e]/90 p-2 pl-2.5 pr-3 shadow-2xl backdrop-blur-2xl">
            <img
              src={upgradeThumbnail(session.current_track.thumbnail, 120)}
              alt={session.current_track.title}
              className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-white/15"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/55">
                <MonitorSmartphone size={11} style={{ color: accentColor }} />
                <span>From {session.device_label}</span>
                {(session.position_sec ?? session.current_time ?? 0) > 0 && (
                  <span>• {formatDuration(session.position_sec ?? session.current_time ?? 0)}</span>
                )}
              </div>
              <p className="truncate text-xs font-medium text-white">
                Resume &lsquo;{session.current_track.title}&rsquo;?
              </p>
            </div>
            <button
              type="button"
              onClick={handleResume}
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold text-black shadow transition hover:brightness-110"
              style={{ backgroundColor: accentColor }}
            >
              <span>Resume</span>
              <ArrowRight size={12} />
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss handoff"
              className="rounded-full p-1 text-white/45 transition hover:bg-white/10 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
