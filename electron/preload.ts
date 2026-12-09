import { contextBridge, ipcRenderer } from 'electron';
import type { CadenceBridge, PlaybackError, PlaybackSnapshot, AuthStatus } from './contracts';

function listen<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const cadence: CadenceBridge = {
  getAuthStatus: () => ipcRenderer.invoke('auth:status'),
  setClientId: (clientId) => ipcRenderer.invoke('auth:set-client-id', clientId),
  connect: () => ipcRenderer.invoke('auth:connect'),
  disconnectAndWipe: () => ipcRenderer.invoke('auth:wipe'),
  getPlayback: () => ipcRenderer.invoke('player:get'),
  getDevices: () => ipcRenderer.invoke('player:devices'),
  command: (command) => ipcRenderer.invoke('player:command', command),
  setWindowVisible: (visible) => ipcRenderer.invoke('app:set-visible', visible),
  getNotes: () => ipcRenderer.invoke('notes:list'),
  addNote: (note) => ipcRenderer.invoke('notes:add', note),
  deleteNote: (id) => ipcRenderer.invoke('notes:delete', id),
  saveFocusSession: (session) => ipcRenderer.invoke('focus:save-session', session),
  getFocusSessions: () => ipcRenderer.invoke('focus:list-sessions'),
  openSpotifyLink: (url) => ipcRenderer.invoke('shell:open-spotify-link', url),
  openMiniPlayer: () => ipcRenderer.invoke('window:mini:open'),
  closeMiniPlayer: () => ipcRenderer.invoke('window:mini:close'),
  onPlaybackUpdate: (listener) => listen<PlaybackSnapshot>('player:update', listener),
  onPlaybackError: (listener) => listen<PlaybackError>('player:error', listener),
  onAuthUpdate: (listener) => listen<AuthStatus>('auth:update', listener)
};

contextBridge.exposeInMainWorld('cadence', cadence);
