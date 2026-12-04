import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IPC_INVOKE, type SdlcInstallResult, type SdlcSkill, type SdlcStatus } from '@studio/events';
import { runChildOutput } from '../env/child.js';
import { userEnv } from '../env/shell-env.js';
import { handle } from '../ipc/bridge.js';
import { sdlcCustomizations } from './customizations.js';

const SKILL_DIRS = ['.agents/skills', '.github/skills'] as const;
const PREFIX = 'bmad';
const CUSTOM_DIR = '_bmad/custom';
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
  return { installed: list.length > 0, customized: existsSync(join(root, CUSTOM_DIR, 'config.toml')), skills: list };
}

type Run = (args: readonly string[], cwd: string) => Promise<{ stdout: string; stderr: string }>;

const runNpx: Run = async (args, cwd) =>
  runChildOutput('npx', args, { env: await userEnv() as NodeJS.ProcessEnv, cwd, timeout: INSTALL_MS, windowsHide: true });

let installing: Promise<SdlcInstallResult> | undefined;

async function install(root: string, run: Run, customizations: () => Promise<Record<string, string>>): Promise<SdlcInstallResult> {
  let output = '';
  if (!readSdlcStatus(root).installed) {
    try {
      const { stdout, stderr } = await run(INSTALL_ARGS, root);
      output = `${stdout}\n${stderr}`.trim().slice(-600);
    } catch (err) {
      return { ok: false, output: `${(err as { stderr?: string }).stderr ?? (err as Error).message}`.trim().slice(-600) };
    }
  }
  const files = await customizations();
  if (Object.keys(files).length === 0) return { ok: false, output: 'customizations unavailable' };
  mkdirSync(join(root, CUSTOM_DIR), { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, CUSTOM_DIR, name), text);
  return { ok: true, output };
}

/** Fixed commands in the Project's own folder; nothing from the renderer reaches a command line or a path. */
export function installSdlc(root: string, run: Run = runNpx, customizations = sdlcCustomizations): Promise<SdlcInstallResult> {
  installing ??= install(root, run, customizations).finally(() => { installing = undefined; });
  return installing;
}

export function registerSdlcHandlers(): void {
  handle(IPC_INVOKE.sdlcStatus, (project): SdlcStatus => readSdlcStatus(project.root), () => ({ installed: false, customized: false, skills: [] }));
  handle(IPC_INVOKE.sdlcInstall, (project) => installSdlc(project.root), () => ({ ok: false, output: '' }));
}
