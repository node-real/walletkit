# WalletKit Contribution Guide

Thanks for your interest in contributing to WalletKit! Please take a moment to review this document
before submitting a pull request.

## Prerequisites

This project relies on [nodejs](https://nodejs.org/en), and uses [`pnpm`](https://pnpm.io) as a
package manager, make sure you have them installed:

- [node.js](https://nodejs.org/en/) v16 or higher
- [pnpm](https://pnpm.io) v8 or higher

Then simply clone the repository and enter the directory:

```sh
git clone https://github.com/node-real/walletkit.git
git cd walletkit
```

## Development environment

Install the dependencies and start the local development environment：

```sh
pnpm install
pnpm dev
```

In default, this will run a [test example](./packages/walletkit/__dev__) under walletkit package, you can use this example for development and debugging. Any changes in `packages/walletkit` will trigger a refresh.

Set the WalletConnect project ID in the app's `.env.local` file. You can create a project in the [WalletConnect Dashboard](https://dashboard.walletconnect.com/).

| App               | Local file                             | Variable                               |
| ----------------- | -------------------------------------- | -------------------------------------- |
| Next.js example   | `examples/nextjs/.env.local`           | `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` |
| Vite example      | `examples/vite/.env.local`             | `VITE_WALLETCONNECT_PROJECT_ID`        |
| WalletKit dev app | `packages/walletkit/__dev__/.env.local` | `VITE_WALLETCONNECT_PROJECT_ID`        |
| Docs playground   | `website/.env.local`                   | `VITE_WALLETCONNECT_PROJECT_ID`        |

The docs deployment reads its ID from the GitHub Actions repository variable `WALLETCONNECT_PROJECT_ID`. The ID is visible to browsers, so configure the allowed origins in the WalletConnect Dashboard.

## Coding standards

We use `eslint` and our code formatting rules are defined in [.eslintrc.cjs](./.eslintrc.cjs), you
can check your code by running:

```sh
pnpm lint
```

Besides, before committing, git hook will automatically run eslint to check and fix errors.

## Tests

Any changes need a test, please make sure all your changes are tested before committing.

## Reporting a bug

Just submit an issue though [github issue page](https://github.com/node-real/walletkit/issues).

## Adding a new wallet

Before adding a new wallet, you need to collect some information:

| item               | description                                                                                         | e.g.                                | required |
| ------------------ | --------------------------------------------------------------------------------------------------- | ----------------------------------- | -------- |
| wallet name        | -                                                                                                   | Trust Wallet                        | ✔️      |
| short name         | If display space is insufficient, the short name will be displayed.                                 | Trust                               | optional |
| wallet logo        | Logo in svg format. It should be noted that WalletKit supports both dark and light modes, for better presentation, you can provide logos in the two modes respectively. | -                                   | ✔️      |
| download url       | -                                                                                                   | https://trustwallet.com/download    | ✔️      |
| deeplink           | After clicking deeplink in the system browser, we can directly open dApp in the app's dApp browser. | trust://open_url?coin_id=60&url=xxx | ✔️      |
| WalletConnect uri | If your app supports WalletConnect, please provides the WalletConnect uri.                           | trust://wc?uri=xxx                  | optional |

Then you can add it to project by following steps:

1. Create a new folder named with wallet name to the `src/wallets` directory, e.g. trustWallet
2. Create an icon file `icon.tsx`:

```tsx
export const TrustWalletLightIcon = (props: SVGIconProps) => {
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" {...props}>
      ...
    </svg>
  )
```

3. Create wallet configuration file `index.tsx`:

```tsx
import { Chain } from 'wagmi';

import {
  TrustWalletDarkIcon,
  TrustWalletLightIcon,
  TrustWalletTransparentDarkIcon,
  TrustWalletTransparentLightIcon,
} from './icon';
import { PartialWalletProps, WalletProps } from '../types';
import { TrustWalletConnector, TrustWalletConnectorOptions } from '../trustWallet/connector';
import { hasInjectedProvider } from '../utils';

export const TRUST_WALLET_ID = 'trust';

export interface TrustWalletProps extends PartialWalletProps {
  connectorOptions?: TrustWalletConnectorOptions;
}

export function trustWallet(props: TrustWalletProps = {}): WalletProps {
  const { connectorOptions, ...restProps } = props;

  return {
    id: TRUST_WALLET_ID,
    name: 'Trust Wallet',
    logos: {
      default: {
        light: <TrustWalletLightIcon />,
        dark: <TrustWalletDarkIcon />,
      },
      mobile: {
        light: <TrustWalletMobileLightIcon />,
        dark: <TrustWalletMobileDarkIcon />,
      },
    },
    downloadUrls: {
      default: 'https://trustwallet.com/',
    },
    spinnerColor: '#1098FC',
    isInstalled: isTrustWallet,
    createConnector: (chains: Chain[]) => {
      return new TrustWalletConnector({
        chains,
        options: {
          shimDisconnect: true,
          ...connectorOptions,
        },
      });
    },
    getDeepLink: () => {
      const dappPath = `https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(
        window.location.href,
      )}`;
      return dappPath;
    },
    getUri(uri) {
      return `trust://wc?uri=${encodeURIComponent(uri)}`;
    },
    ...restProps,
  };
}

