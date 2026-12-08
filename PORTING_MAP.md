# Echo Music Web Porting Blueprint (`PORTING_MAP.md`)

> Technical specification derived from the reference Android codebase (`./echo-ref/Echo-Music-main/`) for porting Echo Music to the web stack (`./backend` + `./frontend` + Supabase PostgreSQL).

---

## 1. Spotify Authentication, GraphQL/REST API & Track-Matching

### 1.1 Authentication & TOTP Token Flow (`SpotifyAuth.kt`, `SpotifyLoginScreen.kt`, `SpotifySessionManager.kt`)

Echo Music authenticates with Spotify's internal Web Player API **without a Spotify Developer Client ID**, using session cookies (`sp_dc`, optional `sp_key`) and an HMAC-SHA1 TOTP.

#### Cookie Acquisition (Web Port Equivalent of `SpotifyLoginScreen.kt`)
- **Android Login URL:** `https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F`
- **Android UA:** Mobile Chrome (`Mozilla/5.0 (Linux; Android 14; SM-S921U; Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36`) to avoid Google OAuth `disallowed_useragent` blocks.
- **Extracted Cookies:** `sp_dc` (required) and `sp_key` (optional) from `https://open.spotify.com`.
- **Web Port Note:** Browsers cannot read `HttpOnly` cookies from `open.spotify.com` cross-origin; on the web, users paste their `sp_dc` (and optional `sp_key`) or authenticate via a backend-hosted browser/extension flow, which stores credentials server-side per user (`user_integrations` table).

#### Endpoints & Headers (`SpotifyAuth.kt`)
- **User-Agent:** `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`
- **Required Headers:** `Accept: application/json, text/plain, */*`, `Accept-Language: en`, and `Cookie: sp_dc=<spDc>[; sp_key=<spKey>]` (for `/api/token`).
- **Server Time Endpoint:** `GET https://open.spotify.com/api/server-time`
  - Response: `{ "serverTime": <unix_epoch_seconds> }`
  - Caches `serverTimeOffsetSec = serverTime - localNowSec` in memory; falls back to local epoch seconds on failure.
- **TOTP Secret ("Nuance"):**
  - Hardcoded default (`DEFAULT_NUANCE`):
    - `s`: `"GM3TMMJTGYZTQNZVGM4DINJZHA4TGOBYGMZTCMRTGEYDSMJRHE4TEOBUG4YTCMRUGQ4DQOJUGQYTAMRRGA2TCMJSHE3TCMBY"` (Base32)
    - `v`: `61`
  - Remote Nuance Refresh Endpoint: `GET https://api.github.com/gists/22ed9c6ba463899e933427f7de1f0eef`
    - Parses first file's `content` as `List<{ s: string, v: number }>` and picks the entry with highest `v`.
- **TOTP Generation (`generateTotp`, RFC 6238):**
  1. Base32-decode `nuance.s` using alphabet `ABCDEFGHIJKLMNOPQRSTUVWXYZ234567` (strip `=`, uppercase).
  2. `timeStep = floor(serverTimeSec / 30)`.
  3. Encode `timeStep` as an 8-byte big-endian unsigned integer.
  4. Compute `hash = HMAC-SHA1(key, timeBytes)` (20 bytes).
  5. Dynamic truncation:
     ```text
     offset = hash[19] & 0x0F
     code   = ((hash[offset] & 0x7F) << 24)
            | ((hash[offset + 1] & 0xFF) << 16)
            | ((hash[offset + 2] & 0xFF) << 8)
            |  (hash[offset + 3] & 0xFF)
     totp   = String(code % 1_000_000).padStart(6, '0')
     ```
- **Token Exchange Endpoint:**
  `GET https://open.spotify.com/api/token?reason=transport&productType=web-player&totp=<totp>&totpServer=<totp>&totpVer=<nuance.v>`
  - Response (`SpotifyInternalToken`):
    ```json
    {
      "accessToken": "...",
      "accessTokenExpirationTimestampMs": 1733640000000,
      "isAnonymous": false,
      "clientId": "..."
    }
    ```
  - **Retry Logic:** If `isAnonymous == true` or `accessToken` is blank, retry **once** with `forceRefreshNuance = true` (fetching latest nuance from the GitHub Gist). If still anonymous/blank, throw HTTP `401`.
- **Token Caching & Session Handling (`SpotifySessionManager.kt`, `SpotifyImportRepository.kt`):**
  - Expiry grace window: `TOKEN_EXPIRY_GRACE_MS = 60_000` ms (refresh if `expiresAt <= now + 60_000`).
  - On HTTP `401` during token refresh or API retry: clear session and require re-authentication.
  - On transient network errors: retain cached session credentials.

---

### 1.2 Spotify GraphQL & REST Endpoints (`Spotify.kt`, `SpotifyHashProvider.kt`)

#### GraphQL Transport (`api-partner.spotify.com`)
- **Endpoint:** `POST https://api-partner.spotify.com/pathfinder/v2/query`
- **Headers:**
  - `Authorization: Bearer <accessToken>`
  - `app-platform: WebPlayer`
  - `Origin: https://open.spotify.com`
  - `Referer: https://open.spotify.com/`
  - `Accept: application/json`
  - `Content-Type: application/json; charset=UTF-8`
  - `User-Agent`: Randomized desktop Chrome `136..140` on Windows/macOS/Linux.
- **Request Body:**
  ```json
  {
    "variables": { "...": "..." },
    "operationName": "<operationName>",
    "extensions": {
      "persistedQuery": {
        "version": 1,
        "sha256Hash": "<sha256Hash>"
      }
    }
  }
  ```
- **Error & Retry Policy (`executeGqlWithRetries`, `graphqlPost`):**
  - `401`: Throw immediately (caller triggers one `sp_dc` token refresh and retries once).
  - `429`: Up to `3` attempts (`maxRetries = 3`). Delay `Retry-After` header seconds, or `2 * (attempt + 1)` seconds if header absent.
  - `412 Precondition Failed` OR GraphQL `errors[0].message` containing `"PersistedQueryNotFound"` (case-insensitive):
    1. Try `previousHash` (if registered and distinct from primary hash).
    2. If all candidates fail, invoke `onHashExpired(operationName)` and throw `412`.

#### Hardcoded Persisted-Query Hash Registry (`SpotifyHashProvider.kt`)

