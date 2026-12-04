import { describe, expect, test } from 'bun:test';
import { readRegistryAuth } from './registry-auth.js';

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
