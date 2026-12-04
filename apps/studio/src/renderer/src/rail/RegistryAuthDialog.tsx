import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import type { RegistryAuthDetails, RegistryAuthStatus, RegistryAuthStep, RegistryStepResult } from '@studio/events';
import { t, type StringKey } from '@studio/i18n';
import { studio } from '../bridge.js';
import { Dialog } from '../overlay/Dialog.js';
import { ignoreRefusal } from '../refusal.js';

const REGISTRY_KEY: Record<RegistryAuthStatus, StringKey> = {
  'signed-in': 'rail.registry.dialog.signedIn',
  'signed-out': 'rail.registry.dialog.signedOut',
  unknown: 'rail.registry.dialog.unknown',
};

const STEPS: readonly { step: RegistryAuthStep; label: StringKey }[] = [
  { step: 'gcloud-login', label: 'rail.registry.dialog.runLogin' },
  { step: 'artifact-auth', label: 'rail.registry.dialog.runToken' },
];

function gcloudText(details: RegistryAuthDetails | undefined): string {
  if (details === undefined) return t('rail.registry.dialog.checking');
  if (!details.gcloud.installed) return t('rail.registry.dialog.gcloudMissing');
  return details.gcloud.account ?? t('rail.registry.dialog.gcloudSignedOut');
}

function Row({ label, value, testId }: { label: string; value: string; testId: string }): React.JSX.Element {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }} data-testid={testId}>
      <Text type="body" color="secondary">{label}</Text>
      <Text type="body" weight="semibold">{value}</Text>
    </div>
  );
}

export function RegistryAuthDialog({ isOpen, onDismiss, onChanged }: {
  isOpen: boolean;
  onDismiss: () => void;
  onChanged: (status: RegistryAuthStatus) => void;
}): React.JSX.Element {
  const titleId = useId();
  const [details, setDetails] = useState<RegistryAuthDetails | undefined>(undefined);
  const [running, setRunning] = useState<RegistryAuthStep | undefined>(undefined);
  const [result, setResult] = useState<RegistryStepResult | undefined>(undefined);
  const refresh = useCallback((): void => {
    setDetails(undefined);
    void studio().registryAuthDetails().then((next) => {
      setDetails(next);
      onChanged(next.registry);
    }, ignoreRefusal('rail', 'registry details'));
  }, [onChanged]);
  useEffect(() => {
    if (isOpen) refresh();
  }, [isOpen, refresh]);
  const run = (step: RegistryAuthStep): void => {
    setRunning(step);
    setResult(undefined);
    void studio().registryRunStep(step).then((outcome) => {
      setResult(outcome);
      setRunning(undefined);
      refresh();
    }, (error: unknown) => {
      setRunning(undefined);
      ignoreRefusal('rail', 'registry step')(error);
    });
  };
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => { if (!open) onDismiss(); }}
      purpose="info"
      width={520}
      aria-labelledby={titleId}
      data-testid="registry-auth-dialog"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 24 }}>
        <Heading level={2} id={titleId} tabIndex={-1} data-autofocus="" style={{ outline: 'none' }}>
          {t('rail.registry.dialog.title')}
        </Heading>
        <Row
          label={t('rail.registry.dialog.registryLabel')}
          value={details === undefined ? t('rail.registry.dialog.checking') : t(REGISTRY_KEY[details.registry])}
          testId="registry-row"
        />
        <Row label={t('rail.registry.dialog.gcloudLabel')} value={gcloudText(details)} testId="gcloud-row" />
        <Text type="supporting" color="secondary">{t('rail.registry.dialog.hint')}</Text>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {STEPS.map(({ step, label }) => (
            <Button
              key={step}
              variant="secondary"
              label={running === step ? t('rail.registry.dialog.running') : t(label)}
              isDisabled={running !== undefined || (step === 'gcloud-login' && details?.gcloud.installed === false)}
              onClick={() => { run(step); }}
              data-testid={`registry-step-${step}`}
            />
          ))}
          <Button variant="ghost" label={t('rail.registry.dialog.refresh')} isDisabled={running !== undefined} onClick={refresh} />
        </div>
        {result === undefined ? null : (
          <Text type="supporting" color="secondary" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} data-testid="registry-step-output">
            {result.ok ? t('rail.registry.dialog.done') : t('rail.registry.dialog.failed')}
            {result.output === '' ? '' : `\n${result.output}`}
          </Text>
        )}
      </div>
    </Dialog>
  );
}
