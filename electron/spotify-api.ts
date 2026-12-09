import type { Device, Playback, PlaybackSnapshot, PlayerCommand } from './contracts';

export class SpotifyRequestError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfterSeconds?: number, readonly code?: string) {
    super(message);
    this.name = 'SpotifyRequestError';
  }
}

type TokenProvider = () => Promise<string>;
type ApiFetch = typeof fetch;

export class SpotifyApi {
  private backgroundPausedUntil = 0;
  constructor(private readonly tokenProvider: TokenProvider, private readonly fetcher: ApiFetch = fetch) {}

  private async request(path: string, init: RequestInit = {}, background = false): Promise<unknown | null> {
    if (background && Date.now() < this.backgroundPausedUntil) return null;
    const token = await this.tokenProvider();
    const response = await this.fetcher(`https://api.spotify.com/v1${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers }
    });
    if (response.status === 204) return null;
    if (response.status === 429) {
      const seconds = Math.max(1, Number(response.headers.get('Retry-After')) || 1);
      if (background) this.backgroundPausedUntil = Date.now() + seconds * 1000;
      throw new SpotifyRequestError(`Spotify rate limit reached. Retry in ${seconds}s.`, 429, seconds, 'QUOTA_EXCEEDED');
    }
    if (!response.ok) {
      let detail: { error?: string | { message?: string; reason?: string }; error_description?: string } = {};
      try { detail = await response.json() as typeof detail; } catch { /* empty error body */ }
      const error = typeof detail.error === 'string' ? detail.error : detail.error?.reason;
      const message = detail.error_description || (typeof detail.error === 'object' ? detail.error.message : '') || `Spotify request failed (${response.status}).`;
      throw new SpotifyRequestError(message, response.status, undefined, error);
    }
    if (response.headers.get('content-length') === '0') return null;
    try { return await response.json(); } catch { return null; }
  }

  async currentPlayback(background = false): Promise<PlaybackSnapshot> {
    const raw = await this.request('/me/player', { method: 'GET' }, background) as any;
    if (!raw?.item) return null;
    const item = raw.item;
    const spotifyUrl = item.external_urls?.spotify;
    let isSpotifyUrl = false;
    try { isSpotifyUrl = new URL(spotifyUrl).origin === 'https://open.spotify.com'; } catch { /* invalid item link */ }
    if (typeof spotifyUrl !== 'string' || !isSpotifyUrl) return null;
    const playback: Playback = {
      track: {
        uri: String(item.uri || ''),
        name: String(item.name || 'Unknown audio'),
        artists: Array.isArray(item.artists) ? item.artists.map((a: any) => String(a.name || '')).filter(Boolean) : (item.show?.name ? [String(item.show.name)] : []),
        imageUrl: Array.isArray(item.album?.images) ? (item.album.images[0]?.url || null) : (item.images?.[0]?.url || null),
        spotifyUrl,
        durationMs: Number(item.duration_ms || 0)
      },
      progressMs: Number(raw.progress_ms || 0),
      isPlaying: Boolean(raw.is_playing),
      shuffle: Boolean(raw.shuffle_state),
      repeat: raw.repeat_state === 'track' || raw.repeat_state === 'context' ? raw.repeat_state : 'off',
      device: raw.device ? this.mapDevice(raw.device) : null
    };
    return playback;
  }

  async devices(): Promise<Device[]> {
    const raw = await this.request('/me/player/devices', { method: 'GET' }) as { devices?: any[] } | null;
    return (raw?.devices || []).map(device => this.mapDevice(device));
  }

  private mapDevice(device: any): Device {
    return {
      id: String(device.id || ''), name: String(device.name || 'Spotify device'), type: String(device.type || 'Unknown'),
      isActive: Boolean(device.is_active), isRestricted: Boolean(device.is_restricted),
      volumePercent: Number.isFinite(device.volume_percent) ? Number(device.volume_percent) : null
    };
  }

  async command(command: PlayerCommand) {
    const pathAndInit: [string, RequestInit] = (() => {
      switch (command.type) {
        case 'toggle': return ['/me/player', { method: 'GET' }];
        case 'next': return ['/me/player/next', { method: 'POST' }];
        case 'previous': return ['/me/player/previous', { method: 'POST' }];
        case 'seek': return [`/me/player/seek?position_ms=${Math.max(0, Math.floor(command.positionMs))}`, { method: 'PUT' }];
        case 'volume': return [`/me/player/volume?volume_percent=${Math.max(0, Math.min(100, Math.round(command.volumePercent)))}`, { method: 'PUT' }];
        case 'shuffle': return [`/me/player/shuffle?state=${command.enabled}`, { method: 'PUT' }];
        case 'repeat': return [`/me/player/repeat?state=${command.mode}`, { method: 'PUT' }];
        case 'transfer': return ['/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [command.deviceId], play: false }) }];
      }
    })();
    if (command.type === 'toggle') {
      const state = await this.currentPlayback(false);
      await this.request(`/me/player/${state?.isPlaying ? 'pause' : 'play'}`, { method: state?.isPlaying ? 'PUT' : 'PUT' });
      return;
    }
    await this.request(pathAndInit[0], pathAndInit[1]);
  }
}
