import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, describe, test } from 'node:test';
import { compare } from 'compare-versions';
import {
  getBundledIOSPolicy,
  IOS_POLICY_MAX_RANGES,
  IOS_POLICY_MAX_RULES,
  parseIOSPolicy,
  type IOSPolicy,
} from '@/components/WalletKitModal/iosPolicy';
import {
  detectIOSRisk,
  getIOSRiskAcknowledgementKey,
  matchIOSRisk,
  parseIOSDevice,
  type IOSDevice,
  type IOSRisk,
} from '@/components/WalletKitModal/iosRisk';
import {
  createIOSPolicyLoader,
  IOS_POLICY_CACHE_MS,
  IOS_POLICY_MAX_BYTES,
  IOS_POLICY_TIMEOUT_MS,
  IOS_POLICY_URL,
  type IOSPolicyLoaderEnv,
} from '@/components/WalletKitModal/loadIOSPolicy';
import bundledPolicyData from '@/components/WalletKitModal/iosPolicy.v3.json';
import uaCases from './ua-cases.json';
import policyV4Data from './iosPolicy.v4.test.json';

const BUNDLED_SHA256 = 'cda8473afe8e8bfa80f77311b9b7166972f50d06433f1debc5966f997fe77f98';
const BUNDLED_FILE = new URL(
  '../../src/components/WalletKitModal/iosPolicy.v3.json',
  import.meta.url,
);

interface UACase {
  id: string;
  userAgent: string;
  expected: { platform: string; version: string; inferredFromSafari?: true } | null;
}
const cases = uaCases as UACase[];

type PolicyData = typeof bundledPolicyData & Record<string, unknown>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const v3Data = () => clone(bundledPolicyData) as PolicyData;
const v4Data = () => clone(policyV4Data) as PolicyData;

const unhandledRejections: unknown[] = [];
const onUnhandledRejection = (reason: unknown) => unhandledRejections.push(reason);
process.on('unhandledRejection', onUnhandledRejection);
after(() => {
  process.off('unhandledRejection', onUnhandledRejection);
  assert.deepEqual(unhandledRejections, [], 'No unhandled rejections');
});

function project(risk: IOSRisk | null) {
  if (!risk) return null;
  return {
    platform: risk.platform,
    version: risk.version,
    ...(risk.inferredFromSafari && { inferredFromSafari: true as const }),
  };
}

function policyOf(data: unknown): IOSPolicy {
  const policy = parseIOSPolicy(data);
  assert.ok(policy, 'Expected a valid policy');
  return policy;
}

function rule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'test-rule',
    revision: 1,
    name: 'Test rule',
    category: 'test-only',
    action: 'warn',
    cves: [],
    affected: [{ platforms: ['iOS', 'iPadOS'], from: '18.4.0', until: '18.7.1' }],
    references: ['https://support.apple.com/en-us/118575'],
    ...overrides,
  };
}

function policyWith(rules: unknown[], version = 4) {
  return policyOf({ schemaVersion: 1, version, updatedAt: '2026-12-25', rules });
}

const device = (version: string, platform: IOSDevice['platform'] = 'iOS'): IOSDevice => ({
  platform,
  version,
});

const ua = (id: string) => {
  const found = cases.find((item) => item.id === id);
  assert.ok(found, `Missing UA case ${id}`);
  return found.userAgent;
};

// ---------------------------------------------------------------------------
// Fake network and clock

const flush = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};

type Timer = ReturnType<IOSPolicyLoaderEnv['setTimeout']>;
type FetchHandler = (call: number, init: RequestInit) => Promise<Response> | Response;

