import { describe, expect, test } from 'bun:test';
import { readRegistryAuth, readRegistryDetails, runRegistryStep } from './registry-auth.js';

describe('readRegistryAuth', () => {
  test('a package list read means signed in', async () => {
    expect(await readRegistryAuth(async () => undefined)).toBe('signed-in');
  });
  test('a refused read means signed out', async () => {
    expect(await readRegistryAuth(async () => { throw Object.assign(new Error('failed'), { stderr: 'npm error code E403' }); })).toBe('signed-out');
  });
  test('any other failure is unknown', async () => {
    expect(await readRegistryAuth(async () => { throw new Error('getaddrinfo ENOTFOUND'); })).toBe('unknown');
  });
});

describe('registry steps', () => {
  test('reads the active gcloud account and the registry', async () => {
    const details = await readRegistryDetails(async () => ({ stdout: 'a@b.c\n', stderr: '' }), async () => 'signed-out');
    expect(details).toEqual({ registry: 'signed-out', gcloud: { installed: true, account: 'a@b.c' } });
  });
  test('a missing gcloud reads as not installed', async () => {
    const details = await readRegistryDetails(async () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); }, async () => 'unknown');
    expect(details.gcloud.installed).toBe(false);
  });
  test('runs only the named fixed command', async () => {
    const seen: string[] = [];
    const result = await runRegistryStep('artifact-auth', async (bin, args) => { seen.push(bin, ...args); return { stdout: 'ok', stderr: '' }; });
    expect(result.ok).toBe(true);
    expect(seen).toEqual(['npx', '--yes', 'google-artifactregistry-auth']);
  });
});
