import { getSupabase, upsertSong } from '../db/supabase.js';

export const COMPLETION_RATIO_THRESHOLD = 0.85;
export const HISTORY_DURATION_FALLBACK_MS = 30_000;

export interface SongPlayStatsRow {
  user_id: string;
  track_key: string;
  title: string;
  artist: string;
  video_id: string | null;
  artwork_url: string | null;
  total_play_time_ms: number;
  play_count: number;
  skip_count: number;
  last_played_at_millis: number;
}

export interface RecordPlayPayload {
  userId: string;
  songId: string;
  title: string;
  artist: string;
  artworkUrl?: string | null;
  durationSec?: number;
  listenedMs: number;
  completed?: boolean;
  skipped?: boolean;
  isMusicFlowBrowse?: boolean;
}

export interface StatsSummaryResult {
  totalPlayTimeMs: number;
  totalCompletedPlays: number;
  totalSkips: number;
  uniqueTracksPlayed: number;
  topTracks: SongPlayStatsRow[];
  topArtists: Array<{
    artist: string;
    playCount: number;
    totalPlayTimeMs: number;
    skipCount: number;
  }>;
  recentEvents: Array<{
    song_id: string;
    played_at: string;
    play_time: number;
    title: string | null;
    thumbnail_url: string | null;
  }>;
  monthlyPlayCounts: Array<{
    year: number;
    month: number;
    totalCount: number;
  }>;
}

export function trackKeyOf(title: string, artist: string): string {
  return `${title.trim()}|${artist.trim()}`.toLowerCase();
}

export function isPlayCompleted(params: {
  listenedMs: number;
  durationSec?: number;
  explicitCompleted?: boolean;
}): boolean {
  if (typeof params.explicitCompleted === 'boolean') return params.explicitCompleted;
  const durationMs =
    params.durationSec && params.durationSec > 0 ? params.durationSec * 1000 : 0;
  if (durationMs > 0) {
    return params.listenedMs / durationMs >= COMPLETION_RATIO_THRESHOLD;
  }
  return params.listenedMs >= HISTORY_DURATION_FALLBACK_MS;
}

export class SongPlayStatsRepository {
  async recordPlay(payload: RecordPlayPayload): Promise<{
    trackKey: string;
    completed: boolean;
    skipRecorded: boolean;
    stats: SongPlayStatsRow | null;
  }> {
    const supabase = getSupabase();
    const title = payload.title.trim();
    const artist = payload.artist.trim();
    const key = trackKeyOf(title, artist);
    const listenedMs = Math.max(0, Math.round(payload.listenedMs));

    const durationSec =
      payload.durationSec && payload.durationSec > 0 ? Math.round(payload.durationSec) : -1;
    const completed =
      !payload.skipped &&
      isPlayCompleted({
        listenedMs,
        durationSec: durationSec > 0 ? durationSec : undefined,
        explicitCompleted: payload.completed,
      });

    // Skip detection rules from MusicService.kt:
    // skipped && completionRatio < 0.85 && listenedMs > 0 && !(isMusicFlowBrowse && listenedMs < 10_000)
    const completionRatio = durationSec > 0 ? listenedMs / (durationSec * 1000) : 0;
    const skipRecorded =
      Boolean(payload.skipped) &&
      completionRatio < COMPLETION_RATIO_THRESHOLD &&
      listenedMs > 0 &&
      !(payload.isMusicFlowBrowse && listenedMs < 10_000);

    if (!supabase || !payload.userId || !title) {
      return { trackKey: key, completed, skipRecorded, stats: null };
    }

    // Ensure referenced song exists in shared catalog before inserting into play_events
    if (payload.songId) {
      await upsertSong({
        id: payload.songId,
        title,
        duration: durationSec,
        thumbnail_url: payload.artworkUrl ?? null,
      });

      if (listenedMs > 0) {
        await supabase.from('play_events').insert({
          user_id: payload.userId,
          song_id: payload.songId,
          played_at: new Date().toISOString(),
          play_time: listenedMs,
        });
      }

      if (completed) {
        const nowDate = new Date();
        const year = nowDate.getUTCFullYear();
        const month = nowDate.getUTCMonth() + 1;

        const { data: existingCount } = await supabase
          .from('play_counts')
          .select('count')
          .eq('user_id', payload.userId)
          .eq('song_id', payload.songId)
          .eq('year', year)
          .eq('month', month)
          .maybeSingle();

        const nextCount = existingCount && existingCount.count > 0 ? existingCount.count + 1 : 1;
        await supabase.from('play_counts').upsert(
          {
            user_id: payload.userId,
            song_id: payload.songId,
            year,
            month,
            count: nextCount,
          },
          { onConflict: 'user_id,song_id,year,month' },
        );
      }
    }

    let stats: SongPlayStatsRow | null = null;
    if (skipRecorded) {
      stats = await this.recordSkip(
        payload.userId,
        title,
        artist,
        payload.songId,
        payload.artworkUrl ?? null,
        listenedMs,
      );
    } else if (listenedMs > 0 || completed) {
      stats = await this.recordListenedMs(
        payload.userId,
        title,
        artist,
        payload.songId,
        payload.artworkUrl ?? null,
        listenedMs,
        completed,
      );
    }

    return { trackKey: key, completed, skipRecorded, stats };
  }

