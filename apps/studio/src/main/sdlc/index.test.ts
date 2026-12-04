import { afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installSdlc, readSdlcStatus } from './index.js';

const dirs: string[] = [];
const project = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'sdlc-'));
  dirs.push(dir);
  return dir;
};
const skill = (root: string, folder: string, body: string): void => {
  mkdirSync(join(root, '.agents/skills', folder), { recursive: true });
  writeFileSync(join(root, '.agents/skills', folder, 'SKILL.md'), body);
};

afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe('readSdlcStatus', () => {
  it('reports a project with no skills as not installed', () => {
    expect(readSdlcStatus(project())).toEqual({ installed: false, customized: false, skills: [] });
  });

  it('lists only bmad skills, reading quoted and plain frontmatter', () => {
    const root = project();
    skill(root, 'bmad-help', "---\nname: bmad-help\ndescription: 'Say what''s next.'\n---\nbody");
    skill(root, 'bmad-agent-pm', '---\nname: bmad-agent-pm\ndescription: Product manager\n---\n');
    skill(root, 'other', '---\nname: other\ndescription: nope\n---\n');
    expect(readSdlcStatus(root)).toEqual({
      installed: true,
      customized: false,
      skills: [
        { name: 'bmad-agent-pm', description: 'Product manager' },
        { name: 'bmad-help', description: "Say what's next." },
      ],
    });
  });
});

describe('installSdlc', () => {
  const files = async (): Promise<Record<string, string>> => ({ 'config.toml': 'x = 1' });

  it('installs, then writes the team overrides, one install at a time', async () => {
    const root = project();
    const calls: string[] = [];
    const run = async (_args: readonly string[], cwd: string): Promise<{ stdout: string; stderr: string }> => {
      calls.push(cwd);
      return { stdout: 'done', stderr: '' };
    };
    const [first, second] = await Promise.all([installSdlc(root, run, files), installSdlc(root, run, files)]);
    expect(first).toEqual({ ok: true, output: 'done' });
    expect(second).toBe(first);
    expect(calls).toEqual([root]);
    expect(readSdlcStatus(root).customized).toBe(true);
  });

  it('only applies the overrides when the skills are already there', async () => {
    const root = project();
    skill(root, 'bmad-help', '---\nname: bmad-help\ndescription: x\n---\n');
    const run = async (): Promise<{ stdout: string; stderr: string }> => { throw new Error('must not run'); };
    expect((await installSdlc(root, run, files)).ok).toBe(true);
  });

  it('reports a refused install', async () => {
    const result = await installSdlc(project(), async () => { throw Object.assign(new Error('x'), { stderr: 'offline' }); }, files);
    expect(result).toEqual({ ok: false, output: 'offline' });
  });

  it('reports overrides gh could not reach', async () => {
    const root = project();
    skill(root, 'bmad-help', '---\nname: bmad-help\ndescription: x\n---\n');
    expect((await installSdlc(root, async () => ({ stdout: '', stderr: '' }), async () => ({}))).ok).toBe(false);
  });
});
