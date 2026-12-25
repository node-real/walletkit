import { useWalletKit } from '@/core/providers/WalletKitProvider/context';
import { ViewRoutes } from '../../providers/RouteProvider';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConnectModalContext, ConnectModalOpenParams } from './context';
import { useDisclosure } from '@/core/base/hooks/useDisclosure';
import { useRouter } from '../../providers/RouteProvider/context';
import {
  iosRiskAcknowledgementKey,
  matchIOSRisk,
  parseIOSUserAgent,
  type IOSRisk,
} from './iosPolicy';
import { loadIOSPolicy } from './loadIOSPolicy';

// Internal state while the policy for the current attempt is being resolved.
const CHECKING = 'checking';

type IOSRiskState = IOSRisk | null | typeof CHECKING;

export interface ConnectModalProviderProps {
  children: React.ReactNode;
}

export function ConnectModalProvider(props: ConnectModalProviderProps) {
  const { children } = props;

  const { setAction, evmConfig, tronConfig, options } = useWalletKit();
  const { isOpen, onClose, onOpen } = useDisclosure();
  const router = useRouter();
  const [iosRiskState, setIOSRiskState] = useState<IOSRiskState>(null);
  const acknowledged = useRef(new Set<string>());
  // Each check gets a new id. Callbacks from an older id are ignored.
  const attemptId = useRef(0);

  useEffect(() => {
    return () => {
      attemptId.current += 1;
    };
  }, []);

  const value = useMemo(() => {
    const isWarningDisabled = options.iosSecurityWarning === false;
    const iosRisk = isWarningDisabled || iosRiskState === CHECKING ? null : iosRiskState;

    function isAcknowledged(risk: IOSRisk) {
      const key = iosRiskAcknowledgementKey(risk);
      try {
        if (window.sessionStorage.getItem(key) === '1') acknowledged.current.add(key);
      } catch {
        // A blocked storage API must not stop the wallet selection flow.
      }
      return acknowledged.current.has(key);
    }

    function startIOSRiskCheck() {
      const id = ++attemptId.current;
      const device =
        options.iosSecurityWarning !== false && typeof navigator !== 'undefined'
          ? parseIOSUserAgent(navigator.userAgent)
          : null;

      // Only supported mobile Safari requests the policy.
      if (!device) {
        setIOSRiskState(null);
        return;
      }

      setIOSRiskState(CHECKING);
      loadIOSPolicy().then(({ policy }) => {
        if (id !== attemptId.current) return;
        const risk = matchIOSRisk(device, policy);
        setIOSRiskState(risk && !isAcknowledged(risk) ? risk : null);
      });
    }

    function cancelIOSRiskCheck() {
      attemptId.current += 1;
      setIOSRiskState((state) => (state === CHECKING ? null : state));
    }

    return {
      isOpen,
      iosRisk,
      isCheckingIOSRisk: !isWarningDisabled && iosRiskState === CHECKING,
      acknowledgeIOSRisk() {
        if (!iosRisk) return;
        const key = iosRiskAcknowledgementKey(iosRisk);
        acknowledged.current.add(key);
        try {
          window.sessionStorage.setItem(key, '1');
        } catch {
          // The acknowledgement still applies for this provider instance.
        }
        setIOSRiskState(null);
      },
      onClose() {
        // Keep the current view while the modal fades out, but drop pending results.
        attemptId.current += 1;
        onClose();
        setTimeout(() => {
          router.reset();
        }, 300);
      },
      onOpen(params: ConnectModalOpenParams = {}) {
        const route = params.viewRoute ?? ViewRoutes.HOME;
        if (route === ViewRoutes.HOME) {
          startIOSRiskCheck();
        } else {
          cancelIOSRiskCheck();
        }

        router.push(route);
        setAction(params.action);

        // TODO
        if (evmConfig && params.initialChainId) {
          evmConfig.initialChainId = params.initialChainId;
        }
        if (evmConfig && params.evmConfig?.initialChainId) {
          evmConfig.initialChainId = params.evmConfig.initialChainId;
        }
        if (tronConfig && params.tronConfig?.initialChainId) {
          tronConfig.initialChainId = params.tronConfig.initialChainId;
        }

        if (params.onConnected) {
          options.onConnected = params.onConnected;
        }

        onOpen();
      },
    };
  }, [evmConfig, iosRiskState, isOpen, onClose, onOpen, options, router, setAction, tronConfig]);

  return <ConnectModalContext.Provider value={value}>{children}</ConnectModalContext.Provider>;
}
