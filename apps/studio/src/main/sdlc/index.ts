import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IPC_INVOKE, type SdlcInstallResult, type SdlcSkill, type SdlcStatus } from '@studio/events';
import { runChildOutput } from '../env/child.js';
import { userEnv } from '../env/shell-env.js';
import { handle } from '../ipc/bridge.js';

const SKILL_DIRS = ['.agents/skills', '.github/skills'] as const;
const PREFIX = 'bmad';
const INSTALL_MS = 300_000;
const INSTALL_ARGS = ['--yes', 'bmad-method', 'install', '--yes', '--modules', 'method', '--tools', 'github-copilot', '--no-telemetry'] as const;

function frontmatterField(text: string, field: string): string | undefined {
  const head = text.split(/^---\s*$/m)[1] ?? '';
  const match = new RegExp(`^${field}:\\s*(?:'((?:[^']|'')*)'|"([^"]*)"|(.*))$`, 'm').exec(head);
  const value = match?.[1]?.replaceAll("''", "'") ?? match?.[2] ?? match?.[3];
  return value?.trim() || undefined;
}

export function readSdlcStatus(root: string): SdlcStatus {
  const skills = new Map<string, SdlcSkill>();
  for (const dir of SKILL_DIRS) {
    const base = join(root, dir);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base)) {
      if (!entry.startsWith(PREFIX) || skills.has(entry)) continue;
      try {
        const text = readFileSync(join(base, entry, 'SKILL.md'), 'utf8');
        skills.set(entry, { name: frontmatterField(text, 'name') ?? entry, description: frontmatterField(text, 'description') ?? '' });
      } catch {
        // A folder without a readable SKILL.md is not a skill.
      }
    }
  }
  const list = [...skills.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { installed: list.length > 0, skills: list };
}

type Run = (args: readonly string[], cwd: string) => Promise<{ stdout: string; stderr: string }>;

const runNpx: Run = async (args, cwd) =>
  runChildOutput('npx', args, { env: await userEnv() as NodeJS.ProcessEnv, cwd, timeout: INSTALL_MS, windowsHide: true });

let installing: Promise<SdlcInstallResult> | undefined;

/** One fixed command in the Project's own folder; nothing from the renderer reaches the command line. */
export function installSdlc(root: string, run: Run = runNpx): Promise<SdlcInstallResult> {
  installing ??= run(INSTALL_ARGS, root).then(
    ({ stdout, stderr }) => ({ ok: true, output: `${stdout}\n${stderr}`.trim().slice(-600) }),
    (err: unknown) => ({ ok: false, output: `${(err as { stderr?: string }).stderr ?? (err as Error).message}`.trim().slice(-600) }),
  ).finally(() => { installing = undefined; });
  return installing;
}

export function registerSdlcHandlers(): void {
  handle(IPC_INVOKE.sdlcStatus, (project): SdlcStatus => readSdlcStatus(project.root), () => ({ installed: false, skills: [] }));
  handle(IPC_INVOKE.sdlcInstall, (project) => installSdlc(project.root), () => ({ ok: false, output: '' }));
}
