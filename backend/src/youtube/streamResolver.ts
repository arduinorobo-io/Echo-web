import { config } from '../config.js';
import { upsertSong } from '../db/supabase.js';
import { STREAM_FALLBACK_CLIENTS, YouTubeClients, type YouTubeClientConfig } from './clients.js';
import { youtube } from './innertube.js';
import { playerSolver } from './playerSolver.js';
import type { ExtractedStream } from './types.js';

interface RawFormat {
  itag: number;
  url?: string;
  mimeType: string;
  bitrate: number;
  width?: number;
  height?: number;
  contentLength?: string;
  audioQuality?: string;
  audioSampleRate?: string;
  loudnessDb?: number;
  signatureCipher?: string;
  cipher?: string;
  audioTrack?: { isAutoDubbed?: boolean; audioIsDefault?: boolean };
}

export interface StreamResolutionIframe {
  mode: 'iframe';
  videoId: string;
  metadata: {
    title: string | null;
    artist: string | null;
    durationSeconds: number | null;
    thumbnail: string | null;
    loudnessDb: number | null;
  };
}

const VALIDATION_CHUNK_LENGTH = 512 * 1024;
const STREAM_CACHE_MAX = 200;
const streamCache = new Map<string, ExtractedStream>();

function getCachedStream(videoId: string): ExtractedStream | null {
  const cached = streamCache.get(videoId);
  if (!cached) return null;
  if (Date.now() >= cached.expiresAtMs - 120_000) {
    streamCache.delete(videoId);
    return null;
  }
  return cached;
}

function setCachedStream(stream: ExtractedStream): void {
  if (streamCache.size >= STREAM_CACHE_MAX) {
    const oldest = streamCache.keys().next().value;
    if (oldest) streamCache.delete(oldest);
  }
  streamCache.set(stream.videoId, stream);
}

function parseMimeAndCodecs(mimeType: string): { mime: string; codecs: string } {
  const [base, rest] = mimeType.split(';').map((s) => s.trim());
  const codecsMatch = rest?.match(/codecs="([^"]+)"/);
  return {
    mime: base || 'audio/webm',
    codecs: codecsMatch?.[1] ?? '',
  };
}

function pickBestAudioFormat(formats: RawFormat[], forceOpus = false): RawFormat | null {
  let audioFormats = formats.filter((f) => {
    const isAudio = f.mimeType?.startsWith('audio/');
    if (!isAudio) return false;
    // Prefer original audio tracks over auto-dubbed tracks
    if (f.audioTrack && f.audioTrack.audioIsDefault === false && f.audioTrack.isAutoDubbed) {
      return false;
    }
    return true;
  });

  if (audioFormats.length === 0) {
    audioFormats = formats.filter((f) => f.mimeType?.startsWith('audio/'));
  }
  if (audioFormats.length === 0) return null;

  if (forceOpus) {
    const opusFormats = audioFormats.filter((f) => f.mimeType.includes('audio/webm'));
    if (opusFormats.length > 0) audioFormats = opusFormats;
  }

  // Exact YTPlayerUtils.findFormat bias (+10240 for audio/webm opus)
  let best: RawFormat | null = null;
  let bestScore = -Infinity;
  for (const f of audioFormats) {
    const score = (f.bitrate ?? 0) + (f.mimeType.startsWith('audio/webm') ? 10240 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  }
  return best;
}

function buildMediaHeaders(client: YouTubeClientConfig): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': client.userAgent,
  };
  if (
    client.clientName === 'WEB_REMIX' ||
    client.clientName === 'WEB' ||
    client.clientName === 'WEB_CREATOR' ||
    client.clientName === 'TVHTML5'
  ) {
    headers.Origin = 'https://music.youtube.com';
    headers.Referer = 'https://music.youtube.com/';
  }
  return headers;
}

async function validateStreamUrl(
  url: string,
  contentLength: number | null,
  headers: Record<string, string>,
): Promise<boolean> {
  const range =
    contentLength && contentLength > 0
      ? `bytes=${contentLength - 1}-${contentLength - 1}`
      : `bytes=0-${VALIDATION_CHUNK_LENGTH - 1}`;

  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: {
        ...headers,
        Range: range,
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok || res.status === 405) return true;
    return false;
  } catch {
    // IO timeout/reset -> optimistic acceptance like YTPlayerUtils.validateStatus
    return true;
  }
}

export async function getIframeStreamPayload(videoId: string): Promise<StreamResolutionIframe> {
  try {
    const sts = await playerSolver.getSignatureTimestamp();
    const res = await youtube.player(videoId, YouTubeClients.WEB_REMIX, {
      signatureTimestamp: sts,
    });
    const vd = res.videoDetails;
    const thumbs: Array<{ url?: string }> = vd?.thumbnail?.thumbnails ?? [];
    const duration = vd?.lengthSeconds ? Number.parseInt(vd.lengthSeconds, 10) : null;
    const title = vd?.title ?? null;
    const artist = vd?.author ?? null;
    const thumbnail = thumbs[thumbs.length - 1]?.url ?? null;

    if (title) {
      await upsertSong({
        id: videoId,
        title,
        duration: duration ?? -1,
        thumbnail_url: thumbnail,
      });
    }

    return {
      mode: 'iframe',
      videoId,
      metadata: {
        title,
        artist,
        durationSeconds: duration,
        thumbnail,
        loudnessDb: res.playerConfig?.audioConfig?.loudnessDb ?? null,
      },
    };
  } catch {
    return {
      mode: 'iframe',
      videoId,
      metadata: {
        title: null,
        artist: null,
        durationSeconds: null,
        thumbnail: null,
        loudnessDb: null,
      },
    };
  }
}