  async recordListenedMs(
    userId: string,
    title: string,
    artist: string,
    videoId: string | null,
    artworkUrl: string | null,
    listenedMs: number,
    completed: boolean,
  ): Promise<SongPlayStatsRow | null> {
    if (!title.trim()) return null;
    const supabase = getSupabase();
    if (!supabase) return null;

    const key = trackKeyOf(title, artist);
    const now = Date.now();

    const { data: existing } = await supabase
      .from('song_play_stats')
      .select('*')
      .eq('user_id', userId)
      .eq('track_key', key)
      .maybeSingle();

    const prev = existing as SongPlayStatsRow | null;
    const updated: SongPlayStatsRow = prev
      ? {
          user_id: userId,
          track_key: key,
          title: prev.title || title,
          artist: prev.artist || artist,
          video_id: videoId ?? prev.video_id,
          artwork_url: artworkUrl ?? prev.artwork_url,
          total_play_time_ms: Number(prev.total_play_time_ms || 0) + listenedMs,
          play_count: completed ? Number(prev.play_count || 0) + 1 : Number(prev.play_count || 0),
          skip_count: Number(prev.skip_count || 0),
          last_played_at_millis: now,
        }
      : {
          user_id: userId,
          track_key: key,
          title,
          artist,
          video_id: videoId,
          artwork_url: artworkUrl,
          total_play_time_ms: listenedMs,
          play_count: completed ? 1 : 0,
          skip_count: 0,
          last_played_at_millis: now,
        };

    await supabase.from('song_play_stats').upsert(updated, { onConflict: 'user_id,track_key' });
    return updated;
  }

  async recordSkip(
    userId: string,
    title: string,
    artist: string,
    videoId: string | null,
    artworkUrl: string | null,
    listenedMs: number,
  ): Promise<SongPlayStatsRow | null> {
    if (!title.trim()) return null;
    const supabase = getSupabase();
    if (!supabase) return null;

    const key = trackKeyOf(title, artist);
    const now = Date.now();

    const { data: existing } = await supabase
      .from('song_play_stats')
      .select('*')
      .eq('user_id', userId)
      .eq('track_key', key)
      .maybeSingle();

    const prev = existing as SongPlayStatsRow | null;
    const updated: SongPlayStatsRow = prev
      ? {
          user_id: userId,
          track_key: key,
          title: prev.title || title,
          artist: prev.artist || artist,
          video_id: videoId ?? prev.video_id,
          artwork_url: artworkUrl ?? prev.artwork_url,
          total_play_time_ms: Number(prev.total_play_time_ms || 0) + listenedMs,
          play_count: Number(prev.play_count || 0),
          skip_count: Number(prev.skip_count || 0) + 1,
          last_played_at_millis: now,
        }
      : {
          user_id: userId,
          track_key: key,
          title,
          artist,
          video_id: videoId,
          artwork_url: artworkUrl,
          total_play_time_ms: listenedMs,
          play_count: 0,
          skip_count: 1,
          last_played_at_millis: now,
        };

    await supabase.from('song_play_stats').upsert(updated, { onConflict: 'user_id,track_key' });
    return updated;
  }

  async mostPlayedSince(
    userId: string,
    sinceMillis: number,
    limit = 100,
  ): Promise<SongPlayStatsRow[]> {
    const supabase = getSupabase();
    if (!supabase || !userId) return [];

    const { data, error } = await supabase
      .from('song_play_stats')
      .select('*')
      .eq('user_id', userId)
      .gte('last_played_at_millis', sinceMillis)
      .order('total_play_time_ms', { ascending: false })
      .order('play_count', { ascending: false })
      .limit(limit);

    if (error || !data) return [];
    return (data as SongPlayStatsRow[]).map(normalizeStatsRow);
  }

  async recentlyPlayed(userId: string, limit = 20): Promise<SongPlayStatsRow[]> {
    const supabase = getSupabase();
    if (!supabase || !userId) return [];

    const { data, error } = await supabase
      .from('song_play_stats')
      .select('*')
      .eq('user_id', userId)
      .order('last_played_at_millis', { ascending: false })
      .limit(limit);

    if (error || !data) return [];
    return (data as SongPlayStatsRow[]).map(normalizeStatsRow);
  }

  async findByKeys(userId: string, keys: string[]): Promise<SongPlayStatsRow[]> {
    const supabase = getSupabase();
    if (!supabase || !userId || keys.length === 0) return [];

    const { data, error } = await supabase
      .from('song_play_stats')
      .select('*')
      .eq('user_id', userId)
      .in('track_key', keys);

    if (error || !data) return [];
    return (data as SongPlayStatsRow[]).map(normalizeStatsRow);
  }

