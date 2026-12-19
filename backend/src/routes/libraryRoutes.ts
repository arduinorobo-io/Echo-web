import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { getAuthUserId, getSupabase, upsertSong } from '../db/supabase.js';
import { appendUserSignalEvent } from '../generate/LocalTasteEngine.js';
import { recommendationsHomeCache } from '../lib/ttlCache.js';

interface SongMetadataInput {
  songId: string;
  title?: string;
  duration?: number;
  thumbnailUrl?: string | null;
  albumId?: string | null;
  albumName?: string | null;
  explicit?: boolean;
  isVideo?: boolean;
  artists?: Array<{ id?: string | null; name: string }>;
}

async function ensureSongAndArtists(meta: SongMetadataInput): Promise<void> {
  if (!meta.songId || !meta.title) return;
  await upsertSong({
    id: meta.songId,
    title: meta.title,
    duration: meta.duration ?? -1,
    thumbnail_url: meta.thumbnailUrl ?? null,
    album_id: meta.albumId ?? null,
    album_name: meta.albumName ?? null,
    explicit: meta.explicit ?? false,
    is_video: meta.isVideo ?? false,
  });

  const supabase = getSupabase();
  if (!supabase || !meta.artists || meta.artists.length === 0) return;

  for (let i = 0; i < meta.artists.length; i += 1) {
    const a = meta.artists[i];
    if (!a.name?.trim()) continue;
    const artistId = a.id?.trim() || `local_artist:${a.name.trim().toLowerCase()}`;
    await supabase.from('artists').upsert(
      {
        id: artistId,
        name: a.name.trim(),
        last_update_time: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    await supabase.from('song_artist_map').upsert(
      {
        song_id: meta.songId,
        artist_id: artistId,
        position: i,
      },
      { onConflict: 'song_id,artist_id' },
    );
  }
}

export async function registerLibraryRoutes(app: FastifyInstance): Promise<void> {
  // ── User Songs (Liked & In Library) ─────────────────────────────────────────

  app.get<{
    Querystring: { liked?: string; inLibrary?: string; limit?: string };
  }>('/api/library/songs', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    let query = supabase
      .from('user_songs')
      .select(
        '*, songs(id, title, duration, thumbnail_url, album_id, album_name, explicit, is_video, song_artist_map(position, artists(id, name)))',
      )
      .eq('user_id', userId);

    if (request.query.liked === '1' || request.query.liked === 'true') {
      query = query.eq('liked', true).order('liked_date', { ascending: false });
    } else if (request.query.inLibrary === '1' || request.query.inLibrary === 'true') {
      query = query.not('in_library', 'is', null).order('in_library', { ascending: false });
    }

    const limit = request.query.limit ? Number.parseInt(request.query.limit, 10) : 200;
    const { data, error } = await query.limit(Number.isFinite(limit) ? limit : 200);
    if (error) return reply.status(500).send({ error: error.message });

    return reply.send({ items: data ?? [] });
  });

  app.post<{
    Params: { songId: string };
    Body: {
      liked?: boolean;
      title?: string;
      duration?: number;
      thumbnailUrl?: string | null;
      albumId?: string | null;
      albumName?: string | null;
      explicit?: boolean;
      isVideo?: boolean;
      artists?: Array<{ id?: string | null; name: string }>;
    };
  }>('/api/library/songs/:songId/like', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { songId } = request.params;
    const body = request.body ?? {};
    const liked = body.liked ?? true;

    await ensureSongAndArtists({
      songId,
      title: body.title,
      duration: body.duration,
      thumbnailUrl: body.thumbnailUrl,
      albumId: body.albumId,
      albumName: body.albumName,
      explicit: body.explicit,
      isVideo: body.isVideo,
      artists: body.artists,
    });

    const { data, error } = await supabase
      .from('user_songs')
      .upsert(
        {
          user_id: userId,
          song_id: songId,
          liked,
          liked_date: liked ? new Date().toISOString() : null,
        },
        { onConflict: 'user_id,song_id' },
      )
      .select()
      .single();

    if (error) return reply.status(400).send({ error: error.message });
    if (liked && body.title?.trim()) {
      void appendUserSignalEvent(userId, {
        type: 'like_save',
        songId,
        title: body.title.trim(),
        artist: (body.artists ?? []).map((a) => a.name).join(', '),
        timestampMs: Date.now(),
      });
    }
    recommendationsHomeCache.deleteByPrefix(`rec_home:${userId}:`);
    return reply.send({ song: data });
  });

  app.post<{
    Params: { songId: string };
    Body: {
      inLibrary?: boolean;
      title?: string;
      duration?: number;
      thumbnailUrl?: string | null;
      albumId?: string | null;
      albumName?: string | null;
      explicit?: boolean;
      isVideo?: boolean;
      artists?: Array<{ id?: string | null; name: string }>;
    };
  }>('/api/library/songs/:songId/library', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { songId } = request.params;
    const body = request.body ?? {};
    const inLibrary = body.inLibrary ?? true;

    await ensureSongAndArtists({
      songId,
      title: body.title,
      duration: body.duration,
      thumbnailUrl: body.thumbnailUrl,
      albumId: body.albumId,
      albumName: body.albumName,
      explicit: body.explicit,
      isVideo: body.isVideo,
      artists: body.artists,
    });

    const { data, error } = await supabase
      .from('user_songs')
      .upsert(
        {
          user_id: userId,
          song_id: songId,
          in_library: inLibrary ? new Date().toISOString() : null,
        },
        { onConflict: 'user_id,song_id' },
      )
      .select()
      .single();

    if (error) return reply.status(400).send({ error: error.message });
    if (inLibrary && body.title?.trim()) {
      void appendUserSignalEvent(userId, {
        type: 'like_save',
        songId,
        title: body.title.trim(),
        artist: (body.artists ?? []).map((a) => a.name).join(', '),
        timestampMs: Date.now(),
      });
    }
    recommendationsHomeCache.deleteByPrefix(`rec_home:${userId}:`);
    return reply.send({ song: data });
  });

  app.patch<{
    Params: { songId: string };
    Body: {
      lyrics_offset?: number;
      romanize_lyrics?: boolean;
      hide_from_quick_picks?: boolean;
    };
  }>('/api/library/songs/:songId', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { songId } = request.params;
    const patch: Record<string, unknown> = { user_id: userId, song_id: songId };
    if (request.body?.lyrics_offset !== undefined) patch.lyrics_offset = request.body.lyrics_offset;
    if (request.body?.romanize_lyrics !== undefined) {
      patch.romanize_lyrics = request.body.romanize_lyrics;
    }
    if (request.body?.hide_from_quick_picks !== undefined) {
      patch.hide_from_quick_picks = request.body.hide_from_quick_picks;
    }

    const { data, error } = await supabase
      .from('user_songs')
      .upsert(patch, { onConflict: 'user_id,song_id' })
      .select()
      .single();

    if (error) return reply.status(400).send({ error: error.message });
    return reply.send({ song: data });
  });

  // ── Playlists & Playlist Tracks ─────────────────────────────────────────────

  app.get('/api/library/playlists', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { data, error } = await supabase
      .from('playlists')
      .select('*')
      .eq('user_id', userId)
      .order('is_pinned', { ascending: false })
      .order('last_update_time', { ascending: false });

    if (error) return reply.status(500).send({ error: error.message });
    return reply.send({ playlists: data ?? [] });
  });

  app.get<{
    Params: { playlistId: string };
  }>('/api/library/playlists/:playlistId', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { playlistId } = request.params;
    const [playlistRes, tracksRes] = await Promise.all([
      supabase
        .from('playlists')
        .select('*')
        .eq('user_id', userId)
        .eq('id', playlistId)
        .maybeSingle(),
      supabase
        .from('playlist_song_map')
        .select(
          'id, position, set_video_id, song_id, songs(id, title, duration, thumbnail_url, album_id, album_name, explicit, is_video, song_artist_map(position, artists(id, name)))',
        )
        .eq('user_id', userId)
        .eq('playlist_id', playlistId)
        .order('position', { ascending: true }),
    ]);

    if (playlistRes.error) return reply.status(500).send({ error: playlistRes.error.message });
    if (!playlistRes.data) return reply.status(404).send({ error: 'Playlist not found' });

    return reply.send({
      playlist: playlistRes.data,
      tracks: tracksRes.data ?? [],
    });
  });

  app.post<{
    Body: {
      id?: string;
      name?: string;
      thumbnailUrl?: string | null;
      isPinned?: boolean;
      songs?: SongMetadataInput[];
    };
  }>('/api/library/playlists', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const name = request.body?.name?.trim();
    if (!name) return reply.status(400).send({ error: 'Missing required field: name' });

    const playlistId = request.body?.id?.trim() || `LP_${crypto.randomUUID().slice(0, 12)}`;
    const nowIso = new Date().toISOString();

    const { data: playlist, error } = await supabase
      .from('playlists')
      .upsert(
        {
          id: playlistId,
          user_id: userId,
          name,
          thumbnail_url:
            request.body?.thumbnailUrl ?? request.body?.songs?.[0]?.thumbnailUrl ?? null,
          is_pinned: Boolean(request.body?.isPinned),
          is_local: true,
          is_editable: true,
          created_at: nowIso,
          last_update_time: nowIso,
          bookmarked_at: nowIso,
        },
        { onConflict: 'user_id,id' },
      )
      .select()
      .single();

    if (error) return reply.status(400).send({ error: error.message });

    const initialSongs = request.body?.songs ?? [];
    if (initialSongs.length > 0) {
      for (const s of initialSongs) {
        await ensureSongAndArtists(s);
      }
      await supabase.from('playlist_song_map').insert(
        initialSongs.map((s, idx) => ({
          user_id: userId,
          playlist_id: playlistId,
          song_id: s.songId,
          position: idx,
        })),
      );
    }

    return reply.status(201).send({ playlist });
  });

  app.patch<{
    Params: { playlistId: string };
    Body: {
      name?: string;
      isPinned?: boolean;
      thumbnailUrl?: string | null;
      isPublic?: boolean;
      isCollaborative?: boolean;
    };
  }>('/api/library/playlists/:playlistId', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const patch: Record<string, unknown> = {
      last_update_time: new Date().toISOString(),
    };
    if (request.body?.name !== undefined) patch.name = request.body.name.trim();
    if (request.body?.isPinned !== undefined) patch.is_pinned = request.body.isPinned;
    if (request.body?.thumbnailUrl !== undefined) patch.thumbnail_url = request.body.thumbnailUrl;
    if (request.body?.isPublic !== undefined) patch.is_public = request.body.isPublic;
    if (request.body?.isCollaborative !== undefined) {
      patch.is_collaborative = request.body.isCollaborative;
      if (request.body.isCollaborative && request.body.isPublic === undefined) {
        patch.is_public = true;
      }
    }

    const { data, error } = await supabase
      .from('playlists')
      .update(patch)
      .eq('user_id', userId)
      .eq('id', request.params.playlistId)
      .select()
      .maybeSingle();

    if (error) {
      const msg = error.message || '';
      if (
        error.code === '42703' ||
        msg.includes('is_public') ||
        msg.includes('is_collaborative')
      ) {
        return reply.status(400).send({
          error:
            'Playlist sharing columns are not yet enabled in Supabase. Run supabase_migrations.sql in your SQL editor.',
        });
      }
      return reply.status(400).send({ error: msg });
    }
    if (!data) return reply.status(404).send({ error: 'Playlist not found' });
    return reply.send({ playlist: data });
  });

  // ── Shared & Collaborative Playlist Endpoints ───────────────────────────────

  app.get<{
    Params: { playlistId: string };
  }>('/api/playlists/shared/:playlistId', async (request, reply) => {
    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const viewerId = await getAuthUserId(request.headers.authorization);
    const { playlistId } = request.params;

    const { data: rows, error: plError } = await supabase
      .from('playlists')
      .select('*')
      .eq('id', playlistId)
      .limit(3);

    if (plError) return reply.status(500).send({ error: plError.message });
    if (!rows || rows.length === 0) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    const row =
      rows.find((r) => viewerId && r.user_id === viewerId) ??
      rows.find((r) => Boolean((r as Record<string, unknown>).is_public)) ??
      rows[0];

    const record = row as Record<string, unknown>;
    const isOwner = Boolean(viewerId && row.user_id === viewerId);
    const isPublic = Boolean(record.is_public);
    const isCollaborative = Boolean(record.is_collaborative);

    if (!isOwner && !isPublic && !isCollaborative) {
      return reply.status(403).send({ error: 'This playlist is private' });
    }

    const tracksRes = await supabase
      .from('playlist_song_map')
      .select(
        'id, position, set_video_id, song_id, songs(id, title, duration, thumbnail_url, album_id, album_name, explicit, is_video, song_artist_map(position, artists(id, name)))',
      )
      .eq('user_id', row.user_id)
      .eq('playlist_id', row.id)
      .order('position', { ascending: true });

    if (tracksRes.error) return reply.status(500).send({ error: tracksRes.error.message });

    return reply.send({
      playlist: row,
      tracks: tracksRes.data ?? [],
      isOwner,
      canEdit: isOwner || (isCollaborative && Boolean(viewerId)),
    });
  });

  app.post<{
    Params: { playlistId: string };
    Body: SongMetadataInput & { songs?: SongMetadataInput[] };
  }>('/api/playlists/shared/:playlistId/songs', async (request, reply) => {
    const actorUserId = await getAuthUserId(request.headers.authorization);
    if (!actorUserId) {
      return reply.status(401).send({ error: 'Sign in required to collaborate on playlists' });
    }

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { playlistId } = request.params;
    const { data: rows, error: plError } = await supabase
      .from('playlists')
      .select('*')
      .eq('id', playlistId)
      .limit(2);

    if (plError) return reply.status(500).send({ error: plError.message });
    if (!rows || rows.length === 0) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    const target =
      rows.find((r) => r.user_id === actorUserId) ??
      rows.find((r) => Boolean((r as Record<string, unknown>).is_collaborative)) ??
      rows[0];

    const isOwner = target.user_id === actorUserId;
    const isCollaborative = Boolean((target as Record<string, unknown>).is_collaborative);
    if (!isOwner && !isCollaborative) {
      return reply.status(403).send({ error: 'Collaborative editing is not enabled on this playlist' });
    }

    const body = request.body ?? ({} as SongMetadataInput & { songs?: SongMetadataInput[] });
    const itemsToAdd: SongMetadataInput[] =
      Array.isArray(body.songs) && body.songs.length > 0
        ? body.songs
        : body.songId
          ? [body]
          : [];

    if (itemsToAdd.length === 0) {
      return reply.status(400).send({ error: 'songId or non-empty songs array is required' });
    }

    const { data: existingPos } = await supabase
      .from('playlist_song_map')
      .select('position')
      .eq('user_id', target.user_id)
      .eq('playlist_id', target.id)
      .order('position', { ascending: false })
      .limit(1);

    let nextPos = existingPos && existingPos.length > 0 ? Number(existingPos[0].position) + 1 : 0;

    for (const s of itemsToAdd) {
      await ensureSongAndArtists(s);
    }

    const insertRows = itemsToAdd.map((s) => ({
      user_id: target.user_id,
      playlist_id: target.id,
      song_id: s.songId,
      position: nextPos++,
    }));

    const { data, error } = await supabase.from('playlist_song_map').insert(insertRows).select();
    if (error) return reply.status(400).send({ error: error.message });

    await supabase
      .from('playlists')
      .update({ last_update_time: new Date().toISOString() })
      .eq('user_id', target.user_id)
      .eq('id', target.id);

    return reply.status(201).send({ added: data ?? [] });
  });

  app.delete<{
    Params: { playlistId: string };
  }>('/api/library/playlists/:playlistId', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { error } = await supabase
      .from('playlists')
      .delete()
      .eq('user_id', userId)
      .eq('id', request.params.playlistId);

    if (error) return reply.status(400).send({ error: error.message });
    return reply.send({ deleted: true, playlistId: request.params.playlistId });
  });

  app.post<{
    Params: { playlistId: string };
    Body: SongMetadataInput & { songs?: SongMetadataInput[] };
  }>('/api/library/playlists/:playlistId/songs', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { playlistId } = request.params;
    const body = request.body ?? ({} as SongMetadataInput & { songs?: SongMetadataInput[] });
    const itemsToAdd: SongMetadataInput[] =
      Array.isArray(body.songs) && body.songs.length > 0
        ? body.songs
        : body.songId
          ? [body]
          : [];

    if (itemsToAdd.length === 0) {
      return reply.status(400).send({ error: 'songId or non-empty songs array is required' });
    }

    const { data: existingPos } = await supabase
      .from('playlist_song_map')
      .select('position')
      .eq('user_id', userId)
      .eq('playlist_id', playlistId)
      .order('position', { ascending: false })
      .limit(1);

    let nextPos = existingPos && existingPos.length > 0 ? Number(existingPos[0].position) + 1 : 0;

    for (const s of itemsToAdd) {
      await ensureSongAndArtists(s);
    }

    const insertRows = itemsToAdd.map((s) => ({
      user_id: userId,
      playlist_id: playlistId,
      song_id: s.songId,
      position: nextPos++,
    }));

    const { data, error } = await supabase.from('playlist_song_map').insert(insertRows).select();
    if (error) return reply.status(400).send({ error: error.message });

    await supabase
      .from('playlists')
      .update({ last_update_time: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('id', playlistId);

    return reply.status(201).send({ added: data ?? [] });
  });

  app.delete<{
    Params: { playlistId: string; songId: string };
  }>('/api/library/playlists/:playlistId/songs/:songId', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { playlistId, songId } = request.params;
    const { error } = await supabase
      .from('playlist_song_map')
      .delete()
      .eq('user_id', userId)
      .eq('playlist_id', playlistId)
      .eq('song_id', songId);

    if (error) return reply.status(400).send({ error: error.message });

    await supabase
      .from('playlists')
      .update({ last_update_time: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('id', playlistId);

    return reply.send({ removed: true, playlistId, songId });
  });

  // ── Speed Dial Items ────────────────────────────────────────────────────────

  app.get('/api/library/speed-dial', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { data, error } = await supabase
      .from('speed_dial_items')
      .select('*')
      .eq('user_id', userId)
      .order('create_date', { ascending: false });

    if (error) return reply.status(500).send({ error: error.message });
    return reply.send({ items: data ?? [] });
  });

  app.post<{
    Body: {
      id?: string;
      secondaryId?: string | null;
      title?: string;
      subtitle?: string | null;
      thumbnailUrl?: string | null;
      type?: 'SONG' | 'ALBUM' | 'ARTIST' | 'PLAYLIST';
      explicit?: boolean;
    };
  }>('/api/library/speed-dial', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const body = request.body ?? {};
    if (!body.id || !body.title || !body.type) {
      return reply.status(400).send({ error: 'id, title, and type are required' });
    }

    const { data, error } = await supabase
      .from('speed_dial_items')
      .upsert(
        {
          user_id: userId,
          id: body.id,
          secondary_id: body.secondaryId ?? null,
          title: body.title,
          subtitle: body.subtitle ?? null,
          thumbnail_url: body.thumbnailUrl ?? null,
          type: body.type,
          explicit: Boolean(body.explicit),
          create_date: Date.now(),
        },
        { onConflict: 'user_id,id' },
      )
      .select()
      .single();

    if (error) return reply.status(400).send({ error: error.message });
    return reply.status(201).send({ item: data });
  });

  app.delete<{
    Params: { id: string };
  }>('/api/library/speed-dial/:id', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { error } = await supabase
      .from('speed_dial_items')
      .delete()
      .eq('user_id', userId)
      .eq('id', request.params.id);

    if (error) return reply.status(400).send({ error: error.message });
    return reply.send({ deleted: true, id: request.params.id });
  });

  // ── Search History ──────────────────────────────────────────────────────────

  app.get('/api/library/search-history', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { data, error } = await supabase
      .from('search_history')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return reply.status(500).send({ error: error.message });
    return reply.send({ items: data ?? [] });
  });

  app.post<{
    Body: { query?: string };
  }>('/api/library/search-history', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const query = request.body?.query?.trim();
    if (!query) return reply.status(400).send({ error: 'query is required' });

    const { data, error } = await supabase
      .from('search_history')
      .upsert(
        {
          user_id: userId,
          query,
          created_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,query' },
      )
      .select()
      .single();

    if (error) return reply.status(400).send({ error: error.message });
    return reply.status(201).send({ item: data });
  });

  app.delete<{
    Querystring: { query?: string };
  }>('/api/library/search-history', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    let del = supabase.from('search_history').delete().eq('user_id', userId);
    if (request.query.query?.trim()) {
      del = del.eq('query', request.query.query.trim());
    }

    const { error } = await del;
    if (error) return reply.status(400).send({ error: error.message });
    return reply.send({ deleted: true });
  });

  // ── User Preferences ────────────────────────────────────────────────────────

  app.get('/api/library/preferences', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const { data, error } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) return reply.status(500).send({ error: error.message });
    return reply.send({
      preferences: data ?? {
        user_id: userId,
        hide_explicit: false,
        hide_video_songs: false,
        data_saver: false,
        audio_quality: 'AUTO',
        music_flow_prefs: {},
        lastfm_username: null,
      },
    });
  });

  const upsertPrefsHandler = async (
    request: {
      headers: { authorization?: string };
      body: {
        hide_explicit?: boolean;
        hide_video_songs?: boolean;
        data_saver?: boolean;
        audio_quality?: string;
        music_flow_prefs?: Record<string, unknown>;
        lastfm_username?: string | null;
      };
    },
    reply: { status: (c: number) => { send: (b: unknown) => unknown }; send: (b: unknown) => unknown },
  ) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) return reply.status(401).send({ error: 'Authentication required' });

    const supabase = getSupabase();
    if (!supabase) return reply.status(503).send({ error: 'Database unavailable' });

    const body = request.body ?? {};
    const patch: Record<string, unknown> = {
      user_id: userId,
      updated_at: new Date().toISOString(),
    };
    if (body.hide_explicit !== undefined) patch.hide_explicit = body.hide_explicit;
    if (body.hide_video_songs !== undefined) patch.hide_video_songs = body.hide_video_songs;
    if (body.data_saver !== undefined) patch.data_saver = body.data_saver;
    if (body.audio_quality !== undefined) patch.audio_quality = body.audio_quality;
    if (body.music_flow_prefs !== undefined) patch.music_flow_prefs = body.music_flow_prefs;
    if (body.lastfm_username !== undefined) patch.lastfm_username = body.lastfm_username;

    const { data, error } = await supabase
      .from('user_preferences')
      .upsert(patch, { onConflict: 'user_id' })
      .select()
      .single();

    if (error) return reply.status(400).send({ error: error.message });
    return reply.send({ preferences: data });
  };

  app.put('/api/library/preferences', upsertPrefsHandler as never);
  app.patch('/api/library/preferences', upsertPrefsHandler as never);
}
