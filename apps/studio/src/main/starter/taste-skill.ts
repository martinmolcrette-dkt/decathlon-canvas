import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { runChildOutput } from '../env/child.js';
import { userEnv } from '../env/shell-env.js';
import { log } from '../log/index.js';
import { stateRoot } from '../state/root.js';

const logger = log('starter');

const REPOSITORY_URL = 'https://github.com/Leonxlnx/taste-skill';
const SKILL_PATH = 'skills/taste-skill';
const CLONE_MS = 120_000;
export const TASTE_SKILL_INSTALL_ROOTS = ['.claude/skills/design-taste-frontend', '.agents/skills/design-taste-frontend'] as const;

/** Where the cached copy of the Taste Skill folder lives, cloned once; undefined when it cannot be fetched. */
export async function tasteSkillDir(): Promise<string | undefined> {
  const cache = join(stateRoot(), 'cache', 'taste-skill');
  const skill = join(cache, SKILL_PATH);
  if (existsSync(join(skill, 'SKILL.md'))) return skill;
  const partial = `${cache}.partial`;
  try {
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(join(stateRoot(), 'cache'), { recursive: true });
    await runChildOutput('git', ['clone', '--depth', '1', '--quiet', REPOSITORY_URL, partial], { env: await userEnv() as NodeJS.ProcessEnv, timeout: CLONE_MS, windowsHide: true });
    rmSync(cache, { recursive: true, force: true });
    renameSync(partial, cache);
    return existsSync(join(skill, 'SKILL.md')) ? skill : undefined;
  } catch {
    rmSync(partial, { recursive: true, force: true });
    logger.warn('taste skill unavailable');
    return undefined;
  }
}

/** Copies the skill into the folders Claude, Codex and Copilot read their project skills from. */
export function installTasteSkill(skillDir: string, projectRoot: string): void {
  for (const root of TASTE_SKILL_INSTALL_ROOTS) cpSync(skillDir, join(projectRoot, root), { recursive: true });
}
