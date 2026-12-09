import { createServer } from 'node:http';
import { createPkcePair, stateMatches } from './pkce';
import { CALLBACK_URI } from './contracts';
import { SpotifyRequestError } from './spotify-api';
import type { SecureStore } from './secure-store';

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number };
const SCOPES = ['user-read-currently-playing', 'user-read-playback-state', 'user-modify-playback-state'];

export class SpotifyAuth {
  private clientIdOverride = '';
  constructor(private readonly store: SecureStore, private readonly openExternal: (url: string) => Promise<void>, private readonly fetcher: typeof fetch = fetch) {}

  async clientId() { return this.clientIdOverride || await this.store.getClientId() || process.env.SPOTIFY_CLIENT_ID || ''; }
  async status() {
    const clientId = await this.clientId();
    return { connected: Boolean(await this.store.getTokens()), clientId, hasClientId: Boolean(clientId) };
  }
  async setClientId(value: string) {
    const clean = value.trim();
    if (clean && !/^[A-Za-z0-9]+$/.test(clean)) throw new Error('Enter the Spotify Client ID from your Developer Dashboard.');
    this.clientIdOverride = clean;
    await this.store.setClientId(clean);
    return this.status();
  }

  async connect() {
    const clientId = await this.clientId();
    if (!clientId) throw new Error('Add your Spotify Client ID in Settings first.');
    const tokens = await this.authorize(clientId);
    await this.store.setTokens(tokens);
    return this.status();
  }

  private async authorize(clientId: string): Promise<Tokens> {
    const { verifier, challenge, state } = createPkcePair();
    const authUrl = new URL('https://accounts.spotify.com/authorize');
    authUrl.search = new URLSearchParams({
      client_id: clientId, response_type: 'code', redirect_uri: CALLBACK_URI,
      code_challenge_method: 'S256', code_challenge: challenge, state, scope: SCOPES.join(' ')
    }).toString();

    const code = await new Promise<string>((resolve, reject) => {
      let finished = false;
      const finish = (error?: Error, value?: string) => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        server.close();
        error ? reject(error) : resolve(value!);
      };
      const server = createServer((req, res) => {
        const remote = req.socket.remoteAddress || '';
        if (remote !== '127.0.0.1' && remote !== '::ffff:127.0.0.1') {
          res.writeHead(403).end('Loopback only.');
          finish(new Error('OAuth callback was not received from the local browser.'));
          return;
        }
        const callback = new URL(req.url || '/', CALLBACK_URI);
        if (callback.pathname !== '/callback') { res.writeHead(404).end('Not found.'); return; }
        const returnedState = callback.searchParams.get('state');
        const receivedCode = callback.searchParams.get('code');
        const oauthError = callback.searchParams.get('error');
        if (!stateMatches(state, returnedState)) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end('<h2>Sign-in could not be verified</h2><p>Close this tab and try again in CadenceDeck.</p>');
          finish(new Error('Spotify sign-in state did not match.'));
          return;
        }
        if (oauthError || !receivedCode) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end('<h2>Spotify sign-in was cancelled</h2><p>Return to CadenceDeck to try again.</p>');
          finish(new Error(oauthError ? `Spotify authorization failed: ${oauthError}` : 'Spotify did not return an authorization code.'));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end('<!doctype html><meta charset="utf-8"><title>CadenceDeck connected</title><p style="font:16px system-ui">Spotify is connected. You can return to CadenceDeck.</p>');
        finish(undefined, receivedCode);
      });
      const timeout = setTimeout(() => finish(new Error('Spotify sign-in timed out. Please try again.')), 180_000);
      server.once('error', () => finish(new Error('Port 43821 is unavailable. Close the app using it and try again.')));
      server.listen(43821, '127.0.0.1', () => { void this.openExternal(authUrl.toString()).catch(() => finish(new Error('Could not open your browser for Spotify sign-in.'))); });
    });

    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: CALLBACK_URI, client_id: clientId, code_verifier: verifier });
    const response = await this.fetcher('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    return this.readTokens(response, null);
  }

  private async readTokens(response: Response, prior: Tokens | null): Promise<Tokens> {
    const json = await response.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
    if (!response.ok || !json.access_token) {
      if (json.error === 'invalid_grant') await this.store.clearTokens();
      throw new SpotifyRequestError(json.error_description || json.error || 'Spotify token exchange failed.', response.status, undefined, json.error);
    }
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token || prior?.refreshToken || '',
      expiresAt: Date.now() + Math.max(60, Number(json.expires_in) || 3600) * 1000
    };
  }

  async accessToken(): Promise<string> {
    const tokens = await this.store.getTokens();
    if (!tokens) throw new Error('Connect Spotify to continue.');
    if (tokens.expiresAt > Date.now() + 60_000) return tokens.accessToken;
    if (!tokens.refreshToken) { await this.store.clearTokens(); throw new Error('Spotify session expired. Connect again.'); }
    const clientId = await this.clientId();
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken, client_id: clientId });
    const response = await this.fetcher('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    const refreshed = await this.readTokens(response, tokens);
    await this.store.setTokens(refreshed);
    return refreshed.accessToken;
  }

  async disconnect() { await this.store.clearTokens(); }
  async wipe() { this.clientIdOverride = ''; await this.store.wipe(); }
}
