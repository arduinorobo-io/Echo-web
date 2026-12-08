import type { FastifyInstance } from 'fastify';
import { getAuthUser, getPgPool, getSupabase } from '../db/supabase.js';
import { isAdminEmail, requireAdmin } from '../middleware/requireAdmin.js';

let ensuredSessionsTable = false;

async function ensureUserSessionsTable(): Promise<void> {
  if (ensuredSessionsTable) return;
  ensuredSessionsTable = true;
  const pool = getPgPool();
  if (!pool) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.user_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL CHECK (event_type IN ('signup', 'login', 'heartbeat')),
        device_info TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_user_sessions_user_created ON public.user_sessions (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_created_at ON public.user_sessions (created_at DESC);
    `);
  } catch {
    // Non-fatal if migration was already run or pool is unavailable
  }
}

async function listAllAuthUsers() {
  const supabase = getSupabase();
  if (!supabase) return [];
  const allUsers = [];
  let page = 1;
  while (page <= 10) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error || !data?.users) break;
    allUsers.push(...data.users);
    if (data.users.length < 1000) break;
    page += 1;
  }
  return allUsers;
}

export async function registerAdminRoutes(app: FastifyInstance): Promise<void> {
  void ensureUserSessionsTable();

  // Lightweight session check letting the UI know if signed-in user is owner admin
  app.get('/api/auth/me', async (request, reply) => {
    const user = await getAuthUser(request.headers.authorization);
    return reply.send({
      authenticated: Boolean(user),
      userId: user?.id ?? null,
      email: user?.email ?? null,
      isAdmin: isAdminEmail(user?.email),
    });
  });

  // Telemetry hook for signup / login / periodic heartbeat
  app.post<{
    Body: { event_type?: 'signup' | 'login' | 'heartbeat'; device_info?: string | null };
  }>('/api/telemetry/session', async (request, reply) => {
    const user = await getAuthUser(request.headers.authorization);
    if (!user) {
      return reply.status(401).send({ error: 'Authentication required' });
    }

    const eventType = request.body?.event_type ?? 'heartbeat';
    if (!['signup', 'login', 'heartbeat'].includes(eventType)) {
      return reply.status(400).send({ error: 'Invalid event_type' });
    }

    await ensureUserSessionsTable();
    const supabase = getSupabase();
    if (!supabase) {
      return reply.status(503).send({ error: 'Database unavailable' });
    }

    const deviceInfo =
      request.body?.device_info?.slice(0, 300) ??
      (typeof request.headers['user-agent'] === 'string'
        ? request.headers['user-agent'].slice(0, 300)
        : null);

    const { error } = await supabase.from('user_sessions').insert({
      user_id: user.id,
      event_type: eventType,
      device_info: deviceInfo,
    });

    if (error) {
      return reply.status(400).send({ error: error.message });
    }

    return reply.send({ ok: true, event_type: eventType });
  });

  // Admin Overview KPIs + Global Top Songs
  app.get('/api/admin/overview', async (request, reply) => {
    const auth = await requireAdmin(request);
    if (!auth.ok) return reply.status(auth.status).send({ error: auth.error });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });
    await ensureUserSessionsTable();

    const now = Date.now();
    const ago24h = now - 24 * 3600_000;
    const ago7d = now - 7 * 24 * 3600_000;
    const ago10mIso = new Date(now - 10 * 60_000).toISOString();
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);
    const todayIso = startOfToday.toISOString();

    const [
      users,
      onlineSessionsRes,
      loginTodayRes,
      statsRes,
      integrationsRes,
      feedbackRes,
    ] = await Promise.all([
      listAllAuthUsers(),
      supabase
        .from('user_sessions')
        .select('user_id')
        .gte('created_at', ago10mIso),
      supabase
        .from('user_sessions')
        .select('user_id')
        .eq('event_type', 'login')
        .gte('created_at', todayIso),
      supabase
        .from('song_play_stats')
        .select('track_key, title, artist, video_id, artwork_url, play_count, total_play_time_ms')
        .limit(5000),
      supabase
        .from('user_integrations')
        .select('user_id, spotify_sp_dc')
        .not('spotify_sp_dc', 'is', null),
      supabase
        .from('beta_feedback')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open'),
    ]);

    const newSignups24h = users.filter((u) => Date.parse(u.created_at) >= ago24h).length;
    const newSignups7d = users.filter((u) => Date.parse(u.created_at) >= ago7d).length;

    const onlineSet = new Set<string>(
      (onlineSessionsRes.data ?? []).map((r: { user_id: string }) => r.user_id),
    );
    const signInUsersToday = new Set<string>(
      (loginTodayRes.data ?? []).map((r: { user_id: string }) => r.user_id),
    );
    for (const u of users) {
      if (u.last_sign_in_at && u.last_sign_in_at >= todayIso) {
        signInUsersToday.add(u.id);
      }
    }

    let totalPlays = 0;
    let totalListenMs = 0;
    const songAgg = new Map<
      string,
      {
        track_key: string;
        title: string;
        artist: string;
        video_id: string | null;
        artwork_url: string | null;
        play_count: number;
        total_play_time_ms: number;
      }
    >();

    for (const row of (statsRes.data ?? []) as Array<{
      track_key: string;
      title: string;
      artist: string;
      video_id: string | null;
      artwork_url: string | null;
      play_count: number;
      total_play_time_ms: number;
    }>) {
      const plays = Number(row.play_count || 0);
      const ms = Number(row.total_play_time_ms || 0);
      totalPlays += plays;
      totalListenMs += ms;

      const existing = songAgg.get(row.track_key) ?? {
        track_key: row.track_key,
        title: row.title,
        artist: row.artist,
        video_id: row.video_id,
        artwork_url: row.artwork_url,
        play_count: 0,
        total_play_time_ms: 0,
      };
      existing.play_count += plays;
      existing.total_play_time_ms += ms;
      songAgg.set(row.track_key, existing);
    }

    const topSongs = [...songAgg.values()]
      .sort((a, b) => b.play_count - a.play_count || b.total_play_time_ms - a.total_play_time_ms)
      .slice(0, 10);

    return reply.send({
      totalUsers: users.length,
      newSignups24h,
      newSignups7d,
      signInsToday: signInUsersToday.size,
      onlineNow: onlineSet.size,
      totalPlays,
      totalListenHours: Math.round((totalListenMs / 3_600_000) * 10) / 10,
      spotifyConnectedCount: (integrationsRes.data ?? []).length,
      openFeedbackCount: feedbackRes.count ?? 0,
      topSongs,
    });
  });

  // Aggregated Users & Usage Table
  app.get('/api/admin/users', async (request, reply) => {
    const auth = await requireAdmin(request);
    if (!auth.ok) return reply.status(auth.status).send({ error: auth.error });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });
    await ensureUserSessionsTable();

    const now = Date.now();
    const tenMinCutoff = now - 10 * 60_000;

    const [users, sessionsRes, statsRes, likedRes, playlistsRes, integrationsRes] =
      await Promise.all([
        listAllAuthUsers(),
        supabase
          .from('user_sessions')
          .select('user_id, device_info, created_at')
          .order('created_at', { ascending: false })
          .limit(3000),
        supabase
          .from('song_play_stats')
          .select('user_id, play_count, total_play_time_ms')
          .limit(10000),
        supabase
          .from('user_songs')
          .select('user_id')
          .eq('liked', true)
          .limit(10000),
        supabase.from('playlists').select('user_id').limit(5000),
        supabase
          .from('user_integrations')
          .select('user_id, spotify_sp_dc')
          .not('spotify_sp_dc', 'is', null),
      ]);

    const lastSessionByUser = new Map<string, { at: string; device: string | null }>();
    for (const row of (sessionsRes.data ?? []) as Array<{
      user_id: string;
      device_info: string | null;
      created_at: string;
    }>) {
      if (!lastSessionByUser.has(row.user_id)) {
        lastSessionByUser.set(row.user_id, { at: row.created_at, device: row.device_info });
      }
    }

    const playAgg = new Map<string, { plays: number; ms: number }>();
    for (const row of (statsRes.data ?? []) as Array<{
      user_id: string;
      play_count: number;
      total_play_time_ms: number;
    }>) {
      const prev = playAgg.get(row.user_id) ?? { plays: 0, ms: 0 };
      prev.plays += Number(row.play_count || 0);
      prev.ms += Number(row.total_play_time_ms || 0);
      playAgg.set(row.user_id, prev);
    }

    const likedCountMap = new Map<string, number>();
    for (const row of (likedRes.data ?? []) as Array<{ user_id: string }>) {
      likedCountMap.set(row.user_id, (likedCountMap.get(row.user_id) ?? 0) + 1);
    }

    const playlistCountMap = new Map<string, number>();
    for (const row of (playlistsRes.data ?? []) as Array<{ user_id: string }>) {
      playlistCountMap.set(row.user_id, (playlistCountMap.get(row.user_id) ?? 0) + 1);
    }

    const spotifySet = new Set<string>(
      (integrationsRes.data ?? []).map((r: { user_id: string }) => r.user_id),
    );

    const rows = users.map((u) => {
      const sess = lastSessionByUser.get(u.id);
      const lastActiveAt = sess?.at ?? u.last_sign_in_at ?? u.created_at;
      const lastActiveMs = lastActiveAt ? Date.parse(lastActiveAt) : 0;
      const stats = playAgg.get(u.id) ?? { plays: 0, ms: 0 };

      return {
        id: u.id,
        email: u.email ?? '(no email)',
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at ?? null,
        last_active_at: lastActiveAt,
        is_online: lastActiveMs >= tenMinCutoff,
        total_plays: stats.plays,
        total_listen_ms: stats.ms,
        liked_count: likedCountMap.get(u.id) ?? 0,
        playlist_count: playlistCountMap.get(u.id) ?? 0,
        spotify_connected: spotifySet.has(u.id),
        last_device: sess?.device ?? null,
        banned_until: (u as { banned_until?: string | null }).banned_until ?? null,
        is_self: u.id === auth.userId,
      };
    });

    rows.sort((a, b) => Date.parse(b.last_active_at) - Date.parse(a.last_active_at));

    return reply.send({ users: rows });
  });

  // Single User Inspector Drawer
  app.get<{
    Params: { userId: string };
  }>('/api/admin/users/:userId', async (request, reply) => {
    const auth = await requireAdmin(request);
    if (!auth.ok) return reply.status(auth.status).send({ error: auth.error });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });
    await ensureUserSessionsTable();

    const { userId } = request.params;
    const [userRes, sessionsRes, recentRes, playlistsRes, feedbackRes] = await Promise.all([
      supabase.auth.admin.getUserById(userId),
      supabase
        .from('user_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(40),
      supabase
        .from('play_events')
        .select('id, song_id, played_at, play_time, songs(title, thumbnail_url)')
        .eq('user_id', userId)
        .order('played_at', { ascending: false })
        .limit(30),
      supabase
        .from('playlists')
        .select('id, name, created_at, last_update_time, is_local')
        .eq('user_id', userId)
        .order('last_update_time', { ascending: false }),
      supabase
        .from('beta_feedback')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
    ]);

    if (userRes.error || !userRes.data.user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    return reply.send({
      user: {
        id: userRes.data.user.id,
        email: userRes.data.user.email ?? null,
        created_at: userRes.data.user.created_at,
        last_sign_in_at: userRes.data.user.last_sign_in_at ?? null,
        banned_until:
          (userRes.data.user as { banned_until?: string | null }).banned_until ?? null,
      },
      sessions: sessionsRes.data ?? [],
      recentTracks: (recentRes.data ?? []).map((ev: Record<string, unknown>) => {
        const songRel = ev.songs as { title?: string; thumbnail_url?: string } | null;
        return {
          id: ev.id,
          song_id: ev.song_id,
          played_at: ev.played_at,
          play_time: ev.play_time,
          title: songRel?.title ?? String(ev.song_id),
          thumbnail_url: songRel?.thumbnail_url ?? null,
        };
      }),
      playlists: playlistsRes.data ?? [],
      feedback: feedbackRes.data ?? [],
    });
  });

  // User Access Control (Suspend / Unsuspend / Force Sign Out)
  app.post<{
    Params: { userId: string };
    Body: { action?: 'suspend' | 'unsuspend' | 'signout' };
  }>('/api/admin/users/:userId/control', async (request, reply) => {
    const auth = await requireAdmin(request);
    if (!auth.ok) return reply.status(auth.status).send({ error: auth.error });

    const { userId } = request.params;
    const action = request.body?.action;
    if (!action || !['suspend', 'unsuspend', 'signout'].includes(action)) {
      return reply.status(400).send({ error: 'action must be suspend, unsuspend, or signout' });
    }

    if (userId === auth.userId && (action === 'suspend' || action === 'signout')) {
      return reply.status(400).send({
        error: 'Cannot suspend or force sign out your own admin account',
      });
    }

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    if (action === 'suspend') {
      const { data, error } = await supabase.auth.admin.updateUserById(userId, {
        ban_duration: '876000h',
      });
      if (error) return reply.status(400).send({ error: error.message });
      return reply.send({
        ok: true,
        action,
        banned_until: (data.user as { banned_until?: string | null })?.banned_until ?? null,
      });
    }

    if (action === 'unsuspend') {
      const { data, error } = await supabase.auth.admin.updateUserById(userId, {
        ban_duration: 'none',
      });
      if (error) return reply.status(400).send({ error: error.message });
      return reply.send({
        ok: true,
        action,
        banned_until: (data.user as { banned_until?: string | null })?.banned_until ?? null,
      });
    }

    // Force signout: revoke GoTrue sessions in Postgres
    const pool = getPgPool();
    if (pool) {
      await pool.query('DELETE FROM auth.sessions WHERE user_id = $1::uuid', [userId]).catch(() => {});
    }
    return reply.send({ ok: true, action });
  });

  // Live Sign-In, Sign-Up & Play Activity Feed (latest 50 chronological events)
  app.get('/api/admin/activity', async (request, reply) => {
    const auth = await requireAdmin(request);
    if (!auth.ok) return reply.status(auth.status).send({ error: auth.error });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });
    await ensureUserSessionsTable();

    const [users, sessionsRes, playsRes] = await Promise.all([
      listAllAuthUsers(),
      supabase
        .from('user_sessions')
        .select('id, user_id, event_type, device_info, created_at')
        .in('event_type', ['signup', 'login'])
        .order('created_at', { ascending: false })
        .limit(40),
      supabase
        .from('play_events')
        .select('id, user_id, song_id, played_at, play_time, songs(title)')
        .order('played_at', { ascending: false })
        .limit(40),
    ]);

    const emailById = new Map<string, string>(
      users.map((u) => [u.id, u.email ?? '(unknown)']),
    );

    const events: Array<{
      id: string;
      type: 'signup' | 'login' | 'play';
      user_id: string;
      email: string;
      detail: string;
      device_info: string | null;
      timestamp: string;
    }> = [];

    for (const s of (sessionsRes.data ?? []) as Array<{
      id: string;
      user_id: string;
      event_type: 'signup' | 'login';
      device_info: string | null;
      created_at: string;
    }>) {
      events.push({
        id: `sess-${s.id}`,
        type: s.event_type,
        user_id: s.user_id,
        email: emailById.get(s.user_id) ?? '(unknown)',
        detail: s.event_type === 'signup' ? 'Created Echo account' : 'Signed in',
        device_info: s.device_info,
        timestamp: s.created_at,
      });
    }

    for (const p of (playsRes.data ?? []) as Array<Record<string, unknown>>) {
      const songTitle = (p.songs as { title?: string } | null)?.title ?? String(p.song_id);
      const mins = Math.round(Number(p.play_time || 0) / 1000);
      events.push({
        id: `play-${String(p.id)}`,
        type: 'play',
        user_id: String(p.user_id),
        email: emailById.get(String(p.user_id)) ?? '(unknown)',
        detail: `Played "${songTitle}" (${mins}s)`,
        device_info: null,
        timestamp: String(p.played_at),
      });
    }

    events.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

    return reply.send({ activity: events.slice(0, 50) });
  });
}
