import type { HarnessId } from '@studio/events';
import { t } from '@studio/i18n';

export function agentName(harness: HarnessId | undefined): string {
  switch (harness) {
    case 'copilot': return t('agent.name.copilot');
    case 'codex': return t('agent.name.codex');
    default: return t('agent.name.claude');
  }
}
