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
npm i @node-real/walletkit wagmi viem

```

## Usage

```tsx
import '@node-real/walletkit/styles.css';
import { WagmiConfig, createConfig } from 'wagmi';
import { chains } from './chains';
import {
  WalletKitButton,
  WalletKitProvider,
  getDefaultConfig,
  WalletKitOptions,
  SwitchNetworkModal,
} from '@node-real/walletkit';
import { metaMask, trustWallet, walletConnect } from '@node-real/walletkit/wallets';

const config = createConfig(
  getDefaultConfig({
    autoConnect: true,
    appName: 'WalletKit',

    // WalletConnect 2.0 requires a projectId which you can create quickly
    // and easily for free over at WalletConnect Cloud https://cloud.walletconnect.com/sign-in
    walletConnectProjectId: 'xxx',

    chains,
    connectors: [trustWallet(), metaMask(), walletConnect()],
  }),
);

const options: WalletKitOptions = {
  initialChainId: 56,
};

export default function App() {
  return (
    <WagmiConfig config={config}>
      <WalletKitProvider options={options} mode="light">
        <WalletKitButton />

        {/*
          👇 Here's the SwitchNetworkModal
          If the user switches to a network that is not supported by our dApp,
          this modal will be displayed to remind the user to switch to our supported networks.
        */}
        <SwitchNetworkModal />
      </WalletKitProvider>
    </WagmiConfig>
  );
}
```

### iOS security warning

WalletKit shows a warning before wallet selection in both the dialog and embedded
wallet selector when mobile Safari reports an iOS or iPadOS version that matches
its security rules. Other browsers are not checked.

When a supported mobile Safari starts a wallet connection, WalletKit requests the
current rules from `https://www.nodereal.io/static/walletkit/security/ios-v1.json`.
The embedded wallet selector checks once when it is first shown. No request is
made during server-side rendering, when the page loads, or for other browsers.
If your site sets a Content Security Policy, allow this origin in `connect-src`:

```
connect-src https://www.nodereal.io
```

The request sends no cookies, referrer, wallet address or query parameters. It
waits at most 1 second, including reading the response. A valid response is
kept in memory for 5 minutes. If the request fails, times out or returns rules
that fail validation, WalletKit uses the rules bundled with the SDK for that
attempt, so the warning still works offline. Wallets cannot be selected while
the check is in progress.

If Safari omits the patch number, the warning appears only when the whole
reported version series is affected. When mobile Safari 26 or 27 reports a
frozen 18.6 or 18.7 system version, WalletKit estimates the system version from
the Safari major and minor version, and warns only when that whole series is
affected. Not every past iOS or iPadOS release can be identified from the user
agent.

An acknowledgement applies to that reported version and rules version for the
rest of the browser tab's session. A newer rules version asks again.

The warning is enabled by default. To disable it, set `iosSecurityWarning: false`
in the `options` passed to `WalletKitProvider`. This turns off both the remote
rules request and the bundled warning.

## Contributing

Please follow our [WalletKit Contribution Guide](./CONTRIBUTING.md).

## License

See [LICENSE](./LICENSE) for more information.
