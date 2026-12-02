import '@node-real/walletkit/styles.css';
import '@/styles/globals.css';
import type { AppProps } from 'next/app';
import { chains } from './chains';
import { WagmiConfig, createConfig } from 'wagmi';
import {
  SwitchNetworkModal,
  WalletKitButton,
  WalletKitOptions,
  WalletKitProvider,
  getDefaultConfig,
} from '@node-real/walletkit';
import {
  binanceWeb3Wallet,
  trustWallet,
  metaMask,
  walletConnect,
} from '@node-real/walletkit/wallets';

const walletConnectProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim();

const config = createConfig(
  getDefaultConfig({
    autoConnect: true,
    appName: 'WalletKit',
    walletConnectProjectId,

    chains,
    connectors: [
      binanceWeb3Wallet(),
      trustWallet(),
      metaMask(),
      ...(walletConnectProjectId ? [walletConnect()] : []),
    ],
  }),
);

const options: WalletKitOptions = {
  initialChainId: 1,
};

export default function App({ Component, pageProps }: AppProps) {
  return (
    <WagmiConfig config={config}>
      <WalletKitProvider options={options} mode="light">
        <WalletKitButton />
        <Component {...pageProps} />
        <SwitchNetworkModal />
      </WalletKitProvider>
    </WagmiConfig>
  );
}
