import { tmpdir } from 'node:os';
import type { RegistryAuthDetails, RegistryAuthStatus, RegistryAuthStep, RegistryStepResult } from '@studio/events';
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

type Capture = (bin: string, args: readonly string[], timeout: number) => Promise<{ stdout: string; stderr: string }>;

const capture: Capture = async (bin, args, timeout) =>
  runChildOutput(bin, args, { env: await userEnv() as NodeJS.ProcessEnv, cwd: tmpdir(), timeout, windowsHide: true });

export async function readRegistryDetails(run: Capture = capture, registry: () => Promise<RegistryAuthStatus> = readRegistryAuth): Promise<RegistryAuthDetails> {
  const gcloud = await run('gcloud', ['auth', 'list', '--filter=status:ACTIVE', '--format=value(account)'], 10_000).then(
    ({ stdout }) => {
      const account = stdout.trim().split('\n')[0]?.trim();
      return { installed: true, ...(account ? { account } : {}) };
    },
    (err: unknown) => ({ installed: (err as { code?: unknown }).code !== 'ENOENT' }),
  );
  return { registry: await registry(), gcloud };
}

const STEPS: Record<RegistryAuthStep, { bin: string; args: readonly string[]; timeout: number }> = {
  'gcloud-login': { bin: 'gcloud', args: ['auth', 'login'], timeout: 300_000 },
  'artifact-auth': { bin: 'npx', args: ['--yes', 'google-artifactregistry-auth'], timeout: 120_000 },
};

let running: Promise<RegistryStepResult> | undefined;

/** Fixed commands only: the person's press picks one, and no text from the renderer reaches a command line. */
export function runRegistryStep(step: RegistryAuthStep, run: Capture = capture): Promise<RegistryStepResult> {
  const spec = STEPS[step];
  if (spec === undefined) return Promise.resolve({ ok: false, output: '' });
  running ??= run(spec.bin, spec.args, spec.timeout).then(
    ({ stdout, stderr }) => ({ ok: true, output: `${stdout}\n${stderr}`.trim().slice(-600) }),
    (err: unknown) => ({ ok: false, output: `${(err as { stderr?: string }).stderr ?? (err as Error).message}`.trim().slice(-600) }),
  ).finally(() => { running = undefined; });
  return running;
}

export function registerRegistryAuthHandler(): void {
  handle(IPC_INVOKE.registryAuth, () => readRegistryAuth());
  handle(IPC_INVOKE.registryAuthDetails, () => readRegistryDetails());
  handle(IPC_INVOKE.registryRunStep, (_event, step: RegistryAuthStep) => runRegistryStep(step));
}
