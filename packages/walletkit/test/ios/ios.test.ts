import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { compare } from 'compare-versions';
import {
  getBundledIOSPolicy,
  iosRiskAcknowledgementKey,
  IOS_POLICY_MAX_RANGES_PER_RULE,
  IOS_POLICY_MAX_RULES,
  matchIOSRisk,
  parseIOSPolicy,
  parseIOSUserAgent,
  type IOSPolicy,
  type IOSRisk,
} from '@/core/modals/ConnectModal/iosPolicy';
import { detectIOSRisk } from '@/core/modals/ConnectModal/iosRisk';
import {
  createIOSPolicyLoader,
  IOS_POLICY_CACHE_TTL_MS,
  IOS_POLICY_MAX_BYTES,
  IOS_POLICY_TIMEOUT_MS,
  IOS_POLICY_URL,
  type IOSPolicyLoaderEnv,
} from '@/core/modals/ConnectModal/loadIOSPolicy';
import bundledJson from '@/core/modals/ConnectModal/iosPolicy.v3.json';
import uaCases from './fixtures/ua-cases.json';
import v4Json from './fixtures/ios.v4.test.json';

const BUNDLED_SHA256 = 'cda8473afe8e8bfa80f77311b9b7166972f50d06433f1debc5966f997fe77f98';
const packageDir = process.env.WALLETKIT_IOS_TEST_PACKAGE_DIR ?? process.cwd();

interface UACase {
  id: string;
  userAgent: string;
  expected: { platform: string; version: string; inferredFromSafari?: boolean } | null;
}

type Json = Record<string, unknown>;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function must<T>(value: T | null | undefined): T {
  assert.ok(value !== null && value !== undefined);
  return value;
}

const ua = (platform: 'iOS' | 'iPadOS', os: string, safari: string) =>
  `Mozilla/5.0 (${platform === 'iOS' ? 'iPhone; CPU iPhone OS' : 'iPad; CPU OS'} ${os.replace(
    /\./g,
    '_',
  )} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${safari} Mobile/15E148 Safari/604.1`;

const exactUA = (platform: 'iOS' | 'iPadOS', version: string) =>
  ua(platform, version, version.split('.').slice(0, 2).join('.'));

function project(risk: IOSRisk | null) {
  if (!risk) return null;
  return {
    platform: risk.platform,
    version: risk.version,
    ...(risk.inferredFromSafari && { inferredFromSafari: true }),
  };
}

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

function policyWith(rules: Json[], version = 4): Json {
  return { schemaVersion: 1, version, updatedAt: '2026-12-25', rules };
}

function rule(id: string, action: string, affected: Json[]): Json {
  return {
    id,
    revision: 1,
    name: id,
    category: 'test-only',
    action,
    cves: [],
    affected,
    references: ['https://support.apple.com/en-us/118575'],
  };
}

const range = (from: string, until: string, platforms = ['iOS', 'iPadOS']) => ({
  platforms,
  from,
  until,
});

// A manual clock and timer queue so time-dependent behavior is deterministic.
function createFakeTime(start = 1_000_000) {
  let now = start;
  let nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void; ms: number }>();
  return {
    timers,
    now: () => now,
    setTimeout(callback: () => void, ms: number) {
      const id = nextId++;
      timers.set(id, { at: now + ms, callback, ms });
      return id;
    },
    clearTimeout(handle: unknown) {
      timers.delete(handle as number);
    },
    advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(id);
          timer.callback();
        }
      }
    },
  };
}

function createEnv(respond: (call: number, init: RequestInit) => Promise<Response> | Response) {
  const time = createFakeTime();
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const env: IOSPolicyLoaderEnv = {
    now: time.now,
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return respond(calls.length, init);
    },
  };
  return { env, time, calls, loader: createIOSPolicyLoader(env) };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

const offline = () => createEnv(() => Promise.reject(new TypeError('Failed to fetch')));

async function decide(userAgent: string, respond: Parameters<typeof createEnv>[0]) {
  const { loader } = createEnv(respond);
  const result = await loader.load();
  return { result, risk: detectIOSRisk(userAgent, result.policy) };
}

const bundled = getBundledIOSPolicy();
const v4 = parseIOSPolicy(v4Json) as IOSPolicy;