function createFakeEnv(handler: FetchHandler, extra: Partial<IOSPolicyLoaderEnv> = {}) {
  let time = 1_700_000_000_000;
  let nextId = 1;
  let timers: { id: number; at: number; callback: () => void }[] = [];
  const calls: { url: string; init: RequestInit }[] = [];

  const env: IOSPolicyLoaderEnv = {
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return handler(calls.length, init);
    }) as typeof fetch,
    AbortController,
    TextDecoder,
    now: () => time,
    setTimeout: (callback, ms) => {
      const id = nextId++;
      timers.push({ id, at: time + ms, callback });
      return id as unknown as Timer;
    },
    clearTimeout: (timer) => {
      timers = timers.filter(({ id }) => id !== (timer as unknown as number));
    },
    ...extra,
  };

  return {
    env,
    calls,
    pendingTimers: () => timers.length,
    async advance(ms: number) {
      const target = time + ms;
      for (;;) {
        await flush();
        const due = timers.filter(({ at }) => at <= target).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers = timers.filter((timer) => timer !== due);
        time = due.at;
        due.callback();
      }
      time = target;
      await flush();
    },
  };
}

function jsonResponse(
  body: unknown,
  { status = 200, contentType = 'application/json; charset=utf-8' } = {},
) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: contentType ? { 'content-type': contentType } : {},
  });
}

function track<T>(promise: Promise<T>) {
  const state: { settled: boolean; value?: T } = { settled: false };
  promise.then((value) => {
    state.settled = true;
    state.value = value;
  });
  return state;
}

// ---------------------------------------------------------------------------

describe('bundled policy', () => {
  test('matches the published v3 snapshot and passes the remote validator', () => {
    const hash = createHash('sha256').update(readFileSync(BUNDLED_FILE)).digest('hex');
    assert.equal(hash, BUNDLED_SHA256);
    const policy = getBundledIOSPolicy();
    assert.equal(policy.version, 3);
    assert.deepEqual(parseIOSPolicy(bundledPolicyData), policy);
    assert.equal(policy.rules.length, 5);
  });

  test('the test-only v4 fixture is valid and differs from v3 only by the 27.4.0 rule', () => {
    const v4 = policyOf(policyV4Data);
    assert.equal(v4.version, 4);
    assert.deepEqual(v4.rules.slice(0, -1), getBundledIOSPolicy().rules);
  });
});

describe('64 UA cases', () => {
  test('there are 64 unique cases', () => {
    assert.equal(cases.length, 64);
    assert.equal(new Set(cases.map(({ id }) => id)).size, 64);
  });

  for (const item of cases) {
    test(`bundled v3: ${item.id}`, () => {
      const risk = detectIOSRisk(item.userAgent, getBundledIOSPolicy());
      assert.deepEqual(project(risk), item.expected);
      if (risk) assert.equal(risk.policyVersion, 3);
    });
  }

  test('mocked remote v3 is fetched, used and gives the same results', async () => {
    const fake = createFakeEnv(() => jsonResponse(bundledPolicyData));
    const policy = await createIOSPolicyLoader(fake.env).load();
    assert.equal(fake.calls.length, 1);
    assert.notEqual(policy, getBundledIOSPolicy(), 'Expected the remote copy, not the bundle');
    assert.equal(policy.version, 3);
    for (const item of cases) {
      const risk = detectIOSRisk(item.userAgent, policy);
      assert.deepEqual(project(risk), item.expected, item.id);
      if (risk) assert.equal(risk.policyVersion, 3, item.id);
    }
  });

  test('non-target browsers are not parsed as devices', () => {
    for (const id of ['empty', 'ios-chrome', 'desktop', 'mismatch']) {
      assert.equal(parseIOSDevice(ua(id)), null, id);
    }
  });
});

