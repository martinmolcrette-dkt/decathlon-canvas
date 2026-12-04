import { useState } from 'react';
import { useToast } from '@astryxdesign/core/Toast';
import { COPILOT_MODES, type CopilotMode } from '@studio/events';
import { t, type StringKey } from '@studio/i18n';
import { studio } from '../bridge.js';
import { COMPOSER_TRIGGER_STYLE } from '../menu/composerMenuRow.js';
import { PermissionModeMenu } from './PermissionModeMenu.js';

const MODES = {
  ask: { label: 'agent.copilot.mode.ask', description: 'agent.copilot.mode.askDescription' },
  interactive: { label: 'agent.copilot.mode.interactive', description: 'agent.copilot.mode.interactiveDescription' },
  plan: { label: 'agent.copilot.mode.plan', description: 'agent.copilot.mode.planDescription' },
  autopilot: { label: 'agent.copilot.mode.autopilot', description: 'agent.copilot.mode.autopilotDescription' },
} as const satisfies Record<CopilotMode, { label: StringKey; description: StringKey }>;

export function CopilotModeMenu({ mode, sessionId, isDisabled }: {
  mode: CopilotMode;
  sessionId: string;
  isDisabled: boolean;
}): React.JSX.Element {
  const [changing, setChanging] = useState(false);
  const showToast = useToast();

  const select = (next: CopilotMode): void => {
    if (changing || isDisabled || next === mode) return;
    setChanging(true);
    void studio().agentCommand({ type: 'session.setCopilotMode', mode: next, sessionId })
      .then(({ accepted }) => accepted, () => false)
      .then((accepted) => {
        setChanging(false);
        if (!accepted) showToast({ body: t('agent.copilot.mode.refused'), type: 'info' });
      });
  };

  return <PermissionModeMenu
    testId="chat-copilot-mode"
    menuLabel={t('agent.copilot.mode.menu')}
    heading={t('agent.copilot.mode.heading')}
    label={t(MODES[mode].label)}
    buttonStyle={COMPOSER_TRIGGER_STYLE}
    isDisabled={isDisabled || changing}
    rows={COPILOT_MODES.map((value) => ({
      value,
      label: t(MODES[value].label),
      description: t(MODES[value].description),
      isSelected: value === mode,
      onClick: () => select(value),
    }))}
  />;
}
