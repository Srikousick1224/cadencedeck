# CadenceDeck

<p align="center">
  <strong>A little more room to listen and think.</strong><br>
  A Windows desktop companion that pairs Spotify Connect with quiet focus blocks and timestamped personal notes.
</p>

<p align="center">
  <a href="https://cadencedeck.vercel.app"><img alt="Project overview" src="https://img.shields.io/badge/project-overview-d7a95d?style=for-the-badge&labelColor=202128"></a>
  <a href="#quick-start"><img alt="Quick start" src="https://img.shields.io/badge/get-started-Windows-779b86?style=for-the-badge&labelColor=202128"></a>
  <a href="#how-it-works"><img alt="Electron and React" src="https://img.shields.io/badge/Electron-React-8898bd?style=for-the-badge&labelColor=202128"></a>
  <a href="#privacy--security"><img alt="Local-first notes" src="https://img.shields.io/badge/notes-stay%20on%20device-c99a76?style=for-the-badge&labelColor=202128"></a>
</p>

<p align="center">
  <a href="#what-you-can-do">Features</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#privacy--security">Privacy</a> ·
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <img src="assets/cadencedeck-readme.svg" width="100%" alt="Illustration of the CadenceDeck listening room and focus timer">
</p>

<p align="center"><sub>Illustrative product artwork, not a live screenshot.</sub></p>

> [!NOTE]
> **CadenceDeck is a Spotify companion, not a Spotify replacement.** Spotify plays the music on your chosen device; CadenceDeck adds playback controls, a focus timer, and your own listening notes.

## What you can do

| | Feature | What it adds |
|:--:|---|---|
| ◉ | **Spotify Connect controls** | See current playback and devices; play or pause, skip, seek, adjust volume, toggle shuffle or repeat, and transfer playback. |
| ◷ | **Focus blocks** | Set a gentle visual timer, name the session, pause or resume it, and review completed blocks. No alarm when time is up. |
| ⌁ | **Timestamp notes** | Keep a thought at the current point in a track, then open that moment in Spotify later. |
| ⤢ | **Floating mini-player** | Keep essential playback controls nearby while you work. |
| ⌘ | **Desktop controls** | Use the system tray and operating-system media keys. |
| ⌫ | **Disconnect & wipe** | Clear CadenceDeck's local sign-in data, notes, focus history, and saved Client ID from the app. |

<p align="center"><a href="#quick-start"><strong>Set up the desktop app ↓</strong></a> &nbsp;·&nbsp; <a href="https://cadencedeck.vercel.app">Open the project overview ↗</a></p>

## Quick start

<details open>
<summary><strong>Run CadenceDeck locally</strong> — four short steps</summary>

### 1. Get the source

Requires **Node.js 24+** and npm.

~~~bash
git clone https://github.com/Srikousick1224/cadencedeck.git
cd cadencedeck
npm install
npm run dev
~~~

### 2. Create a Spotify app

In the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), create an app and copy its **Client ID**. CadenceDeck uses OAuth Authorization Code with PKCE, so **no client secret belongs in this app**.

### 3. Register the callback

Add this exact Redirect URI in the Spotify app settings:

~~~text
http://127.0.0.1:43821/callback
~~~

### 4. Connect from CadenceDeck

Open **Settings**, enter the Client ID, choose **Connect Spotify**, and approve access in your browser. Leave an eligible Spotify Connect device available for playback control.

<details>
<summary><strong>Optional: configure the Client ID in .env</strong></summary>

Copy <code>.env.example</code> to <code>.env</code>, then set <code>SPOTIFY_CLIENT_ID</code> to your public Client ID. You can also enter it in the app's Settings screen. Never add a Spotify client secret to this project.

</details>

</details>

## How it works

The desktop window never receives Spotify tokens directly. The React interface talks to a small typed Electron bridge; the main process handles OAuth, Spotify API calls, and local storage.

