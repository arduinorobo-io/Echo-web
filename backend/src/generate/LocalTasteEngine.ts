import { getSupabase, upsertSong } from '../db/supabase.js';
import { youtube } from '../youtube/innertube.js';
import type { SongItem } from '../youtube/types.js';
import {
  songPlayStatsRepository,
  trackKeyOf,
  type SongPlayStatsRow,
} from './SongPlayStatsRepository.js';

export const MAX_SUGGESTIONS = 25;

// Hybrid Weighted Signal Scoring constants
export const SIGNAL_WEIGHTS = {
  like_save: 5.0,
  repeat_listen: 4.0,
  full_play: 3.0,
  add_to_queue: 2.0,
  early_skip: -3.0,
} as const;

export type InteractionSignalType = keyof typeof SIGNAL_WEIGHTS;

export interface InteractionSignalEvent {
  type: InteractionSignalType;
  songId?: string;
  title: string;
  artist: string;
  timestampMs: number;
}

export const PLAY_WEIGHT = 2.0;
export const SKIP_PENALTY = 3.0;
export const LIKED_BONUS = SIGNAL_WEIGHTS.like_save;
export const RECENCY_BONUS = 1.5;
export const TIME_OF_DAY_BONUS = 1.3;

export type TimeOfDayBucket = 'morning' | 'afternoon' | 'evening' | 'night';

export function currentTimeOfDay(hour = new Date().getHours()): TimeOfDayBucket {
  if (hour >= 6 && hour <= 11) return 'morning';
  if (hour >= 12 && hour <= 17) return 'afternoon';
  if (hour >= 18 && hour <= 21) return 'evening';
  return 'night';
}

/**
 * Time-decay multiplier: activity from the last 7 days receives 2x the weight of older plays.
 */
export function timeDecayMultiplier(timestampMs: number, nowMs = Date.now()): number {
  if (!timestampMs || timestampMs <= 0) return 1.0;
  const ageMs = Math.max(0, nowMs - timestampMs);
  const sevenDaysMs = 7 * 86_400_000;
  if (ageMs <= sevenDaysMs) return 2.0;
  if (ageMs <= 30 * 86_400_000) return 1.0;
  return 0.6;
}

export function scoreStats(
  stats: SongPlayStatsRow,
  likedKeys: Set<string>,
  timeOfDay: TimeOfDayBucket,
  nowMs = Date.now(),
  signalScoreMap?: Map<string, number>,
): number {
  const isLiked = likedKeys.has(stats.track_key);
  const decay = timeDecayMultiplier(stats.last_played_at_millis, nowMs);

  const playMinutes = Math.max(stats.total_play_time_ms, 0) / 60_000.0;
  const normalizedPlayTime = Math.log(1.0 + playMinutes);

  // Explicit & implicit interaction weights
  let signalScore = normalizedPlayTime * PLAY_WEIGHT;
  if (isLiked) signalScore += SIGNAL_WEIGHTS.like_save;
  if (stats.play_count >= 2) signalScore += SIGNAL_WEIGHTS.repeat_listen;
  if (stats.play_count >= 1) signalScore += SIGNAL_WEIGHTS.full_play;
  if (stats.skip_count > 0) signalScore += stats.skip_count * SIGNAL_WEIGHTS.early_skip;

  if (signalScoreMap && signalScoreMap.has(stats.track_key)) {
    signalScore += signalScoreMap.get(stats.track_key)!;
  }

  let score = signalScore * decay;

  let hourBonus = 1.0;
  const isRecent = nowMs - stats.last_played_at_millis < 7 * 86_400_000;
  if (timeOfDay === 'morning' && isRecent) hourBonus = TIME_OF_DAY_BONUS;
  else if (timeOfDay === 'night' && isLiked) hourBonus = TIME_OF_DAY_BONUS;

  score *= hourBonus;
  return Math.max(score, 0.0);
}

