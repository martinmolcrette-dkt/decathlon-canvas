import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { CopilotClient } from '@github/copilot-sdk';
import type { AgentConnection, ModelChoice } from '@studio/events';
import { hostExecutable, hostSearchPath } from '../../env/executable.js';
import { hostPlatform } from '../../env/platform.js';
import { userEnv } from '../../env/shell-env.js';
import { wslProject } from '../../env/wsl.js';
import { devSwitches } from '../../env/dev-switches.js';
import { listCopilotModels } from './models.js';

type CopilotStatus = AgentConnection['status'];

export function copilotFailure(error: unknown): CopilotStatus {
  const message = error instanceof Error ? error.message : '';
  if (/ENOENT|protocol version mismatch|unknown option/i.test(message)) return 'cli_missing';
  if (/not logged in|not authenticated|unauthori[sz]ed|authentication required/i.test(message)) return 'unauthenticated';
  return 'error';
}

export async function connectCopilot(
  cwd: string,
  signal: AbortSignal,
): Promise<{ status: CopilotStatus; client?: CopilotClient }> {
  if (wslProject(cwd) !== undefined) return { status: 'error' };
  const env = await userEnv();
  if (signal.aborted) return { status: 'unknown' };
  const path = hostExecutable(hostPlatform() === 'win32' ? 'copilot.exe' : 'copilot', cwd, env);
  if (path === undefined) return { status: 'cli_missing' };
  const { CopilotClient, RuntimeConnection } = await import('@github/copilot-sdk');
  if (signal.aborted) return { status: 'unknown' };
  const client = new CopilotClient({
    mode: 'empty',
    baseDirectory: env['COPILOT_HOME'] || join(env['HOME'] || env['USERPROFILE'] || homedir(), '.copilot'),
    workingDirectory: cwd,
    connection: RuntimeConnection.forStdio({ path, env: { ...env, PATH: hostSearchPath(cwd, env) } }),
  });

  const deadline = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
  let cancel: () => void = () => undefined;
  const aborted = new Promise<CopilotStatus>((resolve) => {
    cancel = () => resolve(signal.aborted ? 'unknown' : 'error');
    deadline.addEventListener('abort', cancel, { once: true });
  });
  const start = async (): Promise<CopilotStatus> => {
    try {
      await client.start();
      return (await client.getAuthStatus()).isAuthenticated ? 'ok' : 'unauthenticated';
    } catch (error) {
      return copilotFailure(error);
    }
  };
  const status = await Promise.race([start(), aborted]);
  deadline.removeEventListener('abort', cancel);
  if (status === 'ok' && !signal.aborted) return { status, client };
  await client.forceStop().catch(() => undefined);
  return { status: signal.aborted ? 'unknown' : status };
}

export async function probeCopilotConnection(signal: AbortSignal, onModels: (models: ModelChoice[]) => void): Promise<AgentConnection> {
  const pinned = devSwitches.agentProbe;
  if (pinned === 'ok' || pinned === 'unauthenticated' || pinned === 'cli_missing' || pinned === 'unknown' || pinned === 'error') {
    return { status: pinned, harness: 'copilot' };
  }
  try {
    const { status, client } = await connectCopilot(tmpdir(), signal);
    if (client !== undefined) {
      const completed = new AbortController();
      try {
        const models = await Promise.race([
          listCopilotModels(client),
          delay(6_000, undefined, { signal: AbortSignal.any([signal, completed.signal]) }).catch(() => undefined),
        ]);
        if (models !== undefined && !signal.aborted) onModels(models);
      } finally {
        completed.abort();
        await client.forceStop().catch(() => undefined);
      }
    }
    return { status, harness: 'copilot' };
  } catch (error) {
    return { status: copilotFailure(error), harness: 'copilot' };
  }
}
