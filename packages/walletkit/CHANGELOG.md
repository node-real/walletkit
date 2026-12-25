# @node-real/walletkit

## 2.9.1

### Patch Changes

- ad27285: Load iOS security warning rules from the NodeReal CDN on supported mobile Safari, with a
  1 second budget, a 5 minute in-memory cache and the bundled v3 rules as a fallback. Update the
  bundled rules to v3, which extends warnings to versions before Apple's December 2026 fixes on iOS
  and iPadOS 18 and 27, and on iPadOS 17 and 26, and accounts for mobile Safari hiding the system
  version.

## 2.9.0

### Minor Changes

- b6cbb8d: Use behavior configuration to control different connection behaviors on different
  platform
- e216b50: feat(binanceWallet): add Solana and Tron chain support
- 04a391d: Show an iOS security warning before wallet selection when the browser reports an affected
  version. The warning is enabled by default and can be disabled with `options.iosSecurityWarning`.
- 47dd579: Refactor & add ConnectButton & ProfileModal
- d9b42e2: Update binance web3 wallet connect type
- 31a42b1: feat(binanceWallet): add browser extension support and improve desktop connection UX
- 86426c0: Support tg

### Patch Changes

- cc36a2d: Update website
- cf27048: Support solana on mobile
- d394ba4: Update trust deeplink on ios
- f06cd1f: Fix binance web3 wallet successfully detected trustwallet on mobile
- 1035289: Support connecting to a specified wallet based on its wallet id
- 46b4809: Remove debug code
- e59d946: Fix styles
- f8b2ee0: add copy link button to QR code view
- 1a56e68: Only use binance sdk on pc
- 11da348: Fix trust issue
- 9ee1fa9: Export a method to check whether a provider exists
- 12c7eef: Add new wallet
- 601d110: Update tron dependencies
- 615241f: Fix an issue where solana is disconnected when trust evm wallet is disconnected
- 55abc5d: Add deeplink for tw solana on mobile
- b5db8f6: Remove metaMask support on tg
- 9a7e0b8: Remove unused packages
- 81a347a: Fix the trust wallet will automatically connect when the page loaded
- b0f1292: Trigger uri connection by user
- 25add5c: Fix the trust wallet will automatically connect when the page loaded
- 70cf43d: Update demo
- a0d1970: Use window.trustwallet as TW provider to avoid conflicts
- f20032d: Add deelink for phantom

## 2.9.0-alpha.4

### Minor Changes

- 04a391d: Show an iOS security warning before wallet selection when the browser reports an affected
  version. The warning is enabled by default and can be disabled with `options.iosSecurityWarning`.

## 2.9.0-alpha.3

### Patch Changes

- f8b2ee0: add copy link button to QR code view

## 2.9.0-alpha.2

### Minor Changes

- e216b50: feat(binanceWallet): add Solana and Tron chain support

## 2.9.0-alpha.1

### Minor Changes

- d9b42e2: Update binance web3 wallet connect type

## 2.9.0-alpha.0

### Minor Changes

- 31a42b1: feat(binanceWallet): add browser extension support and improve desktop connection UX

## 2.8.0

### Minor Changes

- 5758de4: Use behavior configuration to control different connection behaviors on different
  platform
- 5758de4: Refactor & add ConnectButton & ProfileModal
- 5758de4: Support tg

### Patch Changes

- 5758de4: Update website
- 5758de4: Support solana on mobile
- 5758de4: Update trust deeplink on ios
- 5758de4: Fix binance web3 wallet successfully detected trustwallet on mobile
- 5758de4: Support connecting to a specified wallet based on its wallet id
- 5758de4: Remove debug code
- 5758de4: Fix styles
- 5758de4: Only use binance sdk on pc
- 5758de4: Fix trust issue
- 5758de4: Export a method to check whether a provider exists
- 5758de4: Add new wallet
- 5758de4: Update tron dependencies
- 5758de4: Fix an issue where solana is disconnected when trust evm wallet is disconnected
- 5758de4: Add deeplink for tw solana on mobile
- 5758de4: Remove metaMask support on tg
- 5758de4: Remove unused packages
- 5758de4: Fix the trust wallet will automatically connect when the page loaded
- 5758de4: Trigger uri connection by user
- 5758de4: Fix the trust wallet will automatically connect when the page loaded
- 5758de4: Update demo
- 5758de4: Use window.trustwallet as TW provider to avoid conflicts
- 5758de4: Add deelink for phantom

## 2.8.0-alpha.10

### Minor Changes

- 47dd579: Refactor & add ConnectButton & ProfileModal

### Patch Changes

- cc36a2d: Update website

## 2.8.0-alpha.9

### Patch Changes

- b0f1292: Trigger uri connection by user

## 2.8.0-alpha.8

### Patch Changes

- d394ba4: Update trust deeplink on ios

## 2.8.0-alpha.7