describe('test-only v4 differential cases', () => {
  const v4Loader = () => createIOSPolicyLoader(createFakeEnv(() => jsonResponse(policyV4Data)).env);
  const offlineLoader = () =>
    createIOSPolicyLoader(
      createFakeEnv(() => Promise.reject(new TypeError('Failed to fetch'))).env,
    );

  test('27.4.0 warns only when the remote v4 is valid', async () => {
    const remote = await v4Loader().load();
    const offline = await offlineLoader().load();
    assert.equal(remote.version, 4);
    assert.equal(offline, getBundledIOSPolicy());

    for (const id of ['iOS-27.4.0-safari-27.4', 'iPadOS-27.4.0-safari-27.4']) {
      const risk = detectIOSRisk(ua(id), remote);
      assert.ok(risk, id);
      assert.equal(risk.version, '27.4.0');
      assert.equal(risk.policyVersion, 4);
      assert.equal(detectIOSRisk(ua(id), offline), null, id);
    }
  });

  test('18.7.12 still warns offline with the bundled policy', async () => {
    const offline = await offlineLoader().load();
    const remote = await v4Loader().load();
    for (const id of ['iOS-18.7.12-safari-18.7', 'iPadOS-18.7.12-safari-18.7']) {
      assert.equal(detectIOSRisk(ua(id), offline)?.policyVersion, 3, id);
      assert.equal(detectIOSRisk(ua(id), remote)?.policyVersion, 4, id);
    }
  });

  test('v4 changes no other case', () => {
    const v4 = policyOf(policyV4Data);
    for (const item of cases) {
      const risk = project(detectIOSRisk(item.userAgent, v4));
      if (item.id.includes('27.4.0')) assert.notEqual(risk, null, item.id);
      else assert.deepEqual(risk, item.expected, item.id);
    }
  });
});

describe('policy semantics', () => {
  test('a newer policy can revoke a warning', async () => {
    const revoked = v4Data();
    revoked.rules = revoked.rules.filter(({ id }) => id !== 'cve-2026-114015');
    const policy = await createIOSPolicyLoader(
      createFakeEnv(() => jsonResponse(revoked)).env,
    ).load();
    assert.equal(policy.version, 4);
    assert.equal(detectIOSRisk(ua('iOS-18.7.12-safari-18.7'), policy), null);
    assert.equal(
      detectIOSRisk(ua('iOS-18.7.12-safari-18.7'), getBundledIOSPolicy())?.version,
      '18.7.12',
    );
  });

  test('several warn rules over one range produce one warning', () => {
    const policy = policyWith([rule({ id: 'a' }), rule({ id: 'b' })]);
    assert.deepEqual(matchIOSRisk(device('18.5.0'), policy), {
      platform: 'iOS',
      version: '18.5.0',
      policyVersion: 4,
    });
  });

  test('record-only never warns and never cancels a warning', () => {
    assert.equal(
      matchIOSRisk(device('18.5.0'), policyWith([rule({ action: 'record-only' })])),
      null,
    );
    const mixed = policyWith([rule({ id: 'a', action: 'record-only' }), rule({ id: 'b' })]);
    assert.equal(matchIOSRisk(device('18.5.0'), mixed)?.version, '18.5.0');
    const reversed = policyWith([rule({ id: 'a' }), rule({ id: 'b', action: 'record-only' })]);
    assert.equal(matchIOSRisk(device('18.5.0'), reversed)?.version, '18.5.0');
  });

  test('DarkSword alone: inclusive lower bound, exclusive upper bound', () => {
    const darksword = policyOf({
      ...v3Data(),
      rules: v3Data().rules.filter(({ id }) => id === 'darksword'),
    });
    const expected: [string, boolean][] = [
      ['18.3.9', false],
      ['18.4.0', true],
      ['18.6.2', true],
      ['18.7.0', true],
      ['18.7.1', false],
      ['18.7.12', false],
      ['18.6', true],
      ['18.4', true],
      ['18.7', false],
      ['18.3', false],
    ];
    for (const [version, warns] of expected) {
      assert.equal(Boolean(matchIOSRisk(device(version), darksword)), warns, version);
      assert.equal(Boolean(matchIOSRisk(device(version, 'iPadOS'), darksword)), warns, version);
    }
  });

  test('versions compare numerically through compare-versions', () => {
    assert.ok(compare('18.7.9', '18.7.13', '<'));
    const policy = policyWith([
      rule({ affected: [{ platforms: ['iOS'], from: '18.7.9', until: '18.7.13' }] }),
    ]);
    assert.ok(matchIOSRisk(device('18.7.9'), policy));
    assert.ok(matchIOSRisk(device('18.7.10'), policy));
    assert.ok(matchIOSRisk(device('18.7.12'), policy));
    assert.equal(matchIOSRisk(device('18.7.13'), policy), null);
    assert.equal(matchIOSRisk(device('18.7.8'), policy), null);
    assert.equal(matchIOSRisk(device('18.7.9', 'iPadOS'), policy), null, 'Platform must match');
  });

  test('a series must be covered by a single range', () => {
    const split = policyWith([
      rule({
        affected: [
          { platforms: ['iOS'], from: '18.6.0', until: '18.6.5' },
          { platforms: ['iOS'], from: '18.6.5', until: '18.7.0' },
        ],
      }),
    ]);
    assert.equal(matchIOSRisk(device('18.6'), split), null);
    assert.ok(matchIOSRisk(device('18.6.4'), split));
    const whole = policyWith([
      rule({ affected: [{ platforms: ['iOS'], from: '18.6.0', until: '18.7.0' }] }),
    ]);
    assert.ok(matchIOSRisk(device('18.6'), whole));
  });

  test('inferred Safari versions are marked and use the series rule', () => {
    assert.deepEqual(parseIOSDevice(ua('iPadOS-18.6-safari-26.6')), {
      platform: 'iPadOS',
      version: '26.6',
      inferredFromSafari: true,
    });
    assert.deepEqual(parseIOSDevice(ua('iOS-18.6-safari-27.3.1')), {
      platform: 'iOS',
      version: '27.3',
      inferredFromSafari: true,
    });
  });

  test('acknowledgement keys include the policy version', () => {
    const risk = detectIOSRisk(ua('iOS-18.7.12-safari-18.7'), getBundledIOSPolicy());
    assert.ok(risk);
    assert.equal(getIOSRiskAcknowledgementKey(risk), 'walletkit:ios-security:3:iOS:18.7.12');
    const v4Risk = detectIOSRisk(ua('iOS-18.7.12-safari-18.7'), policyOf(policyV4Data));
    assert.ok(v4Risk);
    assert.equal(getIOSRiskAcknowledgementKey(v4Risk), 'walletkit:ios-security:4:iOS:18.7.12');
    const inferred = detectIOSRisk(ua('iPadOS-18.6-safari-27.2'), getBundledIOSPolicy());
    assert.ok(inferred);
    assert.equal(getIOSRiskAcknowledgementKey(inferred), 'walletkit:ios-security:3:iPadOS:27.2');
  });
});

