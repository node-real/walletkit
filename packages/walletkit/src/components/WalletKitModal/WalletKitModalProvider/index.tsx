import { useDisclosure } from '@/base/hooks/useDisclosure';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WalletKitModalContext, WalletKitModalOpenOptions } from './context';
import { useWalletKitContext } from '@/components/WalletKitProvider/context';
import { useRouter } from '@/components/RouteProvider/context';
import { routes } from '@/components/RouteProvider';
import { useAccount } from 'wagmi';
import {
  getIOSRiskAcknowledgementKey as acknowledgementKey,
  matchIOSRisk,
  parseIOSDevice,
  type IOSRisk,
} from '../iosRisk';
import { loadIOSPolicy } from '../loadIOSPolicy';

export interface WalletKitModalProviderProps {
  children: React.ReactNode;
}

export function WalletKitModalProvider(props: WalletKitModalProviderProps) {
  const { children } = props;

  const { options, setAction } = useWalletKitContext();
  const { isConnected } = useAccount();
  const { isOpen, onClose, onOpen } = useDisclosure();
  const router = useRouter();
  // undefined while checking, null when connection can continue, otherwise the warning to show.
  const [iosRisk, setIOSRisk] = useState<IOSRisk | null>();
  const acknowledged = useRef<string>();
  const attempt = useRef(0);
  const isChecking = useRef(false);
  // The last settled result, restored when a pending check is abandoned.
  const settledRisk = useRef<IOSRisk | null>();
  const isMounted = useRef(false);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const settleIOSRisk = useCallback((risk: IOSRisk | null | undefined) => {
    isChecking.current = false;
    settledRisk.current = risk;
    setIOSRisk(risk);
  }, []);

  const checkIOSRisk = useCallback(() => {
    const currentAttempt = ++attempt.current;
    const device =
      options.iosSecurityWarning !== false && typeof window !== 'undefined'
        ? parseIOSDevice(window.navigator.userAgent)
        : null;

    // Other browsers continue synchronously and never request the policy.
    if (!device) {
      settleIOSRisk(null);
      return;
    }

    isChecking.current = true;
    setIOSRisk(undefined);
    loadIOSPolicy().then((policy) => {
      // Ignore results for a closed, superseded or unmounted attempt. Disabling the
      // warning hides any result synchronously through the context value below.
      if (currentAttempt !== attempt.current || !isMounted.current) return;

      let risk = matchIOSRisk(device, policy);
      if (risk) {
        const key = acknowledgementKey(risk);
        try {
          if (window.sessionStorage.getItem(key) === '1') acknowledged.current = key;
        } catch {
          // Keep using the acknowledgement held by this provider if storage is blocked.
        }
        if (acknowledged.current === key) risk = null;
      }
      settleIOSRisk(risk);
    });
  }, [options.iosSecurityWarning, settleIOSRisk]);

  const value = useMemo(() => {
    return {
      isOpen,
      iosRisk: options.iosSecurityWarning === false ? null : iosRisk,
      checkIOSRisk,
      acknowledgeIOSRisk() {
        if (!iosRisk) return;
        const key = acknowledgementKey(iosRisk);
        acknowledged.current = key;
        try {
          window.sessionStorage.setItem(key, '1');
        } catch {
          // The acknowledgement still applies for this provider instance.
        }
        settleIOSRisk(null);
      },
      onClose() {
        // A pending check must not update the dialog after it closes.
        if (isOpen && isChecking.current) {
          attempt.current++;
          settleIOSRisk(settledRisk.current);
        }
        onClose();
        setTimeout(() => {
          router.reset();
        }, 300);
      },
      onOpen(params: WalletKitModalOpenOptions = {}) {
        const route = params.route ?? routes.CONNECTORS;
        if (route === routes.CONNECTORS) checkIOSRisk();
        router.push(route);
        setAction(params.action);
        onOpen();
      },
    };
  }, [
    checkIOSRisk,
    iosRisk,
    isOpen,
    onClose,
    onOpen,
    options.iosSecurityWarning,
    router,
    setAction,
    settleIOSRisk,
  ]);

  useEffect(() => {
    if (
      [routes.CONNECTING, routes.CONNECT_WITH_QRCODE].includes(router.route) &&
      isConnected &&
      options.closeModalAfterConnected
    ) {
      value?.onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, router.route, options.closeModalAfterConnected]);

  return <WalletKitModalContext.Provider value={value}>{children}</WalletKitModalContext.Provider>;
}