| `operationName` | `sha256Hash` | Used By / Variables |
|---|---|---|
| `profileAttributes` | `53bcb064f6cd18c23f752bc324a791194d20df612d8e1239c735144ab0399ced` | `me()` — `{}` |
| `libraryV3` | `973e511ca44261fda7eebac8b653155e7caee3675abb4fb110cc1b8c78b091c3` | `myPlaylists` (`filters:["Playlists"], flatten:true, includeFoldersWhenFlattening:false`), `myLibraryNode` (`flatten:false, folderUri`), `myArtists` (`filters:["Artists"]`) |
| `fetchPlaylist` | `346811f856fb0b7e4f6c59f8ebea78dd081c6e2fb01b77c954b26259d5fc6763` | `playlist`, `playlistTracks` (`uri: "spotify:playlist:<id>"`, `offset`, `limit`, `enableWatchFeedEntrypoint`) |
| `fetchLibraryTracks` | `087278b20b743578a6262c2b0b4bcd20d879c503cc359a2285baf083ef944240` | `likedSongs` (`offset`, `limit`) |
| `searchDesktop` | `4801118d4a100f756e833d33984436a3899cff359c532f8fd3aaf174b60b3b49` | `search` (`searchTerm`, `offset`, `limit`, `numberOfTopResults: 5`, `includeAudiobooks: false`, `includeArtistHasConcertsField: false`, `includePreReleases: false`, `includeLocalConcertsField: false`, `includeAuthors: false`) |
| `queryArtistOverview` | `5b9e64f43843fa3a9b6a98543600299b0a2cbbbccfdcdcef2402eb9c1017ca4c` | `artist`, `artistTopTracks`, `artistRelatedArtists` (`uri: "spotify:artist:<id>"`, `locale: ""`) |
| `getAlbum` | `b9bfabef66ed756e5e13f68a942deb60bd4125ec1f1be8cc42769dc0259b4b10` | `album` (`uri: "spotify:album:<id>"`, `locale: ""`, `offset: 0`, `limit: 50`) |
| `queryWhatsNewFeed` | `3b53dede3c6054e8b7c962dd280eb6761c5d1c82b06b039f4110d76a62b4966b` | `newReleases` (`offset`, `limit`, `onlyUnPlayedItems: false`, `includedContentTypes: ["ALBUM"]`) |
| `addToPlaylist` | `47b2a1234b17748d332dd0431534f22450e9ecbb3d5ddcdacbd83368636a0990` | `addTracksToPlaylist` (`playlistUri`, `playlistItemUris`, `newPosition: { moveType: "BOTTOM_OF_PLAYLIST", fromUid: null }`; 20s timeout) |
| `removeFromPlaylist` | `47b2a1234b17748d332dd0431534f22450e9ecbb3d5ddcdacbd83368636a0990` | `removeTracksFromPlaylist` (`playlistUri`, `uids`) |
| `moveItemsInPlaylist` | `47b2a1234b17748d332dd0431534f22450e9ecbb3d5ddcdacbd83368636a0990` | `moveItemsInPlaylist` (`playlistUri`, `uids`, `newPosition: { moveType: "BEFORE_UID" \| "BOTTOM_OF_PLAYLIST", fromUid }`) |
| `editPlaylistAttributes` | `35a1a9ce3a2f4f8c32ee0e24c63c2069c6613c0a0b7e56d0e40dabe69a0b4f80` | `editPlaylistAttributes` (`playlistUri`, optional `newName`, optional `newDescription`) |
| `addToLibrary` | `7c5a69420e2bfae3da5cc4e14cbc8bb3f6090f80afc00ffc179177f19be3f33d` | `addToLibrary` (`libraryItemUris`) |
| `removeFromLibrary` | `7c5a69420e2bfae3da5cc4e14cbc8bb3f6090f80afc00ffc179177f19be3f33d` | `removeFromLibrary` (`libraryItemUris`) |
| `home` | `23e37f2e58d82d567f27080101d36609009d8c3676457b1086cb0acc55b72a5d` | `home` (`homeEndUserIntegration: "INTEGRATION_WEB_PLAYER"`, `timeZone`, `sp_t: ""`, `facet: ""`, `sectionItemsLimit`, `includeEpisodeContentRatingsV2: false`) |
| `canvas` | `575138ab27cd5c1b3e54da54d0a7cc8d85485402de26340c2145f0f6bb5e7a9f` | `getCanvas` (`trackUri: "spotify:track:<id>"`) |

#### REST Fallback Endpoints (`https://api.spotify.com/v1/`)
Used only where GraphQL has no equivalent or as a fallback (`maxRetryDelaySec = 3` on `429`):
- `GET me` — fallback if `profileAttributes` GQL fails.
- `GET me/top/tracks?time_range=medium_term&limit=50&offset=0` — `failFastOn429 = true`.
- `GET me/top/artists?time_range=medium_term&limit=50&offset=0` — `failFastOn429 = true`.
- `GET recommendations?seed_tracks=...&seed_artists=...&seed_genres=...&limit=50`.
- `GET artists/{artistId}/related-artists` (though `artistRelatedArtists` GQL via `queryArtistOverview` is preferred).

---

### 1.3 Track-Matching Rules (`SpotifyPlaybackResolver.kt`, `SpotifyMapper.kt`, `SpotifyImportRepository.kt`)

#### Concurrency & Caching
- **Track Resolution Cache:** LRU cache of `1000` entries keyed by `track.id` -> `SongItem`.
- **Concurrency Limits:**
  - `SpotifyPlaybackResolver.resolutionSemaphore`: max `6` concurrent YouTube searches.
  - `SpotifyImportRepository.MAX_CONCURRENT_MATCHES`: `4` (with `MAX_CONCURRENT_SPOTIFY_COUNT_REQUESTS = 4`).
- **Playlist ID Parsing (`SpotifyImportRepository`):**
  - Matches regex `playlist[/:]([A-Za-z0-9]+)` (handles `open.spotify.com/playlist/{id}`, localized `/intl-xx/playlist/{id}`, `spotify:playlist:{id}`) or bare base62 ID `[A-Za-z0-9]{16,}`.
  - Local playlist ID convention: `"SPOTIFY_LIKED_SONGS"` and `"SPOTIFY_PLAYLIST_<spotifyId>"`.

#### Search Query Cascade (`SpotifyPlaybackResolver.findBestMatch`)
Queries are generated in order of preference (deduplicated, non-blank):
1. `"<firstArtist> <track.name>"` (`SpotifyMapper.buildSearchQuery(track)`)
2. `"<track.name> <firstArtist>"`
3. `"<track.name>"`

For each query:
1. Search YouTube Music (`FILTER_SONG`) **anonymously** (`setLogin = false`, no `cookie` / `dataSyncId`) so personal watch history does not bias results.
2. Filter to `SongItem` instances; if `hideExplicit == true`, drop `explicit == true`.
3. If anonymous search returns `0` candidates, retry with default auth (`setLogin = null`).

#### String Normalization (`SpotifyMapper.normalizeTitle`, 256-entry LRU cached)
Sequential transformations applied to both titles and artist strings:
1. `.lowercase()`
2. Remove `\(feat\..*?\)`
3. Remove `\(ft\..*?\)`
4. Remove `\[.*?]`
5. Remove `\(.*?remaster.*?\)` (case-insensitive)
6. Remove `\(.*?remix.*?\)` (case-insensitive)
7. Remove `[^a-z0-9\s]`
8. Collapse `\s+` to `" "` and `.trim()`

#### Similarity & Scoring Formulas (`SpotifyMapper.kt` & `SpotifyPlaybackResolver.kt`)
- **Bigram Dice Coefficient (`bigramSimilarity`):**
  - Unique 2-character sliding windows (`windowed(2).toSet()`).
  - Returns `1.0` if `a == b`; `0.0` if either bigram set is empty; otherwise `(2.0 * |bigramsA ∩ bigramsB|) / (|bigramsA| + |bigramsB|)`.
- **Title Pre-Filter (`titleSimilarity`):**
  - `1.0` if `normA == normB`; `0.0` if either is empty.
  - If `normA.contains(normB) || normB.contains(normA)`: `max(bigramSimilarity, 0.6)`.
  - Candidates with `titleSimilarity(track.name, candidate.title) < 0.25` are **rejected immediately**.
- **Duration Score (`durationScore(spotifyDurationMs, candidateDurationSec)`):**
  - If `candidateDurationSec == null` or `spotifyDurationMs <= 0`: `0.5`
  - Otherwise let `diff = abs(floor(spotifyDurationMs / 1000) - candidateDurationSec)`:
    - `diff <= 2`: `1.0`
    - `diff <= 5`: `0.8`
    - `diff <= 10`: `0.5`
    - `diff <= 30`: `0.2`
    - `diff > 30`: `0.0`
- **Composite `matchScore` (`0.0 .. 1.0`):**
  $$\text{matchScore} = 0.45 \cdot \text{titleScore} + 0.35 \cdot \text{artistScore} + 0.20 \cdot \text{durationScore}$$
  *(where `spotifyArtist = track.artists.joinToString(" ")` and `candidateArtist = candidate.artists.joinToString(" ")`)*
- **Early Exit & Acceptance Thresholds (`SpotifyPlaybackResolver`):**
  - Candidate loop returns immediately if `bestScore >= 0.85` (`SpotifyMapper.EARLY_EXIT_THRESHOLD` is `0.95` for batch precomputed calls).
  - Query loop stops before trying fallback queries if `bestScore >= 0.55`.
  - Final result returned only if `bestScore >= 0.35`; otherwise `null`.
