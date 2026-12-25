import React, { useContext } from 'react';
import { ViewRoutes } from '../../providers/RouteProvider';
import { Action } from '@/core/providers/WalletKitProvider/context';
import { BaseWallet } from '@/core/configs/types';
import type { IOSRisk } from './iosRisk';

export interface ConnectModalOpenParams {
  action?: Action;
  viewRoute?: ViewRoutes;
  initialChainId?: number; // TODO
  tronConfig?: {
    initialChainId?: string | number;
  };
  evmConfig?: {
    initialChainId?: number;
  };
  onConnected?: (params: { wallet: BaseWallet; address: string }) => void;
}

export interface ConnectModalContextProps {
  isOpen: boolean;
  iosRisk: IOSRisk | null;
  // True while the iOS security policy for the current attempt is being resolved.
  isCheckingIOSRisk: boolean;
  acknowledgeIOSRisk: () => void;
  onClose: () => void;
  onOpen: (params?: ConnectModalOpenParams) => void;
}

export const ConnectModalContext = React.createContext({} as ConnectModalContextProps);

export function useConnectModal() {
  return useContext(ConnectModalContext);
}
