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
import {
  binanceWeb3Wallet,
  trustWallet,
  metaMask,
  walletConnect,
} from '@node-real/walletkit/wallets';

const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID?.trim();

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
