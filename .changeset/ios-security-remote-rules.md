---
'@node-real/walletkit': patch
---

Load the iOS security warning rules from the NodeReal CDN when mobile Safari
starts a wallet connection, with the rules bundled in the SDK as the fallback.
Warn on iOS and iPadOS versions before Apple's December 2026 fixes, and account
for mobile Safari 26 and 27 hiding the system version.