describe('bundled snapshot', () => {
  test('matches the published v3 snapshot byte for byte', () => {
    const file = path.join(packageDir, 'src/core/modals/ConnectModal/iosPolicy.v3.json');
    const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
    assert.equal(digest, BUNDLED_SHA256);
  });

  test('passes the same validator as remote policies', () => {
    const parsed = parseIOSPolicy(bundledJson);
    assert.ok(parsed);
    assert.deepEqual(parsed, bundled);
    assert.equal(bundled.version, 3);
    assert.ok(Object.isFrozen(bundled) && Object.isFrozen(bundled.rules));
  });

  test('test-only v4 fixture is valid and newer', () => {
    assert.ok(v4);
    assert.equal(v4.version, 4);
  });
});

describe('64 user agent cases', () => {
  const cases = uaCases as UACase[];

  test('fixture has 64 cases', () => {
    assert.equal(cases.length, 64);
  });

  for (const item of cases) {
    test(`bundled v3: ${item.id}`, async () => {
      const { result, risk } = await decide(item.userAgent, () =>
        Promise.reject(new TypeError('offline')),
      );
      assert.equal(result.source, 'bundled');
      assert.deepEqual(project(risk), item.expected);
      if (risk) assert.equal(risk.policyVersion, 3);
    });

    test(`mocked remote v3: ${item.id}`, async () => {
      const { result, risk } = await decide(item.userAgent, () => jsonResponse(bundledJson));
      assert.equal(result.source, 'remote');
      assert.notEqual(result.policy, bundled);
      assert.deepEqual(project(risk), item.expected);
      if (risk) assert.equal(risk.policyVersion, 3);
    });
  }
});

describe('v4 differential cases', () => {
  for (const platform of ['iOS', 'iPadOS'] as const) {
    test(`${platform} 27.4.0 warns only when remote v4 is valid`, async () => {
      const userAgent = exactUA(platform, '27.4.0');
      const remote = await decide(userAgent, () => jsonResponse(v4Json));
      assert.equal(remote.result.source, 'remote');
      assert.deepEqual(remote.risk, { platform, version: '27.4.0', policyVersion: 4 });

      const local = await decide(userAgent, () => Promise.reject(new TypeError('offline')));
      assert.equal(local.result.source, 'bundled');
      assert.equal(local.risk, null);
    });

    test(`${platform} 18.7.12 still warns offline`, async () => {
      const userAgent = exactUA(platform, '18.7.12');
      const local = await decide(userAgent, () => Promise.reject(new TypeError('offline')));
      assert.deepEqual(local.risk, { platform, version: '18.7.12', policyVersion: 3 });

      const remote = await decide(userAgent, () => jsonResponse(v4Json));
      assert.deepEqual(remote.risk, { platform, version: '18.7.12', policyVersion: 4 });
    });
  }

  test('acknowledgement keys change with the policy version', () => {
    const device = must(parseIOSUserAgent(exactUA('iOS', '18.7.12')));
    const v3Key = iosRiskAcknowledgementKey(must(matchIOSRisk(device, bundled)));
    const v4Key = iosRiskAcknowledgementKey(must(matchIOSRisk(device, v4)));
    assert.equal(v3Key, 'walletkit:ios-security:3:iOS:18.7.12');
    assert.equal(v4Key, 'walletkit:ios-security:4:iOS:18.7.12');
  });
});

