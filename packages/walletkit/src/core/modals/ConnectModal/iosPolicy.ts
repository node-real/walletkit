import { compare } from 'compare-versions';
import * as z from 'zod/v4-mini';
import bundledPolicyJson from './iosPolicy.v3.json';

export type IOSPlatform = 'iOS' | 'iPadOS';

export type IOSRuleAction = 'warn' | 'record-only';

export interface IOSAffectedRange {
  readonly platforms: readonly IOSPlatform[];
  // Inclusive lower bound.
  readonly from: string;
  // Exclusive upper bound, usually the first fixed version.
  readonly until: string;
}

export interface IOSPolicyRule {
  readonly action: IOSRuleAction;
  readonly affected: readonly IOSAffectedRange[];
}

// The minimal, read-only projection of a validated policy used for matching.
export interface IOSPolicy {
  readonly version: number;
  readonly rules: readonly IOSPolicyRule[];
}

export interface IOSDevice {
  platform: IOSPlatform;
  // `M.m.p` when the user agent reports a patch, otherwise `M.m`.
  version: string;
  hasPatch: boolean;
  inferredFromSafari: boolean;
}

export interface IOSRisk {
  version: string;
  platform: IOSPlatform;
  inferredFromSafari?: boolean;
  // The version of the policy that produced this result.
  policyVersion: number;
}

// SDK-side limits on top of the publisher schema.
export const IOS_POLICY_MAX_RULES = 128;
export const IOS_POLICY_MAX_RANGES_PER_RULE = 32;

// Canonical three-part version: no missing parts, leading zeros, suffixes or wildcards.
const VERSION_PATTERN = /^(0|[1-9]\d?)\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/;

const versionSchema = z.string().check(z.regex(VERSION_PATTERN));

const rangeSchema = z.strictObject({
  platforms: z.array(z.enum(['iOS', 'iPadOS'])).check(
    z.minLength(1),
    z.maxLength(2),
    z.refine((items) => new Set(items).size === items.length, 'Duplicate platform'),
  ),
  from: versionSchema,
  until: versionSchema,
});

const ruleSchema = z.strictObject({
  id: z.string().check(z.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)),
  revision: z.int().check(z.positive()),
  name: z.string().check(z.trim(), z.minLength(1)),
  category: z.string().check(z.regex(/^[a-z]+(-[a-z]+)*$/)),
  action: z.enum(['warn', 'record-only']),
  cves: z.array(z.string().check(z.regex(/^CVE-\d{4}-\d{4,}$/))),
  affected: z.array(rangeSchema).check(
    z.minLength(1),
    z.maxLength(IOS_POLICY_MAX_RANGES_PER_RULE),
    // Validate the format first, then let the library order the bounds.
    z.refine(
      (ranges) =>
        ranges.every(
          ({ from, until }) =>
            !VERSION_PATTERN.test(from) ||
            !VERSION_PATTERN.test(until) ||
            compare(from, until, '<'),
        ),
      'Expected from < until',
    ),
  ),
  references: z.array(z.url({ protocol: /^https$/ })).check(z.minLength(1)),
});

const policySchema = z.strictObject({
  schemaVersion: z.literal(1),
  version: z.int().check(z.positive()),
  updatedAt: z.iso.date(),
  rules: z.array(ruleSchema).check(
    z.minLength(1),
    z.maxLength(IOS_POLICY_MAX_RULES),
    z.refine((rules) => new Set(rules.map((r) => r.id)).size === rules.length, 'Duplicate rule id'),
  ),
});

function project(data: {
  version: number;
  rules: ReadonlyArray<{ action: IOSRuleAction; affected: readonly IOSAffectedRange[] }>;
}): IOSPolicy {
  return Object.freeze({
    version: data.version,
    rules: Object.freeze(
      data.rules.map((rule) =>
        Object.freeze({
          action: rule.action,
          affected: Object.freeze(
            rule.affected.map((range) =>
              Object.freeze({
                platforms: Object.freeze([...range.platforms]),
                from: range.from,
                until: range.until,
              }),
            ),
          ),
        }),
      ),
    ),
  });
}

