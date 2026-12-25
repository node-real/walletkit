import { getBundledIOSPolicy, parseIOSPolicy, type IOSPolicy } from './iosPolicy';

export const IOS_POLICY_URL = 'https://www.nodereal.io/static/walletkit/security/ios-v1.json';
// Total budget for the request, including reading the body.
export const IOS_POLICY_TIMEOUT_MS = 1_000;
// Counted from successful validation. Cache hits do not extend it.
export const IOS_POLICY_CACHE_MS = 300_000;
export const IOS_POLICY_MAX_BYTES = 64 * 1024;

type Timer = ReturnType<typeof setTimeout>;

export interface IOSPolicyLoaderEnv {
  fetch?: typeof fetch;
  AbortController?: typeof AbortController;
  TextDecoder?: typeof TextDecoder;
  now: () => number;
  setTimeout: (callback: () => void, ms: number) => Timer;
  clearTimeout: (timer: Timer) => void;
}

export interface IOSPolicyLoader {
  /** Resolves to the remote policy when it is valid in time, otherwise to the bundled one. */
  load: () => Promise<IOSPolicy>;
}

const JSON_CONTENT_TYPE = /^application\/json\s*(;|$)/i;

function getDefaultEnv(): IOSPolicyLoaderEnv {
  return {
    fetch: typeof fetch === 'function' ? fetch.bind(globalThis) : undefined,
    AbortController: typeof AbortController === 'function' ? AbortController : undefined,
    TextDecoder: typeof TextDecoder === 'function' ? TextDecoder : undefined,
    now: () => Date.now(),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: (timer) => clearTimeout(timer),
  };
}

async function readLimitedText(response: Response, Decoder: typeof TextDecoder) {
  // Without a readable stream, the size of the body cannot be limited safely.
  const reader = response.body?.getReader?.();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > IOS_POLICY_MAX_BYTES) {
      reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new Decoder('utf-8', { fatal: true }).decode(bytes);
}

async function fetchRemotePolicy(env: IOSPolicyLoaderEnv, signal: AbortSignal) {
  if (!env.fetch || !env.TextDecoder) return null;

  const response = await env.fetch(IOS_POLICY_URL, {
    method: 'GET',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal,
  });
  if (response.status !== 200 || response.redirected) return null;
  if (!JSON_CONTENT_TYPE.test(response.headers.get('content-type') ?? '')) return null;

  // Content-Length only allows an early rejection. The body is limited while reading.
  const contentLength = Number(response.headers.get('content-length'));
  if (contentLength > IOS_POLICY_MAX_BYTES) return null;

  const text = await readLimitedText(response, env.TextDecoder);
  if (text === null) return null;
  return parseIOSPolicy(JSON.parse(text));
}

export function createIOSPolicyLoader(env: IOSPolicyLoaderEnv = getDefaultEnv()): IOSPolicyLoader {
  let cache: { policy: IOSPolicy; expiresAt: number } | undefined;
  let inFlight: Promise<IOSPolicy | null> | undefined;
  // Rejects remote files older than one this page already accepted. It never
  // blocks the bundled fallback.
  let highestAcceptedVersion = 0;

  function download(): Promise<IOSPolicy | null> {
    const Controller = env.AbortController;
    if (!env.fetch || !Controller) return Promise.resolve(null);

    return new Promise((resolve) => {
      const controller = new Controller();
      let settled = false;

      const settle = (remote: IOSPolicy | null) => {
        if (settled) return;
        settled = true;
        env.clearTimeout(timer);

        const minimumVersion = Math.max(getBundledIOSPolicy().version, highestAcceptedVersion);
        if (remote && remote.version >= minimumVersion) {
          highestAcceptedVersion = remote.version;
          cache = { policy: remote, expiresAt: env.now() + IOS_POLICY_CACHE_MS };
          resolve(remote);
        } else {
          resolve(null);
        }
      };

      // The deadline settles the attempt even if the network ignores the abort.
      const timer = env.setTimeout(() => {
        settle(null);
        controller.abort();
      }, IOS_POLICY_TIMEOUT_MS);

      Promise.resolve()
        .then(() => fetchRemotePolicy(env, controller.signal))
        .then(settle, () => settle(null));
    });
  }

  return {
    async load() {
      if (cache && env.now() < cache.expiresAt) return cache.policy;
      cache = undefined;

      let request = inFlight;
      if (!request) {
        const current = download();
        request = inFlight = current;
        // Never keep a settled request, so a failure is retried on the next attempt.
        current.then(() => {
          if (inFlight === current) inFlight = undefined;
        });
      }
      return (await request) ?? getBundledIOSPolicy();
    },
  };
}

let defaultLoader: IOSPolicyLoader | undefined;

/** Shares one cache and one in-flight request across every provider on the page. */
export function loadIOSPolicy() {
  defaultLoader ??= createIOSPolicyLoader();
  return defaultLoader.load();
}
