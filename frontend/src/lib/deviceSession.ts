'use client';

import { getSupabaseClient } from './supabaseClient';
import type { SongItem } from './types';

const DEVICE_ID_KEY = 'auralis_device_id_v1';

export interface DeviceIdentity {
  deviceId: string;
  deviceLabel: string;
}

export interface RemotePlaybackSession {
  user_id: string;
  device_id: string;
  device_label: string;
  current_track: SongItem;
  position_sec: number;
  current_time?: number;
  queue: SongItem[];
  updated_at: string;
}

export function getOrCreateDeviceIdentity(): DeviceIdentity | null {
  if (typeof window === 'undefined') return null;

  let deviceId = '';
  try {
    deviceId = window.localStorage.getItem(DEVICE_ID_KEY) ?? '';
    if (!deviceId) {
      deviceId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      window.localStorage.setItem(DEVICE_ID_KEY, deviceId);
    }
  } catch {
    deviceId = `ephemeral_${Date.now()}`;
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(ua) || window.innerWidth < 768;
  const deviceLabel = isMobile ? 'Mobile' : 'Desktop';

  return { deviceId, deviceLabel };
}

export async function upsertRemotePlaybackSession(params: {
  userId: string;
  currentTrack: SongItem;
  currentTime: number;
  queue: SongItem[];
}): Promise<void> {
  const sb = getSupabaseClient();
  const identity = getOrCreateDeviceIdentity();
  if (!sb || !identity || !params.userId || !params.currentTrack) return;

  try {
    await sb.from('playback_sessions').upsert(
      {
        user_id: params.userId,
        device_id: identity.deviceId,
        device_label: identity.deviceLabel,
        current_track: params.currentTrack,
        position_sec: Math.max(0, Math.round(params.currentTime)),
        queue: params.queue.slice(0, 30),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,device_id' },
    );
  } catch {
    // Fail silently if table hasn't been created in Supabase yet
  }
}

export async function fetchOtherDevicePlaybackSession(
  userId: string,
): Promise<RemotePlaybackSession | null> {
  const sb = getSupabaseClient();
  const identity = getOrCreateDeviceIdentity();
  if (!sb || !identity || !userId) return null;

  try {
    const twelveHoursAgo = new Date(Date.now() - 12 * 3600_000).toISOString();
    const { data, error } = await sb
      .from('playback_sessions')
      .select('user_id, device_id, device_label, current_track, position_sec, queue, updated_at')
      .eq('user_id', userId)
      .neq('device_id', identity.deviceId)
      .gte('updated_at', twelveHoursAgo)
      .order('updated_at', { ascending: false })
      .limit(1);

    if (error || !Array.isArray(data) || data.length === 0) return null;
    const row = data[0] as RemotePlaybackSession;
    if (!row.current_track?.id || !row.current_track?.title) return null;
    return {
      ...row,
      position_sec: Math.max(0, Number(row.position_sec ?? row.current_time ?? 0) || 0),
    };
  } catch {
    return null;
  }
}
