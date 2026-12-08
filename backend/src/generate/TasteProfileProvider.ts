import { getSupabase } from '../db/supabase.js';
import { lastFmTasteApi } from './LastFmTasteApi.js';
import { songPlayStatsRepository, trackKeyOf } from './SongPlayStatsRepository.js';

export interface TasteProfile {
  topArtistNames: string[];
  topTrackKeys: string[];
  topGenres: string[];
  fetchedAtMillis: number;
}

export const TASTE_PROFILE_TTL_MILLIS = 60 * 60 * 1000; // 1 hour

interface DbTasteProfileRow {
  user_id: string;
  top_artists_json: string[];
  top_tracks_json: string[];
  top_genres_json: string[];
  confidence: number;
  updated_at_millis: number;
}

function normalizeStringArray(val: unknown, lowercase = false): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => (lowercase ? item.trim().toLowerCase() : item.trim()));
}

export class TasteProfileProvider {
  private readonly inMemoryCache = new Map<string, TasteProfile>();

  async get(userId: string, forceRefresh = false): Promise<TasteProfile | null> {
    if (!userId) return null;
    const now = Date.now();

    // 1. Check in-memory cache
    const memorySnapshot = this.inMemoryCache.get(userId);
    if (
      !forceRefresh &&
      memorySnapshot &&
      now - memorySnapshot.fetchedAtMillis < TASTE_PROFILE_TTL_MILLIS
    ) {
      return memorySnapshot;
    }

    const supabase = getSupabase();

    // 2. Check Supabase taste_profiles cache
    let staleDbEntity: DbTasteProfileRow | null = null;
    if (supabase) {
      const { data } = await supabase
        .from('taste_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (data) {
        staleDbEntity = data as DbTasteProfileRow;
        const updatedAt = Number(staleDbEntity.updated_at_millis || 0);
        if (!forceRefresh && now - updatedAt < TASTE_PROFILE_TTL_MILLIS) {
          const profile: TasteProfile = {
            topArtistNames: normalizeStringArray(staleDbEntity.top_artists_json, true),
            topTrackKeys: normalizeStringArray(staleDbEntity.top_tracks_json, false),
            topGenres: normalizeStringArray(staleDbEntity.top_genres_json, true),
            fetchedAtMillis: updatedAt,
          };
          this.inMemoryCache.set(userId, profile);
          return profile;
        }
      }
    }

    // 3. Cache miss or expired: check Last.fm username in user_preferences
    let lastFmUsername = '';
    if (supabase) {
      const { data: prefs } = await supabase
        .from('user_preferences')
        .select('lastfm_username')
        .eq('user_id', userId)
        .maybeSingle();
      lastFmUsername = (prefs?.lastfm_username as string | null)?.trim() ?? '';
    }

    if (lastFmUsername) {
      try {
        const [artists, tracks, tags] = await Promise.all([
          lastFmTasteApi.getUserTopArtists(lastFmUsername, 30),
          lastFmTasteApi.getUserTopTracks(lastFmUsername, 50),
          lastFmTasteApi.getUserTopTags(lastFmUsername, 15),
        ]);

        const fetchedArtists = artists.map((a) => a.trim().toLowerCase()).filter(Boolean);
        const fetchedTracks = tracks.map((t) => trackKeyOf(t.name, t.artist));
        const fetchedGenres = tags.map((t) => t.name.trim().toLowerCase()).filter(Boolean);

        if (fetchedArtists.length > 0 || fetchedTracks.length > 0) {
          const newProfile: TasteProfile = {
            topArtistNames: fetchedArtists,
            topTrackKeys: fetchedTracks,
            topGenres: fetchedGenres,
            fetchedAtMillis: now,
          };
          this.inMemoryCache.set(userId, newProfile);
          if (supabase) {
            await supabase.from('taste_profiles').upsert(
              {
                user_id: userId,
                top_artists_json: newProfile.topArtistNames,
                top_tracks_json: newProfile.topTrackKeys,
                top_genres_json: newProfile.topGenres,
                confidence: 1.0,
                updated_at_millis: now,
              },
              { onConflict: 'user_id' },
            );
          }
          return newProfile;
        }
      } catch {
        // Fall through to stale cache or local 30-day fallback
      }
    }

    // 4. Stale DB cache fallback
    if (staleDbEntity) {
      const staleProfile: TasteProfile = {
        topArtistNames: normalizeStringArray(staleDbEntity.top_artists_json, true),
        topTrackKeys: normalizeStringArray(staleDbEntity.top_tracks_json, false),
        topGenres: normalizeStringArray(staleDbEntity.top_genres_json, true),
        fetchedAtMillis: Number(staleDbEntity.updated_at_millis || now),
      };
      this.inMemoryCache.set(userId, staleProfile);
      return staleProfile;
    }

    // 5. Fallback to local 30-day listening history
    const thirtyDaysAgo = now - 30 * 86_400_000;
    const localStats = await songPlayStatsRepository.mostPlayedSince(userId, thirtyDaysAgo, 50);
    if (localStats.length > 0) {
      const artistSet = new Set<string>();
      for (const s of localStats) {
        const a = s.artist.trim().toLowerCase();
        if (a) artistSet.add(a);
      }
      const localProfile: TasteProfile = {
        topArtistNames: [...artistSet],
        topTrackKeys: localStats.map((s) => s.track_key),
        topGenres: [],
        fetchedAtMillis: now,
      };
      this.inMemoryCache.set(userId, localProfile);
      return localProfile;
    }

    return null;
  }

  async clear(userId: string): Promise<void> {
    this.inMemoryCache.delete(userId);
    const supabase = getSupabase();
    if (supabase && userId) {
      await supabase.from('taste_profiles').delete().eq('user_id', userId);
    }
  }
}

export const tasteProfileProvider = new TasteProfileProvider();
