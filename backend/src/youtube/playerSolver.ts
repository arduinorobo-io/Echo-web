import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { config } from '../config.js';

interface RawPlayerConfigEntry {
  sig: string;
  nClass: string;
  sts: number;
  aliases?: string[];
}

export interface ParsedPlayerConfig {
  sigExpr: string;
  nClass: string;
  nExpr: string;
  sts: number;
}

const SIG_RE = /^[A-Za-z0-9$_]{1,8}\(\d+,\d+,INPUT\)$/;
const NCLASS_RE = /^[A-Za-z0-9$_]{1,8}$/;
const HASH_RE = /^[a-f0-9]{8}$/;

const REMOTE_CONFIG_URLS = [
  'https://raw.githubusercontent.com/MetrolistGroup/faraday/master/registry/player_configs.json',
  'https://raw.githubusercontent.com/ZemerTeam/zemer-cipher/master/library/src/main/assets/player_configs.json',
];

const IFRAME_API_URL = 'https://www.youtube.com/iframe_api';
const PLAYER_JS_URL_TEMPLATE = 'https://www.youtube.com/s/player/%s/player_ias.vflset/en_GB/base.js';
const PLAYER_HASH_REGEX = /\\?\/s\\?\/player\\?\/([a-zA-Z0-9_-]+)\\?\//;
const ANCHORED_STS_PATTERN = /signatureTimestamp['":\s]+(\d+)/;
const LOOSE_STS_PATTERN = /sts['":\s]+(\d+)/;

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const COOLDOWN_MS = 5 * 60 * 1000;

function buildNJsExpression(nClass: string): string {
  return (
    `(function(n){try{var u=new g.${nClass}('https://x.googlevideo.com/videoplayback?n='+n,true);` +
    `var t=u.get('n');return(t&&t!==n)?t:n;}catch(e){return n;}})(INPUT)`
  );
}

function parsePlayerConfigsJson(jsonText: string): Map<string, ParsedPlayerConfig> | null {
  try {
    const root = JSON.parse(jsonText) as {
      schemaVersion?: unknown;
      players?: Record<string, RawPlayerConfigEntry>;
    };
    if (typeof root.schemaVersion !== 'number' || root.schemaVersion !== 1 || !root.players) {
      return null;
    }
    const map = new Map<string, ParsedPlayerConfig>();
    for (const [hash, entry] of Object.entries(root.players)) {
      if (!HASH_RE.test(hash) || !entry) continue;
      if (typeof entry.sig !== 'string' || !SIG_RE.test(entry.sig)) continue;
      if (typeof entry.nClass !== 'string' || !NCLASS_RE.test(entry.nClass)) continue;
      if (typeof entry.sts !== 'number' || !Number.isInteger(entry.sts) || entry.sts <= 0) continue;

      const aliases = Array.isArray(entry.aliases)
        ? entry.aliases.filter((a): a is string => typeof a === 'string' && HASH_RE.test(a))
        : [];

      const parsed: ParsedPlayerConfig = {
        sigExpr: entry.sig,
        nClass: entry.nClass,
        nExpr: buildNJsExpression(entry.nClass),
        sts: entry.sts,
      };
      if (map.has(hash) || aliases.some((a) => map.has(a))) {
        return null;
      }
      map.set(hash, parsed);
      for (const alias of aliases) {
        map.set(alias, parsed);
      }
    }
    return map;
  } catch {
    return null;
  }
}

interface EjsSolverResult {
  type: 'result' | 'error';
  error?: string;
  preprocessed_player?: string;
  responses?: Array<{
    type: 'result' | 'error';
    data?: Record<string, string>;
    error?: string;
  }>;
}

class PlayerSolverService {
  private bundledConfigs = new Map<string, ParsedPlayerConfig>();
  private mergedConfigs = new Map<string, ParsedPlayerConfig>();
  private remoteConfigEtag: string | null = null;
  private lastConfigFetchMs = 0;
  private lastForcedRefreshMs = 0;
  private lastRejectionRefreshMs = 0;

  private cachedPlayer: { hash: string; js: string; fetchedAtMs: number } | null = null;
  private preprocessedPlayers = new Map<string, string>();
  private configBackedSolvers = new Map<
    string,
    { sig?: (s: string) => string | null; n?: (n: string) => string }
  >();

  private ejsBundleCode: string | null = null;

  constructor() {
    this.loadBundledConfigs();
  }

  private loadBundledConfigs(): void {
    try {
      const filePath = path.join(config.assetsDir, 'player_configs.json');
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = parsePlayerConfigsJson(raw);
      if (parsed) {
        this.bundledConfigs = parsed;
        this.mergedConfigs = new Map(parsed);
      }
    } catch {
      // Proceed with empty map until remote loads
    }
  }

  private getEjsBundle(): string {
    if (!this.ejsBundleCode) {
      const meriyah = fs.readFileSync(path.join(config.assetsDir, 'meriyah.js'), 'utf8');
      const astring = fs.readFileSync(path.join(config.assetsDir, 'astring.js'), 'utf8');
      const solverCore = fs.readFileSync(path.join(config.assetsDir, 'yt.solver.core.js'), 'utf8');
      this.ejsBundleCode = `${meriyah}\n${astring}\n${solverCore}`;
    }
    return this.ejsBundleCode;
  }

  async refreshConfigsIfStale(): Promise<void> {
    const now = Date.now();
    if (now - this.lastConfigFetchMs < CACHE_TTL_MS && this.lastConfigFetchMs > 0) {
      return;
    }
    await this.fetchRemoteConfigs();
  }

  async forceRefreshConfig(missingHash: string): Promise<boolean> {
    if (this.mergedConfigs.has(missingHash)) return true;
    const now = Date.now();
    if (now - this.lastForcedRefreshMs < COOLDOWN_MS) return false;
    this.lastForcedRefreshMs = now;
    await this.fetchRemoteConfigs();
    return this.mergedConfigs.has(missingHash);
  }

  async refreshAfterStreamRejection(): Promise<boolean> {
    const now = Date.now();
    if (now - this.lastRejectionRefreshMs < COOLDOWN_MS) return false;
    this.lastRejectionRefreshMs = now;
    return this.fetchRemoteConfigs();
  }

  private async fetchRemoteConfigs(): Promise<boolean> {
    for (const url of REMOTE_CONFIG_URLS) {
      try {
        const headers: Record<string, string> = { 'User-Agent': 'Mozilla/5.0' };
        if (this.remoteConfigEtag && url === REMOTE_CONFIG_URLS[0]) {
          headers['If-None-Match'] = this.remoteConfigEtag;
        }
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
        if (res.status === 304) {
          this.lastConfigFetchMs = Date.now();
          return false;
        }
        if (!res.ok) continue;
        const text = await res.text();
        const remote = parsePlayerConfigsJson(text);
        if (!remote) continue;

        const merged = new Map(this.bundledConfigs);
        for (const [k, v] of remote.entries()) {
          merged.set(k, v);
        }
        this.mergedConfigs = merged;
        this.configBackedSolvers.clear();
        this.remoteConfigEtag = res.headers.get('etag');
        this.lastConfigFetchMs = Date.now();
        return true;
      } catch {
        // Try next mirror
      }
    }
    return false;
  }

  async getPlayerJs(forceRefresh = false): Promise<{ hash: string; js: string } | null> {
    const now = Date.now();
    if (
      !forceRefresh &&
      this.cachedPlayer &&
      now - this.cachedPlayer.fetchedAtMs < CACHE_TTL_MS
    ) {
      return { hash: this.cachedPlayer.hash, js: this.cachedPlayer.js };
    }

    try {
      const iframeRes = await fetch(IFRAME_API_URL, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!iframeRes.ok) return null;
      const iframeBody = await iframeRes.text();
      const match = PLAYER_HASH_REGEX.exec(iframeBody);
      if (!match) return null;
      const hash = match[1];

      const playerUrl = PLAYER_JS_URL_TEMPLATE.replace('%s', hash);
      const jsRes = await fetch(playerUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (!jsRes.ok) return null;
      const js = await jsRes.text();
      this.cachedPlayer = { hash, js, fetchedAtMs: now };
      return { hash, js };
    } catch {
      return null;
    }
  }

  async getSignatureTimestamp(): Promise<number | null> {
    await this.refreshConfigsIfStale();
    const player = await this.getPlayerJs(false);
    if (!player) return null;

    const anchored = ANCHORED_STS_PATTERN.exec(player.js);
    if (anchored) return Number(anchored[1]);

    const cfg = this.mergedConfigs.get(player.hash);
    if (cfg) return cfg.sts;

    const loose = LOOSE_STS_PATTERN.exec(player.js);
    if (loose) return Number(loose[1]);

    return null;
  }

  private runEjs(
    playerHash: string,
    playerJs: string,
    requests: Array<{ type: 'n' | 'sig'; challenges: string[] }>,
  ): EjsSolverResult | null {
    try {
      const sandbox: Record<string, unknown> = {
        console,
        URL,
        TextEncoder,
        TextDecoder,
      };
      const ctx = vm.createContext(sandbox);
      vm.runInContext(this.getEjsBundle(), ctx, { timeout: 15_000 });

      const cachedPreprocessed = this.preprocessedPlayers.get(playerHash);
      const input = cachedPreprocessed
        ? {
            type: 'preprocessed',
            preprocessed_player: cachedPreprocessed,
            requests,
          }
        : {
            type: 'player',
            player: playerJs,
            requests,
            output_preprocessed: true,
          };

      (sandbox as { __ejsInput: unknown }).__ejsInput = input;
      const result = vm.runInContext('jsc(__ejsInput)', ctx, { timeout: 15_000 }) as EjsSolverResult;
      if (result.type === 'result' && result.preprocessed_player) {
        this.preprocessedPlayers.set(playerHash, result.preprocessed_player);
      }
      return result;
    } catch {
      return null;
    }
  }

  private getOrBuildConfigBackedSolver(hash: string, playerJs: string) {
    const existing = this.configBackedSolvers.get(hash);
    if (existing) return existing;

    const cfg = this.mergedConfigs.get(hash);
    if (!cfg) return null;

    try {
      const sigWrapped = `window._cipherSigFunc = function(sig) { try { return ${cfg.sigExpr.replace('INPUT', 'sig')}; } catch(e) { return null; } };`;
      const nWrapped = `window._nTransformFunc = function(n) { try { return ${cfg.nExpr.replace('INPUT', 'n')}; } catch(e) { return n; } };`;
      const exportCode = `; ${sigWrapped} ${nWrapped}`;

      let modified = playerJs.replace('})(_yt_player);', `${exportCode} })(_yt_player);`);
      if (modified === playerJs) {
        modified = `${playerJs}\n${exportCode}`;
      }

      const windowObj: Record<string, unknown> = {
        location: new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      };
      const sandbox: Record<string, unknown> = {
        window: windowObj,
        self: windowObj,
        globalThis: windowObj,
        navigator: { userAgent: 'Mozilla/5.0' },
        document: {
          createElement: () => ({}),
          getElementsByTagName: () => [],
        },
        XMLHttpRequest: function () {},
        URL,
        console,
      };
      windowObj.window = windowObj;
      windowObj.self = windowObj;
      const ctx = vm.createContext(sandbox);
      vm.runInContext(modified, ctx, { timeout: 10_000 });

      const entry = {
        sig:
          typeof windowObj._cipherSigFunc === 'function'
            ? (windowObj._cipherSigFunc as (s: string) => string | null)
            : undefined,
        n:
          typeof windowObj._nTransformFunc === 'function'
            ? (windowObj._nTransformFunc as (n: string) => string)
            : undefined,
      };
      this.configBackedSolvers.set(hash, entry);
      return entry;
    } catch {
      return null;
    }
  }

  async solveSignature(obfuscatedSig: string): Promise<string | null> {
    await this.refreshConfigsIfStale();
    const player = await this.getPlayerJs(false);
    if (!player) return null;

    // 1. Try EJS AST solver (handles modern players automatically)
    const ejsRes = this.runEjs(player.hash, player.js, [{ type: 'sig', challenges: [obfuscatedSig] }]);
    const solvedEjs = ejsRes?.responses?.[0]?.data?.[obfuscatedSig];
    if (solvedEjs) return solvedEjs;

    // 2. Fallback to player_configs.json expression solver
    if (!this.mergedConfigs.has(player.hash)) {
      await this.forceRefreshConfig(player.hash);
    }
    const cfgSolver = this.getOrBuildConfigBackedSolver(player.hash, player.js);
    if (cfgSolver?.sig) {
      const res = cfgSolver.sig(obfuscatedSig);
      if (res) return res;
    }
    return null;
  }

  async transformN(nValue: string): Promise<string> {
    await this.refreshConfigsIfStale();
    const player = await this.getPlayerJs(false);
    if (!player) return nValue;

    // 1. Try EJS AST solver first
    const ejsRes = this.runEjs(player.hash, player.js, [{ type: 'n', challenges: [nValue] }]);
    const solvedEjs = ejsRes?.responses?.[0]?.data?.[nValue];
    if (solvedEjs && solvedEjs !== nValue) return solvedEjs;

    // 2. Fallback to player_configs.json expression solver
    if (!this.mergedConfigs.has(player.hash)) {
      await this.forceRefreshConfig(player.hash);
    }
    const cfgSolver = this.getOrBuildConfigBackedSolver(player.hash, player.js);
    if (cfgSolver?.n) {
      const res = cfgSolver.n(nValue);
      if (res && res !== nValue) return res;
    }

    return nValue;
  }

  async transformNInUrl(url: string): Promise<string> {
    const parsed = new URL(url);
    const nVal = parsed.searchParams.get('n');
    if (!nVal) return url;
    const transformed = await this.transformN(nVal);
    if (!transformed || transformed === nVal) return url;
    parsed.searchParams.set('n', transformed);
    return parsed.toString();
  }

  async deobfuscateSignatureCipher(signatureCipher: string): Promise<string | null> {
    const params = new URLSearchParams(signatureCipher);
    const s = params.get('s');
    const sp = params.get('sp') ?? 'signature';
    const baseUrl = params.get('url');
    if (!s || !baseUrl) return null;

    const solvedSig = await this.solveSignature(s);
    if (!solvedSig) return null;

    const urlObj = new URL(baseUrl);
    urlObj.searchParams.set(sp, solvedSig);
    return this.transformNInUrl(urlObj.toString());
  }
}

export const playerSolver = new PlayerSolverService();
