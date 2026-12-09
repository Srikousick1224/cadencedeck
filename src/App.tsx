import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  Activity, ArrowUpRight, Bookmark, Check, ChevronDown, CircleHelp, Clock3, Disc3, Headphones,
  ListMusic, LoaderCircle, Maximize2, Minus, Music2, Pause, Play, Plus, Rewind, Settings2,
  SkipBack, SkipForward, SlidersHorizontal, Sparkles, Timer, Trash2, Volume2, X
} from 'lucide-react';
import type { AuthStatus, Device, FocusSession, PlaybackError, PlaybackSnapshot, TimestampNote } from '../electron/contracts';

type Tab = 'studio' | 'notes' | 'settings';
const isMini = new URLSearchParams(window.location.search).get('surface') === 'mini';
const initialAuth: AuthStatus = { connected: false, clientId: '', hasClientId: false };
const formatClock = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60).toString().padStart(2, '0')}:${Math.floor(Math.max(0, seconds) % 60).toString().padStart(2, '0')}`;
const formatTime = (ms: number) => `${Math.floor(ms / 60000)}:${Math.floor((ms % 60000) / 1000).toString().padStart(2, '0')}`;

export default function App() {
  const [auth, setAuth] = useState<AuthStatus>(initialAuth);
  const [playback, setPlayback] = useState<PlaybackSnapshot>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [notes, setNotes] = useState<TimestampNote[]>([]);
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [tab, setTab] = useState<Tab>('studio');
  const [clientId, setClientId] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [savingClientId, setSavingClientId] = useState(false);
  const [playbackError, setPlaybackError] = useState<PlaybackError | null>(null);
  const [commandError, setCommandError] = useState('');
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [noteText, setNoteText] = useState('');
  const [timerMinutes, setTimerMinutes] = useState(25);
  const [taskLabel, setTaskLabel] = useState('Deep work');
  const [remaining, setRemaining] = useState(25 * 60);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [seekDraft, setSeekDraft] = useState<number | null>(null);
  const focusStartedAt = useRef<number | null>(null);

  const loadLocal = useCallback(async () => {
    try {
      const [savedNotes, savedSessions] = await Promise.all([window.cadence.getNotes(), window.cadence.getFocusSessions()]);
      setNotes(savedNotes);
      setSessions(savedSessions);
    } catch { /* The desktop bridge is available only in the Electron app. */ }
  }, []);

  const loadDevices = useCallback(async () => {
    try { setDevices(await window.cadence.getDevices()); } catch { setDevices([]); }
  }, []);

  useEffect(() => {
    const setVisible = () => { void window.cadence.setWindowVisible(!document.hidden).catch(() => undefined); };
    setVisible();
    document.addEventListener('visibilitychange', setVisible);
    void window.cadence.getAuthStatus().then(status => { setAuth(status); setClientId(status.clientId); }).catch(() => undefined);
    void window.cadence.getPlayback().then(setPlayback).catch(() => undefined);
    void loadLocal();
    void loadDevices();
    const offPlayback = window.cadence.onPlaybackUpdate(value => { setPlayback(value); setPlaybackError(null); });
    const offPlaybackError = window.cadence.onPlaybackError(value => setPlaybackError(value));
    const offAuth = window.cadence.onAuthUpdate(value => { setAuth(value); setClientId(value.clientId); });
    return () => {
      document.removeEventListener('visibilitychange', setVisible);
      offPlayback(); offPlaybackError(); offAuth();
      void window.cadence.setWindowVisible(false).catch(() => undefined);
    };
  }, [loadDevices, loadLocal]);

  useEffect(() => {
    if (deadline === null) return;
    const tick = () => {
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(next);
      if (next === 0) {
        setDeadline(null);
        const startedAt = focusStartedAt.current ?? Date.now() - timerMinutes * 60_000;
        void window.cadence.saveFocusSession({
          label: taskLabel.trim() || 'Focus session', plannedMinutes: timerMinutes,
          startedAt, finishedAt: Date.now(), completed: true
        }).then(session => setSessions(current => [session, ...current])).catch(() => undefined);
        focusStartedAt.current = null;
        setNotice('Focus block complete. Take a breath before the next one.');
      }
    };
    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [deadline, taskLabel, timerMinutes]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 3800);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const progress = playback?.track.durationMs ? Math.min(100, ((playback.progressMs / playback.track.durationMs) * 100)) : 0;
  const savedMoments = notes.length;
  const completedToday = useMemo(() => sessions.filter(item => item.completed && new Date(item.finishedAt).toDateString() === new Date().toDateString()).length, [sessions]);

  const runCommand = async (command: Parameters<typeof window.cadence.command>[0]) => {
    setCommandError('');
    try { await window.cadence.command(command); }
    catch (error) { setCommandError(error instanceof Error ? error.message : 'That playback control could not be completed.'); }
  };

  const saveClientId = async () => {
    setSavingClientId(true); setAuthError('');
    try { const status = await window.cadence.setClientId(clientId); setAuth(status); setClientId(status.clientId); setNotice('Client ID saved securely on this device.'); }
    catch (error) { setAuthError(error instanceof Error ? error.message : 'Could not save the Client ID.'); }
    finally { setSavingClientId(false); }
  };

  const connect = async () => {
    setConnecting(true); setAuthError('');
    try { const status = await window.cadence.connect(); setAuth(status); await loadDevices(); setNotice('Spotify is connected.'); }
    catch (error) { setAuthError(error instanceof Error ? error.message : 'Spotify could not connect.'); }
    finally { setConnecting(false); }
  };

  const disconnect = async () => {
    if (!window.confirm('Disconnect Spotify and erase saved notes, focus history, Client ID, and local sign-in data from this device?')) return;
    try {
      await window.cadence.disconnectAndWipe();
      setAuth(initialAuth); setClientId(''); setPlayback(null); setNotes([]); setSessions([]); setDevices([]);
      setNotice('Local CadenceDeck data was erased.');
    } catch (error) { setAuthError(error instanceof Error ? error.message : 'Could not erase local data.'); }
  };

  const addMoment = async () => {
    if (!playback) return;
    try {
      const saved = await window.cadence.addNote({
        trackUri: playback.track.uri, spotifyUrl: playback.track.spotifyUrl,
        positionMs: playback.progressMs, note: noteText.trim()
      });
      setNotes(current => [saved, ...current]); setNoteText(''); setNotice('Listening moment saved.');
    } catch (error) { setCommandError(error instanceof Error ? error.message : 'Could not save this moment.'); }
  };

  const startFocus = () => {
    if (remaining <= 0) setRemaining(timerMinutes * 60);
    if (!focusStartedAt.current) focusStartedAt.current = Date.now();
    setDeadline(Date.now() + Math.max(1, remaining) * 1000);
  };
  const pauseFocus = () => {
    if (deadline !== null) setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    setDeadline(null);
  };
  const resetFocus = () => {
    setDeadline(null); setRemaining(timerMinutes * 60); focusStartedAt.current = null;
  };
  const updateMinutes = (next: number) => {
    const value = Math.max(5, Math.min(90, next));
    setTimerMinutes(value); setRemaining(value * 60); focusStartedAt.current = null;
  };

  const onSeekCommit = (value: number) => { setSeekDraft(null); void runCommand({ type: 'seek', positionMs: value }); };

  if (isMini) return <MiniPlayer playback={playback} onCommand={runCommand} onClose={() => void window.cadence.closeMiniPlayer()} />;

  return (
    <div className="app-shell">
      <aside className="rail">
        <div className="brand-lockup">
          <div className="brand-mark"><Activity size={17} strokeWidth={2.5} /></div>
          <div><div className="brand-name">Cadence<span>Deck</span></div><div className="brand-caption">LISTEN WITH INTENTION</div></div>
        </div>
        <div className="rail-label">YOUR STUDIO</div>
        <nav className="nav-list" aria-label="Main navigation">
          <button className={`nav-item ${tab === 'studio' ? 'active' : ''}`} onClick={() => setTab('studio')}><Disc3 size={18} /><span>Listening room</span><span className="nav-active-dot" /></button>
          <button className={`nav-item ${tab === 'notes' ? 'active' : ''}`} onClick={() => setTab('notes')}><Bookmark size={18} /><span>Saved moments</span><span className="nav-count">{savedMoments || ''}</span></button>
          <button className={`nav-item ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}><Settings2 size={18} /><span>Settings</span></button>
        </nav>
        <div className="rail-spacer" />
        <div className="rail-note">
          <div className="rail-note-icon"><Sparkles size={17} /></div>
          <p>Make room for one thing at a time.</p>
          <span>FOCUS IS A PRACTICE</span>
        </div>
        <div className="profile-chip">
          <div className={`connection-dot ${auth.connected ? 'connected' : ''}`} />
          <div><strong>{auth.connected ? 'Spotify connected' : 'Not connected'}</strong><small>{auth.connected ? 'Playback companion ready' : 'Connect your account'}</small></div>
          <button aria-label="Open settings" onClick={() => setTab('settings')}><SlidersHorizontal size={15} /></button>
        </div>
      </aside>

      <main className="main-view">
        <header className="topbar">
          <div><span className="eyebrow">A DESKTOP COMPANION FOR LISTENING</span><h1>{tab === 'studio' ? 'Listening room' : tab === 'notes' ? 'Saved moments' : 'Preferences'}</h1></div>
          <div className="topbar-actions">
            <div className={`connection-pill ${auth.connected ? 'is-connected' : ''}`}><span />{auth.connected ? 'Connected to Spotify' : 'Spotify disconnected'}</div>
            <button className="mini-launch" onClick={() => void window.cadence.openMiniPlayer()} title="Open floating mini player"><Maximize2 size={16} /><span>Mini player</span></button>
          </div>
        </header>

        {tab === 'studio' && <div className="content-grid">
          <section className="primary-column">
            <div className="section-heading"><div><span className="eyebrow">NOW, IN YOUR LISTENING SESSION</span><h2>Let the music hold the room.</h2></div><div className="live-indicator"><i /> LIVE SESSION</div></div>
            <div className="now-card">
              <div className="now-card-top"><span className="spotify-attribution"><span className="spotify-wordmark">Spotify</span><span>content supplied by Spotify</span></span><span className="now-status"><i className={playback?.isPlaying ? 'playing' : ''} />{playback?.isPlaying ? 'PLAYING' : playback ? 'PAUSED' : 'READY WHEN YOU ARE'}</span></div>
              {playback ? <>
                <div className="track-showcase">
                  <div className="cover-frame">{playback.track.imageUrl ? <img src={playback.track.imageUrl} alt={`Album artwork for ${playback.track.name}`} /> : <div className="cover-placeholder"><Music2 size={38} /></div>}</div>
                  <div className="track-copy">
                    <span className="eyebrow">CURRENTLY PLAYING</span>
                    <h3 title={playback.track.name}>{playback.track.name}</h3>
                    <p>{playback.track.artists.join(', ') || 'Spotify audio'}</p>
                    <button className="spotify-link" onClick={() => void window.cadence.openSpotifyLink(playback.track.spotifyUrl)}><span className="spotify-wordmark">Spotify</span><span>Open this track</span><ArrowUpRight size={14} /></button>
                  </div>
                </div>
                <div className="player-timeline">
                  <input aria-label="Seek playback" type="range" min="0" max={playback.track.durationMs || 1} value={seekDraft ?? playback.progressMs} style={{ '--range-progress': `${progress}%` } as CSSProperties} onChange={event => setSeekDraft(Number(event.target.value))} onPointerUp={event => onSeekCommit(Number((event.target as HTMLInputElement).value))} onKeyUp={event => { if (event.key.startsWith('Arrow')) onSeekCommit(Number((event.target as HTMLInputElement).value)); }} />
                  <div className="timeline-labels"><span>{formatTime(seekDraft ?? playback.progressMs)}</span><span>{formatTime(playback.track.durationMs)}</span></div>
                </div>
                <div className="transport-row">
                  <div className="transport-secondary"><button className={`icon-button ${playback.shuffle ? 'selected' : ''}`} aria-label="Toggle shuffle" title="Shuffle" onClick={() => void runCommand({ type: 'shuffle', enabled: !playback.shuffle })}><Rewind size={17} /></button><button className="icon-button" aria-label="Previous track" onClick={() => void runCommand({ type: 'previous' })}><SkipBack size={19} fill="currentColor" /></button></div>
                  <button className="play-toggle" aria-label={playback.isPlaying ? 'Pause playback' : 'Start playback'} onClick={() => void runCommand({ type: 'toggle' })}>{playback.isPlaying ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button>
                  <div className="transport-secondary"><button className="icon-button" aria-label="Next track" onClick={() => void runCommand({ type: 'next' })}><SkipForward size={19} fill="currentColor" /></button><button className="icon-button" aria-label="Cycle repeat" title={`Repeat ${playback.repeat}`} onClick={() => void runCommand({ type: 'repeat', mode: playback.repeat === 'off' ? 'context' : playback.repeat === 'context' ? 'track' : 'off' })}><ListMusic size={17} /></button></div>
                  <div className="volume-control"><Volume2 size={16} /><input aria-label="Spotify device volume" type="range" min="0" max="100" value={playback.device?.volumePercent ?? 50} onChange={event => setPlayback(current => current ? { ...current, device: current.device ? { ...current.device, volumePercent: Number(event.target.value) } : null } : current)} onPointerUp={event => void runCommand({ type: 'volume', volumePercent: Number((event.target as HTMLInputElement).value) })} /></div>
                </div>
              </> : <div className="empty-playing">
                <div className="empty-disc"><Headphones size={28} /></div><h3>{auth.connected ? 'Nothing is playing yet.' : 'Your listening session starts here.'}</h3><p>{auth.connected ? 'Start playback in Spotify, then your active device will appear here.' : 'Connect the Spotify account you use for listening. CadenceDeck controls your active Spotify device.'}</p>
                {!auth.connected && <button className="button button-primary" onClick={() => setTab('settings')}>Set up Spotify <ArrowUpRight size={15} /></button>}
              </div>}
              {playback && <div className="device-strip"><div className="device-name"><Headphones size={15} /><span>Playing on</span><strong>{playback.device?.name || 'Spotify device'}</strong></div><div className="device-picker-wrap"><select aria-label="Spotify playback device" value={playback.device?.id || ''} onChange={event => { if (event.target.value) void runCommand({ type: 'transfer', deviceId: event.target.value }); }}><option value="">Change device</option>{devices.map(device => <option key={device.id} value={device.id}>{device.name}{device.isActive ? ' · Active' : ''}</option>)}</select><ChevronDown size={14} /></div></div>}
            </div>
            {(playbackError || commandError) && <div className="error-banner"><CircleHelp size={16} /><span>{commandError || playbackError?.message}</span>{playbackError?.retryAfterSeconds && <small>Background refresh will resume in {playbackError.retryAfterSeconds}s.</small>}<button onClick={() => { setCommandError(''); setPlaybackError(null); void window.cadence.getPlayback().then(setPlayback).catch(error => setCommandError(error.message)); }}>Retry</button></div>}

            <div className="section-heading note-heading"><div><span className="eyebrow">KEEP A THOUGHT WITH THE MUSIC</span><h2>Mark this moment.</h2></div><button className="text-button" onClick={() => setTab('notes')}>All saved moments <ArrowUpRight size={14} /></button></div>
            <div className="note-composer">
              <div className="note-stamp"><Bookmark size={16} /><span>{playback ? formatTime(playback.progressMs) : '—:—'}</span></div>
              <input value={noteText} maxLength={280} onChange={event => setNoteText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void addMoment(); }} placeholder={playback ? 'A line, idea, or detail you want to remember…' : 'Connect Spotify and start listening to save a moment'} disabled={!playback} />
              <button className="button button-primary add-note" onClick={() => void addMoment()} disabled={!playback || !noteText.trim()}><Plus size={16} /> Save note</button>
            </div>

            <div className="lower-cards">
              <div className="insight-card"><div className="card-icon amber"><Timer size={18} /></div><span className="eyebrow">FOCUS PRACTICE</span><h3>{completedToday} completed {completedToday === 1 ? 'block' : 'blocks'} today</h3><p>Small, undistracted sessions add up.</p><button className="text-button" onClick={() => document.getElementById('focus-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Start a focus block <ArrowUpRight size={14} /></button></div>
              <div className="insight-card"><div className="card-icon blue"><Bookmark size={18} /></div><span className="eyebrow">PERSONAL ARCHIVE</span><h3>{savedMoments} {savedMoments === 1 ? 'moment' : 'moments'} saved</h3><p>Your notes stay on this computer.</p><button className="text-button" onClick={() => setTab('notes')}>Browse your notes <ArrowUpRight size={14} /></button></div>
            </div>
          </section>

          <aside className="focus-column" id="focus-card">
            <div className="focus-head"><div><span className="eyebrow">A LITTLE SPACE TO THINK</span><h2>Focus block</h2></div><div className="focus-spark"><Sparkles size={16} /></div></div>
            <div className="timer-face">
              <svg viewBox="0 0 220 220" aria-hidden="true"><circle className="timer-track" cx="110" cy="110" r="91" /><circle className="timer-progress" cx="110" cy="110" r="91" style={{ strokeDashoffset: `${572 * (1 - remaining / (timerMinutes * 60))}` }} /></svg>
              <div className="timer-label"><span>{formatClock(remaining)}</span><small>{deadline ? 'IN SESSION' : 'MINUTES OF FOCUS'}</small></div>
            </div>
            <div className="timer-settings"><label>SESSION LENGTH</label><div className="minute-stepper"><button aria-label="Shorten timer" disabled={deadline !== null} onClick={() => updateMinutes(timerMinutes - 5)}><Minus size={15} /></button><strong>{timerMinutes}<small>min</small></strong><button aria-label="Lengthen timer" disabled={deadline !== null} onClick={() => updateMinutes(timerMinutes + 5)}><Plus size={15} /></button></div></div>
            <label className="field-label" htmlFor="focus-label">WHAT ARE YOU WORKING ON?</label>
            <input id="focus-label" className="field-input" value={taskLabel} maxLength={80} onChange={event => setTaskLabel(event.target.value)} placeholder="Name this session" />
            <div className="focus-actions"><button className="button button-primary focus-start" onClick={deadline ? pauseFocus : startFocus}>{deadline ? <><Pause size={16} /> Pause block</> : <><Play size={16} fill="currentColor" /> {remaining < timerMinutes * 60 ? 'Resume block' : 'Begin focus'}</>}</button>{(deadline !== null || remaining < timerMinutes * 60) && <button className="button button-quiet" onClick={resetFocus}>Reset</button>}</div>
            <div className="focus-foot"><Clock3 size={14} /><span>Gentle visual timer · no alarms</span></div>
            <div className="focus-divider" />
            <div className="recent-sessions"><div><span className="eyebrow">RECENT SESSIONS</span><span className="session-count">{sessions.length}</span></div>{sessions.slice(0, 3).length ? sessions.slice(0, 3).map(session => <div className="session-row" key={session.id}><span className={`session-check ${session.completed ? 'done' : ''}`}>{session.completed && <Check size={10} />}</span><div><strong>{session.label || 'Focus session'}</strong><small>{new Date(session.finishedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {session.plannedMinutes} min</small></div></div>) : <p className="empty-sessions">Your completed blocks will appear here.</p>}</div>
          </aside>
        </div>}

        {tab === 'notes' && <section className="page-panel">
          <div className="page-intro"><span className="eyebrow">YOUR LISTENING ARCHIVE</span><h2>A thought worth keeping.</h2><p>Moments and notes are stored locally on this computer. Spotify metadata is not archived.</p></div>
          {notes.length ? <div className="note-list">{notes.map(note => <article className="saved-note" key={note.id}><div className="saved-note-icon"><Bookmark size={17} /></div><div className="saved-note-main"><div className="saved-note-meta"><span>{formatTime(note.positionMs)}</span><span>·</span><time>{new Date(note.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time></div><p>{note.note || 'Listening moment'}</p><button className="spotify-link" onClick={() => void window.cadence.openSpotifyLink(note.spotifyUrl)}><span className="spotify-wordmark">Spotify</span><span>Open saved audio</span><ArrowUpRight size={14} /></button></div><button className="icon-button delete-note" aria-label="Delete saved moment" onClick={() => void window.cadence.deleteNote(note.id).then(() => setNotes(value => value.filter(item => item.id !== note.id)))}><Trash2 size={16} /></button></article>)}</div> : <div className="empty-panel"><div className="empty-disc"><Bookmark size={24} /></div><h3>No moments saved yet</h3><p>While music is playing, add a thought from the listening room. Your note links back to Spotify.</p><button className="button button-secondary" onClick={() => setTab('studio')}>Return to listening room</button></div>}
        </section>}

        {tab === 'settings' && <section className="page-panel settings-layout">
          <div className="page-intro"><span className="eyebrow">YOUR DEVICE, YOUR DATA</span><h2>Preferences</h2><p>CadenceDeck is a local desktop companion. It controls your Spotify Connect devices and keeps your personal notes on this computer.</p></div>
          <div className="settings-card">
            <div className="settings-card-heading"><div className="settings-icon"><Headphones size={18} /></div><div><h3>Spotify connection</h3><p>Authorize a personal Spotify Developer app with the minimum playback scopes.</p></div><div className={`status-tag ${auth.connected ? 'on' : ''}`}><i />{auth.connected ? 'CONNECTED' : 'NOT CONNECTED'}</div></div>
            <label className="field-label" htmlFor="spotify-client-id">SPOTIFY CLIENT ID</label>
            <div className="client-id-row"><input id="spotify-client-id" className="field-input" value={clientId} maxLength={128} onChange={event => setClientId(event.target.value)} placeholder="Paste your Developer Dashboard Client ID" autoComplete="off" /><button className="button button-secondary" onClick={() => void saveClientId()} disabled={savingClientId || !clientId.trim()}>{savingClientId ? <LoaderCircle className="spin" size={15} /> : 'Save ID'}</button></div>
            <div className="redirect-block"><span>REDIRECT URI</span><code>http://127.0.0.1:43821/callback</code><button className="copy-button" onClick={() => { void navigator.clipboard.writeText('http://127.0.0.1:43821/callback'); setNotice('Redirect URI copied.'); }}>Copy</button></div>
            <div className="settings-actions"><button className="button button-primary" onClick={() => void connect()} disabled={connecting || !auth.hasClientId}>{connecting ? <><LoaderCircle size={15} className="spin" /> Waiting for Spotify…</> : <><ArrowUpRight size={15} /> Connect Spotify</>}</button>{auth.connected && <button className="button button-danger" onClick={() => void disconnect()}>Disconnect &amp; wipe data</button>}</div>
            {authError && <div className="inline-error">{authError}</div>}
            <div className="notice-text"><CircleHelp size={15} /><span>Sign-in uses OAuth 2.0 PKCE. Tokens are encrypted with your operating system’s secure storage. CadenceDeck does not stream audio or store Spotify track metadata.</span></div>
          </div>
          <div className="settings-card policy-card"><div className="settings-card-heading"><div className="settings-icon"><Activity size={18} /></div><div><h3>Built as a companion</h3><p>CadenceDeck adds focus sessions and personal timestamp notes to your listening routine. Spotify remains the music service and catalog.</p></div></div><div className="policy-points"><div><span className="policy-check"><Check size={12} /></span><span>Playback uses your existing Spotify Connect devices.</span></div><div><span className="policy-check"><Check size={12} /></span><span>Spotify items include attribution and a direct link back.</span></div><div><span className="policy-check"><Check size={12} /></span><span>No Spotify audio or account data is sent to Vercel.</span></div></div></div>
          <div className="settings-footer"><span>CadenceDeck 0.1.0 · Local companion build</span><span>Spotify is a trademark of Spotify AB. CadenceDeck is independent and not endorsed by Spotify.</span></div>
        </section>}
        <footer className="app-footer"><span>CADENCEDECK · A LISTENING COMPANION</span><span>Spotify is a trademark of Spotify AB. Independent project.</span></footer>
      </main>
      {notice && <div className="toast"><Check size={15} />{notice}</div>}
    </div>
  );
}

function MiniPlayer({ playback, onCommand, onClose }: { playback: PlaybackSnapshot; onCommand: (command: Parameters<typeof window.cadence.command>[0]) => Promise<void>; onClose: () => void }) {
  return <div className="mini-window">
    <div className="mini-top"><div className="mini-brand"><span className="mini-brand-dot" />CADENCEDECK</div><button aria-label="Close mini player" onClick={onClose}><X size={15} /></button></div>
    {playback ? <>
      <div className="mini-track">{playback.track.imageUrl ? <img src={playback.track.imageUrl} alt={`Album artwork for ${playback.track.name}`} /> : <div className="mini-art"><Music2 size={17} /></div>}<div className="mini-track-copy"><strong title={playback.track.name}>{playback.track.name}</strong><span>{playback.track.artists.join(', ') || 'Spotify audio'}</span><button onClick={() => void window.cadence.openSpotifyLink(playback.track.spotifyUrl)}><span className="spotify-wordmark">Spotify</span> · Open track <ArrowUpRight size={11} /></button></div></div>
      <div className="mini-controls"><button aria-label="Previous track" onClick={() => void onCommand({ type: 'previous' })}><SkipBack size={15} fill="currentColor" /></button><button className="mini-play" aria-label={playback.isPlaying ? 'Pause' : 'Play'} onClick={() => void onCommand({ type: 'toggle' })}>{playback.isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button><button aria-label="Next track" onClick={() => void onCommand({ type: 'next' })}><SkipForward size={15} fill="currentColor" /></button><span className="mini-spacer" /><span className="mini-device"><Headphones size={12} />{playback.device?.name || 'Spotify'}</span></div>
      <div className="mini-progress"><span style={{ width: `${Math.min(100, playback.track.durationMs ? playback.progressMs / playback.track.durationMs * 100 : 0)}%` }} /></div>
    </> : <div className="mini-empty"><Music2 size={20} /><span>Start playback in Spotify</span></div>}
  </div>;
}
