import { compare } from 'compare-versions';
import type { IOSPlatform, IOSPolicy } from './iosPolicy';

export interface IOSDevice {
  platform: IOSPlatform;
  // M.m when the patch is unknown, otherwise M.m.p.
  version: string;
  inferredFromSafari?: boolean;
}

export interface IOSRisk extends IOSDevice {
  // The version of the policy that produced this warning.
  policyVersion: number;
}

const SAFARI_USER_AGENT =
  /^Mozilla\/5\.0 \((iPhone; CPU iPhone OS|iPad; CPU OS) (\d{1,2})_(\d{1,2})(?:_(\d{1,2}))? like Mac OS X\) AppleWebKit\/[\d.]+ \(KHTML, like Gecko\) Version\/(\d{1,2})\.(\d{1,2})(?:\.\d+)* Mobile\/\w+ Safari\/[\d.]+$/;

/**
 * Reads the system version from a supported mobile Safari user agent. Returns
 * null for other browsers, which never trigger a policy request.
 */
export function parseIOSDevice(userAgent: string): IOSDevice | null {
  const device = userAgent.match(SAFARI_USER_AGENT);
  if (!device) return null;

  const [, platformToken, majorText, minorText, patchText, safariMajor, safariMinor] = device;
  const platform: IOSPlatform = platformToken.startsWith('iPad') ? 'iPadOS' : 'iOS';

  // Safari 26+ freezes the OS token at 18.6 or 18.7. Infer only the major and
  // minor version. A browser patch cannot establish the OS patch.
  // https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#update-to-ua-string
  const inferredFromSafari =
    (safariMajor === '26' || safariMajor === '27') &&
    majorText === '18' &&
    (minorText === '6' || minorText === '7');
  // Any other disagreement between the OS and Safari versions is not trusted.
  if (!inferredFromSafari && safariMajor !== majorText) return null;

  const major = Number(safariMajor);
  const minor = Number(inferredFromSafari ? safariMinor : minorText);
  const series = `${major}.${minor}`;
  const hasPatch = !inferredFromSafari && patchText !== undefined;

  return {
    platform,
    version: hasPatch ? `${series}.${Number(patchText)}` : series,
    ...(inferredFromSafari && { inferredFromSafari }),
  };
}

/**
 * Matches a device against one policy. Exact versions use [from, until). A
 * version without a patch is the series [M.m.0, M.(m+1).0), which must fall
 * entirely inside a single warning range.
 */
export function matchIOSRisk(device: IOSDevice, policy: IOSPolicy): IOSRisk | null {
  const parts = device.version.split('.').map(Number);
  const isSeries = parts.length === 2;
  const start = isSeries ? `${parts[0]}.${parts[1]}.0` : device.version;
  const end = `${parts[0]}.${parts[1] + 1}.0`;

  const isAffected = policy.rules.some(
    (rule) =>
      rule.action === 'warn' &&
      rule.affected.some(
        ({ platforms, from, until }) =>
          platforms.includes(device.platform) &&
          compare(start, from, '>=') &&
          (isSeries ? compare(end, until, '<=') : compare(start, until, '<')),
      ),
  );
  if (!isAffected) return null;

  return { ...device, policyVersion: policy.version };
}

export function detectIOSRisk(userAgent: string, policy: IOSPolicy): IOSRisk | null {
  const device = parseIOSDevice(userAgent);
  return device && matchIOSRisk(device, policy);
}

/** Identifies one acknowledgement for the policy, platform and reported version shown. */
export function getIOSRiskAcknowledgementKey(risk: IOSRisk) {
  return `walletkit:ios-security:${risk.policyVersion}:${risk.platform}:${risk.version}`;
}
