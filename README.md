# CadenceDeck

CadenceDeck is a focused desktop companion for Spotify listening sessions. It adds a visual focus timer and timestamped personal notes while your existing Spotify app or device handles playback.

It is not a Spotify replacement: CadenceDeck has no streaming engine, catalog browser, playlist manager, or saved-library browser. It controls Spotify Connect playback and links Spotify items back to Spotify.

[View the CadenceDeck project overview](https://cadencedeck.vercel.app).

## What it does

- Connects through Spotify OAuth 2.0 Authorization Code with PKCE.
- Shows current playback and Spotify Connect devices; supports play/pause, previous/next, seek, volume, shuffle, repeat, and device transfer.
- Adds a floating mini-player, tray controls, and OS media keys.
- Saves your own timestamp notes and visual focus-session history locally.
- Encrypts access and refresh tokens with Electron safeStorage.
- Includes a one-action Disconnect & wipe data control.

Spotify content shown by the app is attributed to Spotify and linked to the matching Spotify item. Album images are displayed as received. CadenceDeck does not store track titles or album art in its local notes.

## Run the desktop app

Requirements: Node.js 24+ and npm.

    cd cadencedeck
    npm install
    npm run dev

You can put your Spotify Developer Client ID in .env as SPOTIFY_CLIENT_ID=..., or enter it in Settings in the app. The Client ID is public; do not put a client secret in this project. Register this exact redirect URI in your Spotify Developer Dashboard:

    http://127.0.0.1:43821/callback

Then use Connect Spotify in Settings and approve the requested playback scopes. OAuth opens in your system browser and returns through the loopback callback.

Build the Electron app with:

    npm run build

Create a Windows installer with:

    npm run package:win

Spotify account access, playback devices, Premium requirements, and API endpoints are controlled by Spotify and can vary by account and access tier. Personal-tier apps currently have a limit of the app owner plus up to five added users. A public product or broader user access requires Spotify Business tier review and business verification. Review Spotify’s [access tiers](https://developer.spotify.com/business/documentation/web-api/concepts/access-tiers), [Developer Policy](https://developer.spotify.com/policy), and [redirect URI rules](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri).

## Vercel preview

The site/ directory is a static project overview for Vercel. The Electron desktop runtime cannot run on Vercel; the deployed page explains the desktop app and links to the source. No Spotify account data or tokens are sent to that site.

## Storage and security

The Electron renderer runs with contextIsolation: true, nodeIntegration: false, and sandbox: true. It receives a typed window.cadence bridge. OAuth tokens remain in the main process and are encrypted with OS secure storage. Personal notes, focus history, and the public Client ID are stored in the local CadenceDeck data file under Electron's user-data directory. Disconnect & wipe data removes that file.

If OS secure storage is unavailable, sign-in is refused rather than writing plaintext tokens. If Spotify returns invalid_grant, cached tokens are removed so the user can reconnect.

## Verification

    npm test
    npm run build

The REA source investigation and self-audit notes are in docs/REA_EVIDENCE_REPORT.md.

## Attribution

Spotify is a trademark of Spotify AB. CadenceDeck is an independent project and is not endorsed by Spotify. The reference desktop patterns were studied from the MIT-licensed [Vinyl Tray Player](https://github.com/mohammadrezasmz2/vinyl-tray-player); this project is a new implementation and does not include its source or assets.
