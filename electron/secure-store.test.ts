import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SecureStore } from './secure-store';
import type { SafeStorage } from 'electron';

describe('local data wipe', () => {
  it('removes saved credentials, notes, and focus history together', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'cadencedeck-test-'));
    const safeStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (value: string) => Buffer.from(value),
      decryptString: (value: Buffer) => value.toString('utf8')
    } as unknown as SafeStorage;
    try {
      const store = new SecureStore(folder, safeStorage);
      await store.setClientId('client123');
      await store.setTokens({ accessToken: 'access', refreshToken: 'refresh', expiresAt: Date.now() + 60_000 });
      await store.addNote({ trackUri: 'spotify:track:abc123', spotifyUrl: 'https://open.spotify.com/track/abc123', positionMs: 1000, note: 'Keep this' });
      await store.saveSession({ label: 'Writing', plannedMinutes: 25, startedAt: 1, finishedAt: 2, completed: true });
      await store.wipe();
      await expect(store.getTokens()).resolves.toBeNull();
      await expect(store.getNotes()).resolves.toEqual([]);
      await expect(store.getSessions()).resolves.toEqual([]);
      await expect(store.getClientId()).resolves.toBe('');
      await expect(readFile(join(folder, 'cadencedeck-data.json'))).rejects.toMatchObject({ code: 'ENOENT' });
    } finally { await rm(folder, { recursive: true, force: true }); }
  });
});
