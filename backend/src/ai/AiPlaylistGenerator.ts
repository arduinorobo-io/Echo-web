import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { getSupabase, upsertSong } from '../db/supabase.js';
import { SearchFilter, youtube } from '../youtube/innertube.js';
import type { SongItem } from '../youtube/types.js';

export interface WeatherInfo {
  condition: string;
  weatherEmoji?: string;
  temperature: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  isDay: boolean;
}

export interface GeneratePlaylistInput {
  prompt: string;
  numberOfSongs?: number;
  weatherInfo?: WeatherInfo | null;
  userId?: string | null;
  persist?: boolean;
}

export interface GeneratedPlaylistResponse {
  playlistId: string;
  name: string;
  suggestedCount: number;
  matchedCount: number;
  songs: SongItem[];
  persisted: boolean;
}

interface AiSongSuggestion {
  title?: string;
  artist?: string;
}

interface AiGenerateJson {
  name?: string;
  songs?: AiSongSuggestion[];
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

function stripMarkdownFences(raw: string): string {
  return raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

async function resolveTracksWithConcurrency(
  suggestions: AiSongSuggestion[],
  concurrency = 4,
): Promise<SongItem[]> {
  const valid = suggestions.filter((s) => typeof s.title === 'string' && s.title.trim().length > 0);
  const results = new Array<SongItem | null>(valid.length).fill(null);
  let cursor = 0;

  await Promise.all(
    Array.from({ length: Math.min(concurrency, valid.length) }, async () => {
      while (cursor < valid.length) {
        const idx = cursor++;
        const item = valid[idx];
        const query = `${item.title!.trim()} ${item.artist?.trim() ?? ''}`.trim();
        const searchRes = await youtube.search(query, SearchFilter.SONG).catch(() => null);
        const topResult = searchRes?.items.find((entry): entry is SongItem => entry.type === 'song');
        if (topResult) {
          results[idx] = topResult;
        }
      }
    }),
  );

  const seenIds = new Set<string>();
  const deduped: SongItem[] = [];
  for (const song of results) {
    if (song && !seenIds.has(song.id)) {
      seenIds.add(song.id);
      deduped.push(song);
    }
  }
  return deduped;
}

export class AiPlaylistGenerator {
  async generatePlaylist(input: GeneratePlaylistInput): Promise<GeneratedPlaylistResponse> {
    if (!config.geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured on the backend');
    }

    const numberOfSongs = Math.min(Math.max(Math.round(input.numberOfSongs ?? 15), 1), 50);
    const weather = input.weatherInfo ?? null;

    const weatherDirective = weather
      ? `METEOROLOGICAL ATMOSPHERIC DIRECTIVE:
Current Weather: ${weather.condition} (${weather.weatherEmoji ?? ''})
Temperature: ${weather.temperature}°C (Feels like ${weather.feelsLike}°C)
Humidity: ${weather.humidity}%
Wind Speed: ${weather.windSpeed} km/h
Time of Day: ${weather.isDay ? 'Daytime' : 'Nighttime'}

ACOUSTIC SELECTION GUIDANCE:
Match acoustic properties (tempo, genre, instruments, energy, valence) to these meteorological conditions:
- Rainy/Gloomy/Thunderstorm: Lofi, acoustic indie, melancholic ambient, cozy jazz, warm piano, soft folk.
- Sunny/Bright/Clear: Upbeat pop, vibrant indie, summer anthems, energetic dance, cheerful acoustic.
- Foggy/Cold/Snowy: Soft ambient, chill synth, warm acoustic, atmospheric instrumental.
- Nighttime: Late night synthwave, chill beats, smooth R&B, ambient lounge, nocturnal jazz.`
      : '';

    const systemPrompt = `You are a highly accurate music curator and historian. The user will ask for an AI playlist.
You must output ONLY a valid JSON object with a creative playlist name and a list of exactly ${numberOfSongs} songs.

${weatherDirective}

CRITICAL RULES:
1. YOU MUST VERIFY THE RELEASE YEAR, MOVIE, AND ARTIST for EVERY SINGLE TRACK.
2. Include songs that EXACTLY match the user's prompt and atmospheric weather directive.
3. You MUST output ONLY raw JSON. Do NOT include markdown formatting (like \`\`\`json), explanations, or conversational text.

Example format:
{
  "name": "Creative Playlist Name",
  "songs": [
    {"title": "Song Name", "artist": "Artist Name"}
  ]
}`;

    const fullUserPrompt = [
      `Mood: ${input.prompt.trim() || 'Unspecified - drive solely by the weather vibe'}`,
      weather
        ? `Weather: ${weather.condition}, ${weather.temperature}°C (Feels like ${weather.feelsLike}°C), Humidity: ${weather.humidity}%, ${weather.isDay ? 'Daytime' : 'Nighttime'}`
        : null,
      `Desired playlist length: ${numberOfSongs}`,
    ]
      .filter(Boolean)
      .join('\n');

    const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
    const response = await ai.models.generateContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: fullUserPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
      },
    });

    const rawText = response.text?.trim() ?? '';
    if (!rawText) {
      throw new Error('Gemini returned an empty response');
    }

    let parsed: AiGenerateJson;
    try {
      parsed = JSON.parse(stripMarkdownFences(rawText)) as AiGenerateJson;
    } catch {
      throw new Error('Failed to parse AI JSON output');
    }

    const playlistName = parsed.name?.trim() || 'AI Playlist';
    const suggestions = Array.isArray(parsed.songs) ? parsed.songs : [];
    const resolvedSongs = await resolveTracksWithConcurrency(suggestions, 4);

    if (resolvedSongs.length === 0) {
      throw new Error('Failed to resolve any AI-suggested songs on YouTube Music');
    }

    const playlistId = `LP_AI_${crypto.randomUUID().slice(0, 12)}`;
    let persisted = false;

    const supabase = getSupabase();
    if (supabase && input.userId && input.persist !== false) {
      const nowIso = new Date().toISOString();
      const { error: plError } = await supabase.from('playlists').insert({
        id: playlistId,
        user_id: input.userId,
        name: playlistName,
        radio_endpoint_params: weather ? JSON.stringify(weather) : null,
        bookmarked_at: nowIso,
        created_at: nowIso,
        last_update_time: nowIso,
        thumbnail_url: resolvedSongs[0]?.thumbnail || null,
        is_local: true,
        is_editable: true,
      });

      if (!plError) {
        for (const s of resolvedSongs) {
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

        const rows = resolvedSongs.map((s, index) => ({
          user_id: input.userId!,
          playlist_id: playlistId,
          song_id: s.id,
          position: index,
        }));
        const { error: mapError } = await supabase.from('playlist_song_map').insert(rows);
        persisted = !mapError;
      }
    }

    return {
      playlistId,
      name: playlistName,
      suggestedCount: suggestions.length,
      matchedCount: resolvedSongs.length,
      songs: resolvedSongs,
      persisted,
    };
  }
}

export const aiPlaylistGenerator = new AiPlaylistGenerator();