describe('rule semantics', () => {
  const at = (policy: IOSPolicy, platform: 'iOS' | 'iPadOS', version: string) =>
    project(detectIOSRisk(exactUA(platform, version), policy));

  test('a newer policy can legitimately revoke a warning', () => {
    const json = clone(bundledJson) as Json & { rules: Json[] };
    json.version = 4;
    json.rules = json.rules.filter((r) => r.id !== 'cve-2026-114015');
    const revoked = must(parseIOSPolicy(json));
    assert.equal(at(revoked, 'iOS', '18.7.12'), null);
    assert.ok(at(bundled, 'iOS', '18.7.12'));
  });

  test('multiple warn rules on one range produce a single result', () => {
    const policy = must(
      parseIOSPolicy(
        policyWith([
          rule('a', 'warn', [range('1.0.0', '2.0.0')]),
          rule('b', 'warn', [range('1.0.0', '2.0.0')]),
        ]),
      ),
    );
    assert.deepEqual(matchIOSRisk(must(parseIOSUserAgent(exactUA('iOS', '1.5.0'))), policy), {
      platform: 'iOS',
      version: '1.5.0',
      policyVersion: 4,
    });
  });

  test('record-only never warns and never cancels a warning', () => {
    const recordOnly = must(
      parseIOSPolicy(policyWith([rule('a', 'record-only', [range('1.0.0', '2.0.0')])])),
    );
    assert.equal(at(recordOnly, 'iOS', '1.5.0'), null);

    const mixed = must(
      parseIOSPolicy(
        policyWith([
          rule('a', 'record-only', [range('1.0.0', '2.0.0')]),
          rule('b', 'warn', [range('1.0.0', '2.0.0')]),
        ]),
      ),
    );
    assert.ok(at(mixed, 'iOS', '1.5.0'));
  });

  test('platform-specific ranges', () => {
    assert.equal(at(bundled, 'iOS', '17.3.0'), null);
    assert.ok(at(bundled, 'iPadOS', '17.3.0'));
    assert.equal(at(bundled, 'iOS', '26.7.4'), null);
    assert.ok(at(bundled, 'iPadOS', '26.7.4'));
  });

  test('DarkSword bounds on its own', () => {
    const json = clone(bundledJson) as Json & { rules: Json[] };
    json.rules = json.rules.filter((r) => r.id === 'darksword');
    const darksword = must(parseIOSPolicy(json));
    assert.equal(at(darksword, 'iOS', '18.3.9'), null);
    assert.ok(at(darksword, 'iOS', '18.4.0'));
    assert.ok(at(darksword, 'iOS', '18.7.0'));
    assert.equal(at(darksword, 'iOS', '18.7.1'), null);
    assert.equal(at(darksword, 'iOS', '18.7.9'), null);
    // A missing patch needs the whole series inside one range.
    assert.ok(project(detectIOSRisk(ua('iOS', '18.6', '18.6'), darksword)));
    assert.equal(detectIOSRisk(ua('iOS', '18.7', '18.7'), darksword), null);
    assert.equal(detectIOSRisk(ua('iOS', '18.3', '18.3'), darksword), null);
  });

  test('numeric version ordering and inclusive or exclusive bounds', () => {
    assert.ok(compare('18.7.9', '18.7.13', '<'));
    assert.ok(at(bundled, 'iOS', '18.7.9'));
    assert.ok(at(bundled, 'iOS', '18.7.12'));
    assert.equal(at(bundled, 'iOS', '18.7.13'), null);
    assert.ok(at(bundled, 'iOS', '13.0.0'));
    assert.equal(at(bundled, 'iOS', '15.8.7'), null);
    assert.ok(at(bundled, 'iOS', '15.8.6'));
    assert.equal(at(bundled, 'iOS', '16.7.15'), null);
    assert.ok(at(bundled, 'iOS', '16.7.14'));
    assert.ok(at(bundled, 'iOS', '27.3.0'));
    assert.equal(at(bundled, 'iOS', '27.3.1'), null);
  });

  test('missing patch and Safari inference stay conservative', () => {
    assert.equal(detectIOSRisk(ua('iOS', '18.7', '18.7'), bundled), null);
    assert.equal(detectIOSRisk(ua('iOS', '18.6', '27.3'), bundled), null);
    assert.equal(detectIOSRisk(ua('iOS', '18.6', '27.3.1'), bundled), null);
    assert.deepEqual(detectIOSRisk(ua('iOS', '18.7', '27.2'), bundled), {
      platform: 'iOS',
      version: '27.2',
      inferredFromSafari: true,
      policyVersion: 3,
    });
    // Other OS and Safari mismatches are not interpreted.
    assert.equal(parseIOSUserAgent(ua('iOS', '18.5', '26.0')), null);
    assert.equal(parseIOSUserAgent(ua('iOS', '17.0', '18.0')), null);
  });

  test('bounds that would match through equality or reversed order are rejected', () => {
    assert.equal(parseIOSPolicy(policyWith([rule('a', 'warn', [range('2.0.0', '2.0.0')])])), null);
    assert.equal(parseIOSPolicy(policyWith([rule('a', 'warn', [range('2.0.0', '1.9.9')])])), null);
    assert.ok(parseIOSPolicy(policyWith([rule('a', 'warn', [range('1.9.9', '2.0.0')])])));
  });

  test('version format anomalies are rejected', () => {
    for (const bad of [
      '18.7',
      '18.07.1',
      '018.7.1',
      '18.7.1-beta',
      '18.x.1',
      '18.*.0',
      '100.0.0',
      ' 18.7.1',
      '18.7.1.0',
      '',
    ]) {
      assert.equal(
        parseIOSPolicy(policyWith([rule('a', 'warn', [range(bad, '27.0.0')])])),
        null,
        `from ${JSON.stringify(bad)}`,
      );
      assert.equal(
        parseIOSPolicy(policyWith([rule('a', 'warn', [range('1.0.0', bad)])])),
        null,
        `until ${JSON.stringify(bad)}`,
      );
    }
  });
});

