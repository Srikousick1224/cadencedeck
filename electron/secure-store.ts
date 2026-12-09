import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import type { SafeStorage } from 'electron';
import type { FocusSession, TimestampNote } from './contracts';
import { wipeLocalData } from './data-wipe';

type StoredTokens = { accessToken: string; refreshToken: string; expiresAt: number };
type Data = { clientId: string; encryptedTokens: string | null; notes: TimestampNote[]; sessions: FocusSession[] };
const emptyData = (): Data => ({ clientId: '', encryptedTokens: null, notes: [], sessions: [] });

export class SecureStore {
  private readonly path: string;
  private lock: Promise<unknown> = Promise.resolve();

  constructor(userDataPath: string, private readonly safeStorage: SafeStorage) {
    this.path = join(userDataPath, 'cadencedeck-data.json');
  }

  private async read(): Promise<Data> {
    try {
      const raw = JSON.parse(await readFile(this.path, 'utf8')) as Partial<Data>;
      return {
        clientId: typeof raw.clientId === 'string' ? raw.clientId : '',
        encryptedTokens: typeof raw.encryptedTokens === 'string' ? raw.encryptedTokens : null,
        notes: Array.isArray(raw.notes) ? raw.notes : [],
        sessions: Array.isArray(raw.sessions) ? raw.sessions : []
      };
    } catch { return emptyData(); }
  }

  private async write(data: Data) {
    await mkdir(dirname(this.path), { recursive: true });
    const temp = `${this.path}.tmp`;
    await writeFile(temp, JSON.stringify(data), 'utf8');
    await rename(temp, this.path);
  }

  private update<T>(fn: (data: Data) => T | Promise<T>): Promise<T> {
    const operation = this.lock.then(async () => {
      const data = await this.read();
      const result = await fn(data);
      await this.write(data);
      return result;
    });
    this.lock = operation.catch(() => undefined);
    return operation;
  }

  async getClientId() { await this.lock; return (await this.read()).clientId; }
  async setClientId(clientId: string) {
    return this.update(data => { data.clientId = clientId.trim(); return data.clientId; });
  }
  async getTokens(): Promise<StoredTokens | null> {
    await this.lock;
    const encrypted = (await this.read()).encryptedTokens;
    if (!encrypted || !this.safeStorage.isEncryptionAvailable()) return null;
    try { return JSON.parse(this.safeStorage.decryptString(Buffer.from(encrypted, 'base64'))) as StoredTokens; }
    catch { await this.clearTokens(); return null; }
  }
  async setTokens(tokens: StoredTokens | null) {
    if (tokens && !this.safeStorage.isEncryptionAvailable()) throw new Error('OS secure storage is unavailable on this device.');
    return this.update(data => {
      data.encryptedTokens = tokens ? this.safeStorage.encryptString(JSON.stringify(tokens)).toString('base64') : null;
    });
  }
  async clearTokens() { return this.setTokens(null); }
  async getNotes() { await this.lock; return (await this.read()).notes; }
  async addNote(note: Omit<TimestampNote, 'id' | 'createdAt'>) {
    return this.update(data => {
      const created = { ...note, id: randomUUID(), createdAt: Date.now() };
      data.notes = [created, ...data.notes].slice(0, 500);
      return created;
    });
  }
  async deleteNote(id: string) {
    return this.update(data => { data.notes = data.notes.filter(note => note.id !== id); });
  }
  async getSessions() { await this.lock; return (await this.read()).sessions; }
  async saveSession(session: Omit<FocusSession, 'id'>) {
    return this.update(data => {
      const created = { ...session, id: randomUUID() };
      data.sessions = [created, ...data.sessions].slice(0, 200);
      return created;
    });
  }
  async wipe() {
    this.lock = this.lock.then(async () => { await wipeLocalData(this.path); });
    await this.lock;
  }
}