- **Porting Bugfix Note (`SpotifyImportRepository.kt:306`):**
  - `syncPlaylistFast` compares `SpotifyMapper.matchScore(...) > 80.0`, which is always `false` because `matchScore` returns `0.0..1.0`. The web port must use `> 0.80` to match existing mirrored tracks without re-searching.
- **Secondary Integer Heuristic (`SpotifyPlaybackResolver.findBestMatch(candidates, ...)`):**
  - Title exact match `+30`, containment `+15`.
  - Any artist exact/substring match `+25`.
  - Duration diff: `<=3s: +20`, `<=8s: +12`, `<=20s: +5`, `>60s: -25`.
  - Unwanted version penalties (only if absent from Spotify title): `karaoke`, `instrumental`, `cover`, `tribute`, `parody` (`-30` each); `live` (`-15`).
  - Returns best candidate if `highestScore > 0`, else `allowed.firstOrNull()`.

---

## 2. Recommendation, Scoring, Decay & Ranking Algorithms

### 2.1 Playback Tracking & Play Stats (`SongPlayStatsRepository.kt`, `MusicService.kt`)

- **Canonical Track Key:**
  ```text
  trackKey = "${title.trim()}|${artist.trim()}".lowercase()
  ```
- **Listen Completion Hook (`MusicService.kt:5389-5403` -> `recordListenedMs`):**
  - `completed = true` iff:
    - `durationMs > 0` and `(totalPlayTimeMs / durationMs) >= 0.85`, OR
    - `durationMs <= 0` and `totalPlayTimeMs >= historyDurationMs`.
  - Upserts `song_play_stats`: increments `totalPlayTimeMs += listenedMs`, increments `playCount += 1` if `completed`, sets `lastPlayedAtMillis = now`.
- **Skip Detection Hook (`MusicService.kt:3493-3518` -> `recordSkip`):**
  - Recorded on media item transition when ALL hold:
    1. `!wasAutoTransition` (`reason != MEDIA_ITEM_TRANSITION_REASON_AUTO`)
    2. `completionRatio < 0.85f`
    3. `trackedAccumulatedPlayMs > 0`
    4. NOT a quick Music Flow browse (`!(activeQueue is MusicFlowQueue && trackedAccumulatedPlayMs < 10_000)`)
  - Upserts `song_play_stats`: increments `skipCount += 1`, updates `lastPlayedAtMillis = now` (`listenedMs` passed as `0` on skip transition because `onPlaybackStatsReady` records listened time).
- **Auto-Download Eligibility Query (`automaticDownloadCandidatesSince`):**
  - `lastPlayedAtMillis >= now - 7 days` AND `playCount >= 2` AND `skipCount < playCount` AND non-empty `videoId` and `title`, ordered by `playCount DESC, totalPlayTimeMs DESC, trackKey ASC`.

---

### 2.2 Local Taste Scoring (`LocalTasteEngine.kt`)

#### Constants
- `MAX_SUGGESTIONS = 25`
- `PLAY_WEIGHT = 2.0f`
- `SKIP_PENALTY = 3.0f`
- `LIKED_BONUS = 5.0f`
- `RECENCY_BONUS = 1.5f`
- `TIME_OF_DAY_BONUS = 1.3f`
- Recency window: `7 days` (`7 * 86_400_000` ms)
- History query window: `30 days` (`30 * 86_400_000` ms), `mostPlayedSince(thirtyDaysAgo, limit = 100)`, fallback `recentlyPlayed(limit = 20)`.

#### Candidate Filter (`applyCandidateFilter`)
A track is eligible as a seed iff:
1. `trackKey` is NOT in `recommendation_exclusions`, AND
2. `skipCount < 2 || totalPlayTimeMs > 45_000` (45 seconds).

#### Time-of-Day Buckets (`currentTimeOfDay`)
- `6..11` -> `"morning"`
- `12..17` -> `"afternoon"`
- `18..21` -> `"evening"`
- `22..23, 0..5` -> `"night"`

#### Base Scoring Formula (`scoreStats`)
Let:
- $\text{playMinutes} = \max(\text{totalPlayTimeMs}, 0) / 60000.0$
- $\text{isRecent} = (\text{now} - \text{lastPlayedAtMillis}) < 7 \times 86{,}400{,}000$
- $\text{isLiked} = (\text{trackKey} \in \text{likedKeys})$

$$\text{rawScore} = \ln(1.0 + \text{playMinutes}) \times 2.0 - \text{skipCount} \times 3.0 + (5.0 \text{ if isLiked}) + (1.5 \text{ if isRecent})$$

$$\text{hourMultiplier} = \begin{cases} 1.3 & \text{if } (\text{timeOfDay} = \text{"morning"} \land \text{isRecent}) \lor (\text{timeOfDay} = \text{"night"} \land \text{isLiked}) \\ 1.0 & \text{otherwise} \end{cases}$$

$$\text{scoreStats} = \max(\text{rawScore} \times \text{hourMultiplier},\ 0.0)$$

#### Local Expansion Pipeline (`LocalTasteEngine.generate`)
1. Take top `5` distinct `videoId`s from `eligibleSeeds` sorted descending by `scoreStats`.
2. For each seed `videoId`, call `YouTube.next(WatchEndpoint(videoId))` and (if `relatedEndpoint` is present) `YouTube.related(endpoint)`.
3. Collect `SongItem`s, deduplicating by `trackKey` and excluding `recommendation_exclusions`, stopping once `expandedSongs.size >= count` (`25`).
4. If `< 5` expanded songs, pad with `eligibleSeeds` (those with non-null `videoId`), deduplicated by `song.id`.
5. Persist as `"local_taste_daily_mix"` (`"My Taste Mix"`).

---

### 2.3 Last.fm Taste Profile & Genres (`TasteProfileProvider.kt`, `GenresRepository.kt`, `LastFmTasteApi.kt`)

#### `TasteProfileProvider` (1-Hour TTL Cache)
- `TASTE_PROFILE_TTL_MILLIS = 3_600_000` (1 hour).
- Resolution cascade (mutex-guarded):
  1. **In-memory cache** (if `< 1h` old).
  2. **DB `taste_profile` cache** (`id = 1`, if `now - updatedAtMillis < 1h`).
  3. **Last.fm API Fetch** (if `lastfm_username` configured; parallel calls with `period = overall`):
     - `method=user.gettopartists&limit=30` -> lowercase artist names
     - `method=user.gettoptracks&limit=50` -> `trackKeyOf(name, artist)`
     - `method=user.gettoptags&limit=15` -> lowercase tag names
     - Persists to `taste_profile` with `confidence = 1.0f`.
  4. **Stale DB Cache Fallback** (any age).
  5. **Local 30-Day Fallback:** `songPlayStatsDao.mostPlayedSince(now - 30d, limit = 50)` -> distinct lowercase artists & track keys, `topGenres = []`.

#### `GenresRepository` (`GENRE_CACHE_TTL_MILLIS = 3_600_000`)
- `genresForTrack(trackKey)`: extracts `artist` from `trackKey.split("|")[1]`, caches per-`trackKey` in memory for 1 hour, calls Last.fm `method=artist.gettoptags`.
- `topGenres(limit = 10)`: aggregates weighted genre scores from:
  1. `TasteProfile.topGenres`: `weight = (topGenres.size - index) * 1000.0`
  2. Top `15` played tracks (`mostPlayedSince(0, limit = 15)`): for each track's tags (2s timeout per track), adds `trackWeight = max(totalPlayTimeMs, 10.0)` to each tag's score.
  3. Sorts descending by aggregated score and returns top `limit`.

---

### 2.4 Hybrid Recommendation Engine (`RecommendationEngine.kt`)

Extends `LocalTasteEngine` with Last.fm similarity graph and genre affinity:

