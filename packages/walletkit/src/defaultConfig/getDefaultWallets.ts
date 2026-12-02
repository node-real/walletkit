import { WalletProps, safe, trustWallet, metaMask, walletConnect } from '@/wallets';

export const getDefaultWallets = (includeWalletConnect: boolean) => {
  const shouldUseSafeConnector = !(typeof window === 'undefined') && window?.parent !== window;

  const wallets: WalletProps[] = [];

  // If we're in an iframe, include the SafeConnector
  if (shouldUseSafeConnector) {
    wallets.push(safe());
  }

  wallets.push(trustWallet(), metaMask());
  if (includeWalletConnect) {
    wallets.push(walletConnect());
  }

  return wallets;
};
