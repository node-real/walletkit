import {
  getBundledIOSPolicy,
  matchIOSRisk,
  parseIOSUserAgent,
  type IOSPolicy,
  type IOSRisk,
} from './iosPolicy';

export type { IOSPlatform, IOSRisk } from './iosPolicy';

// Parses the user agent and matches it against one policy (the bundled one by default).
export function detectIOSRisk(
  userAgent: string,
  policy: IOSPolicy = getBundledIOSPolicy(),
): IOSRisk | null {
  const device = parseIOSUserAgent(userAgent);
  return device ? matchIOSRisk(device, policy) : null;
}