1. **Seed Selection:** Same `eligibleSeeds` from `scoreStats`. Selects `topSeeds = eligibleSeeds.take(3)`.
2. **User Top Genres:** Union of `tasteProfile.topGenres` and `genresRepository.topGenres(15).map { it.genre.lowercase() }`.
3. **Parallel External Signal Expansion:** For each of `topSeeds` (3 seeds):
   - `lastFmTasteApi.getSimilarTracks(seed.artist, seed.title)` (`limit = 30`) -> populates `similarTrackKeys`.
   - `lastFmTasteApi.getSimilarArtists(seed.artist)` (`limit = 20`) -> populates `similarArtistNames` (lowercase).
   - For the top `5` similar tracks per seed (not in `exclusions`), resolves playable `SongItem` via `YouTube.search("${track.artist} ${track.name}", FILTER_SONG)` -> adds first match to `externalCandidates`.
4. **Local YouTube Expansion:** Top `5` distinct `seedVideoIds` via `YouTube.next` + `YouTube.related` -> `localCandidates`.
5. **Candidate Merge & Cap:**
   - Merge `(externalCandidates + localCandidates)`, `distinctBy { it.id }`, exclude `exclusions` and duplicate `trackKey`s.
   - Cap candidate pool at `maxCandidatesToScore = max(count * 3, 30)`.
