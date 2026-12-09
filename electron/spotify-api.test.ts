import { describe, expect, it } from 'vitest';
import { SpotifyApi, SpotifyRequestError } from './spotify-api';

describe('Spotify API response handling', () => {
  it('treats 204 No Content as an empty current playback state', async () => {
    const api = new SpotifyApi(async () => 'token', async () => new Response(null, { status: 204 }));
    await expect(api.currentPlayback()).resolves.toBeNull();
  });

  it('pauses background polling for Retry-After while leaving manual refresh available', async () => {
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '9' } });
      return new Response(JSON.stringify({ devices: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const api = new SpotifyApi(async () => 'token', fetcher);
    await expect(api.currentPlayback(true)).rejects.toMatchObject<Partial<SpotifyRequestError>>({ status: 429, retryAfterSeconds: 9, code: 'QUOTA_EXCEEDED' });
    await expect(api.currentPlayback(true)).resolves.toBeNull();
    expect(calls).toBe(1);
    await expect(api.devices()).resolves.toEqual([]);
    expect(calls).toBe(2);
  });

  it('does not leave a failed background read latched after a later response succeeds', async () => {
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls += 1;
      return calls === 1
        ? new Response(JSON.stringify({ error: 'temporary' }), { status: 503, headers: { 'Content-Type': 'application/json' } })
        : new Response(null, { status: 204 });
    };
    const api = new SpotifyApi(async () => 'token', fetcher);
    await expect(api.currentPlayback(true)).rejects.toMatchObject({ status: 503 });
    await expect(api.currentPlayback(true)).resolves.toBeNull();
    expect(calls).toBe(2);
  });
});
