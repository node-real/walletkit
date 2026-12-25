import { getBundledIOSPolicy, parseIOSPolicy, type IOSPolicy } from './iosPolicy';

export const IOS_POLICY_URL = 'https://www.nodereal.io/static/walletkit/security/ios-v1.json';
// Total budget for the request, including reading the body.
export const IOS_POLICY_TIMEOUT_MS = 1_000;
export const IOS_POLICY_MAX_BYTES = 64 * 1024;
// Counted from successful validation. Cache hits do not extend it.
export const IOS_POLICY_CACHE_TTL_MS = 300_000;

export interface IOSPolicyResult {
  policy: IOSPolicy;
  source: 'remote' | 'bundled';
}

type TimerHandle = unknown;

export interface IOSPolicyLoaderEnv {
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  now?: () => number;
  setTimeout?: (callback: () => void, ms: number) => TimerHandle;
  clearTimeout?: (handle: TimerHandle) => void;
  getBundledPolicy?: () => IOSPolicy;
}

export interface IOSPolicyLoader {
  // Never rejects. Falls back to the bundled policy for this attempt on any failure.
  load: () => Promise<IOSPolicyResult>;
}

const JSON_CONTENT_TYPE = /^application\/json\s*(;|$)/i;

async function readLimitedText(response: Response) {
  const length = response.headers.get('content-length');
  // Content-Length is only an early rejection. The streamed byte count is authoritative.
  if (length !== null && !(Number(length) <= IOS_POLICY_MAX_BYTES)) {
    throw new Error('Policy too large');
  }

  const reader = response.body?.getReader?.();
  // Environments without streaming reads cannot enforce the size cap.
  if (!reader || typeof TextDecoder === 'undefined') {
    throw new Error('Streaming read is unavailable');
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > IOS_POLICY_MAX_BYTES) {
      reader.cancel().catch(() => undefined);
      throw new Error('Policy too large');
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

async function requestPolicy(
  fetchImpl: NonNullable<IOSPolicyLoaderEnv['fetch']>,
  signal: AbortSignal,
): Promise<IOSPolicy | null> {
  // Fixed URL without query parameters. No credentials, referrer or redirects.
  const response = await fetchImpl(IOS_POLICY_URL, {
    method: 'GET',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    mode: 'cors',
    cache: 'default',
    signal,
  });
  if (response.status !== 200 || response.redirected) return null;
  if (!JSON_CONTENT_TYPE.test(response.headers.get('content-type') ?? '')) return null;

  const text = await readLimitedText(response);
  return parseIOSPolicy(JSON.parse(text));
}

export function createIOSPolicyLoader(env: IOSPolicyLoaderEnv = {}): IOSPolicyLoader {
  const now = env.now ?? (() => Date.now());
  const startTimer = env.setTimeout ?? ((callback, ms) => setTimeout(callback, ms));
  const stopTimer =
    env.clearTimeout ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const getBundled = env.getBundledPolicy ?? getBundledIOSPolicy;

  let cache: { policy: IOSPolicy; expiresAt: number } | undefined;
  let inFlight: Promise<IOSPolicy | null> | undefined;
  // Only used to reject older remote files. It never blocks the offline fallback.
  let highestAcceptedVersion = 0;

  function accept(policy: IOSPolicy | null) {
    if (!policy) return null;
    if (policy.version < getBundled().version || policy.version < highestAcceptedVersion) {
      return null;
    }
    highestAcceptedVersion = policy.version;
    cache = { policy, expiresAt: now() + IOS_POLICY_CACHE_TTL_MS };
    return policy;
  }

  function fetchRemote(): Promise<IOSPolicy | null> {
    const fetchImpl =
      env.fetch ??
      (typeof fetch === 'function'
        ? (input: string, init: RequestInit) => fetch(input, init)
        : undefined);
    if (!fetchImpl || typeof AbortController === 'undefined') return Promise.resolve(null);

    return new Promise((resolve) => {
      const controller = new AbortController();
      let settled = false;

      const timer = startTimer(() => {
        if (settled) return;
        settled = true;
        controller.abort();
        resolve(null);
      }, IOS_POLICY_TIMEOUT_MS);

      const finish = (policy: IOSPolicy | null) => {
        // A late response must not write the cache or change this attempt.
        if (settled) return;
        settled = true;
        stopTimer(timer);
        resolve(accept(policy));
      };

      // Network, HTTP, size, decoding, JSON and schema errors all resolve to the fallback.
      requestPolicy(fetchImpl, controller.signal).then(finish, () => finish(null));
    });
  }

  return {
    load() {
      if (cache && now() < cache.expiresAt) {
        return Promise.resolve({ policy: cache.policy, source: 'remote' });
      }

      // Share one request between callers. Failures are not cached.
      if (!inFlight) {
        const current = fetchRemote();
        inFlight = current;
        current.then(() => {
          if (inFlight === current) inFlight = undefined;
        });
      }

      return inFlight.then(
        (policy): IOSPolicyResult =>
          policy ? { policy, source: 'remote' } : { policy: getBundled(), source: 'bundled' },
      );
    },
  };
}

let defaultLoader: IOSPolicyLoader | undefined;

// Shared by every provider on the page. Created lazily so nothing runs at import time.
export function loadIOSPolicy() {
  if (!defaultLoader) defaultLoader = createIOSPolicyLoader();
  return defaultLoader.load();
}
