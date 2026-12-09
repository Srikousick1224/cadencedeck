import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, safeStorage, shell, Tray } from 'electron';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SecureStore } from './secure-store';
import { SpotifyAuth } from './auth-service';
import { SpotifyApi, SpotifyRequestError } from './spotify-api';
import type { AuthStatus, PlaybackError, PlaybackSnapshot, PlayerCommand } from './contracts';

const here = dirname(fileURLToPath(import.meta.url));
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let studio: BrowserWindow | null = null;
let mini: BrowserWindow | null = null;
let tray: Tray | null = null;
let pollHandle: NodeJS.Timeout | null = null;
let lastPlayback: PlaybackSnapshot = null;
let quitRequested = false;
const visibleWindows = new Set<number>();

const store = new SecureStore(app.getPath('userData'), safeStorage);
const auth = new SpotifyAuth(store, url => shell.openExternal(url));
const spotify = new SpotifyApi(() => auth.accessToken());

function sendPlayback(payload: PlaybackSnapshot) {
  for (const window of [studio, mini]) if (window && !window.isDestroyed()) window.webContents.send('player:update', payload);
}

function sendPlaybackError(payload: PlaybackError) {
  for (const window of [studio, mini]) if (window && !window.isDestroyed()) window.webContents.send('player:error', payload);
}

function sendAuthUpdate(payload: AuthStatus) {
  for (const window of [studio, mini]) if (window && !window.isDestroyed()) window.webContents.send('auth:update', payload);
}

function authStatus() { return auth.status(); }

function isTrustedSender(event: Electron.IpcMainInvokeEvent) {
  return [studio, mini].some(window => {
    if (!window || window.isDestroyed() || event.sender !== window.webContents ||
        !event.senderFrame || event.senderFrame !== window.webContents.mainFrame) return false;
    try {
      const actual = new URL(event.senderFrame.url);
      const devUrl = process.env.ELECTRON_RENDERER_URL;
      if (devUrl) {
        const expected = new URL(devUrl);
        return actual.origin === expected.origin && actual.pathname === expected.pathname;
      }
      const expected = new URL(pathToFileURL(join(here, '../renderer/index.html')).toString());
      return actual.protocol === 'file:' && actual.pathname.toLowerCase() === expected.pathname.toLowerCase();
    } catch { return false; }
  });
}

function trusted<T>(event: Electron.IpcMainInvokeEvent, action: () => T): T {
  if (!isTrustedSender(event)) throw new Error('Untrusted renderer IPC sender.');
  return action();
}

async function refreshPlayback(background: boolean) {
  if (!(await authStatus()).connected) {
    lastPlayback = null;
    sendPlayback(null);
    return null;
  }
  try {
    const playback = await spotify.currentPlayback(background);
    lastPlayback = playback;
    sendPlayback(playback);
    return playback;
  } catch (error) {
    const typed = error instanceof SpotifyRequestError ? error : null;
    const event: PlaybackError = {
      message: error instanceof Error ? error.message : 'Could not read Spotify playback.',
      ...(typed?.retryAfterSeconds ? { retryAfterSeconds: typed.retryAfterSeconds } : {})
    };
    sendPlaybackError(event);
    if (!background) throw error;
    return null;
  }
}

function anyWindowVisible() {
  return Boolean((studio && studio.isVisible()) || (mini && mini.isVisible()));
}

function startPoller() {
  if (pollHandle) clearInterval(pollHandle);
  pollHandle = setInterval(() => {
    if (anyWindowVisible() && visibleWindows.size > 0) void refreshPlayback(true);
  }, 7000);
  void refreshPlayback(true);
}

async function runCommand(command: PlayerCommand) {
  await spotify.command(command);
  await refreshPlayback(false);
}

function secureWindowOptions(preload: string) {
  return {
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  } as const;
}

async function loadSurface(window: BrowserWindow, surface: 'studio' | 'mini') {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://open.spotify.com/')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', event => event.preventDefault());
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) await window.loadURL(`${devUrl}${surface === 'mini' ? '?surface=mini' : ''}`);
  else await window.loadFile(join(here, '../renderer/index.html'), { query: surface === 'mini' ? { surface: 'mini' } : {} });
  const webContentsId = window.webContents.id;
  window.on('closed', () => visibleWindows.delete(webContentsId));
}

