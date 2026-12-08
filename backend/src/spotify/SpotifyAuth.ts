import crypto from 'node:crypto';

export interface SpotifyInternalToken {
  accessToken: string;
  accessTokenExpirationTimestampMs: number;
  isAnonymous: boolean;
  clientId: string;
}

interface Nuance {
  s: string;
  v: number;
}

export class SpotifyException extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly retryAfterSec = 0,
  ) {
    super(message);
    this.name = 'SpotifyException';
  }
}

const TOKEN_URL = 'https://open.spotify.com/api/token';
const SERVER_TIME_URL = 'https://open.spotify.com/api/server-time';
const NUANCE_GIST_URL = 'https://api.github.com/gists/22ed9c6ba463899e933427f7de1f0eef';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const SPOTIFY_LOGIN_URL =
  'https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F';

const DEFAULT_NUANCE: Nuance = {
  s: 'GM3TMMJTGYZTQNZVGM4DINJZHA4TGOBYGMZTCMRTGEYDSMJRHE4TEOBUG4YTCMRUGQ4DQOJUGQYTAMRRGA2TCMJSHE3TCMBY',
  v: 61,
};

let cachedNuance: Nuance = DEFAULT_NUANCE;
let serverTimeOffsetSec: number | null = null;

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = input.toUpperCase().replace(/=/g, '');
  const output: number[] = [];
  let buffer = 0;
  let bitsLeft = 0;

  for (const c of cleaned) {
    const val = alphabet.indexOf(c);
    if (val < 0) continue;
    buffer = (buffer << 5) | val;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bitsLeft -= 8;
      output.push((buffer >> bitsLeft) & 0xff);
    }
  }
  return Buffer.from(output);
}

export function generateTotp(secret: string, serverTimeSec: number): string {
  const key = base32Decode(secret);
  const interval = 30;
  const timeStep = BigInt(Math.floor(serverTimeSec / interval));

  const timeBytes = Buffer.alloc(8);
  timeBytes.writeBigUInt64BE(timeStep, 0);

  const hash = crypto.createHmac('sha1', key).update(timeBytes).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  const code =
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff);

  const otp = code % 1_000_000;
  return String(otp).padStart(6, '0');
}

async function httpGetJson<T>(url: string, extraHeaders: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'en',
      ...extraHeaders,
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new SpotifyException(res.status, `HTTP ${res.status}: ${body}`);
  }
  return (await res.json()) as T;
}

async function fetchServerTime(): Promise<number> {
  const now = Math.floor(Date.now() / 1000);
  if (serverTimeOffsetSec !== null) {
    return now + serverTimeOffsetSec;
  }
  let serverTime = now;
  try {
    const resp = await httpGetJson<{ serverTime: number }>(SERVER_TIME_URL);
    if (typeof resp.serverTime === 'number') {
      serverTime = resp.serverTime;
    }
  } catch {
    serverTime = now;
  }
  serverTimeOffsetSec = serverTime - now;
  return serverTime;
}

async function refreshNuance(): Promise<Nuance> {
  try {
    const gist = await httpGetJson<{ files: Record<string, { content: string }> }>(
      NUANCE_GIST_URL,
    );
    const firstFile = Object.values(gist.files ?? {})[0];
    if (!firstFile?.content) return cachedNuance;
    const nuances = JSON.parse(firstFile.content) as Nuance[];
    const latest = nuances.reduce<Nuance | null>(
      (best, cur) => (!best || cur.v > best.v ? cur : best),
      null,
    );
    if (latest) {
      cachedNuance = latest;
    }
    return cachedNuance;
  } catch {
    return cachedNuance;
  }
}

export async function fetchAccessToken(
  spDc: string,
  spKey = '',
  forceRefreshNuance = false,
): Promise<SpotifyInternalToken> {
  const nuance = forceRefreshNuance ? await refreshNuance() : cachedNuance;
  const serverTimeSec = await fetchServerTime();
  const totp = generateTotp(nuance.s, serverTimeSec);

  const url =
    `${TOKEN_URL}?reason=transport&productType=web-player` +
    `&totp=${totp}&totpServer=${totp}&totpVer=${nuance.v}`;

  const cookieHeader = spKey ? `sp_dc=${spDc}; sp_key=${spKey}` : `sp_dc=${spDc}`;
  const token = await httpGetJson<SpotifyInternalToken>(url, { Cookie: cookieHeader });

  if (token.isAnonymous || !token.accessToken?.trim()) {
    if (!forceRefreshNuance) {
      return fetchAccessToken(spDc, spKey, true);
    }
    throw new SpotifyException(
      401,
      'Received anonymous token — sp_dc cookie is invalid or expired',
    );
  }

  return token;
}

/**
 * Fetches an anonymous Web Player token (used only for public playlist URL imports
 * when the user has not linked an authenticated sp_dc cookie).
 */
export async function fetchAnonymousToken(forceRefreshNuance = false): Promise<SpotifyInternalToken> {
  const nuance = forceRefreshNuance ? await refreshNuance() : cachedNuance;
  const serverTimeSec = await fetchServerTime();
  const totp = generateTotp(nuance.s, serverTimeSec);
  const url =
    `${TOKEN_URL}?reason=init&productType=web-player` +
    `&totp=${totp}&totpServer=${totp}&totpVer=${nuance.v}`;
  const token = await httpGetJson<SpotifyInternalToken>(url);
  if (!token.accessToken?.trim()) {
    if (!forceRefreshNuance) return fetchAnonymousToken(true);
    throw new SpotifyException(502, 'Failed to obtain anonymous Spotify web-player token');
  }
  return token;
}
