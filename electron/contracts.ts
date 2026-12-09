export type Track = {
  uri: string;
  name: string;
  artists: string[];
  imageUrl: string | null;
  spotifyUrl: string;
  durationMs: number;
};

export type Playback = {
  track: Track;
  progressMs: number;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: 'off' | 'track' | 'context';
  device: Device | null;
};

export type Device = {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  isRestricted: boolean;
  volumePercent: number | null;
};

export type PlaybackSnapshot = Playback | null;
export type PlaybackError = { message: string; retryAfterSeconds?: number };
export type TimestampNote = {
  id: string;
  trackUri: string;
  spotifyUrl: string;
  positionMs: number;
  note: string;
  createdAt: number;
};
export type FocusSession = {
  id: string;
  label: string;
  plannedMinutes: number;
  startedAt: number;
  finishedAt: number;
  completed: boolean;
};

export type PlayerCommand =
  | { type: 'toggle' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'seek'; positionMs: number }
  | { type: 'volume'; volumePercent: number }
  | { type: 'shuffle'; enabled: boolean }
  | { type: 'repeat'; mode: 'off' | 'track' | 'context' }
  | { type: 'transfer'; deviceId: string };

export type AuthStatus = { connected: boolean; clientId: string; hasClientId: boolean };

export type CadenceBridge = {
  getAuthStatus: () => Promise<AuthStatus>;
  setClientId: (clientId: string) => Promise<AuthStatus>;
  connect: () => Promise<AuthStatus>;
  disconnectAndWipe: () => Promise<void>;
  getPlayback: () => Promise<PlaybackSnapshot>;
  getDevices: () => Promise<Device[]>;
  command: (command: PlayerCommand) => Promise<void>;
  setWindowVisible: (visible: boolean) => Promise<void>;
  getNotes: () => Promise<TimestampNote[]>;
  addNote: (note: Omit<TimestampNote, 'id' | 'createdAt'>) => Promise<TimestampNote>;
  deleteNote: (id: string) => Promise<void>;
  saveFocusSession: (session: Omit<FocusSession, 'id'>) => Promise<FocusSession>;
  getFocusSessions: () => Promise<FocusSession[]>;
  openSpotifyLink: (url: string) => Promise<void>;
  openMiniPlayer: () => Promise<void>;
  closeMiniPlayer: () => Promise<void>;
  onPlaybackUpdate: (listener: (playback: PlaybackSnapshot) => void) => () => void;
  onPlaybackError: (listener: (error: PlaybackError) => void) => () => void;
  onAuthUpdate: (listener: (status: AuthStatus) => void) => () => void;
};

declare global {
  interface Window { cadence: CadenceBridge }
}

export const CALLBACK_URI = 'http://127.0.0.1:43821/callback';
