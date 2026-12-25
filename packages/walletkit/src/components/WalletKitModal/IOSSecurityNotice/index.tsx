import { useState } from 'react';
import { Box } from '@/base/components/Box';
import { Button } from '@/base/components/Button';
import { Link } from '@/base/components/Link';
import { ModalBody } from '@/base/components/Modal/ModalBody';
import { ModalFooter } from '@/base/components/Modal/ModalFooter';
import { ModalHeader } from '@/base/components/Modal/ModalHeader';
import { Text } from '@/base/components/Text';
import { ExternalLinkIcon } from '@/base/icons/ExternalLinkIcon';
import { ShieldAlertIcon } from '@/base/icons/ShieldAlertIcon';
import type { IOSRisk } from '../iosRisk';
import {
  clsActions,
  clsBody,
  clsCancel,
  clsCheckbox,
  clsCheckboxInput,
  clsChecking,
  clsContinue,
  clsHeader,
  clsIcon,
  clsLink,
  clsRiskCopy,
  clsRiskPanel,
  clsShield,
} from './styles.css';

interface IOSSecurityNoticeProps {
  risk: IOSRisk;
  onContinue: () => void;
  onCancel: () => void;
}

export function IOSSecurityNotice({ risk, onContinue, onCancel }: IOSSecurityNoticeProps) {
  // Each new attempt receives a fresh match, so closing without accepting clears the checkbox.
  const [checkedRisk, setCheckedRisk] = useState<IOSRisk | null>(null);
  const isChecked = checkedRisk === risk;

  return (
    <>
      <ModalHeader as="h2" className={clsHeader} lang="en">
        <ShieldAlertIcon className={clsShield} aria-hidden="true" />
        <Box as="span">Update {risk.platform}</Box>
      </ModalHeader>

      <ModalBody className={clsBody} lang="en">
        <Box className={clsRiskPanel}>
          <Text className={clsRiskCopy}>
            {risk.inferredFromSafari ? (
              <>
                <strong>Safari {risk.version}</strong> suggests your device may be missing a
                security update.
              </>
            ) : (
              <>
                Your device is running{' '}
                <strong>
                  {risk.platform} {risk.version}
                </strong>
                , which has known security vulnerabilities.
              </>
            )}{' '}
            Install the latest {risk.platform} update available for your device to help keep your
            device and wallet secure.
          </Text>
          <Link
            className={clsLink}
            href="https://support.apple.com/en-us/118575"
            rel="noopener noreferrer"
            aria-label={`How to update ${risk.platform} on Apple Support (opens in a new tab)`}
          >
            How to update {risk.platform}
            <ExternalLinkIcon className={clsIcon} aria-hidden="true" />
          </Link>
        </Box>

        <Box as="label" className={clsCheckbox}>
          <input
            className={clsCheckboxInput}
            type="checkbox"
            checked={isChecked}
            onChange={(event) => setCheckedRisk(event.currentTarget.checked ? risk : null)}
          />
          <Box as="span">I understand the risks of continuing without updating.</Box>
        </Box>

        <ModalFooter className={clsActions}>
          <Button type="button" className={clsCancel} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            className={clsContinue}
            disabled={!isChecked}
            onClick={() => isChecked && onContinue()}
          >
            Continue
          </Button>
        </ModalFooter>
      </ModalBody>
    </>
  );
}

// Shown briefly while the security policy loads, so wallets cannot be selected yet.
export function IOSSecurityChecking() {
  return (
    <Box className={clsChecking} role="status" aria-live="polite" lang="en">
      Checking device security…
    </Box>
  );
}
