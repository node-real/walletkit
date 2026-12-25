# WalletKit

WalletKit is a React component library for easily connecting a wallet to your dApp.

## Features

- 💡 Typescript — Get types straight out of the box.
- 🌱 Ecosystem Standards — Built on top of [wagmi](https://wagmi.sh) and [viem](https://viem.sh)
- 🎨 Customization — Easily customizing wallets and themes

## Documentation

For full documentation, visit [here](https://node-real.github.io/walletkit).

## Examples

The following examples are provided in the [examples](./examples/) folder of this repo.

- [nextjs](./examples/nextjs/)
- [vite](./examples/vite/)

## Installation

```bash
npm i @node-real/walletkit@^2 wagmi@^2 viem@^2 @tanstack/react-query@^5
```

## Usage

```tsx
import '@node-real/walletkit/styles.css';

import { binanceWallet, trustWallet, metaMask, walletConnect } from '@node-real/walletkit/wallets';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ConnectModal,
  WalletKitConfig,
  WalletKitProvider,
  ConnectButton,
  SwitchNetworkModal,
  ProfileModal,
} from '@node-real/walletkit';
import { WagmiProvider } from 'wagmi';
import { AppProps } from 'next/app';
import { bsc, mainnet } from 'wagmi/chains';

const queryClient = new QueryClient();

const config: WalletKitConfig = {
  options: {
    closeModalOnEsc: false,
  },
  evmConfig: defaultEvmConfig({
    autoConnect: true,
    initialChainId: 1,

    // WalletConnect 2.0 requires a projectId which you can create quickly
    // and easily for free over at WalletConnect Cloud https://cloud.walletconnect.com/sign-in
    walletConnectProjectId: 'xxx',

    wallets: [binanceWallet(), metaMask(), trustWallet(), walletConnect()],
    chains: [mainnet, bsc],
  }),
};


export default function App({ Component, pageProps }: AppProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <WalletKitProvider config={config} debugMode={true} mode="auto">
        <Component {...pageProps} />

        <ConnectButton />
        <ConnectModal />

        {/* 
          Profile modal shows some basic information about the current account,
          if you don't need this modal, you can remove it.
        */}
        <ProfileModal />

        {/* 👇 Here's the SwitchNetworkModal
          If the user switches to a network that is not supported by our dApp,
          this modal will be displayed to remind the user to switch to our supported networks.
        */}
        <SwitchNetworkModal />
      </WalletKitProvider>
    </QueryClientProvider>
  );
}
```

### iOS security warning

WalletKit shows a warning before wallet selection when the iOS or iPadOS version
reported by Safari matches its risk rules. If Safari omits the patch number, the
warning appears only when the whole reported version series is affected.

When mobile Safari 26 or 27 reports a frozen 18.6 or 18.7 system version,
WalletKit uses the Safari major and minor version as an estimate and says the
device may be missing an update. For example, Safari 27.3 alone cannot
distinguish an unpatched device from one running 27.3.1, so it does not trigger
a warning. Not every historical or future user agent can be identified.

#### Risk rules

The rules are published by NodeReal and fetched from
`https://www.nodereal.io/static/walletkit/security/ios-v1.json`:

- The request is made only when a supported mobile Safari opens the wallet
  selection screen (including the first display of `EmbeddedConnectModal`). It
  is not made on page load, during server-side rendering, in other browsers, or
  when the warning is disabled.
- It is a plain `GET` with no cookies, referrer, query parameters, wallet
  addresses or other identifiers. Rules only decide whether to warn; they
  cannot change wallets, chains, links or copy.
- The modal shows a short checking state for at most 1 second. A valid policy
  is cached in memory for 5 minutes from validation and shared by all
  connections on the page.
- If the request fails, times out, exceeds 64 KiB or does not pass schema
  validation, WalletKit uses the rules bundled with the SDK for that
  connection and tries the network again next time. A failed request never
  skips the warning.

If your site sets a Content Security Policy, allow the rules host in
`connect-src`:

```
Content-Security-Policy: connect-src 'self' https://www.nodereal.io;
```

An acknowledgement applies to the detected version and the policy version that
produced the warning for the rest of the browser tab's session. A new policy
version asks again.

The warning is enabled by default. To disable it, set `options.iosSecurityWarning` to `false`
in the configuration passed to `WalletKitProvider`. This also disables the
bundled rules and the network request.

## Contributing

Please follow our [WalletKit Contribution Guide](./CONTRIBUTING.md).


## License

See [LICENSE](./LICENSE) for more information.