function createStudio() {
  const preload = join(here, '../preload/index.cjs');
  studio = new BrowserWindow({
    width: 1240, height: 820, minWidth: 980, minHeight: 680,
    show: false, autoHideMenuBar: true, backgroundColor: '#101116', title: 'CadenceDeck',
    ...secureWindowOptions(preload)
  });
  void loadSurface(studio, 'studio');
  studio.once('ready-to-show', () => studio?.show());
  studio.on('closed', () => { studio = null; });
}

function createMini() {
  if (mini && !mini.isDestroyed()) { mini.show(); mini.focus(); return; }
  mini = new BrowserWindow({
    width: 370, height: 168, minWidth: 330, minHeight: 150, maxWidth: 470, maxHeight: 220,
    show: false, frame: false, resizable: true, alwaysOnTop: true, skipTaskbar: true,
    backgroundColor: '#171922', title: 'CadenceDeck Mini Player',
    ...secureWindowOptions(join(here, '../preload/index.cjs'))
  });
  void loadSurface(mini, 'mini');
  mini.once('ready-to-show', () => {
    if (lastPlayback) mini?.webContents.send('player:update', lastPlayback);
    mini?.show();
  });
  mini.on('close', event => { if (!quitRequested) { event.preventDefault(); mini?.hide(); } });
  mini.on('closed', () => { mini = null; });
}

function createTray() {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="10" fill="#f59e0b"/><path d="M12 9v14l12-7z" fill="#171922"/></svg>';
  const icon = nativeImage.createFromDataURL(`data:image/svg+xml,${encodeURIComponent(svg)}`);
  tray = new Tray(icon);
  tray.setToolTip('CadenceDeck');
  const menu = Menu.buildFromTemplate([
    { label: 'Show CadenceDeck', click: () => { studio?.show(); studio?.focus(); } },
    { label: 'Show Mini Player', click: () => createMini() },
    { type: 'separator' },
    { label: 'Play / Pause', click: () => void runCommand({ type: 'toggle' }).catch(() => undefined) },
    { label: 'Previous', click: () => void runCommand({ type: 'previous' }).catch(() => undefined) },
    { label: 'Next', click: () => void runCommand({ type: 'next' }).catch(() => undefined) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitRequested = true; app.quit(); } }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => { if (studio?.isVisible()) studio.hide(); else { studio?.show(); studio?.focus(); } });
}

function registerMediaKeys() {
  globalShortcut.register('MediaPlayPause', () => void runCommand({ type: 'toggle' }).catch(() => undefined));
  globalShortcut.register('MediaNextTrack', () => void runCommand({ type: 'next' }).catch(() => undefined));
  globalShortcut.register('MediaPreviousTrack', () => void runCommand({ type: 'previous' }).catch(() => undefined));
}

function isSpotifyContentUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'open.spotify.com' &&
      /^\/(track|episode)\/[A-Za-z0-9]+\/?$/.test(url.pathname);
  } catch { return false; }
}

function isPlayerCommand(value: unknown): value is PlayerCommand {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  const command = value as Record<string, unknown>;
  switch (command.type) {
    case 'toggle': case 'next': case 'previous': return true;
    case 'seek': return typeof command.positionMs === 'number' && Number.isFinite(command.positionMs) && command.positionMs >= 0 && command.positionMs <= 36_000_000;
    case 'volume': return typeof command.volumePercent === 'number' && Number.isFinite(command.volumePercent) && command.volumePercent >= 0 && command.volumePercent <= 100;
    case 'shuffle': return typeof command.enabled === 'boolean';
    case 'repeat': return command.mode === 'off' || command.mode === 'track' || command.mode === 'context';
    case 'transfer': return typeof command.deviceId === 'string' && command.deviceId.length > 0 && command.deviceId.length <= 200;
    default: return false;
  }
}

