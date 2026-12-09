import { describe, expect, it } from 'vitest';
import { SpotifyAuth } from './auth-service';
import type { SecureStore } from './secure-store';

describe('Spotify refresh token handling', () => {
  it('wipes stale tokens immediately when Spotify returns invalid_grant', async () => {
    let cleared = 0;
    const fakeStore = {
      getTokens: async () => ({ accessToken: 'expired', refreshToken: 'refresh', expiresAt: Date.now() - 1000 }),
      getClientId: async () => 'client123',
      clearTokens: async () => { cleared += 1; },
      setTokens: async () => undefined,
      wipe: async () => undefined,
      setClientId: async () => undefined
    } as unknown as SecureStore;
    const auth = new SpotifyAuth(fakeStore, async () => undefined, async () => new Response(JSON.stringify({ error: 'invalid_grant' }), {
      status: 400, headers: { 'Content-Type': 'application/json' }
    }));
    await expect(auth.accessToken()).rejects.toThrow('invalid_grant');
    expect(cleared).toBe(1);
  });
});
