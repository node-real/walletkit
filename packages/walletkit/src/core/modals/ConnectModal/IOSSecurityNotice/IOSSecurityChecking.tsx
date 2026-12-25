import { Box } from '@/core/base/components/Box';
import { ModalBody } from '@/core/base/components/Modal/ModalBody';
import { ModalHeader } from '@/core/base/components/Modal/ModalHeader';
import { ConnectSpinner } from '@/core/components/ConnectSpinner';
import { useWalletKit } from '@/core/providers/WalletKitProvider/context';
import { clsChecking } from './styles.css';

// Shown on the home route until the iOS security check settles, so the wallet
// list is never clickable before a warning can be displayed.
export function IOSSecurityChecking() {
  const { options } = useWalletKit();

  return (
    <>
      <ModalHeader>{options.title}</ModalHeader>
      <ModalBody className={clsChecking} lang="en" role="status" aria-live="polite">
        <ConnectSpinner isLoading />
        <Box as="span">Checking device security…</Box>
      </ModalBody>
    </>
  );
}
