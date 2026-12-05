import { describe, expect, test } from 'bun:test';
import { reactFiles } from './react.js';

describe('reactFiles templates', () => {
  test('scratch installs the design system and no layout', () => {
    const files = reactFiles({ name: 'bun' });
    expect(files['src/routes/__root.tsx']).not.toContain('VpSidebar');
    expect(JSON.parse(files['package.json']!)).not.toHaveProperty('vtmn-play');
  });

  test('dashboard adds the sidebar shell, experimental components and their packages', () => {
    const files = reactFiles({ name: 'bun' }, 'dashboard');
    expect(files['src/routes/__root.tsx']).toContain('VpSidebar');
    const manifest = JSON.parse(files['package.json']!) as { 'vtmn-play': unknown; dependencies: Record<string, string> };
    expect(manifest['vtmn-play']).toEqual({ experimental: true });
    expect(Object.keys(manifest.dependencies)).toEqual(expect.arrayContaining(['@vtmn-play/icons', '@vtmn-play/assets']));
  });

  test('both templates set the Decathlon font on the page', () => {
    for (const template of ['scratch', 'dashboard'] as const) {
      expect(reactFiles({ name: 'bun' }, template)['src/styles.css']).toContain('font-family:"Decathlon VF"');
    }
  });
});
