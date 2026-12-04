import type { CopilotClient, CopilotSession } from '@github/copilot-sdk';
import { isRecord, type ModelChoice } from '@studio/events';
import { t } from '@studio/i18n';

export const COPILOT_AUTO_MODEL = 'auto';
export const COPILOT_EFFORTS = ['low', 'medium', 'high', 'xhigh'] as const;

export async function listCopilotModels(client: CopilotClient, session?: CopilotSession): Promise<ModelChoice[]> {
  const reported = session === undefined
    ? await client.listModels().catch(() => [])
    : await session.rpc.model.list().then(({ list }) => list, () => []);
  const models = new Map<string, ModelChoice>([
    [COPILOT_AUTO_MODEL, { value: COPILOT_AUTO_MODEL, displayName: t('agent.copilot.autoModel') }],
  ]);
  for (const model of reported) {
    if (!isRecord(model)) continue;
    const { id, name, policy, supportedReasoningEfforts } = model;
    if (typeof id !== 'string' || id.length === 0 || typeof name !== 'string' || models.has(id)) continue;
    if (isRecord(policy) && policy['state'] === 'disabled') continue;
    models.set(id, {
      value: id,
      displayName: name,
      ...(Array.isArray(supportedReasoningEfforts) ? {
        supportedEffortLevels: COPILOT_EFFORTS.filter((level) => supportedReasoningEfforts.includes(level)),
      } : {}),
    });
  }
  return [...models.values()];
}
