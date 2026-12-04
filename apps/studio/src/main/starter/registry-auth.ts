import { tmpdir } from 'node:os';
import type { RegistryAuthStatus } from '@studio/events';
import { handle } from '../ipc/bridge.js';
import { IPC_INVOKE } from '@studio/events';
import { runChildOutput } from '../env/child.js';
import { userEnv } from '../env/shell-env.js';
import { VITAMIN_PLAY_REGISTRY } from './adapters/react.js';

const CHECK_MS = 20_000;
const REFUSED = /\b(E401|E403|ENEEDAUTH|401|403)\b/;

type Run = (args: readonly string[]) => Promise<void>;

const runNpm: Run = async (args) => {
  await runChildOutput('npm', args, { env: await userEnv() as NodeJS.ProcessEnv, cwd: tmpdir(), timeout: CHECK_MS, windowsHide: true });
};

/** Reads the package list through the user's own npm config; the token itself never leaves npm. */
export async function readRegistryAuth(run: Run = runNpm): Promise<RegistryAuthStatus> {
  try {
    await run(['view', '@vtmn-play/design-tokens', 'version', `--@vtmn-play:registry=${VITAMIN_PLAY_REGISTRY}`]);
    return 'signed-in';
  } catch (err) {
    const text = `${(err as { stderr?: string }).stderr ?? ''} ${(err as Error).message}`;
    return REFUSED.test(text) ? 'signed-out' : 'unknown';
  }
}

export function registerRegistryAuthHandler(): void {
  handle(IPC_INVOKE.registryAuth, () => readRegistryAuth());
}