describe('policy validation', () => {
  type Mutation = [name: string, mutate: (data: PolicyData) => unknown];
  const firstRule = (data: PolicyData) => data.rules[0] as Record<string, unknown>;
  const firstRange = (data: PolicyData) =>
    (firstRule(data).affected as Record<string, unknown>[])[0];

  const invalid: Mutation[] = [
    ['not an object', () => 'policy'],
    ['null', () => null],
    ['unsupported schemaVersion', (d) => ({ ...d, schemaVersion: 2 })],
    ['missing schemaVersion', (d) => (delete (d as Partial<PolicyData>).schemaVersion, d)],
    ['version zero', (d) => ({ ...d, version: 0 })],
    ['fractional version', (d) => ({ ...d, version: 3.5 })],
    ['unsafe version', (d) => ({ ...d, version: Number.MAX_SAFE_INTEGER + 1 })],
    ['string version', (d) => ({ ...d, version: '4' })],
    ['invalid date', (d) => ({ ...d, updatedAt: '2026-02-30' })],
    ['date with time', (d) => ({ ...d, updatedAt: '2026-12-24T00:00:00Z' })],
    ['empty rules', (d) => ({ ...d, rules: [] })],
    [
      'too many rules',
      (d) => ({
        ...d,
        rules: Array.from({ length: IOS_POLICY_MAX_RULES + 1 }, (_, i) => rule({ id: `r-${i}` })),
      }),
    ],
    ['duplicate rule id', (d) => ({ ...d, rules: [...d.rules, d.rules[0]] })],
    ['extra top-level field', (d) => ({ ...d, signature: 'x' })],
    ['extra rule field', (d) => ((firstRule(d).html = '<b>x</b>'), d)],
    ['extra range field', (d) => ((firstRange(d).note = 'x'), d)],
    ['unknown action', (d) => ((firstRule(d).action = 'block'), d)],
    ['uppercase action', (d) => ((firstRule(d).action = 'Warn'), d)],
    ['bad rule id', (d) => ((firstRule(d).id = 'Coruna'), d)],
    ['zero revision', (d) => ((firstRule(d).revision = 0), d)],
    ['blank name', (d) => ((firstRule(d).name = '  '), d)],
    ['bad category', (d) => ((firstRule(d).category = 'Wallet_Theft'), d)],
    ['bad CVE', (d) => ((firstRule(d).cves = ['CVE-26-1']), d)],
    ['empty affected', (d) => ((firstRule(d).affected = []), d)],
    [
      'too many ranges',
      (d) => (
        (firstRule(d).affected = Array.from({ length: IOS_POLICY_MAX_RANGES + 1 }, () => ({
          platforms: ['iOS'],
          from: '13.0.0',
          until: '13.1.0',
        }))),
        d
      ),
    ],
    ['http reference', (d) => ((firstRule(d).references = ['http://support.apple.com/x']), d)],
    ['javascript reference', (d) => ((firstRule(d).references = ['javascript:alert(1)']), d)],
    ['no references', (d) => ((firstRule(d).references = []), d)],
    ['unknown platform', (d) => ((firstRange(d).platforms = ['macOS']), d)],
    ['lowercase platform', (d) => ((firstRange(d).platforms = ['ios']), d)],
    ['empty platforms', (d) => ((firstRange(d).platforms = []), d)],
    ['duplicate platforms', (d) => ((firstRange(d).platforms = ['iOS', 'iOS']), d)],
    ['missing patch', (d) => ((firstRange(d).from = '13.0'), d)],
    ['leading zero', (d) => ((firstRange(d).from = '13.01.0'), d)],
    ['prerelease', (d) => ((firstRange(d).until = '15.8.7-beta'), d)],
    ['wildcard', (d) => ((firstRange(d).until = '15.x.0'), d)],
    ['numeric version', (d) => ((firstRange(d).from = 13), d)],
    ['equal bounds', (d) => ((firstRange(d).until = firstRange(d).from), d)],
    [
      'reversed bounds',
      (d) => ((firstRange(d).from = '15.8.7'), (firstRange(d).until = '13.0.0'), d),
    ],
    [
      'one bad range in a later rule',
      (d) => (
        (d.rules[4] as { affected: unknown[] }).affected.push({
          platforms: ['iOS'],
          from: '27.3.1',
          until: '27.3.0',
        }),
        d
      ),
    ],
  ];

  for (const [name, mutate] of invalid) {
    test(`rejects ${name}`, () => {
      assert.equal(parseIOSPolicy(mutate(v3Data())), null);
    });
  }

  test('accepts overlapping ranges across rules and empty CVE lists', () => {
    assert.ok(policyWith([rule({ id: 'a' }), rule({ id: 'b', cves: [] })]));
  });

  test('invalid remote policies fall back and a valid response recovers', async () => {
    for (const [name, mutate] of invalid) {
      const fake = createFakeEnv((call) =>
        jsonResponse(call === 1 ? (mutate(v4Data()) as object) : policyV4Data),
      );
      const loader = createIOSPolicyLoader(fake.env);
      assert.equal(await loader.load(), getBundledIOSPolicy(), name);
      assert.equal((await loader.load()).version, 4, name);
      assert.equal(fake.calls.length, 2, name);
    }
  });
});