export function applyCandidateFilter(stats: SongPlayStatsRow): boolean {
  return stats.skip_count < 2 || stats.total_play_time_ms > 45_000;
}

export interface GeneratedMixResult {
  playlistId: string;
  playlistName: string;
  timeOfDay: TimeOfDayBucket;
  songs: SongItem[];
  source: 'local_taste' | 'hybrid_taste';
}

export async function getExcludedTrackKeys(userId: string): Promise<Set<string>> {
  const supabase = getSupabase();
  if (!supabase || !userId) return new Set();
  const { data } = await supabase
    .from('recommendation_exclusions')
    .select('track_key')
    .eq('user_id', userId);
  return new Set((data ?? []).map((r: { track_key: string }) => r.track_key));
}

export async function getLikedTrackKeys(userId: string): Promise<Set<string>> {
  const supabase = getSupabase();
  if (!supabase || !userId) return new Set();

  const { data: userSongs } = await supabase
    .from('user_songs')
    .select('song_id, liked, in_library, songs(id, title, song_artist_map(position, artists(name)))')
    .eq('user_id', userId)
    .or('liked.eq.true,in_library.not.is.null');

  const likedKeys = new Set<string>();
  for (const row of userSongs ?? []) {
    const song = (row as Record<string, unknown>).songs as {
      title?: string;
      song_artist_map?: Array<{ position: number; artists?: { name?: string } | null }>;
    } | null;
    if (!song?.title) continue;
    const artists = (song.song_artist_map ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((m) => m.artists?.name ?? '')
      .filter(Boolean)
      .join(', ');
    likedKeys.add(trackKeyOf(song.title, artists));
  }
  return likedKeys;
}

export async function getUserSignalLog(userId: string): Promise<InteractionSignalEvent[]> {
  const supabase = getSupabase();
  if (!supabase || !userId) return [];
  try {
    const { data } = await supabase
      .from('user_preferences')
      .select('music_flow_prefs')
      .eq('user_id', userId)
      .maybeSingle();
    const prefs = (data?.music_flow_prefs as Record<string, unknown> | null) ?? {};
    const log = prefs.signalLog;
    if (!Array.isArray(log)) return [];
    return log.filter(
      (item): item is InteractionSignalEvent =>
        Boolean(item && typeof item === 'object' && 'type' in item && 'title' in item),
    );
  } catch {
    return [];
  }
}

export async function appendUserSignalEvent(
  userId: string,
  event: InteractionSignalEvent,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !userId) return;
  try {
    const { data } = await supabase
      .from('user_preferences')
      .select('music_flow_prefs')
      .eq('user_id', userId)
      .maybeSingle();

    const currentPrefs = (data?.music_flow_prefs as Record<string, unknown> | null) ?? {};
    const prevLog = Array.isArray(currentPrefs.signalLog)
      ? (currentPrefs.signalLog as InteractionSignalEvent[])
      : [];
    const nextLog = [...prevLog, event].slice(-250);

    await supabase.from('user_preferences').upsert(
      {
        user_id: userId,
        music_flow_prefs: {
          ...currentPrefs,
          signalLog: nextLog,
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
  } catch {
    // Non-fatal signal telemetry write
  }
}

export async function persistGeneratedPlaylist(
  userId: string,
  playlistId: string,
  playlistName: string,
  songs: SongItem[],
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !userId || songs.length === 0) return;

  const nowIso = new Date().toISOString();
  await supabase.from('playlists').upsert(
    {
      id: playlistId,
      user_id: userId,
      name: playlistName,
      bookmarked_at: nowIso,
      last_update_time: nowIso,
      is_local: true,
      is_editable: true,
      thumbnail_url: songs[0]?.thumbnail || null,
    },
    { onConflict: 'user_id,id' },
  );

  await supabase
    .from('playlist_song_map')
    .delete()
    .eq('user_id', userId)
    .eq('playlist_id', playlistId);

  for (const s of songs) {
    await upsertSong({
      id: s.id,
      title: s.title,
      duration: s.duration ?? -1,
      thumbnail_url: s.thumbnail || null,
      album_id: s.album?.id ?? null,
      album_name: s.album?.name ?? null,
      explicit: s.explicit,
      is_video: Boolean(s.musicVideoType && s.musicVideoType !== 'MUSIC_VIDEO_TYPE_ATV'),
    });
  }

  const mappings = songs.map((s, index) => ({
    user_id: userId,
    playlist_id: playlistId,
    song_id: s.id,
    position: index,
  }));

  await supabase.from('playlist_song_map').insert(mappings);
}

export class LocalTasteEngine {
  async generate(userId: string, count = MAX_SUGGESTIONS): Promise<GeneratedMixResult | null> {
    const exclusions = await getExcludedTrackKeys(userId);
    const timeOfDay = currentTimeOfDay();
    const now = Date.now();
    const thirtyDaysAgo = now - 30 * 86_400_000;

    let recentStats = await songPlayStatsRepository.mostPlayedSince(userId, thirtyDaysAgo, 100);
    if (recentStats.length === 0) {
      recentStats = await songPlayStatsRepository.recentlyPlayed(userId, 20);
    }
    if (recentStats.length === 0) return null;

    const likedKeys = await getLikedTrackKeys(userId);
    const eligibleSeeds = recentStats
      .filter((s) => !exclusions.has(s.track_key) && applyCandidateFilter(s))
      .sort((a, b) => scoreStats(b, likedKeys, timeOfDay, now) - scoreStats(a, likedKeys, timeOfDay, now));

    if (eligibleSeeds.length === 0) return null;

    const seedVideoIds: string[] = [];
    for (const seed of eligibleSeeds) {
      if (seed.video_id && !seedVideoIds.includes(seed.video_id)) {
        seedVideoIds.push(seed.video_id);
        if (seedVideoIds.length >= 5) break;
      }
    }

    const expandedSongs: SongItem[] = [];
    const seenKeys = new Set<string>(exclusions);

    for (const videoId of seedVideoIds) {
      const nextResult = await youtube.next({ videoId }).catch(() => null);
      const candidateSongs: SongItem[] = [];
      if (nextResult?.items) {
        candidateSongs.push(...nextResult.items);
      }
      if (nextResult?.relatedEndpoint) {
        const related = await youtube.related(nextResult.relatedEndpoint).catch(() => null);
        if (related?.songs) {
          candidateSongs.push(...related.songs);
        }
      }

      for (const songItem of candidateSongs) {
        const key = trackKeyOf(
          songItem.title,
          songItem.artists.map((a) => a.name).join(', '),
        );
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          expandedSongs.push(songItem);
        }
      }
      if (expandedSongs.length >= count) break;
    }

    let finalSongs: SongItem[];
    if (expandedSongs.length >= 5) {
      finalSongs = expandedSongs.slice(0, count);
    } else {
      const localFallbackItems: SongItem[] = eligibleSeeds
        .filter((s) => Boolean(s.video_id))
        .slice(0, count)
        .map((stats) => ({
          type: 'song',
          id: stats.video_id!,
          title: stats.title,
          artists: [{ name: stats.artist, id: null }],
          album: null,
          duration: null,
          thumbnail: stats.artwork_url ?? '',
          explicit: false,
        }));

      const merged = [...expandedSongs, ...localFallbackItems];
      const byId = new Map<string, SongItem>();
      for (const s of merged) {
        if (!byId.has(s.id)) byId.set(s.id, s);
      }
      finalSongs = [...byId.values()].slice(0, count);
    }

    if (finalSongs.length === 0) return null;

    const playlistId = 'local_taste_daily_mix';
    const playlistName = 'My Taste Mix';
    await persistGeneratedPlaylist(userId, playlistId, playlistName, finalSongs);

    return {
      playlistId,
      playlistName,
      timeOfDay,
      songs: finalSongs,
      source: 'local_taste',
    };
  }
}

export const localTasteEngine = new LocalTasteEngine();
