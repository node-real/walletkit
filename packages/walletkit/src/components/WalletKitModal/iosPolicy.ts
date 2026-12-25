import { compare } from 'compare-versions';
import * as z from 'zod/v4-mini';
import bundledPolicyData from './iosPolicy.v3.json';

export type IOSPlatform = 'iOS' | 'iPadOS';
export type IOSPolicyAction = 'warn' | 'record-only';

export interface IOSPolicyRange {
  readonly platforms: readonly IOSPlatform[];
  readonly from: string;
  readonly until: string;
}

export interface IOSPolicyRule {
  readonly action: IOSPolicyAction;
  readonly affected: readonly IOSPolicyRange[];
}

// Only the fields that matching needs are kept after validation.
export interface IOSPolicy {
  readonly version: number;
  readonly rules: readonly IOSPolicyRule[];
}

export const IOS_POLICY_MAX_RULES = 128;
export const IOS_POLICY_MAX_RANGES = 32;

// Canonical M.m.p with no leading zeros, suffixes or wildcards. This matches the
// rules publisher, so each component has at most two digits.
const VERSION_PATTERN = /^(0|[1-9]\d?)\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/;

const unique = <T>(items: readonly T[]) => new Set(items).size === items.length;

const versionSchema = z.string().check(z.regex(VERSION_PATTERN));

const rangeSchema = z
  .strictObject({
    platforms: z.array(z.enum(['iOS', 'iPadOS'])).check(
      z.minLength(1),
      z.maxLength(2),
      z.refine((platforms) => unique(platforms), 'Duplicate platform'),
    ),
    from: versionSchema,
    until: versionSchema,
  })
  .check(
    z.refine(
      ({ from, until }) =>
        // Validate the format before comparing so a malformed bound is reported, not thrown.
        VERSION_PATTERN.test(from) && VERSION_PATTERN.test(until) && compare(from, until, '<'),
      'Expected from < until',
    ),
  );

const ruleSchema = z.strictObject({
  id: z.string().check(z.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)),
  revision: z.int().check(z.positive()),
  name: z.string().check(z.refine((name) => name.trim().length > 0, 'Expected a name')),
  category: z.string().check(z.regex(/^[a-z]+(-[a-z]+)*$/)),
  action: z.enum(['warn', 'record-only']),
  cves: z.array(z.string().check(z.regex(/^CVE-\d{4}-\d{4,}$/))),
  affected: z.array(rangeSchema).check(z.minLength(1), z.maxLength(IOS_POLICY_MAX_RANGES)),
  references: z.array(z.url({ protocol: /^https$/ })).check(z.minLength(1)),
});

const policySchema = z.strictObject({
  schemaVersion: z.literal(1),
  version: z.int().check(z.positive()),
  updatedAt: z.iso.date(),
  rules: z.array(ruleSchema).check(
    z.minLength(1),
    z.maxLength(IOS_POLICY_MAX_RULES),
    z.refine((rules) => unique(rules.map(({ id }: { id: string }) => id)), 'Duplicate rule id'),
  ),
});

function freeze<T extends object>(value: T): Readonly<T> {
  return Object.freeze(value);
}

/**
 * Validates untrusted policy data. Any error rejects the whole policy so that
 * valid parts are never mixed with a fallback.
 */
export function parseIOSPolicy(data: unknown): IOSPolicy | null {
  const result = policySchema.safeParse(data);
  if (!result.success) return null;

  return freeze({
    version: result.data.version,
    rules: freeze(
      result.data.rules.map((rule) =>
        freeze({
          action: rule.action,
          affected: freeze(
            rule.affected.map((range) =>
              freeze({
                platforms: freeze([...range.platforms]),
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

let bundledPolicy: IOSPolicy | undefined;

/** The policy snapshot shipped with the SDK. It passes the same validator as remote data. */
export function getBundledIOSPolicy(): IOSPolicy {
  if (!bundledPolicy) {
    const policy = parseIOSPolicy(bundledPolicyData);
    if (!policy) throw new Error('[WalletKit] The bundled iOS security policy is invalid.');
    bundledPolicy = policy;
  }
  return bundledPolicy;
}