export function isTrustWallet() {
  if (typeof window === 'undefined') return false;

  return !!(
    hasInjectedProvider('isTrust') ||
    window?.trustwallet?.isTrust ||
    window?.trustWallet?.isTrust
  );
}
```

and the configuration type definition as follow, have a look:

```tsx
export interface WalletProps {
  id: string;
  name: string;
  logos: {
    default: ReactElement | { [x in ColorMode]: ReactElement };
    transparent?: ReactElement | { [x in ColorMode]: ReactElement };
  };
  downloadUrls: {
    default: string | undefined;
  };
  spinnerColor?: string;
  showQRCode?: boolean;
  isInstalled: () => boolean | undefined;
  createConnector: (chains: Chain[]) => Connector;
  getDeepLink: () => string | undefined;
  getQRCodeUri?: (uri: string) => string;
}
```

4. Export the new wallet in `src/wallets/index.ts`

```tsx
export * from './trustWallet';
```

5. Open `packages/walletkit/test/App.tsx` to test the new wallet

```tsx
import {
  trustWallet, // import new wallet
  metaMask,
  walletConnect,
} from '@/wallets';
import { useState } from 'react';

const config = createConfig(
  getDefaultConfig({
    autoConnect: false,
    appName: 'WalletKit',

    // WalletConnect 2.0 requires a projectId which you can create quickly
    // and easily for free over at WalletConnect Cloud https://cloud.walletconnect.com/sign-in
    walletConnectProjectId: 'xxx',

    chains,
    connectors: [
      trustWallet(), // Add to wallet list
      metaMask(),
      walletConnect(),
    ],
  }),
);
```

6. Once the tests pass, the code can be merged into the `alpha` branch

## Notice!!! Test cases for adding a new wallet

Before merging the PR to main branch, we hope you complete the following tests, and fill the test results into the PR template, otherwise the PR may not be approved.

In general, wallet is available at several different platforms, such as PC browser extension, Android, iOS and WalletConnect. If your wallet supports the corresponding platform, please make sure your wallet is worked.


|test case|steps|Does the wallet support connecting by this way?|Does the wallet support switching networks?|Does the wallet support testnet?|
|-|-|-|-|-|
|PC, browser extension|<ol><li>Open dApp in PC browser</li><li>Select your wallet, check the functions</li><ol>|✔️|✔️|✔️|
|Android, in system browser|<ol><li>Open dApp in Android system browser, select your wallet</li><li>The wallet app will be evoked, and the dApp will be open in the wallet dApp browser</li><li>Select your wallet, check the functions</li></ol>|✔️|❌|✔️|
|Android, in wallet dApp browser|<ol><li>Open dApp in the wallet dApp browser</li><li>Select your wallet, check the functions</li><ol>|✔️|✔️|✔️|
|iOS, in system browser|<ol><li>Open dApp in iOS system browser, select your wallet</li><li>The wallet app will be evoked, and the dApp will be open in the wallet dApp browser</li><li>Select your wallet, check the functions</li></ol>|✔️|✔️|❌|
|iOS, in wallet dApp browser|<ol><li>Open dApp in the wallet dApp browser </li><li>Select your wallet, check the functions</li></ol>|✔️|✔️|❌|
|WalletConnect, PC|<ol><li>Scan the QR code of WalletConnect using your wallet app</li><li>You will see a popup on the wallet app that asks you to connect WalletConnect</li><li>Check the functions</li></ol>|✔️|✔️|✔️|
|WalletConnect, Android, in system browser|<ol><li>Open dApp in Android system browser, select WalletConnect, choose your wallet in WalletConnect wallet list</li><li>The wallet app will be evoked, a popup for applying to connect WalletConnect will be displayed. </li><li>Check the functions</li></ol>|✔️|✔️|✔️|
|WalletConnect, Android, in wallet dApp browser|<ol><li>Open dApp in the wallet dApp browser</li><li>Select WalletConnect, choose your wallet in WalletConnect wallet list</li><li>A popup for applying to connect WalletConnect will be displayed</li><li>Check the functions</li><ol>|✔️|✔️|✔️|
|WalletConnect, iOS, in system browser|<ol><li>Open dApp in iOS system browser, select WalletConnect, choose your wallet in WalletConnect wallet list</li><li>The wallet app will be evoked, a popup for applying to connect WalletConnect will be displayed. </li><li>Check the functions</li></ol>|✔️|✔️|✔️|
|WalletConnect, iOS, in wallet dApp browser|<ol><li>Open dApp in the wallet dApp browser</li><li>Select WalletConnect, choose your wallet in WalletConnect wallet list</li><li>A popup for applying to connect WalletConnect will be displayed</li><li>Check the functions</li><ol>|✔️|✔️|✔️|


## Release notes

A complete development workflow like following:

1. Create a new branch out of `main` branch
2. Make some changes, fix bugs or add new features
3. Run `pnpm changeset` to create a new changeset
4. Commit the code, code review is required, after code review, we can merge the code to `alpha`
   branch
5. Then [github action](https://github.com/node-real/walletkit/actions) will automatically execute
   and create a new [release PR](https://github.com/node-real/walletkit/pulls), merge this PR, a new
   `alpha version` will be released
6. After testing on the `alpha version`, we can merge the `alpha` branch into the `main` branch, and the [github action](https://github.com/node-real/walletkit/actions) will automatically execute
   and create a new [release PR](https://github.com/node-real/walletkit/pulls), merge this PR, a new
   `stable version` will be released