~~~mermaid
flowchart LR
  person["You"] --> ui["React desktop UI"]
  ui <-->|"typed, allowlisted IPC"| bridge["Preload bridge"]
  bridge <--> main["Electron main process"]
  main -->|"PKCE sign-in"| browser["System browser"]
  browser <-->|"loopback callback"| main
  main <-->|"playback state and controls"| api["Spotify Web API"]
  api <-->|"Spotify Connect"| device["Your Spotify app or device"]
  main --> local["On-device notes, sessions, and Client ID"]
  main --> secure["Tokens encrypted with OS safeStorage"]
~~~

### Desktop stack

- **Electron + React + TypeScript** for the Windows desktop app.
- **OAuth 2.0 Authorization Code with PKCE** through the system browser and a loopback callback.
- **Spotify Web API** for current playback, devices, and Connect controls.
- **Electron safeStorage** to encrypt sign-in tokens using operating-system secure storage.
- **Local app data** for your notes, focus sessions, and public Client ID.

## Privacy & security

- The renderer runs with context isolation, sandboxing, and Node integration disabled.
- Spotify tokens stay in Electron's main process and are encrypted with OS secure storage. Sign-in is refused if secure storage is unavailable.
- Your note text and focus history stay in the local CadenceDeck data file. A saved moment contains its note, timestamp, Spotify track URI, and Spotify link; CadenceDeck does not archive track titles or album art in your notes.
- The Vercel project page is static. It does not receive Spotify tokens, account details, or local notes.
- **Disconnect & wipe** removes the local CadenceDeck data file, including notes, sessions, Client ID, and tokens.

<details>
<summary><strong>Spotify permissions used</strong></summary>

CadenceDeck requests only these playback-related scopes:

| Scope | Why it is needed |
|---|---|
| <code>user-read-currently-playing</code> | Show the item currently playing. |
| <code>user-read-playback-state</code> | Read playback state and available devices. |
| <code>user-modify-playback-state</code> | Send playback controls and transfer playback. |

Spotify controls API availability, eligible devices, account requirements, and app access tiers. See the current [Spotify access tier documentation](https://developer.spotify.com/business/documentation/web-api/concepts/access-tiers) and [Developer Policy](https://developer.spotify.com/policy).

</details>

## Build & verify

~~~bash
npm test
npm run build
~~~

To package the Windows installer:

~~~bash
npm run package:win
~~~

The installer is written to <code>release/CadenceDeck Setup 0.1.0.exe</code>. Spotify account access and real-device playback require your own Spotify app credentials and an eligible account/device.

## FAQ

<details>
<summary><strong>Does CadenceDeck stream music?</strong></summary>

No. Spotify plays audio in its own app or on a Spotify Connect device. CadenceDeck controls that playback and links saved moments back to Spotify.

</details>

<details>
<summary><strong>Can it browse Spotify's catalog, playlists, or saved library?</strong></summary>

No. The app is intentionally scoped to a listening companion: playback controls, focus sessions, and personal notes.

</details>

<details>
<summary><strong>Why does Spotify sign-in or playback depend on my account?</strong></summary>

Spotify determines which developer apps and playback features are available for each account and access tier. Check Spotify's [current access tier guidance](https://developer.spotify.com/business/documentation/web-api/concepts/access-tiers) if an endpoint or sign-in is unavailable.

</details>

<details>
<summary><strong>Does Vercel host the desktop app?</strong></summary>

No. Vercel serves the static project overview at [cadencedeck.vercel.app](https://cadencedeck.vercel.app). The Electron desktop runtime is built and installed on Windows.

</details>

## Project notes

- [REA source investigation and self-audit](docs/REA_EVIDENCE_REPORT.md)
- [CadenceDeck overview](https://cadencedeck.vercel.app)
- [Spotify redirect URI requirements](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri)

## Attribution

Spotify is a trademark of Spotify AB. CadenceDeck is an independent project and is not endorsed by Spotify. The desktop interaction patterns were studied from the MIT-licensed [Vinyl Tray Player](https://github.com/mohammadrezasmz2/vinyl-tray-player); CadenceDeck is a new implementation and does not include that project's source code or assets.