function registerIpc() {
  ipcMain.handle('app:set-visible', (event, visible: unknown) => trusted(event, () => {
    if (typeof visible !== 'boolean') return;
    if (visible) visibleWindows.add(event.sender.id);
    else visibleWindows.delete(event.sender.id);
  }));
  ipcMain.handle('auth:status', event => trusted(event, () => auth.status()));
  ipcMain.handle('auth:set-client-id', (event, clientId: unknown) => trusted(event, async () => {
    if (typeof clientId !== 'string' || clientId.length > 128) throw new Error('Invalid Client ID.');
    const status = await auth.setClientId(clientId);
    sendAuthUpdate(status);
    return status;
  }));
  ipcMain.handle('auth:connect', event => trusted(event, async () => {
    const status = await auth.connect();
    sendAuthUpdate(status);
    await refreshPlayback(false);
    return status;
  }));
  ipcMain.handle('auth:wipe', event => trusted(event, async () => {
    await auth.wipe();
    lastPlayback = null;
    sendPlayback(null);
    const status = await auth.status();
    sendAuthUpdate(status);
  }));
  ipcMain.handle('player:get', event => trusted(event, () => refreshPlayback(false)));
  ipcMain.handle('player:devices', event => trusted(event, async () => (await auth.status()).connected ? spotify.devices() : []));
  ipcMain.handle('player:command', (event, command: unknown) => trusted(event, async () => {
    if (!isPlayerCommand(command)) throw new Error('Invalid player command.');
    await runCommand(command);
  }));
  ipcMain.handle('notes:list', event => trusted(event, () => store.getNotes()));
  ipcMain.handle('notes:add', (event, note: any) => trusted(event, () => {
    if (!note || typeof note.trackUri !== 'string' || !/^spotify:(track|episode):[A-Za-z0-9]+$/.test(note.trackUri) ||
        !isSpotifyContentUrl(note.spotifyUrl) ||
        !Number.isFinite(note.positionMs) || note.positionMs < 0 || typeof note.note !== 'string' || note.note.length > 280) {
      throw new Error('That listening note is not valid.');
    }
    return store.addNote({ trackUri: note.trackUri, spotifyUrl: note.spotifyUrl, positionMs: Math.floor(note.positionMs), note: note.note.trim() });
  }));
  ipcMain.handle('notes:delete', (event, id: unknown) => trusted(event, () => {
    if (typeof id !== 'string') throw new Error('Invalid note identifier.');
    return store.deleteNote(id);
  }));
  ipcMain.handle('focus:save-session', (event, session: any) => trusted(event, () => {
    if (!session || typeof session.label !== 'string' || session.label.length > 120 ||
        !Number.isFinite(session.plannedMinutes) || session.plannedMinutes < 1 || session.plannedMinutes > 180 ||
        !Number.isFinite(session.startedAt) || !Number.isFinite(session.finishedAt) || typeof session.completed !== 'boolean') {
      throw new Error('That focus session is not valid.');
    }
    return store.saveSession({ label: session.label.trim(), plannedMinutes: Math.floor(session.plannedMinutes), startedAt: session.startedAt, finishedAt: session.finishedAt, completed: session.completed });
  }));
  ipcMain.handle('focus:list-sessions', event => trusted(event, () => store.getSessions()));
  ipcMain.handle('shell:open-spotify-link', (event, value: unknown) => trusted(event, async () => {
    if (!isSpotifyContentUrl(value)) throw new Error('Only Spotify content links can be opened.');
    await shell.openExternal(value);
  }));
  ipcMain.handle('window:mini:open', event => trusted(event, () => createMini()));
  ipcMain.handle('window:mini:close', event => trusted(event, () => mini?.hide()));
}

if (gotLock) {
  app.whenReady().then(() => {
    registerIpc();
    createStudio();
    createTray();
    registerMediaKeys();
    startPoller();
    app.on('activate', () => { if (!studio) createStudio(); else studio.show(); });
  });
  app.on('second-instance', () => { studio?.show(); studio?.focus(); });
  app.on('before-quit', () => { quitRequested = true; });
  app.on('will-quit', () => {
    if (pollHandle) clearInterval(pollHandle);
    globalShortcut.unregisterAll();
    tray?.destroy();
  });
}