// Validates untrusted policy data. Any error rejects the whole policy.
export function parseIOSPolicy(input: unknown): IOSPolicy | null {
  try {
    const result = policySchema.safeParse(input);
    return result.success ? project(result.data) : null;
  } catch {
    return null;
  }
}

let bundledPolicy: IOSPolicy | undefined;

// The snapshot shipped with the SDK. The test suite checks it with the same validator.
export function getBundledIOSPolicy(): IOSPolicy {
  if (!bundledPolicy) {
    bundledPolicy = project(
      bundledPolicyJson as {
        version: number;
        rules: Array<{ action: IOSRuleAction; affected: IOSAffectedRange[] }>;
      },
    );
  }
  return bundledPolicy;
}

const USER_AGENT_PATTERN =
  /^Mozilla\/5\.0 \((iPhone; CPU iPhone OS|iPad; CPU OS) (\d{1,2})_(\d{1,2})(?:_(\d{1,2}))? like Mac OS X\) AppleWebKit\/[\d.]+ \(KHTML, like Gecko\) Version\/(\d{1,2})\.(\d{1,2})(?:\.\d+)* Mobile\/\w+ Safari\/[\d.]+$/;

// Parses a supported mobile Safari user agent. Returns null for anything else.
export function parseIOSUserAgent(userAgent: string): IOSDevice | null {
  const match = USER_AGENT_PATTERN.exec(userAgent);
  if (!match) return null;

  const [, platformToken, majorText, minorText, patchText, safariMajor, safariMinor] = match;
  const platform: IOSPlatform = platformToken.startsWith('iPad') ? 'iPadOS' : 'iOS';

  // Safari 26 and later freeze the OS token at 18.6 or 18.7. Infer only the
  // major and minor version. A Safari patch cannot establish the OS patch.
  // https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#update-to-ua-string
  const inferredFromSafari =
    (safariMajor === '26' || safariMajor === '27') &&
    majorText === '18' &&
    (minorText === '6' || minorText === '7');
  // Any other disagreement between the OS and Safari versions is not interpreted.
  if (!inferredFromSafari && safariMajor !== majorText) return null;

  const major = Number(safariMajor);
  const minor = Number(inferredFromSafari ? safariMinor : minorText);
  const hasPatch = !inferredFromSafari && patchText !== undefined;
  const series = `${major}.${minor}`;

  return {
    platform,
    version: hasPatch ? `${series}.${Number(patchText)}` : series,
    hasPatch,
    inferredFromSafari,
  };
}

function isRangeHit(device: IOSDevice, range: IOSAffectedRange) {
  if (!range.platforms.includes(device.platform)) return false;

  if (device.hasPatch) {
    return compare(device.version, range.from, '>=') && compare(device.version, range.until, '<');
  }

  // Without a patch, the whole `[M.m.0, M.(m+1).0)` series must be inside one range.
  const [major, minor] = device.version.split('.').map(Number);
  const seriesStart = `${major}.${minor}.0`;
  const seriesEnd = `${major}.${minor + 1}.0`;
  return compare(seriesStart, range.from, '>=') && compare(seriesEnd, range.until, '<=');
}

// Matches a device against one policy. Only `warn` rules produce a warning.
export function matchIOSRisk(device: IOSDevice, policy: IOSPolicy): IOSRisk | null {
  const isAffected = policy.rules.some(
    (rule) => rule.action === 'warn' && rule.affected.some((range) => isRangeHit(device, range)),
  );
  if (!isAffected) return null;

  return {
    version: device.version,
    platform: device.platform,
    ...(device.inferredFromSafari && { inferredFromSafari: true }),
    policyVersion: policy.version,
  };
}

export function iosRiskAcknowledgementKey(risk: IOSRisk) {
  return `walletkit:ios-security:${risk.policyVersion}:${risk.platform}:${risk.version}`;
}