### Patch Changes

- e59d946: Fix styles

## 2.8.0-alpha.6

### Patch Changes

- 1035289: Support connecting to a specified wallet based on its wallet id

## 2.8.0-alpha.5

### Patch Changes

- b5db8f6: Remove metaMask support on tg

## 2.8.0-alpha.4

### Patch Changes

- 9ee1fa9: Export a method to check whether a provider exists

## 2.8.0-alpha.3

### Patch Changes

- 70cf43d: Update demo

## 2.8.0-alpha.2

### Patch Changes

- 9a7e0b8: Remove unused packages

## 2.8.0-alpha.1

### Patch Changes

- 46b4809: Remove debug code

## 2.8.0-alpha.0

### Minor Changes

- b6cbb8d: Use behavior configuration to control different connection behaviors on different
  platform

### Patch Changes

- 1a56e68: Only use binance sdk on pc

## 2.7.4

### Patch Changes

- 05eb4de: Update modal zIndex & binance wallet id

## 2.7.3

### Patch Changes

- 880c9b2: Binance web3 wallet rename to binance wallet

## 2.7.2

### Patch Changes

- 8b72b41: Remove close button in EmbeddedModal & Add address to onConnected callback

## 2.7.1

### Patch Changes

- 5916cd1: Reset the route once go to the home view

## 2.7.0

### Minor Changes

- 1baff44: Add SwitchNetworkModal & integrate the whole connection process to EmbeddedModal

### Patch Changes

- 1baff44: Support solana on mobile
- 1baff44: Fix binance web3 wallet successfully detected trustwallet on mobile
- 1baff44: Fix trust issue
- 1baff44: Update tron dependencies
- 1baff44: Fix an issue where solana is disconnected when trust evm wallet is disconnected
- 1baff44: Add deeplink for tw solana on mobile
- 1baff44: Fix the trust wallet will automatically connect when the page loaded
- 1baff44: Fix the trust wallet will automatically connect when the page loaded
- 1baff44: Use window.trustwallet as TW provider to avoid conflicts
- 1baff44: Add deelink for phantom

## 2.4.1-alpha.8

### Patch Changes

- 11da348: Fix trust issue

## 2.4.1-alpha.7

### Patch Changes

- a0d1970: Use window.trustwallet as TW provider to avoid conflicts

## 2.4.1-alpha.6

### Patch Changes

- 81a347a: Fix the trust wallet will automatically connect when the page loaded

## 2.4.1-alpha.5

### Patch Changes

- 25add5c: Fix the trust wallet will automatically connect when the page loaded

## 2.4.1-alpha.4

### Patch Changes

- 615241f: Fix an issue where solana is disconnected when trust evm wallet is disconnected

## 2.4.1-alpha.3

### Patch Changes

- 601d110: Update tron dependencies

## 2.4.1-alpha.2

### Patch Changes

- f20032d: Add deelink for phantom

## 2.4.1-alpha.1

### Patch Changes

- 55abc5d: Add deeplink for tw solana on mobile

## 2.4.1-alpha.0

### Patch Changes

- cf27048: Support solana on mobile

## 2.4.0

### Minor Changes

- 953e77c: Support tron wallets

### Patch Changes

- 953e77c: Support switch network for tron
- 953e77c: Support telegram mini app
- 953e77c: Support async connect a wallet
- 953e77c: No need to invoke switchChain on mobile
- 953e77c: Connect is no longer invoked if wallet is connected
- 953e77c: Adjust the priority of the user style & update wallet icon size
- 953e77c: Fix scrollbar color issue
- 953e77c: Support tronLink on mobile
- 953e77c: Scroll the wallet list if overflow
- 953e77c: Add callback once wallet is connected

## 2.4.0-alpha.10

### Patch Changes

- 5ed12f9: No need to invoke switchChain on mobile

## 2.4.0-alpha.9

### Patch Changes

- d5b7be9: Support switch network for tron

## 2.4.0-alpha.8

### Patch Changes

- 3c2e720: Add callback once wallet is connected

## 2.4.0-alpha.7

### Patch Changes

- 8c8c1f2: Fix scrollbar color issue

## 2.4.0-alpha.6

### Patch Changes

- 26fcd89: Scroll the wallet list if overflow

## 2.4.0-alpha.5

### Patch Changes

- 738e3a3: Adjust the priority of the user style & update wallet icon size

## 2.4.0-alpha.4

### Patch Changes

- 261c919: Support tronLink on mobile

## 2.4.0-alpha.3

### Minor Changes

- c4d8086: Support tron wallets

## 2.3.6-alpha.2

### Patch Changes

- 4f1788b: Connect is no longer invoked if wallet is connected

## 2.3.6-alpha.1

### Patch Changes

- 69e6f4e: Support async connect a wallet

## 2.3.6-alpha.0

### Patch Changes

- 3c711ae: Support telegram mini app
