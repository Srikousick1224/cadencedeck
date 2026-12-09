# REA Evidence Report

## Scope and method

The authorized reference is [`mohammadrezasmz2/vinyl-tray-player`](https://github.com/mohammadrezasmz2/vinyl-tray-player), checked out at commit `dee66131ec83f9827867980cfbbd6709c35d9da4`. Its `package.json` declares MIT, and its `LICENSE` contains the standard MIT permission and notice requirements. The analysis was limited to this open-source repository; no Spotify app, binary, or DRM was inspected.

The REA MCP tools were not present in this Codex session. Following the installed REA skill’s recovery guidance, I used the installed REA CLI against the authorized source and inspected the resulting evidence with REA. The focused pass selected `main.js`, `preload.js`, `lib/ipc.cjs`, `lib/settings.cjs`, `lib/media.cjs`, and `renderer/renderer.js`. REA reported 6 parsed JavaScript files, 12,041 AST nodes, 107 findings, and 0 parse failures. Parent evidence: `ev_daa7b3fdca0d4ed982aaef81991c34d1efeccd128191dca0e05a24b9db9141ef`; artifact digest: `3d4325293bb425898030a258cae6b05fde2902c99aaa99d6c8479d60a309f777`.

REA’s static graph and source observations were checked against the cited source lines below. These are source-level findings, not runtime verification.

## Entry and process flow

1. `package.json:8,17-18` names `main.js` as the Electron entry and starts it with `electron .`.
2. `main.js:3-17` imports Electron’s main-process APIs, local settings/media helpers, and the IPC sender guard. It registers privileged `app:` and `media:` schemes at `main.js:64-67`.
3. The main process takes a single-instance lock, handles a second launch/file-open, and waits for `app.whenReady()` (`main.js:362-404`). It registers a restricted `app://vinyl` resource handler for three renderer assets (`main.js:372-383`), restores authorized local media (`main.js:384-385`), then creates the window and tray (`main.js:393-397`).
4. `createWindow()` attaches `preload.js`, uses `app://vinyl/index.html`, and sets `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true` (`main.js:75-101`). Window-open, navigation, and webview attachment are blocked (`main.js:98-100`).
5. The renderer consumes the bridge as `api` and subscribes to `folder-changed` and `play-file` (`renderer/renderer.js:397-398`). The complete renderer-to-main IPC topology is listed below.

## IPC channel topology

All entries below are explicit string channels in the selected source. Main-process handlers are wrapped by `handleIpc()` (`main.js:246-250`), which rejects a sender unless it is the live window’s exact main frame at `app://vinyl/index.html` (`lib/ipc.cjs:3-7`).

| Direction | Channel | Preload API | Main-process endpoint |
|---|---|---|---|
| Renderer → main, invoke | `get-state` | `getState` | `main.js:253-271` |
| Renderer → main, invoke | `list-tracks` | `listTracks` | `main.js:272-275` |
| Renderer → main, invoke | `track-meta` | `trackMeta(file)` | `main.js:276-280` |
| Renderer → main, invoke | `pick-folder` | `pickFolder` | `main.js:281` |
| Renderer → main, invoke | `set-setting` | `setSetting(key, value)` | `main.js:282-294` |
| Renderer → main, invoke | `open-current-folder` | `openCurrentFolder` | `main.js:359` |
| Renderer → main, invoke | `pick-background` | `pickBackground` | `main.js:302-327` |
| Renderer → main, invoke | `clear-background` | `clearBackground` | `main.js:333-339` |
| Renderer → main, invoke | `pick-tracks` | `pickTracks` | `main.js:340-357` |
| Renderer → main, invoke | `get-pending-file` | `getPendingFile` | `main.js:358` |
| Renderer → main, invoke | `set-pinned` | `setPinned(value)` | `main.js:295-301` |
| Renderer → main, send | `hide-window` | `hideWindow` | `main.js:360` |
| Main → renderer, event | `folder-changed` | `onFolderChanged(callback)` | `main.js:233-237` |
| Main → renderer, event | `play-file` | `onPlayFile(callback)` | `main.js:47-62`; `main.js:366-370` |

`preload.js:4-20` exposes these narrow methods through `contextBridge.exposeInMainWorld('vinyl', …)`. `mediaUrl()` constructs a `media://local/…` URL and is not an IPC channel. `main.js` registers the media protocol handler (`main.js:383`), and `lib/media.cjs:83-143` restricts requests to allowed, resolved files and streams bounded byte ranges.

REA did **not** prove this bridge graph. Its Electron boundary summary counters were zero because the conditional Electron loader identity remained unknown; the source-level mapping above was manually correlated. REA also flags unresolved dynamic IPC expressions and potentially competing/unowned IPC handlers as analysis limits. It would be inaccurate to call these REA-confirmed connections.

## Desktop OS integration

- A fixed `360 × 476` frameless, transparent, always-on-top popup is created in `main.js:75-96`. It is repositioned near the tray/work-area edge (`main.js:111-129`), hides on blur unless pinned or a dialog is open (`main.js:103-105`), and hides instead of closing (`main.js:106-108`).
- The tray icon and context menu are created in `main.js:148-178`. The menu can open the app, select a music folder, toggle Windows startup when packaged, or quit. Tray click toggles the window.
- The app registers a single-instance lock and accepts an audio file passed to the initial or second process (`main.js:37-62,362-402`).
- Persisted `pinned` state is restored and applied (`main.js:27-28,295-301,394-395`), but window bounds, size, and position are not persisted. The reference has no separate mini-player window and no `globalShortcut`/OS media-key registration in the analyzed sources. The tray menu itself has no playback controls.

## State and storage boundaries

- `electron-store` named `vinyl-settings` stores normalized settings in Electron’s user-data area (`main.js:20-28`). Defaults include folder, favorites, volume, playback preferences, theme, last track, ambience, EQ, and pinned state (`lib/settings.cjs:3-11`). Validation is explicit (`lib/settings.cjs:12-39`), and the `set-setting` handler only accepts editable keys and verifies saved paths (`main.js:282-294`).
- Track metadata is read on demand from local files with `music-metadata` (`main.js:206-223`); this source shows no persistent metadata cache. Background images are copied into user data and their paths are stored (`main.js:302-331`).
- `MediaAccess` allow-lists explicitly selected/scanned audio, resolves real paths, and serves only allow-listed audio or the selected background (`lib/media.cjs:27-60,83-143`). The renderer receives media URLs, not unrestricted filesystem APIs.
- The reference has no OAuth tokens or other auth secrets. It does not use Electron `safeStorage`; therefore secret encryption is not a feature to copy as-is.

## Patterns to keep and improvements for CadenceDeck

Keep the narrow preload bridge, isolation/sandbox settings, exact main-frame sender check, validated setting writes, allow-listed media protocol, explicit single-instance lifecycle, and deliberate tray behavior. In CadenceDeck, add compile-time types for every IPC payload/response and channel, return unsubscribe functions for event listeners, validate all untrusted inputs at the main-process boundary, and keep credentials in the main process using OS-backed `safeStorage`. Keep local focus notes/history distinct from Spotify content and provide a one-action disconnect-and-wipe path.

The reference does not implement Spotify, OAuth, a second player window, or global media keys; those are new features, not recovered patterns. CadenceDeck is scoped as a distinct focus and playback companion: Spotify metadata/playback actions should use supported Spotify APIs and clearly attributed links, while the app adds independent focus-timer and timestamp-note value. Spotify’s policy published on Dec 8, 2026 says apps must add independent value and may not mimic or replace Spotify’s core experience without prior written permission; the updated policy applies to existing developers from Jan 7, 2027 ([Spotify policy](https://developer.spotify.com/policy), [Dec 8 developer update](https://developer.spotify.com/blog/2026-12-08-updates-to-spotify-for-developers)).

## REA limitations

- The pass intentionally selected 6 of 19 inventoried relevant files; 13 were outside analysis scope. The artifact digest covers the repository identity, but relationships through unselected files remain unknown.
- REA reports 13 application unknowns and 4,560 semantic unknowns. Its graph coverage is partial. Conditional Electron findings were retained but excluded from proven boundary counters.
- REA parses source as inert text. It does not establish runtime execution, complete authorization behavior, or actual Spotify service behavior. Dynamic IPC names and ambiguous handler ownership may remain unresolved.
- These limits are carried forward in the implementation audit: any claim about build-time or runtime connectivity will be grounded in code and verification results, not inferred from this reference analysis.
