---
'@node-real/walletkit': patch
---

Load iOS security warning rules from the NodeReal CDN on supported mobile
Safari, with a 1 second budget, a 5 minute in-memory cache and the bundled v3
rules as a fallback. Update the bundled rules to v3, which extends warnings to
versions before Apple's December 2026 fixes on iOS and iPadOS 18 and 27, and on
iPadOS 17 and 26, and accounts for mobile Safari hiding the system version.