describe('policy loader', () => {
  test('requests the fixed URL without credentials, referrer or redirects', async () => {
    const fake = createFakeEnv(() => jsonResponse(policyV4Data));
    await createIOSPolicyLoader(fake.env).load();
    assert.equal(fake.calls.length, 1);
    const [{ url, init }] = fake.calls;
    assert.equal(url, 'https://www.nodereal.io/static/walletkit/security/ios-v1.json');
    assert.equal(url, IOS_POLICY_URL);
    assert.equal(init.method, 'GET');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, undefined, 'Uses normal HTTP caching');
    assert.equal(init.headers, undefined);
    assert.equal(init.body, undefined);
    assert.ok(init.signal instanceof AbortSignal);
  });

  const oversized = JSON.stringify(policyV4Data).padEnd(IOS_POLICY_MAX_BYTES + 1, ' ');
  const failures: [string, FetchHandler | Partial<IOSPolicyLoaderEnv>][] = [
    ['offline', () => Promise.reject(new TypeError('Failed to fetch'))],
    [
      'synchronous fetch error',
      () => {
        throw new TypeError('Blocked by CSP');
      },
    ],
    ['HTTP 404', () => jsonResponse(policyV4Data, { status: 404 })],
    ['HTTP 204', () => new Response(null, { status: 204 })],
    ['HTTP 500', () => jsonResponse(policyV4Data, { status: 500 })],
    [
      'HTML disguised as policy',
      () => jsonResponse(JSON.stringify(policyV4Data), { contentType: 'text/html; charset=utf-8' }),
    ],
    ['missing content type', () => jsonResponse(policyV4Data, { contentType: '' })],
    [
      'json-like content type',
      () => jsonResponse(policyV4Data, { contentType: 'application/jsonp' }),
    ],
    ['parse error', () => jsonResponse('{"schemaVersion": 1,')],
    ['empty body', () => jsonResponse('')],
    [
      'invalid UTF-8',
      () =>
        new Response(new Uint8Array([0x7b, 0xff, 0x7d]), {
          headers: { 'content-type': 'application/json' },
        }),
    ],
    [
      'oversized Content-Length',
      () =>
        new Response(JSON.stringify(policyV4Data), {
          headers: {
            'content-type': 'application/json',
            'content-length': String(IOS_POLICY_MAX_BYTES + 1),
          },
        }),
    ],
    [
      'oversized body without Content-Length',
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(oversized));
              controller.close();
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
    ],
    [
      'redirected response',
      () =>
        ({
          status: 200,
          redirected: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          body: jsonResponse(policyV4Data).body,
        }) as Response,
    ],
    [
      'no streaming body',
      () =>
        ({
          status: 200,
          redirected: false,
          headers: new Headers({ 'content-type': 'application/json' }),
          body: null,
          text: async () => JSON.stringify(policyV4Data),
        }) as unknown as Response,
    ],
    ['fetch unavailable', { fetch: undefined }],
    ['AbortController unavailable', { AbortController: undefined }],
    ['TextDecoder unavailable', { TextDecoder: undefined }],
  ];

  for (const [name, failure] of failures) {
    test(`falls back to the bundled policy: ${name}`, async () => {
      const fake =
        typeof failure === 'function'
          ? createFakeEnv(failure)
          : createFakeEnv(() => jsonResponse(policyV4Data), failure);
      const loader = createIOSPolicyLoader(fake.env);
      assert.equal(await loader.load(), getBundledIOSPolicy());
      assert.equal(fake.pendingTimers(), 0, 'Clears the deadline');
    });
  }

  test('accepts a body of exactly 64 KiB with charset', async () => {
    const exact = JSON.stringify(policyV4Data).padEnd(IOS_POLICY_MAX_BYTES, ' ');
    const fake = createFakeEnv(() =>
      jsonResponse(exact, { contentType: 'Application/JSON;charset=UTF-8' }),
    );
    assert.equal((await createIOSPolicyLoader(fake.env).load()).version, 4);
  });

  test('rejects remote versions older than the bundle or an accepted policy', async () => {
    const older = { ...v3Data(), version: 2 };
    const responses = [older, policyV4Data, bundledPolicyData, policyV4Data];
    const fake = createFakeEnv((call) => jsonResponse(responses[call - 1]));
    const loader = createIOSPolicyLoader(fake.env);

    assert.equal(await loader.load(), getBundledIOSPolicy(), 'v2 is older than the bundle');
    assert.equal((await loader.load()).version, 4);
    await fake.advance(IOS_POLICY_CACHE_MS);
    assert.equal(await loader.load(), getBundledIOSPolicy(), 'Remote v3 is older than v4');
    assert.equal((await loader.load()).version, 4);
    assert.equal(fake.calls.length, 4);
  });

  test('settles with the bundle at the deadline when the network never answers', async () => {
    let signal: AbortSignal | undefined;
    const fake = createFakeEnv((_, init) => {
      signal = init.signal ?? undefined;
      return new Promise<Response>(() => undefined);
    });
    const result = track(createIOSPolicyLoader(fake.env).load());
    await fake.advance(IOS_POLICY_TIMEOUT_MS - 1);
    assert.equal(result.settled, false);
    await fake.advance(1);
    assert.equal(result.settled, true);
    assert.equal(result.value, getBundledIOSPolicy());
    assert.equal(signal?.aborted, true);
    assert.equal(fake.pendingTimers(), 0);
  });

  test('the deadline includes reading the body', async () => {
    const fake = createFakeEnv(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('{"schemaVersion":1,'));
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
    );
    const result = track(createIOSPolicyLoader(fake.env).load());
    await fake.advance(IOS_POLICY_TIMEOUT_MS - 1);
    assert.equal(result.settled, false);
    await fake.advance(1);
    assert.equal(result.value, getBundledIOSPolicy());
  });

  test('a late v4 response neither changes the result nor fills the cache', async () => {
    let deliver: (response: Response) => void = () => undefined;
    const fake = createFakeEnv((call) =>
      call === 1
        ? new Promise<Response>((resolve) => (deliver = resolve))
        : Promise.reject(new TypeError('Failed to fetch')),
    );
    const loader = createIOSPolicyLoader(fake.env);
    const first = track(loader.load());
    await fake.advance(IOS_POLICY_TIMEOUT_MS);
    assert.equal(first.value, getBundledIOSPolicy());

    deliver(jsonResponse(policyV4Data));
    await fake.advance(10);
    assert.equal(first.value, getBundledIOSPolicy());

    assert.equal(await loader.load(), getBundledIOSPolicy());
    assert.equal(fake.calls.length, 2, 'The late response was not cached');
  });

  test('shares one in-flight request', async () => {
    const fake = createFakeEnv(() => jsonResponse(policyV4Data));
    const loader = createIOSPolicyLoader(fake.env);
    const results = await Promise.all([loader.load(), loader.load(), loader.load()]);
    assert.equal(fake.calls.length, 1);
    assert.ok(results.every((policy) => policy === results[0] && policy.version === 4));
  });

  test('caches a valid policy for 299,999 ms but not 300,000 ms', async () => {
    const responses: FetchHandler[] = [
      () => jsonResponse(policyV4Data),
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => jsonResponse(policyV4Data),
    ];
    const fake = createFakeEnv((call, init) => responses[call - 1](call, init));
    const loader = createIOSPolicyLoader(fake.env);

    const first = await loader.load();
    assert.equal(first.version, 4);
    await fake.advance(IOS_POLICY_CACHE_MS - 1);
    assert.equal(await loader.load(), first, 'A cache hit at 299,999 ms');
    assert.equal(fake.calls.length, 1);

    await fake.advance(1);
    assert.equal(await loader.load(), getBundledIOSPolicy(), 'A failed refresh at 300,000 ms');
    assert.equal(fake.calls.length, 2);
    assert.equal(fake.calls[1].url, IOS_POLICY_URL);

    assert.equal((await loader.load()).version, 4, 'The next attempt recovers');
    assert.equal(fake.calls.length, 3);
  });

  test('cache hits do not extend the lifetime', async () => {
    const fake = createFakeEnv(() => jsonResponse(policyV4Data));
    const loader = createIOSPolicyLoader(fake.env);
    await loader.load();
    await fake.advance(200_000);
    await loader.load();
    await fake.advance(100_000);
    await loader.load();
    assert.equal(fake.calls.length, 2);
  });

  test('a failure is not cached', async () => {
    const fake = createFakeEnv((call) =>
      call === 1 ? jsonResponse('oops') : jsonResponse(policyV4Data),
    );
    const loader = createIOSPolicyLoader(fake.env);
    assert.equal(await loader.load(), getBundledIOSPolicy());
    assert.equal((await loader.load()).version, 4);
  });
});
