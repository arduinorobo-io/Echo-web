'use client';

import { Clock, RotateCcw, SunMoon } from 'lucide-react';
import { getCircadianTheme } from '@/lib/circadian';
import { useDashboardStore } from '@/store/useDashboardStore';
import { usePersonalVaultStore } from '@/store/usePersonalVaultStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';

function formatDaysLeft(iso: string): string {
  const diffMs = Date.parse(iso) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Expiring soon';
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return `${days}d left`;
}

export function CircadianAndSnoozeSettings({
  onSaved,
}: {
  onSaved?: () => void;
}) {
  const accentColor = usePlayerStore((s) => s.getAccentColor());
  const circadianMoodEnabled = useDashboardStore((s) => s.circadianMoodEnabled);
  const toggleCircadianMood = useDashboardStore((s) => s.toggleCircadianMood);

  const snoozed = usePersonalVaultStore((s) => s.snoozed);
  const unsnoozeItem = usePersonalVaultStore((s) => s.unsnoozeItem);
  const showToast = useUiStore((s) => s.showToast);

  const activeSnoozed = snoozed.filter((item) => Date.parse(item.snoozed_until) > Date.now());
  const circadian = getCircadianTheme();

  return (
    <div className="space-y-6">
      {/* Circadian Auto-Mood */}
      <section className="space-y-4 rounded-[1.75rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white/10"
              style={{ color: accentColor }}
            >
              <SunMoon size={18} />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Circadian Auto-Mood</h2>
              <p className="mt-0.5 text-xs text-white/55">
                Automatically adapts ambient glow to local time ({circadian.label}) without
                overriding any manual mood you choose this session.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              toggleCircadianMood();
              onSaved?.();
            }}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${
              circadianMoodEnabled ? '' : 'bg-white/15'
            }`}
            style={circadianMoodEnabled ? { backgroundColor: accentColor } : undefined}
            aria-label="Toggle Circadian Auto-Mood"
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                circadianMoodEnabled ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Snoozed Items Manager */}
      <section className="space-y-4 rounded-[1.75rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Clock size={18} style={{ color: accentColor }} />
            <div>
              <h2 className="text-base font-bold text-white">Snoozed Songs &amp; Artists</h2>
              <p className="text-xs text-white/50">
                Snoozed items are hidden from recommendations, radio, shuffle, and autoplay for 30
                days.
              </p>
            </div>
          </div>
          <span className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-white/75">
            {activeSnoozed.length} active
          </span>
        </div>

        {activeSnoozed.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-black/25 p-5 text-center text-xs text-white/45">
            No snoozed songs or artists right now. Use the 3-dot menu on any track to snooze it
            for 30 days.
          </div>
        ) : (
          <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-black/20">
            {activeSnoozed.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-white">{item.label}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-white/45">
                    <span className="capitalize">{item.item_type}</span>
                    <span>•</span>
                    <span>{formatDaysLeft(item.snoozed_until)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await unsnoozeItem(item.id);
                    showToast(`Un-snoozed ${item.label}`, 'success');
                    onSaved?.();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/85 transition hover:bg-white/15"
                >
                  <RotateCcw size={12} />
                  <span>Un-snooze</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