describe('invalid policy rejection', () => {
  const base = () => clone(bundledJson) as Json & { rules: Array<Json & { affected: Json[] }> };
  const mutations: Record<string, (json: ReturnType<typeof base>) => unknown> = {
    'unsupported schemaVersion': (j) => ((j.schemaVersion = 2), j),
    'zero version': (j) => ((j.version = 0), j),
    'fractional version': (j) => ((j.version = 3.5), j),
    'string version': (j) => ((j.version = '3'), j),
    'unsafe integer version': (j) => ((j.version = Number.MAX_SAFE_INTEGER + 1), j),
    'invalid date': (j) => ((j.updatedAt = '2026-13-01'), j),
    'datetime instead of date': (j) => ((j.updatedAt = '2026-12-24T00:00:00Z'), j),
    'empty rules': (j) => ((j.rules = []), j),
    'duplicate rule id': (j) => ((j.rules[1].id = j.rules[0].id), j),
    'unknown action': (j) => ((j.rules[0].action = 'block'), j),
    'uppercase action': (j) => ((j.rules[0].action = 'Warn'), j),
    'unknown platform': (j) => ((j.rules[0].affected[0].platforms = ['macOS']), j),
    'lowercase platform': (j) => ((j.rules[0].affected[0].platforms = ['ios']), j),
    'duplicate platform': (j) => ((j.rules[0].affected[0].platforms = ['iOS', 'iOS']), j),
    'empty platforms': (j) => ((j.rules[0].affected[0].platforms = []), j),
    'extra top-level field': (j) => ((j.extra = true), j),
    'extra rule field': (j) => ((j.rules[0].message = '<b>hi</b>'), j),
    'extra range field': (j) => ((j.rules[0].affected[0].note = 'x'), j),
    'missing rule field': (j) => (delete j.rules[0].revision, j),
    'http reference': (j) => ((j.rules[0].references = ['http://support.apple.com/en-us/1']), j),
    'javascript reference': (j) => ((j.rules[0].references = ['javascript:alert(1)']), j),
    'empty references': (j) => ((j.rules[0].references = []), j),
    'invalid CVE': (j) => ((j.rules[0].cves = ['CVE-26-1']), j),
    'invalid rule id': (j) => ((j.rules[0].id = 'Coruna'), j),
    'invalid category': (j) => ((j.rules[0].category = 'wallet_theft'), j),
    'blank name': (j) => ((j.rules[0].name = '   '), j),
    'zero revision': (j) => ((j.rules[0].revision = 0), j),
    'empty affected': (j) => ((j.rules[0].affected = []), j),
    'one bad range among good ones': (j) => ((j.rules[2].affected[3].until = '27.3'), j),
    'reversed range': (j) => ((j.rules[1].affected[0] = range('18.7.1', '18.4.0')), j),
    'too many rules': (j) => {
      j.rules = Array.from({ length: IOS_POLICY_MAX_RULES + 1 }, (_, i) =>
        rule(`r${i}`, 'warn', [range('1.0.0', '2.0.0')]),
      ) as typeof j.rules;
      return j;
    },
    'too many ranges': (j) => {
      j.rules[0].affected = Array.from({ length: IOS_POLICY_MAX_RANGES_PER_RULE + 1 }, () =>
        range('1.0.0', '2.0.0'),
      );
      return j;
    },
    'array root': () => [],
    'null root': () => null,
  };

  for (const [name, mutate] of Object.entries(mutations)) {
    test(`rejects ${name}, then recovers with a valid response`, async () => {
      const invalid = mutate(base());
      assert.equal(parseIOSPolicy(invalid), null);

      const { loader, calls } = createEnv((call) =>
        jsonResponse(call === 1 ? (invalid as Json) : v4Json),
      );
      const first = await loader.load();
      assert.equal(first.source, 'bundled');
      assert.equal(first.policy, bundled);

      const second = await loader.load();
      assert.equal(second.source, 'remote');
      assert.equal(second.policy.version, 4);
      assert.equal(calls.length, 2);
    });
  }

  test('limits are inclusive', () => {
    const json = base();
    json.rules[0].affected = Array.from({ length: IOS_POLICY_MAX_RANGES_PER_RULE }, () =>
      range('1.0.0', '2.0.0'),
    );
    assert.ok(parseIOSPolicy(json));
    const many = policyWith(
      Array.from({ length: IOS_POLICY_MAX_RULES }, (_, i) =>
        rule(`r${i}`, 'warn', [range('1.0.0', '2.0.0')]),
      ),
    );
    assert.ok(parseIOSPolicy(many));
  });

  test('a remote policy older than the bundled one is rejected', async () => {
    const json = clone(bundledJson) as Json;
    json.version = 2;
    const { loader } = createEnv(() => jsonResponse(json));
    const result = await loader.load();
    assert.equal(result.source, 'bundled');
  });

  test('a remote policy older than the highest accepted one is rejected, offline still falls back', async () => {
    const time = createFakeTime();
    let body: unknown = v4Json;
    let fail = false;
    const loader = createIOSPolicyLoader({
      now: time.now,
      setTimeout: time.setTimeout,
      clearTimeout: time.clearTimeout,
      fetch: async () => {
        if (fail) throw new TypeError('offline');
        return jsonResponse(body as Json);
      },
    });
    assert.equal((await loader.load()).policy.version, 4);

    time.advance(IOS_POLICY_CACHE_TTL_MS);
    body = bundledJson;
    const older = await loader.load();
    assert.equal(older.source, 'bundled');
    assert.equal(older.policy.version, 3);

    fail = true;
    const offlineResult = await loader.load();
    assert.equal(offlineResult.source, 'bundled');
  });

  test('remote names and references are not exposed to the UI result', async () => {
    const json = clone(v4Json) as Json & { rules: Json[] };
    json.rules[json.rules.length - 1].name = 'Click here to claim';
    json.rules[json.rules.length - 1].references = ['https://attacker.example/phish'];
    const { result, risk } = await decide(exactUA('iOS', '27.4.0'), () => jsonResponse(json));
    assert.equal(result.source, 'remote');
    assert.deepEqual(Object.keys(must(risk)).sort(), ['platform', 'policyVersion', 'version']);
    assert.ok(!JSON.stringify(result.policy).includes('attacker'));
    assert.ok(!JSON.stringify(result.policy).includes('Click here'));
  });
});

