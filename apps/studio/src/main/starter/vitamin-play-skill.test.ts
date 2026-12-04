import { describe, expect, test } from 'bun:test';
import { skillFiles, vitaminPlaySkill, type TreeEntry } from './vitamin-play-skill.js';

const TREE: TreeEntry[] = [
  { name: 'SKILL.md', type: 'blob', object: { text: 'skill' } },
  { name: 'references', type: 'tree', object: { entries: [{ name: 'cli-usage.md', type: 'blob', object: { text: 'cli' } }] } },
  { name: '..', type: 'blob', object: { text: 'escape' } },
  { name: 'image.png', type: 'blob', object: { text: null } },
];

const graphql = (entries: TreeEntry[] | null) => JSON.stringify({ data: { repository: { object: entries === null ? null : { entries } } } });

describe('skillFiles', () => {
  test('writes the skill under both harnesses\' skill folders and drops unsafe names and binaries', () => {
    expect(skillFiles(TREE)).toEqual({
      '.claude/skills/design-system/SKILL.md': 'skill',
      '.claude/skills/design-system/references/cli-usage.md': 'cli',
      '.agents/skills/design-system/SKILL.md': 'skill',
      '.agents/skills/design-system/references/cli-usage.md': 'cli',
    });
  });

  test('a tree without SKILL.md is no skill', () => {
    expect(skillFiles([{ name: 'README.md', type: 'blob', object: { text: 'x' } }])).toEqual({});
  });
});

describe('vitaminPlaySkill', () => {
  const env = async () => ({});

  test('falls back to another signed-in gh account when the active one cannot read the repository', async () => {
    const seen: (string | undefined)[] = [];
    const files = await vitaminPlaySkill({
      env,
      run: async (args, callEnv) => {
        if (args[0] === 'auth' && args[1] === 'status') return 'work\n';
        if (args[0] === 'auth' && args[1] === 'token') return 'work-token\n';
        seen.push(callEnv['GH_TOKEN']);
        if (callEnv['GH_TOKEN'] !== 'work-token') throw new Error('not found');
        return graphql(TREE);
      },
    });
    expect(seen).toEqual([undefined, 'work-token']);
    expect(files['.claude/skills/design-system/SKILL.md']).toBe('skill');
  });

  test('answers no files when gh is missing', async () => {
    expect(await vitaminPlaySkill({ env, run: async () => { throw new Error('ENOENT'); } })).toEqual({});
  });
});