export async function resolveDirectStream(
  videoId: string,
  options: { forceOpus?: boolean; forceRefresh?: boolean; cookie?: string | null } = {},
): Promise<ExtractedStream> {
  if (!options.forceRefresh) {
    const cached = getCachedStream(videoId);
    if (cached) return cached;
  }

  let sts: number | null = null;
  let lastError = 'No playable audio stream found';

  // Fetch metadata from WEB_REMIX first (non-blocking if fallback succeeds)
  let metadataTitle: string | undefined;
  let metadataArtist: string | undefined;
  let metadataThumb: string | undefined;
  let metadataDuration: number | undefined;
  let loudnessDb: number | null = null;
  let perceptualLoudnessDb: number | null = null;

  for (const client of STREAM_FALLBACK_CLIENTS) {
    try {
      if (client.loginRequired && !(options.cookie ?? youtube.cookie)) {
        continue;
      }
      if (client.useSignatureTimestamp && sts === null) {
        sts = await playerSolver.getSignatureTimestamp();
      }

      const playerResp = await youtube.player(videoId, client, {
        signatureTimestamp: sts,
        cookie: options.cookie,
      });

      const status = playerResp?.playabilityStatus?.status;
      if (status !== 'OK') {
        lastError = `${client.clientName}: ${status} (${playerResp?.playabilityStatus?.reason ?? 'unavailable'})`;
        continue;
      }

      const vd = playerResp.videoDetails;
      if (!metadataTitle && vd?.title) metadataTitle = vd.title;
      if (!metadataArtist && vd?.author) metadataArtist = vd.author;
      if (!metadataDuration && vd?.lengthSeconds) {
        const parsed = Number.parseInt(vd.lengthSeconds, 10);
        if (!Number.isNaN(parsed)) metadataDuration = parsed;
      }
      if (!metadataThumb) {
        const thumbs: Array<{ url?: string }> = vd?.thumbnail?.thumbnails ?? [];
        metadataThumb = thumbs[thumbs.length - 1]?.url;
      }
      loudnessDb = loudnessDb ?? playerResp.playerConfig?.audioConfig?.loudnessDb ?? null;
      perceptualLoudnessDb =
        perceptualLoudnessDb ??
        playerResp.playerConfig?.audioConfig?.perceptualLoudnessDb ??
        null;

      const adaptive: RawFormat[] = playerResp.streamingData?.adaptiveFormats ?? [];
      const format = pickBestAudioFormat(adaptive, options.forceOpus);
      if (!format) {
        lastError = `${client.clientName}: no audio format`;
        continue;
      }

      let streamUrl: string | null = null;
      if (format.url) {
        streamUrl =
          client.clientName === 'TVHTML5' ||
          client.clientName === 'WEB_CREATOR' ||
          client.clientName === 'WEB_REMIX'
            ? await playerSolver.transformNInUrl(format.url)
            : format.url;
      } else {
        const cipherStr = format.signatureCipher ?? format.cipher;
        if (cipherStr) {
          streamUrl = await playerSolver.deobfuscateSignatureCipher(cipherStr);
        }
      }

      if (!streamUrl) {
        lastError = `${client.clientName}: cipher/url resolution failed`;
        continue;
      }

      const contentLength = format.contentLength
        ? Number.parseInt(format.contentLength, 10)
        : null;
      const mediaHeaders = buildMediaHeaders(client);
      const valid = await validateStreamUrl(streamUrl, contentLength, mediaHeaders);
      if (!valid) {
        lastError = `${client.clientName}: stream URL rejected by CDN`;
        if (format.signatureCipher || format.cipher) {
          await playerSolver.refreshAfterStreamRejection();
        }
        continue;
      }

      const { mime, codecs } = parseMimeAndCodecs(format.mimeType);
      const expiresInSeconds = playerResp.streamingData?.expiresInSeconds ?? 21600;
      const extracted: ExtractedStream = {
        videoId,
        url: streamUrl,
        itag: format.itag,
        mimeType: codecs ? `${mime}; codecs="${codecs}"` : mime,
        codecs,
        bitrate: format.bitrate ?? 0,
        kbps: Math.round((format.bitrate ?? 0) / 1000),
        sampleRate: format.audioSampleRate ? Number.parseInt(format.audioSampleRate, 10) : null,
        contentLength: contentLength && !Number.isNaN(contentLength) ? contentLength : null,
        loudnessDb: format.loudnessDb ?? loudnessDb,
        perceptualLoudnessDb,
        clientName: client.clientName,
        headers: mediaHeaders,
        expiresInSeconds,
        expiresAtMs: Date.now() + expiresInSeconds * 1000,
        title: metadataTitle,
        artist: metadataArtist,
        thumbnail: metadataThumb,
        durationSeconds: metadataDuration,
      };

      setCachedStream(extracted);

      if (metadataTitle) {
        void upsertSong({
          id: videoId,
          title: metadataTitle,
          duration: metadataDuration ?? -1,
          thumbnail_url: metadataThumb ?? null,
        });
      }

      return extracted;
    } catch (err) {
      lastError = `${client.clientName}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  throw new Error(`Failed to resolve stream for ${videoId}: ${lastError}`);
}

export async function resolveStreamForMode(videoId: string) {
  if (config.streamMode === 'iframe') {
    return getIframeStreamPayload(videoId);
  }
  const stream = await resolveDirectStream(videoId);
  return {
    mode: 'direct' as const,
    ...stream,
  };
}