describe('network failures fall back to the bundled policy', () => {
  const failures: Record<string, () => Response | Promise<Response>> = {
    'fetch rejects (offline, DNS, CORS or CSP)': () =>
      Promise.reject(new TypeError('Failed to fetch')),
    'HTTP 404': () => jsonResponse(bundledJson, { status: 404 }),
    'HTTP 500': () => jsonResponse(bundledJson, { status: 500 }),
    'HTTP 204': () =>
      new Response(null, { status: 204, headers: { 'content-type': 'application/json' } }),
    'HTML disguised as policy': () =>
      new Response(JSON.stringify(bundledJson), {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    'missing content type': () => {
      const response = new Response(new Blob([JSON.stringify(bundledJson)]).stream(), {
        status: 200,
      });
      response.headers.delete('content-type');
      return response;
    },
    'application/json-seq': () =>
      jsonResponse(bundledJson, { headers: { 'content-type': 'application/json-seq' } }),
    'JSON parse error': () => jsonResponse('{"schemaVersion":1,'),
    'empty body': () => jsonResponse(''),
    'invalid UTF-8': () =>
      new Response(new Uint8Array([0x7b, 0xff, 0x7d]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    'Content-Length over the cap': () =>
      jsonResponse(bundledJson, {
        headers: {
          'content-type': 'application/json',
          'content-length': String(IOS_POLICY_MAX_BYTES + 1),
        },
      }),
    'streamed body over the cap without Content-Length': () => {
      const padding = ' '.repeat(IOS_POLICY_MAX_BYTES);
      return jsonResponse(JSON.stringify(bundledJson) + padding);
    },
    'redirected response': () => {
      const response = jsonResponse(bundledJson);
      Object.defineProperty(response, 'redirected', { value: true });
      return response;
    },
    'no streaming body API': () =>
      ({
        status: 200,
        redirected: false,
        headers: new Headers({ 'content-type': 'application/json' }),
        body: null,
        text: async () => JSON.stringify(bundledJson),
      }) as unknown as Response,
  };

  for (const [name, respond] of Object.entries(failures)) {
    test(name, async () => {
      const { loader, time } = createEnv(respond);
      const result = await loader.load();
      assert.equal(result.source, 'bundled');
      assert.equal(result.policy, bundled);
      assert.equal(time.timers.size, 0, 'timer cleared');
    });
  }

  test('a body exactly at the cap is accepted', async () => {
    const text = JSON.stringify(bundledJson);
    const body = text + ' '.repeat(IOS_POLICY_MAX_BYTES - new TextEncoder().encode(text).length);
    const { loader } = createEnv(() => jsonResponse(body));
    assert.equal((await loader.load()).source, 'remote');
  });

  test('JSON media type with charset is accepted', async () => {
    const { loader } = createEnv(() =>
      jsonResponse(bundledJson, { headers: { 'content-type': 'application/json; charset=utf-8' } }),
    );
    assert.equal((await loader.load()).source, 'remote');
  });

  test('missing fetch or AbortController', async () => {
    const savedFetch = globalThis.fetch;
    const savedAbort = globalThis.AbortController;
    try {
      // @ts-expect-error simulate an old environment
      delete globalThis.fetch;
      assert.equal((await createIOSPolicyLoader().load()).source, 'bundled');
      globalThis.fetch = savedFetch;
      // @ts-expect-error simulate an old environment
      delete globalThis.AbortController;
      assert.equal((await createIOSPolicyLoader().load()).source, 'bundled');
    } finally {
      globalThis.fetch = savedFetch;
      globalThis.AbortController = savedAbort;
    }
  });

  test('request shape: fixed URL, GET, no credentials, no referrer, no redirects', async () => {
    const { loader, calls } = createEnv(() => jsonResponse(bundledJson));
    await loader.load();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, IOS_POLICY_URL);
    assert.equal(IOS_POLICY_URL, 'https://www.nodereal.io/static/walletkit/security/ios-v1.json');
    assert.equal(calls[0].init.method, 'GET');
    assert.equal(calls[0].init.credentials, 'omit');
    assert.equal(calls[0].init.referrerPolicy, 'no-referrer');
    assert.equal(calls[0].init.redirect, 'error');
    assert.ok(calls[0].init.signal instanceof AbortSignal);
  });
});

describe('timeouts and late responses', () => {
  test('budget is 1,000 ms', () => {
    assert.equal(IOS_POLICY_TIMEOUT_MS, 1_000);
  });

  test('no response: decide locally when the budget expires', async () => {
    let signal: AbortSignal | undefined;
    const { loader, time } = createEnv((_, init) => {
      signal = init.signal ?? undefined;
      return new Promise<Response>(() => undefined); // ignores abort on purpose
    });
    let settled: unknown;
    loader.load().then((r) => (settled = r));
    await flush();
    assert.equal([...time.timers.values()][0].ms, IOS_POLICY_TIMEOUT_MS);
    time.advance(IOS_POLICY_TIMEOUT_MS - 1);
    await flush();
    assert.equal(settled, undefined);
    time.advance(1);
    await flush();
    assert.deepEqual(settled, { policy: bundled, source: 'bundled' });
    assert.equal(signal?.aborted, true);
    assert.equal(time.timers.size, 0);
  });

  test('headers arrive but the body stalls past the budget', async () => {
    const { loader, time } = createEnv(
      () =>
        new Response(
          new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{')) }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        ),
    );
    const pending = loader.load();
    await flush();
    time.advance(IOS_POLICY_TIMEOUT_MS);
    assert.equal((await pending).source, 'bundled');
  });

  test('a v4 response after the timeout neither changes this attempt nor writes the cache', async () => {
    let release: ((response: Response) => void) | undefined;
    const { loader, time, calls } = createEnv((call) =>
      call === 1
        ? new Promise<Response>((resolve) => (release = resolve))
        : Promise.reject(new TypeError('offline')),
    );
    const userAgent = exactUA('iOS', '27.4.0');
    const pending = loader.load();
    await flush();
    time.advance(IOS_POLICY_TIMEOUT_MS);
    const result = await pending;
    assert.equal(result.source, 'bundled');
    assert.equal(detectIOSRisk(userAgent, result.policy), null);

    must(release)(jsonResponse(v4Json));
    await flush();
    await flush();

    const next = await loader.load();
    assert.equal(calls.length, 2, 'late data was not cached');
    assert.equal(next.source, 'bundled');
    assert.equal(detectIOSRisk(userAgent, next.policy), null);
  });

  test('a response within the budget clears the timer', async () => {
    const { loader, time } = createEnv(() => jsonResponse(bundledJson));
    assert.equal((await loader.load()).source, 'remote');
    assert.equal(time.timers.size, 0);
  });
});

describe('cache and request sharing', () => {
  test('TTL is 300,000 ms', () => {
    assert.equal(IOS_POLICY_CACHE_TTL_MS, 300_000);
  });

  test('reopen at 299,999 ms hits the cache, at 300,000 ms requests again', async () => {
    const { loader, time, calls } = createEnv(() => jsonResponse(v4Json));
    assert.equal((await loader.load()).source, 'remote');
    assert.equal(calls.length, 1);

    time.advance(299_999);
    const cached = await loader.load();
    assert.equal(cached.source, 'remote');
    assert.equal(calls.length, 1);

    time.advance(1);
    await loader.load();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].url, IOS_POLICY_URL);
  });

  test('TTL starts at successful validation, not at request start', async () => {
    let release: ((response: Response) => void) | undefined;
    const { loader, time, calls } = createEnv((call) =>
      call === 1 ? new Promise<Response>((r) => (release = r)) : jsonResponse(v4Json),
    );
    const pending = loader.load();
    await flush();
    time.advance(500);
    must(release)(jsonResponse(v4Json));
    assert.equal((await pending).source, 'remote');

    time.advance(299_999);
    await loader.load();
    assert.equal(calls.length, 1);
    time.advance(1);
    await loader.load();
    assert.equal(calls.length, 2);
  });

  test('cache hits do not extend the TTL', async () => {
    const { loader, time, calls } = createEnv(() => jsonResponse(v4Json));
    await loader.load();
    time.advance(200_000);
    await loader.load();
    time.advance(100_000);
    await loader.load();
    assert.equal(calls.length, 2);
  });

  test('an expired cache whose refresh fails falls back to bundled, not stale remote', async () => {
    const { loader, time } = createEnv((call) =>
      call === 1 ? jsonResponse(v4Json) : Promise.reject(new TypeError('offline')),
    );
    assert.equal((await loader.load()).policy.version, 4);
    time.advance(IOS_POLICY_CACHE_TTL_MS);
    const result = await loader.load();
    assert.equal(result.source, 'bundled');
    assert.equal(result.policy.version, 3);
  });

  test('concurrent loads share one request', async () => {
    const { loader, calls } = createEnv(() => jsonResponse(v4Json));
    const results = await Promise.all([loader.load(), loader.load(), loader.load()]);
    assert.equal(calls.length, 1);
    for (const result of results) assert.equal(result.policy.version, 4);
  });

  test('failures are not cached and the next attempt can recover', async () => {
    const { loader, calls } = createEnv((call) =>
      call === 1 ? Promise.reject(new TypeError('offline')) : jsonResponse(v4Json),
    );
    assert.equal((await loader.load()).source, 'bundled');
    assert.equal((await loader.load()).source, 'remote');
    assert.equal(calls.length, 2);
  });

  test('loaders created by the factory do not share state', async () => {
    const a = offline();
    const b = createEnv(() => jsonResponse(v4Json));
    assert.equal((await a.loader.load()).source, 'bundled');
    assert.equal((await b.loader.load()).source, 'remote');
  });
});
