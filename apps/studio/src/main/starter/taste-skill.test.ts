import { afterEach, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installTasteSkill, TASTE_SKILL_INSTALL_ROOTS } from './taste-skill.js';

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

it('copies the whole skill folder, binaries included, to every agent folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'taste-'));
  dirs.push(root);
  const skill = join(root, 'skill');
  mkdirSync(join(skill, 'assets'), { recursive: true });
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: design-taste-frontend\n---\n');
  writeFileSync(join(skill, 'assets/photo.webp'), Buffer.from([0, 255, 1]));
  const project = join(root, 'project');
  mkdirSync(project);
  installTasteSkill(skill, project);
  for (const target of TASTE_SKILL_INSTALL_ROOTS) {
    expect(existsSync(join(project, target, 'SKILL.md'))).toBe(true);
    expect(existsSync(join(project, target, 'assets/photo.webp'))).toBe(true);
  }
});
