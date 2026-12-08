import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';
import { getSupabase, upsertSong } from '../db/supabase.js';
import { SearchFilter, youtube } from '../youtube/innertube.js';
import type { SongItem } from '../youtube/types.js';

export interface ModifyPlaylistSongEntry {
  id: string | number;
  songId?: string;
  title: string;
  artist: string;
  position?: number;
}

export interface ModifyPlaylistInput {
  userId?: string | null;
  playlistId?: string;
  currentSongs?: ModifyPlaylistSongEntry[];
  prompt: string;
}

export interface ModifyPlaylistResponse {
  playlistId: string | null;
  removedIds: Array<string | number>;
  addedSongs: SongItem[];
  persisted: boolean;
}

interface AiModifyJson {
  remove_ids?: Array<string | number>;
  additions?: Array<{ title?: string; artist?: string }>;
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

function stripMarkdownFences(raw: string): string {
  return raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

export class AiPlaylistModifier {
  async modifyPlaylist(input: ModifyPlaylistInput): Promise<ModifyPlaylistResponse> {
    if (!config.geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured on the backend');
    }

    const supabase = getSupabase();
    let workingSongs: ModifyPlaylistSongEntry[] = input.currentSongs ?? [];

    // Load current playlist songs from Supabase if playlistId & userId provided and currentSongs omitted
    if (workingSongs.length === 0 && supabase && input.userId && input.playlistId) {
      const { data } = await supabase
        .from('playlist_song_map')
        .select('id, song_id, position, songs(id, title, song_artist_map(position, artists(name)))')
        .eq('user_id', input.userId)
        .eq('playlist_id', input.playlistId)
        .order('position', { ascending: true });

      workingSongs = (data ?? []).map((row: Record<string, unknown>) => {
        const songRel = row.songs as {
          id?: string;
          title?: string;
          song_artist_map?: Array<{ position: number; artists?: { name?: string } | null }>;
        } | null;
        const artists = (songRel?.song_artist_map ?? [])
          .slice()
          .sort((a, b) => a.position - b.position)
          .map((m) => m.artists?.name ?? '')
          .filter(Boolean)
          .join(', ');
        return {
          id: row.id as number,
          songId: String(row.song_id ?? ''),
          title: songRel?.title ?? String(row.song_id ?? ''),
          artist: artists,
          position: Number(row.position ?? 0),
        };
      });
    }

    const currentPlaylistJson = JSON.stringify(
      workingSongs.map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist,
      })),
    );

    const systemPrompt = `You are a highly accurate and strict music historian. The user wants to modify an existing playlist based on a specific prompt.
The user will provide an INSTRUCTION.
The CURRENT playlist is:
${currentPlaylistJson}

You must output ONLY a valid JSON object containing exactly two arrays: "remove_ids" (list of internal IDs to remove) and "additions" (list of objects with "title" and "artist").

CRITICAL RULES:
1. YOU MUST VERIFY THE RELEASE YEAR, MOVIE, AND ARTIST/ACTOR for EVERY SINGLE TRACK you add or remove.
2. For removals, ONLY include the "id" from the CURRENT playlist that match the user's removal instruction.
3. For additions, ONLY include songs that match the user's addition instruction.
4. You MUST output ONLY raw JSON. Do NOT include any markdown formatting (like \`\`\`json), explanations, or conversational text.

Example format:
{
  "remove_ids": [123, 456],
  "additions": [
    {"title": "Song Name", "artist": "Artist Name"}
  ]
}`;

    const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
    const response = await ai.models.generateContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: input.prompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
      },
    });

    const rawText = response.text?.trim() ?? '';
    if (!rawText) {
      throw new Error('Gemini returned an empty response');
    }

    let parsed: AiModifyJson;
    try {
      parsed = JSON.parse(stripMarkdownFences(rawText)) as AiModifyJson;
    } catch {
      throw new Error('Failed to parse AI JSON output');
    }

    const removeIds = Array.isArray(parsed.remove_ids) ? parsed.remove_ids : [];
    const additions = Array.isArray(parsed.additions) ? parsed.additions : [];

    // Resolve additions via InnerTube
    const addedSongs: SongItem[] = [];
    for (const add of additions) {
      const title = add.title?.trim() ?? '';
      const artist = add.artist?.trim() ?? '';
      if (!title) continue;
      const searchRes = await youtube.search(`${title} ${artist}`.trim(), SearchFilter.SONG).catch(() => null);
      const topResult = searchRes?.items.find((entry): entry is SongItem => entry.type === 'song');
      if (topResult) {
        addedSongs.push(topResult);
      }
    }

    let persisted = false;
    if (supabase && input.userId && input.playlistId) {
      const removeSet = new Set(removeIds.map((id) => String(id)));
      const mapRowIdsToDelete = workingSongs
        .filter((s) => removeSet.has(String(s.id)))
        .map((s) => s.id);

      if (mapRowIdsToDelete.length > 0) {
        await supabase
          .from('playlist_song_map')
          .delete()
          .eq('user_id', input.userId)
          .eq('playlist_id', input.playlistId)
          .in('id', mapRowIdsToDelete);
      }

      if (addedSongs.length > 0) {
        const maxPos = workingSongs.reduce(
          (max, item) => Math.max(max, item.position ?? 0),
          -1,
        );

        for (const s of addedSongs) {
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

        await supabase.from('playlist_song_map').insert(
          addedSongs.map((s, idx) => ({
            user_id: input.userId!,
            playlist_id: input.playlistId!,
            song_id: s.id,
            position: maxPos + 1 + idx,
          })),
        );
      }

      await supabase
        .from('playlists')
        .update({ last_update_time: new Date().toISOString() })
        .eq('user_id', input.userId)
        .eq('id', input.playlistId);

      persisted = true;
    }

    return {
      playlistId: input.playlistId ?? null,
      removedIds: removeIds,
      addedSongs,
      persisted,
    };
  }
}

export const aiPlaylistModifier = new AiPlaylistModifier();
