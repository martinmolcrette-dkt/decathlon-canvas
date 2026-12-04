import { useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { AgentConnectionStatus, SetupEntryPoint } from '@studio/events';
import { t } from '@studio/i18n';
import { ignoreRefusal } from '../refusal.js';
import { studio } from '../bridge.js';
import { Dialog } from '../overlay/Dialog.js';

export function CopilotSetupDialog({ onClose, onChecked, entryPoint }: {
  entryPoint: SetupEntryPoint;
  onClose: () => void;
  onChecked?: (status: AgentConnectionStatus) => void;
}): React.JSX.Element {
  const [status, setStatus] = useState<AgentConnectionStatus>('unknown');
  const [checking, setChecking] = useState(false);
  const title = t('agent.copilot.setup');
  useEffect(() => {
    studio().telemetryEvent({ event: 'agent_setup_opened', properties: { provider: 'copilot', entry_point: entryPoint } });
  }, [entryPoint]);
  const check = (): void => {
    setChecking(true);
    void studio().agentProbe({ copilot: true, fresh: true }).then(
      (result) => result.status,
      (): AgentConnectionStatus => 'error',
    ).then((status) => {
      setStatus(status);
      setChecking(false);
      onChecked?.(status);
    });
  };
  return (
    <Dialog isOpen aria-label={title} width={480} onOpenChange={(open) => { if (!open) onClose(); }}>
      <VStack gap={4}>
        <Text type="large" weight="medium">{title}</Text>
        <Text type="body">{t('agent.copilot.instructions')}</Text>
        {status === 'unknown' ? null : (
          <output>
            <Text type="body">
              {status === 'ok' ? t('settings.readiness.ready')
                : status === 'cli_missing' ? t('settings.readiness.not-installed')
                  : status === 'unauthenticated' ? t('settings.readiness.not-signed-in')
                    : t('agent.copilot.error')}
            </Text>
          </output>
        )}
        <HStack gap={2} style={{ flexWrap: 'wrap' }}>
          <Button size="sm" variant="secondary" label={t('agent.copilot.installGuide')}
            onClick={() => { void studio().machineOpenHelp('copilot').catch(ignoreRefusal('agent-setup', 'open Copilot installation guide')); }} />
          {status === 'ok'
            ? <Button size="sm" variant="primary" label={t('onboarding.setup.action.done')} onClick={onClose} />
            : <Button size="sm" variant="primary" label={t('agent.copilot.check')} isLoading={checking} onClick={check} />}
        </HStack>
      </VStack>
    </Dialog>
  );
}