6. **Genre Resolution:** In parallel (2s total timeout) resolve `genresForTrack("track|${leadArtist.lowercase()}")` once per distinct lead artist.
7. **Composite Candidate Scoring (`scoreCandidateWithExternals`):**
   - **Base Score:**
     - If candidate `trackKey` exists in `song_play_stats`: `scoreStats(localStats, likedKeys, timeOfDay)`
     - If unplayed discovery candidate: `5.0f`
   - **Additive Bonuses (max `+5.5f`):**
     - `SIMILAR_TRACK_BONUS = +2.0f` if `trackKey in similarTrackKeys`
     - `SIMILAR_ARTIST_BONUS = +1.0f` if `artistName.lowercase() in similarArtistNames`
     - `TAG_MATCH_BONUS = +1.5f` (`matchesTopGenre`: candidate lead artist's Last.fm tags intersect `userTopGenres`)
     - `GENRE_MATCH_BONUS = +1.0f` (`matchesGenrePreference`: `hasGenreIntersection` OR any genre `g` in `userTopGenres` matches `\b<g>\b` case-insensitively in `songItem.title` or `artistName`)
   $$\text{finalScore} = \text{baseScore} + \text{similarTrackBonus} + \text{similarArtistBonus} + \text{tagMatchBonus} + \text{genreMatchBonus}$$
8. **Output:** Sort descending by `finalScore`, take `count` (pad with local `eligibleSeeds` if `< 5`), persist as `"local_taste_<epochMs>"` (`"Taste Mix (<TimeOfDay>)"`). Falls back to `LocalTasteEngine.generate()` on failure.

---

### 2.5 Music Flow Feed Ranking & Session Controls (`MusicFlowRanking.kt`, `MusicFlowRepository.kt`, `MusicFlowSession.kt`)

#### Feed Parameters & Limits
- `INITIAL_TARGET = 12` tracks on open
- `PREFETCH_THRESHOLD = 4` remaining tracks triggers `loadMore()`
- `MAX_FETCHES_PER_LOAD = 3` cursor fetches per batch
- `MAX_FEED_SIZE = 300` items max per session
- `SEEDS_PER_BATCH = 2` radio seeds fetched per `cursor.next()`
- `SEED_LIMIT = 6` per source, `LIKED_POOL = 40`, `RECENT_EXCLUSION_LIMIT = 30`
- `BROWSE_SKIP_THRESHOLD_MS = 10_000` (swipes `< 10s` in Music Flow do NOT record a skip in `song_play_stats`)

#### Seed & Radio Expansion (`MusicFlowRepository`)
1. `nowPlaying` (`NOW_PLAYING`) is placed as page 0 if present.
2. Personal seed pool interleaves round-robin across:
   - `recent`: last `6` recently played (`HISTORY`)
   - `liked`: `6` random picks from the 40 oldest/pool liked songs (`LIKED`)
   - `quickPicks`: first `6` Quick Picks (`QUICK_PICKS`)
3. Cold-start fallback if personal seeds are empty: `YouTube.home()` `SongItem`s (`CATALOG`).
4. Radio expansion: `YouTube.next(WatchEndpoint(videoId = seed.id, playlistId = "RDAMVM${seed.id}"))`, continuing via `tailContinuation` once seeds drain; batches interleaved round-robin.
5. Offline fallback: shuffled downloaded songs (`OFFLINE`).
6. Content filters applied to every batch: explicit filter (`hideExplicit`), video song filter (`hideVideoSongs || dataSaver`), blocked artists, disliked songs.

#### Candidate Filtering (`filterMusicFlowCandidates`)
Drops any candidate where:
- `songId` is blank, OR
- `songId in seenSongIds`, OR `trackKey in seenTrackKeys`, OR
- `trackKey in excludedTrackKeys` (`recommendation_exclusions`), OR
- `songId in hiddenSongIds` (`hideFromQuickPicks = 1` + session "Not interested"), OR
- `songId in recentSongIds` (last `30` played when `MusicFlowHideRecentKey` is true), OR
- duplicate `songId` or `trackKey` within the same batch.

#### Scoring & Artist-Spacing Ranking (`rankMusicFlowCandidates`)
- **Default `MusicFlowRankingConfig`:**
  - `artistSpacing = 2`
  - `likedArtistBoost = 1.0f`
  - `lessLikeThisPenalty = 2.5f`
  - `positionDecay = 0.02f`
  - `sourceWeights`:
    - `LIKED`: `0.8f`
    - `HISTORY`: `0.6f`
    - `QUICK_PICKS`: `0.5f`
    - `OFFLINE`: `0.4f`
    - `CATALOG`: `0.2f`
    - (`NOW_PLAYING`: `0.0f` default if unmapped)
- **Score at batch index $i$:**
  $$\text{score}_i = \text{sourceWeight}(\text{source}_i) - 0.02 \cdot i + (1.0 \text{ if } \text{primaryArtistKey}_i \in \text{likedArtists}) - (2.5 \text{ if } \text{primaryArtistKey}_i \in \text{lessLikeArtists})$$
  where `primaryArtistKey = song.artists.firstOrNull()?.let { it.id ?: it.name.lowercase() }`.
- **Greedy Artist-Spacing Pass:**
  1. Sort candidates descending by $\text{score}_i$.
  2. Maintain a sliding queue `recent` of size $\le 2$ (`artistSpacing`), initialized with the last `2` items' `primaryArtistKey`s from the existing feed tail.
  3. Repeatedly pick the first remaining candidate where `primaryArtistKey == null || primaryArtistKey !in recent` (falling back to index `0` if every remaining candidate violates spacing), append its `primaryArtistKey` to `recent`, and evict oldest if `recent.size > 2`.

---

### 2.6 SponsorBlock Integration (`SponsorBlockRepository.kt`)

- **Endpoint:**
  `GET https://sponsor.ajay.app/api/skipSegments?videoID=<videoId>&categories=%5B%22sponsor%22,%22intro%22,%22outro%22,%22interaction%22,%22selfpromo%22,%22music_offtopic%22%5D`
- **Caching & Error Behavior:**
  - In-memory map `videoId -> List<SponsorBlockSegment>` (each with `segment: [startSec, endSec]`, `UUID`, `category`, `actionType`, `locked`, `votes`, `description`).
  - HTTP `404` is treated silently as `emptyList()`.

---

## 3. YouTube InnerTube Extraction, Cipher Solver & PoToken Pipeline

### 3.1 InnerTube API Clients & Stream Resolution (`InnerTube.kt`, `YouTubeClient.kt`, `YTPlayerUtils.kt`, `InnerTubeXResolver.kt`)

#### Core InnerTube HTTP Request Format
- **Base URL:** `https://music.youtube.com/youtubei/v1/` (`player?prettyPrint=false`, `next`, `search`, `browse`, etc.).
- **Headers:**
  - `X-Goog-Api-Format-Version: 1`
  - `X-YouTube-Client-Name: <client.clientId>`
  - `X-YouTube-Client-Version: <client.clientVersion>`
  - `X-Origin: https://music.youtube.com`
  - `Referer: https://music.youtube.com/`
  - `X-Goog-Visitor-Id: <visitorData>` — **mandatory on all clients, including unauthenticated ones (`VISIONOS`, `ANDROID_VR_1_65_10`)**, otherwise YouTube returns `UNPLAYABLE` / `LOGIN_REQUIRED` with zero formats.
  - When authenticated (`setLogin && client.loginSupported && cookie != null`):
    - `cookie: <cookie>`
    - `Authorization: SAPISIDHASH <epochSec>_<sha1("${epochSec} ${SAPISID} https://music.youtube.com")>`
- **Body Fields for `/player`:**
  - `context.client`: `{ clientName, clientVersion, osName, osVersion, deviceMake, deviceModel, androidSdkVersion, gl, hl, visitorData }`
  - `context.user.onBehalfOfUser`: `dataSyncId` (only when `client.loginSupported`)
  - `playbackContext.contentPlaybackContext.signatureTimestamp`: `sts` (when `client.useSignatureTimestamp`)
  - `serviceIntegrityDimensions.poToken`: `playerRequestPoToken` (when `client.useWebPoTokens && poToken != null`)

#### Client Priority & Measured Behavior (`YTPlayerUtils.kt` & `InnerTubeXResolver.kt`)

| Role / Order | Client (`clientId`) | Version | Auth / STS / PoToken | Measured Stream Behavior |
|---|---|---|---|---|
| **Metadata** (`MAIN_CLIENT`) | `WEB_REMIX` (`67`) | `1.20260213.01.00` | Login, STS, WebPoToken | Used for `videostatsPlaybackUrl`, `audioConfig`, and `videoDetails` (`playerResponseForMetadata`). Formats require sig + n + PoToken. |
| **Primary Extraction** | `InnerTubeX` (`v0.7.0`) | Live-benchmarked catalog | `PoTokenGenerator` + `RemotePlayerConfigStore` (`zemer-cipher`) | `InnerTubeXResolver.extract()` requests `allowHls=false, allowSabr=false, allowBoundedRange=true`; tracks refused `(videoId, profileId)` for 10 min (`EXCLUDE_MS`). |
| **Fallback 1** | `VISIONOS` (`101`) | `0.1` | No login, no STS | Serves complete unthrottled files (`206` across full byte range); requires `X-Goog-Visitor-Id`. |
| **Fallback 2** | `ANDROID_VR_1_65_10` (`28`) | `1.65.10` | No login, no STS (`osVersion="12L"`, `gzip` UA) | Whole-file direct URLs; requires `X-Goog-Visitor-Id`. Older `1.43.32` / `1.61.48` are server-side bot-gated. |
| **Fallback 3** | `TVHTML5` (`7`) | `7.20260213.00.00` | Login required, STS, WebPoToken | Needed for privately-owned/uploaded tracks; requires `n`-transform. |
| **Fallback 4** | `ANDROID_VR_1_43_32` (`28`) | `1.43.32` | No login | Control client against `1.65.10`. |
| **Fallback 5–6** | `IPADOS` (`5`) / `IOS` (`5`) | `21.03.3` / `21.03.1` | No login | **~1 MiB byte-prefix preview cap** (`403` past ~1 MiB); last-resort only. |
| **Age-Restricted** | `WEB_CREATOR` (`62`) | `1.20260213.00.00` | Login required, STS, **WebPoToken** | Only client returning `OK` for age-restricted tracks; all formats use `signatureCipher` + `n` + `&pot=`. |

#### Stream Probe Rules (`YTPlayerUtils.validateStatus`)
- Sends `HEAD` with `Range`:
  - `bytes=${contentLength - 1}-${contentLength - 1}` when `contentLength > 0` (detects ~1 MiB preview caps immediately).
  - Fallback `bytes=0-524287` (`VALIDATION_CHUNK_LENGTH = 512 KiB`) when `contentLength` is unknown.
- Must send the client's exact media headers (`InnerTubeXResolver.headersFor(url)` / `PlayerClient.mediaHeaders()`), because YouTube `- Topic` art tracks return `403` to `Range`-less `HEAD` requests.
- `2xx` or `405` (HEAD refused) -> accepted; `403`/`410` -> rejected (triggers `InnerTubeXResolver.onRefused(url)` + `cipherService.refreshAfterStreamRejection()`); `IOException` -> accepted optimistically.

---

### 3.2 How `player_configs.json`, `yt.solver.core.js`, and `po_token.html` Work Together

```text
  [1] PlayerJsFetcher
       ├─ GET https://www.youtube.com/iframe_api  ──▶ regex extract 8-char <hash>
       └─ GET https://www.youtube.com/s/player/<hash>/player_ias.vflset/en_GB/base.js  (cached 6h)
              │
              ├──────────────────────────────┐
              ▼                              ▼
  [2a] PlayerConfigStore + Cipher       [2b] EJS AST Solver (yt.solver.core.js)
       ├─ Bundled player_configs.json        ├─ meriyah.js (JS -> ESTree AST)
       ├─ Remote overlay (Faraday /          ├─ yt.solver.core.js (jsc()):
       │  zemer-cipher, ETag + 6h TTL)       │   • injects browser shims (setupNodes)
       ├─ Regex-validated sig & nClass       │   • pattern-matches sig (extract$1) & n (extract)
       └─ Injects window._cipherSigFunc      │   • strips side-effect statements
          & window._nTransformFunc           │   • outputs _result.n / _result.sig
          into player.js                     └─ astring.js (AST -> preprocessed JS)
              │                                      │
              └──────────────┬───────────────────────┘
                             ▼
                  [3] Signature & n-Param Solving
                       • sig: decrypts signatureCipher `s` -> appends `&sp=<decrypted>`
                       • n:   transforms `?n=<val>` -> prevents 403 / throttling
                             │
                             ▼
  [4] BotGuard PoToken (po_token.html + PoTokenWebView + PoTokenGenerator)
       ├─ POST /api/jnn/v1/Create -> challengeData (descramble +97 byte shift if scrambled)
       ├─ runBotGuard(challengeData) -> { webPoSignalOutput, botguardResponse }
       ├─ POST /api/jnn/v1/GenerateIT -> [integrityToken, ttlSec]
       ├─ createPoTokenMinter(webPoSignalOutput, integrityToken)  [once per session]
       └─ obtainPoToken(bindingUint8Array) -> base64url PoToken (110–128 bytes)
              • session-bound (visitorData / dataSyncId) -> `&pot=` on googlevideo URL & WEB_REMIX /player
```

#### Component Details

1. **`player_configs.json` (`PlayerConfigStore.kt`, `PlayerConfigParser.kt`, `CipherWebView.kt`):**
   - Schema (`schemaVersion: 1`):
     ```json
     {
       "schemaVersion": 1,
       "players": {
         "<8-hex-hash>": {
           "sig": "Tl(48,5831,INPUT)",
           "nClass": "W_",
           "sts": 20602,
           "aliases": ["a6fc27c5"]
         }
       }
     }
     ```
   - **Security Validation (`PlayerConfigParser`):**
     - Hash and aliases must match `^[a-f0-9]{8}$` with zero cross-entry duplicates.
     - `sig` must match `^[A-Za-z0-9$_]{1,8}\(\d+,\d+,INPUT\)$`.
     - `nClass` must match `^[A-Za-z0-9$_]{1,8}$`.
     - `sts` must be a positive JSON integer (non-string).
   - **Local Expression Construction:**
     - `sig`: `window._cipherSigFunc = function(sig) { try { return <sig.replace("INPUT","sig")>; } catch(e) { return null; } };`
     - `nClass`:
       ```js
       window._nTransformFunc = function(n) {
         try {
           return (function(n){
             try {
               var u = new g.<nClass>('https://x.googlevideo.com/videoplayback?n=' + n, true);
               var t = u.get('n');
               return (t && t !== n) ? t : n;
             } catch(e) { return n; }
           })(n);
         } catch(e) { return n; }
       };
       ```
     - Injected directly before `})(_yt_player);` inside `player.js` (note: `FunctionNameExtractor` takes `sts` from `player.js` literal `signatureTimestamp['":\s]+(\d+)` first, falling back to `player_configs.json`'s `sts`).
   - **Remote Registries & Self-Healing:**
     - `PlayerConfigStore` remote: `https://raw.githubusercontent.com/MetrolistGroup/faraday/master/registry/player_configs.json` (`6h` TTL, `If-None-Match` ETag, `5m` separate cooldowns for missing hash vs CDN 403 rejection).
     - `InnerTubeXResolver` remote: `https://raw.githubusercontent.com/ZemerTeam/zemer-cipher/master/library/src/main/assets/player_configs.json`.
     - `player_dates.json` (`PlayerDatesStore.kt`): cosmetic `hash -> YYYY-MM-DD` onboarding map from `MetrolistGroup/Metrolist` repo.

2. **`yt.solver.core.js` + `meriyah.js` + `astring.js` (`EjsNTransformSolver.kt`):**
   - Generated by `yt-dlp/ejs`. Exposes `jsc(input)`.
   - When `player_configs.json` lacks a player hash (or for SABR/EJS path), `jsc` parses `player.js` with `meriyah.parse`:
     - Locates the player IIFE body (`body.length == 1` or `2`).
     - Prepends `setupNodes` (`XMLHttpRequest`, `window.location = new URL("https://www.youtube.com/watch?v=yt-dlp-wins")`, `document`, `navigator`, `self`).
     - AST-matches `sig` (`extract$1`: 3-arg function calling `decodeURIComponent` near `body.at(-2)`) and `n` (`extract`: 1-element array `[fn]` or 1-arg function with `try/catch` returning `str[idx] + n` at `body.at(-2)`).
     - Drops non-assignment expression statements (`ExpressionStatement` other than `AssignmentExpression` or `Literal`) so top-level player bootstrap does not execute.
     - Appends `_result.n = ...; _result.sig = ...;` and serializes with `astring.generate(ast)`.
   - Caching `preprocessed_player` (keyed by player hash) reduces subsequent solves from ~8.7s (cold parse) to <5ms (`jsc({ type: 'preprocessed', preprocessed_player, requests: [{ type: 'n', challenges: [...] }] })`).
   - **Web Port Advantage:** On Node.js (`./backend`), `meriyah` + `astring` + `yt.solver.core.js` run directly in-process via `new Function` or `vm.runInNewContext` with **no WebView required**!

3. **`po_token.html` (`PoTokenWebView.kt`, `PoTokenGenerator.kt`, `JavaScriptUtil.kt`):**
   - **Endpoints & Headers:**
     - `POST https://www.youtube.com/api/jnn/v1/Create` (body: `["O43z0dpjhgX20SCx4KAo"]`)
     - `POST https://www.youtube.com/api/jnn/v1/GenerateIT` (body: `["O43z0dpjhgX20SCx4KAo", "<botguardResponse>"]`)
     - Headers: `Content-Type: application/json+protobuf`, `Accept: application/json`, `x-goog-api-key: AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw`, `x-user-agent: grpc-web-javascript/0.1`, `User-Agent: Chrome/131`.
   - **Challenge Descrambling (`JavaScriptUtil.kt`):**
     - If Create response JSON array has `scrambled.size > 1 && scrambled[1].isString`, decode YouTube's URL-safe base64 (`-`->`+`, `_`->`/`, `.`->`=`) and shift each byte by `+97` (`(byte + 97) & 0xFF`) to obtain JSON array `[messageId, [safeScript], [trustedUrl], interpreterHash, program, globalName, ..., clientExperimentsStateBlob]`.
   - **Execution Sequence in `po_token.html`:**
     1. `runBotGuard(challengeData)` evaluates `interpreterJavascript`, executes `window[globalName].a(program, vmFunctionsCallback, true, undefined, noop, [[], []])`, polls 1ms for `asyncSnapshotFunction` (10s timeout), and calls `asyncSnapshotFunction` to produce `{ webPoSignalOutput, botguardResponse }`.
     2. `GenerateIT` returns `[integrityTokenB64, expirationSeconds]`; client subtracts a 10-minute safety margin from `expirationInstant`.
     3. `createPoTokenMinter(webPoSignalOutput, integrityTokenU8)` calls `webPoSignalOutput[0](integrityToken)` **once** and caches `poTokenMinter`.
     4. `obtainPoToken(identifierU8)` calls `poTokenMinter(identifier)` (handles sync or Promise return; expects 110–128 byte `Uint8Array`) and encodes to URL-safe base64 (`+`->`-`, `/`->`_`).
   - **Web Port Note:** On Node.js (`./backend`), replace Android `WebView` + `po_token.html` with `bgutils-js` + `jsdom` (or a persistent headless Chromium/Playwright context) using the exact same `Create` -> `GenerateIT` -> minter lifecycle, caching the minter per `visitorData` session until `expirationInstant`.

---

## 4. Supabase PostgreSQL Schema Blueprint (Replacing Android Room v48)

### 4.1 Environment & Connection Strategy (`./backend/.env`)

- **`DATABASE_URL`** (port `6543`, `?pgbouncer=true`): Supabase Transaction Pooler — use for all runtime backend queries (note: disable prepared statements in the Postgres driver, e.g. `prepare: false` in `postgres.js` or Prisma's `pgbouncer=true`).
- **`DIRECT_URL`** (port `5432`): Direct PostgreSQL connection — use exclusively for schema migrations (`psql`, Prisma Migrate, Drizzle Kit, or SQL migration scripts).
- **`SUPABASE_URL` & `SUPABASE_SECRET_KEY`**: Server-side service credentials for `./backend` (bypasses RLS when running trusted backend operations; all user-scoped queries must still filter by authenticated `user_id` derived from the verified Supabase Auth JWT via `SUPABASE_JWKS_URL`).
- **`NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`** (`./frontend/.env.local`): Client-side Supabase Auth + optional RLS-protected reads.

---

### 4.2 Room v48 -> PostgreSQL Mapping Strategy

Android Room (`MusicDatabase.kt`, version `48`) has **21 entities** and **3 views** in a single-user local SQLite database. For a multi-user Supabase web backend:

1. **Type Conversions (`Converters.kt`):**
   - Room `LocalDateTime` (stored as UTC epoch ms `Long` in SQLite) -> `TIMESTAMPTZ` in PostgreSQL.
   - Millisecond epoch columns used directly in arithmetic (`SongPlayStatsEntity.lastPlayedAtMillis`, `RecommendationExclusionEntity.excludedAtMillis`, `TasteProfileEntity.updatedAtMillis`, `BeatInfoEntity.analyzedAt`, `SpeedDialItem.createDate`) -> `BIGINT` (or `TIMESTAMPTZ` with epoch conversion helpers; keeping `BIGINT` avoids rounding drift against `System.currentTimeMillis()`).
   - Room `Boolean` (`INTEGER 0/1`) -> `BOOLEAN`.
2. **Multi-User Split vs Single-User Room Tables:**
   - **Shared Catalog / Metadata Tables** (keyed by YouTube `videoId` / `browseId` / `channelId`, shared across users): `songs`, `artists`, `albums`, `song_artist_map`, `song_album_map`, `album_artist_map`, `related_song_map`, `formats`, `lyrics`, `beat_info`.
   - **Per-User State & Library Tables** (scoped by `user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE` with RLS): `user_songs` (splits per-user flags off Room's `song` table: `liked`, `liked_date`, `in_library`, `total_play_time`, `lyrics_offset`, `romanize_lyrics`, `hide_from_quick_picks`, `is_uploaded`), `user_artists`, `user_albums`, `playlists`, `playlist_song_map`, `set_video_ids`, `play_events`, `play_counts`, `song_play_stats`, `recommendation_exclusions`, `taste_profiles`, `search_history`, `recognition_history`, `speed_dial_items`.
   - **Web Replacement for Android DataStore (`PreferenceKeys`):** `user_preferences` and `user_integrations` (Spotify `sp_dc`/`sp_key`/tokens, YouTube session cookies/`visitorData`/`dataSyncId`).

---

### 4.3 Complete PostgreSQL DDL

```sql
-- ============================================================================
-- 1. SHARED CATALOG & MEDIA METADATA TABLES (replaces global Room entities)
-- ============================================================================

-- Replaces Room `song` (catalog fields)
CREATE TABLE public.songs (
  id TEXT PRIMARY KEY,                          -- YouTube videoId or local id
  title TEXT NOT NULL,
  duration INTEGER NOT NULL DEFAULT -1,         -- seconds (-1 = unknown)
  thumbnail_url TEXT,
  album_id TEXT,
  album_name TEXT,
  explicit BOOLEAN NOT NULL DEFAULT FALSE,
  year INTEGER,
  release_date TIMESTAMPTZ,                     -- Room `date`
  date_modified TIMESTAMPTZ,
  library_add_token TEXT,
  library_remove_token TEXT,
  is_local BOOLEAN NOT NULL DEFAULT FALSE,
  is_downloaded BOOLEAN NOT NULL DEFAULT FALSE, -- client cache hint / legacy parity
  is_video BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_songs_album_id ON public.songs (album_id);

-- Replaces Room `artist` (catalog fields)
CREATE TABLE public.artists (
  id TEXT PRIMARY KEY,                          -- UC... / FEmusic_... / LA...
  name TEXT NOT NULL,
  thumbnail_url TEXT,
  channel_id TEXT,
  is_local BOOLEAN NOT NULL DEFAULT FALSE,
  last_update_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Replaces Room `album` (catalog fields)
CREATE TABLE public.albums (
  id TEXT PRIMARY KEY,                          -- MPREb... browseId
  playlist_id TEXT,
  title TEXT NOT NULL,
  year INTEGER,
  thumbnail_url TEXT,
  theme_color INTEGER,
  song_count INTEGER NOT NULL DEFAULT 0,
  duration INTEGER NOT NULL DEFAULT 0,
  explicit BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  is_local BOOLEAN NOT NULL DEFAULT FALSE,
  last_update_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Replaces Room `song_artist_map`
CREATE TABLE public.song_artist_map (
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (song_id, artist_id)
);
CREATE INDEX idx_song_artist_map_song_id ON public.song_artist_map (song_id);
CREATE INDEX idx_song_artist_map_artist_id ON public.song_artist_map (artist_id);

-- Replaces Room `song_album_map`
CREATE TABLE public.song_album_map (
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  album_id TEXT NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  track_index INTEGER NOT NULL,                 -- Room `index` column (reserved keyword in SQL)
  PRIMARY KEY (song_id, album_id)
);
CREATE INDEX idx_song_album_map_song_id ON public.song_album_map (song_id);
CREATE INDEX idx_song_album_map_album_id ON public.song_album_map (album_id);

-- Replaces Room `album_artist_map`
CREATE TABLE public.album_artist_map (
  album_id TEXT NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  artist_order INTEGER NOT NULL,                -- Room `order` column (reserved keyword in SQL)
  PRIMARY KEY (album_id, artist_id)
);
CREATE INDEX idx_album_artist_map_album_id ON public.album_artist_map (album_id);
CREATE INDEX idx_album_artist_map_artist_id ON public.album_artist_map (artist_id);

-- Replaces Room `related_song_map`
CREATE TABLE public.related_song_map (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  related_song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE
);
CREATE INDEX idx_related_song_map_song_id ON public.related_song_map (song_id);
CREATE INDEX idx_related_song_map_related_song_id ON public.related_song_map (related_song_id);

-- Replaces Room `format`
CREATE TABLE public.formats (
  id TEXT PRIMARY KEY,                          -- songId / videoId
  itag INTEGER NOT NULL,
  mime_type TEXT NOT NULL,
  codecs TEXT NOT NULL,
  bitrate INTEGER NOT NULL,
  sample_rate INTEGER,
  content_length BIGINT NOT NULL,
  loudness_db DOUBLE PRECISION,
  perceptual_loudness_db DOUBLE PRECISION,
  playback_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Replaces Room `lyrics`
CREATE TABLE public.lyrics (
  id TEXT PRIMARY KEY,                          -- songId / videoId
  lyrics TEXT NOT NULL,                         -- or 'LYRICS_NOT_FOUND'
  provider TEXT NOT NULL DEFAULT 'Unknown',
  translated_lyrics TEXT NOT NULL DEFAULT '',
  translation_language TEXT NOT NULL DEFAULT '',
  translation_mode TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Replaces Room `beat_info`
CREATE TABLE public.beat_info (
  song_id TEXT PRIMARY KEY,
  bpm REAL NOT NULL,
  first_beat_offset_ms BIGINT NOT NULL,
  confidence REAL NOT NULL,
  analyzed_at BIGINT NOT NULL,                  -- epoch ms
  mix_in_point_ms BIGINT,
  mix_out_point_ms BIGINT,
  key_pitch_class INTEGER,                      -- 0..11 (C..B)
  key_is_minor BOOLEAN
);

-- ============================================================================
-- 2. USER-SCOPED LIBRARY, PLAYLISTS & PERSONALIZATION TABLES
-- ============================================================================

-- Per-user state extracted from Room `song`
CREATE TABLE public.user_songs (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  liked BOOLEAN NOT NULL DEFAULT FALSE,
  liked_date TIMESTAMPTZ,
  in_library TIMESTAMPTZ,
  date_download TIMESTAMPTZ,
  total_play_time BIGINT NOT NULL DEFAULT 0,    -- ms
  lyrics_offset INTEGER NOT NULL DEFAULT 0,
  romanize_lyrics BOOLEAN NOT NULL DEFAULT TRUE,
  is_uploaded BOOLEAN NOT NULL DEFAULT FALSE,
  hide_from_quick_picks BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, song_id)
);
CREATE INDEX idx_user_songs_user_liked ON public.user_songs (user_id, liked) WHERE liked = TRUE;
CREATE INDEX idx_user_songs_user_library ON public.user_songs (user_id, in_library) WHERE in_library IS NOT NULL;

-- Per-user state extracted from Room `artist`
CREATE TABLE public.user_artists (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  bookmarked_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, artist_id)
);

-- Per-user state extracted from Room `album`
CREATE TABLE public.user_albums (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  album_id TEXT NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  bookmarked_at TIMESTAMPTZ,
  liked_date TIMESTAMPTZ,
  in_library TIMESTAMPTZ,
  PRIMARY KEY (user_id, album_id)
);

-- Replaces Room `playlist`
CREATE TABLE public.playlists (
  id TEXT NOT NULL,                             -- 'LP...' or 'SPOTIFY_PLAYLIST_...' or 'local_taste_...'
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  browse_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_update_time TIMESTAMPTZ DEFAULT NOW(),
  is_editable BOOLEAN NOT NULL DEFAULT TRUE,
  bookmarked_at TIMESTAMPTZ,
  remote_song_count INTEGER,
  play_endpoint_params TEXT,
  thumbnail_url TEXT,
  shuffle_endpoint_params TEXT,
  radio_endpoint_params TEXT,
  is_local BOOLEAN NOT NULL DEFAULT FALSE,
  is_auto_sync BOOLEAN NOT NULL DEFAULT FALSE,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, id)
);

-- Replaces Room `playlist_song_map`
CREATE TABLE public.playlist_song_map (
  id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL,
  playlist_id TEXT NOT NULL,
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  set_video_id TEXT,
  FOREIGN KEY (user_id, playlist_id) REFERENCES public.playlists(user_id, id) ON DELETE CASCADE
);
CREATE INDEX idx_playlist_song_map_playlist ON public.playlist_song_map (user_id, playlist_id, position);
CREATE INDEX idx_playlist_song_map_song_id ON public.playlist_song_map (song_id);

-- Replaces Room `set_video_id`
CREATE TABLE public.set_video_ids (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL,
  set_video_id TEXT,
  PRIMARY KEY (user_id, video_id)
);

-- Replaces Room `event`
CREATE TABLE public.play_events (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Room `timestamp`
  play_time BIGINT NOT NULL                     -- ms
);
CREATE INDEX idx_play_events_user_song ON public.play_events (user_id, song_id);
CREATE INDEX idx_play_events_user_played_at ON public.play_events (user_id, played_at DESC);

-- Replaces Room `playCount`
CREATE TABLE public.play_counts (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  song_id TEXT NOT NULL,                        -- Room `song`
  year INTEGER NOT NULL DEFAULT -1,
  month INTEGER NOT NULL DEFAULT -1,
  count INTEGER NOT NULL DEFAULT -1,
  PRIMARY KEY (user_id, song_id, year, month)
);

-- Replaces Room `song_play_stats` (Local Taste Engine + RecommendationEngine)
CREATE TABLE public.song_play_stats (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track_key TEXT NOT NULL,                      -- lower(trim(title) || '|' || trim(artist))
  title TEXT NOT NULL DEFAULT '',
  artist TEXT NOT NULL DEFAULT '',
  video_id TEXT,
  artwork_url TEXT,
  total_play_time_ms BIGINT NOT NULL DEFAULT 0,
  play_count INTEGER NOT NULL DEFAULT 0,
  skip_count INTEGER NOT NULL DEFAULT 0,
  last_played_at_millis BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, track_key)
);
CREATE INDEX idx_song_play_stats_user_recent ON public.song_play_stats (user_id, last_played_at_millis DESC, total_play_time_ms DESC);

-- Replaces Room `recommendation_exclusions`
CREATE TABLE public.recommendation_exclusions (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track_key TEXT NOT NULL,
  excluded_at_millis BIGINT NOT NULL,
  track_name TEXT NOT NULL DEFAULT '',
  artist_name TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, track_key)
);

-- Replaces Room `taste_profile` (1 row per user instead of Room singleton id=1)
CREATE TABLE public.taste_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  top_artists_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  top_tracks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  top_genres_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence REAL NOT NULL DEFAULT 0,
  updated_at_millis BIGINT NOT NULL DEFAULT 0
);

-- Replaces Room `search_history`
CREATE TABLE public.search_history (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  query TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, query)
);

-- Replaces Room `recognition_history` (Echo Find / ShazamKit)
CREATE TABLE public.recognition_history (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album TEXT,
  cover_art_url TEXT,
  cover_art_hq_url TEXT,
  genre TEXT,
  release_date TEXT,
  label TEXT,
  shazam_url TEXT,
  apple_music_url TEXT,
  spotify_url TEXT,
  isrc TEXT,
  youtube_video_id TEXT,
  recognized_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  liked BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_recognition_history_user_track ON public.recognition_history (user_id, track_id);

-- Replaces Room `speed_dial_item`
CREATE TABLE public.speed_dial_items (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  secondary_id TEXT,
  title TEXT NOT NULL,
  subtitle TEXT,
  thumbnail_url TEXT,
  type TEXT NOT NULL CHECK (type IN ('SONG', 'ALBUM', 'ARTIST', 'PLAYLIST')),
  explicit BOOLEAN NOT NULL DEFAULT FALSE,
  create_date BIGINT NOT NULL,
  PRIMARY KEY (user_id, id)
);

-- ============================================================================
-- 3. WEB-ONLY TABLES (replaces Android DataStore Preferences & Auth Sessions)
-- ============================================================================

CREATE TABLE public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  hide_explicit BOOLEAN NOT NULL DEFAULT FALSE,
  hide_video_songs BOOLEAN NOT NULL DEFAULT FALSE,
  data_saver BOOLEAN NOT NULL DEFAULT FALSE,
  audio_quality TEXT NOT NULL DEFAULT 'AUTO',
  music_flow_prefs JSONB NOT NULL DEFAULT '{}'::jsonb, -- autoplay, autoNext, lyrics, hideRecent, etc.
  lastfm_username TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.user_integrations (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  spotify_sp_dc TEXT,                           -- store encrypted at rest in backend
  spotify_sp_key TEXT,
  spotify_access_token TEXT,
  spotify_expires_at BIGINT DEFAULT 0,
  spotify_account_name TEXT,
  spotify_avatar_url TEXT,
  youtube_cookie TEXT,                          -- store encrypted at rest in backend
  youtube_visitor_data TEXT,
  youtube_data_sync_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. POSTGRES VIEWS (replaces Room @DatabaseView)
-- ============================================================================

CREATE OR REPLACE VIEW public.sorted_song_artist_map AS
  SELECT song_id, artist_id, position
  FROM public.song_artist_map
  ORDER BY position;

CREATE OR REPLACE VIEW public.sorted_song_album_map AS
  SELECT song_id, album_id, track_index
  FROM public.song_album_map
  ORDER BY track_index;

CREATE OR REPLACE VIEW public.playlist_song_map_preview AS
  SELECT id, user_id, playlist_id, song_id, position, set_video_id
  FROM public.playlist_song_map
  WHERE position <= 3
  ORDER BY position;
```

#### Row-Level Security (RLS) Policy Pattern
Enable RLS on every `user_id`-scoped table so direct Supabase client access (if any) is strictly isolated while `./backend` (using `SUPABASE_SECRET_KEY` or Postgres connection) manages cross-user/shared catalog writes:
```sql
ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;
CREATE POLICY "<table_name>_owner" ON public.<table_name>
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
```
Shared catalog tables (`songs`, `artists`, `albums`, `song_artist_map`, `song_album_map`, `album_artist_map`, `related_song_map`, `formats`, `lyrics`, `beat_info`) should have RLS enabled with `SELECT` allowed for authenticated users (`USING (true)`) and writes restricted to the backend (`SUPABASE_SECRET_KEY`).

#### Complete Room v48 Entity Checklist (21 Entities + 3 Views)
| # | Android Room Table | PostgreSQL Target Table(s) |
|---|---|---|
| 1 | `song` | `songs` + `user_songs` |
| 2 | `artist` | `artists` + `user_artists` |
| 3 | `album` | `albums` + `user_albums` |
| 4 | `playlist` | `playlists` |
| 5 | `song_artist_map` | `song_artist_map` |
| 6 | `song_album_map` | `song_album_map` |
| 7 | `album_artist_map` | `album_artist_map` |
| 8 | `playlist_song_map` | `playlist_song_map` |
| 9 | `search_history` | `search_history` |
| 10 | `format` | `formats` |
| 11 | `lyrics` | `lyrics` |
| 12 | `event` | `play_events` |
| 13 | `related_song_map` | `related_song_map` |
| 14 | `set_video_id` | `set_video_ids` |
| 15 | `playCount` | `play_counts` |
| 16 | `recognition_history` | `recognition_history` |
| 17 | `speed_dial_item` | `speed_dial_items` |
| 18 | `beat_info` | `beat_info` |
| 19 | `song_play_stats` | `song_play_stats` |
| 20 | `recommendation_exclusions` | `recommendation_exclusions` |
| 21 | `taste_profile` | `taste_profiles` |
| V1–V3 | `sorted_song_artist_map`, `sorted_song_album_map`, `playlist_song_map_preview` | Matching SQL `VIEW`s |
