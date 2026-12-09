import { contextBridge, ipcRenderer } from 'electron';
import type { CadenceBridge, PlaybackError, PlaybackSnapshot, AuthStatus } from './contracts';

contextBridge.exposeInMainWorld('cadence', {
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
  onPlaybackUpdate: listener => {
    const handler = (_event: Electron.IpcRendererEvent, payload: PlaybackSnapshot) => listener(payload);
    ipcRenderer.on('player:update', handler);
    return () => ipcRenderer.removeListener('player:update', handler);
  },
  onPlaybackError: listener => {
    const handler = (_event: Electron.IpcRendererEvent, payload: PlaybackError) => listener(payload);
    ipcRenderer.on('player:error', handler);
    return () => ipcRenderer.removeListener('player:error', handler);
  },
  onAuthUpdate: listener => {
    const handler = (_event: Electron.IpcRendererEvent, payload: AuthStatus) => listener(payload);
    ipcRenderer.on('auth:update', handler);
    return () => ipcRenderer.removeListener('auth:update', handler);
  }
} satisfies CadenceBridge);