  async automaticDownloadCandidates(
    userId: string,
    sinceMillis: number,
    isExcluded: (videoId: string) => boolean,
    limit = 20,
  ): Promise<SongPlayStatsRow[]> {
    const supabase = getSupabase();
    if (!supabase || !userId) return [];

    const { data, error } = await supabase
      .from('song_play_stats')
      .select('*')
      .eq('user_id', userId)
      .gte('last_played_at_millis', sinceMillis)
      .gte('play_count', 2)
      .not('video_id', 'is', null)
      .neq('video_id', '')
      .order('play_count', { ascending: false })
      .order('total_play_time_ms', { ascending: false })
      .order('track_key', { ascending: true })
      .limit(Math.max(limit * 3, 100));

    if (error || !data) return [];
    const candidates: SongPlayStatsRow[] = [];
    for (const raw of data as SongPlayStatsRow[]) {
      const row = normalizeStatsRow(raw);
      if (
        row.skip_count < row.play_count &&
        row.video_id &&
        row.title &&
        !isExcluded(row.video_id)
      ) {
        candidates.push(row);
        if (candidates.length >= limit) break;
      }
    }
    return candidates;
  }

  async getStatsSummary(userId: string): Promise<StatsSummaryResult> {
    const supabase = getSupabase();
    if (!supabase || !userId) {
      return {
        totalPlayTimeMs: 0,
        totalCompletedPlays: 0,
        totalSkips: 0,
        uniqueTracksPlayed: 0,
        topTracks: [],
        topArtists: [],
        recentEvents: [],
        monthlyPlayCounts: [],
      };
    }

    const [statsRes, eventsRes, countsRes] = await Promise.all([
      supabase
        .from('song_play_stats')
        .select('*')
        .eq('user_id', userId)
        .order('total_play_time_ms', { ascending: false })
        .limit(500),
      supabase
        .from('play_events')
        .select('song_id, played_at, play_time, songs(title, thumbnail_url)')
        .eq('user_id', userId)
        .order('played_at', { ascending: false })
        .limit(30),
      supabase
        .from('play_counts')
        .select('year, month, count')
        .eq('user_id', userId)
        .gt('year', 0)
        .gt('month', 0),
    ]);

    const allStats = ((statsRes.data ?? []) as SongPlayStatsRow[]).map(normalizeStatsRow);
    let totalPlayTimeMs = 0;
    let totalCompletedPlays = 0;
    let totalSkips = 0;

    const artistMap = new Map<
      string,
      { artist: string; playCount: number; totalPlayTimeMs: number; skipCount: number }
    >();

    for (const row of allStats) {
      totalPlayTimeMs += row.total_play_time_ms;
      totalCompletedPlays += row.play_count;
      totalSkips += row.skip_count;

      const primaryArtist = row.artist.split(',')[0]?.trim() || 'Unknown Artist';
      const key = primaryArtist.toLowerCase();
      const existing = artistMap.get(key) ?? {
        artist: primaryArtist,
        playCount: 0,
        totalPlayTimeMs: 0,
        skipCount: 0,
      };
      existing.playCount += row.play_count;
      existing.totalPlayTimeMs += row.total_play_time_ms;
      existing.skipCount += row.skip_count;
      artistMap.set(key, existing);
    }

    const topArtists = [...artistMap.values()]
      .sort((a, b) => b.totalPlayTimeMs - a.totalPlayTimeMs || b.playCount - a.playCount)
      .slice(0, 20);

    const recentEvents = (eventsRes.data ?? []).map((ev: Record<string, unknown>) => {
      const songRel = ev.songs as { title?: string; thumbnail_url?: string } | null;
      return {
        song_id: String(ev.song_id ?? ''),
        played_at: String(ev.played_at ?? ''),
        play_time: Number(ev.play_time ?? 0),
        title: songRel?.title ?? null,
        thumbnail_url: songRel?.thumbnail_url ?? null,
      };
    });

    const monthlyMap = new Map<string, { year: number; month: number; totalCount: number }>();
    for (const row of (countsRes.data ?? []) as Array<{
      year: number;
      month: number;
      count: number;
    }>) {
      const k = `${row.year}-${row.month}`;
      const prev = monthlyMap.get(k) ?? { year: row.year, month: row.month, totalCount: 0 };
      prev.totalCount += Number(row.count || 0);
      monthlyMap.set(k, prev);
    }
    const monthlyPlayCounts = [...monthlyMap.values()].sort(
      (a, b) => b.year - a.year || b.month - a.month,
    );

    return {
      totalPlayTimeMs,
      totalCompletedPlays,
      totalSkips,
      uniqueTracksPlayed: allStats.length,
      topTracks: allStats.slice(0, 25),
      topArtists,
      recentEvents,
      monthlyPlayCounts,
    };
  }
}

function normalizeStatsRow(row: SongPlayStatsRow): SongPlayStatsRow {
  return {
    ...row,
    total_play_time_ms: Number(row.total_play_time_ms || 0),
    play_count: Number(row.play_count || 0),
    skip_count: Number(row.skip_count || 0),
    last_played_at_millis: Number(row.last_played_at_millis || 0),
  };
}

export const songPlayStatsRepository = new SongPlayStatsRepository();
