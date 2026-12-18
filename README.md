# WhatsApp Trigger Engine

This Windows app uses TypeScript and WhiskeySockets/Baileys to trigger a local action when
a specific sender messages your linked WhatsApp account. The example configuration displays
a 1,024-byte envelope image for three seconds. You can also print `MESSAGE DETECTED` in the terminal.

## Status

Implemented and automated-testable:

- exact `baileys@7.2.4` dependency and source analysis;
- QR linked-device authentication and persistent auth state;
- one persistent socket with reconnection, status, graceful stop, and logout support;
- supported `messages.upsert` detection with history/outgoing rejection;
- PN JID and confirmed LID-to-PN sender verification;
- bounded in-memory deduplication;
- text, preloaded image, preloaded sound, local event, asynchronous API, and custom actions;
- monotonic instrumentation, CSV export, and summary statistics;
- optional Electron control panel and reusable hidden popup.

Still requires real-world validation:

- authorized-account integration tests and LID observations;
- experimental post-decryption hook parity tests (experimental mode currently falls back);
- 100 controlled mobile-notification comparison trials;
- physical display timing with a shared reference.

## Requirements

- Windows 10/11
- Node.js 20 or newer (tested locally with Node.js 24.15.0)
- an authorized WhatsApp account capable of linking a device

## Install on Windows

Run these commands in PowerShell from a private, local folder with Git installed.

```powershell
git clone https://github.com/PandhareSuraj/WhatsApp-early-message-trigger.git
Set-Location .\WhatsApp-early-message-trigger
Copy-Item .\config.example.json .\config.json
notepad.exe .\config.json
```

Replace the example `whatsapp.targetNumber` with the sender's full number including the
country code, using digits only. Save the file. Keep `config.json` private. On an existing
installation, keep your current file and skip the copy step.

```powershell
npm.cmd ci --include=dev
npm.cmd run check
npm.cmd run build
npm.cmd start
```

In image mode, `npm.cmd start` opens the desktop panel and starts monitoring. Scan the QR
using **Linked devices → Link a device** on the receiving phone. Wait for **Connection = open**
and **Monitoring = yes**. Use **Stop monitoring** to disconnect. Each PC needs its own session.
See the [second-PC guide](SECOND-PC-SETUP.md) for a walkthrough and troubleshooting.

## Terminal mode

For terminal output set `trigger.type` to `text` in `config.json` before starting. Scan the
terminal QR when prompted. Stop with Ctrl+C. The CLI exports a CSV only when real detections
were recorded.

To use another configuration:

```powershell
npm.cmd start -- "C:\path\to\config.json"
```

## Desktop control panel

```powershell
npm.cmd run desktop
```

The window provides connection state, target number, standard/experimental selection, text or
image popup selection, start, stop, test, detection count, latest latency, and report export.
The popup window is created once, kept hidden, and shown without focus when triggered.

In the packaged application, the editable configuration and auth folder live under Electron's
per-user application-data directory, not inside the read-only application archive.

## Configuration

Edit `config.json`. The target is digits-only after normalization. `experimental` is accepted
but visibly falls back to `standard` until the version-locked internal hook passes authorized
parity testing. Image files must be PNG/WebP and no larger than 1024 bytes by default.

Do not run two processes against one `auth/` directory. Do not share session files, QR codes,
or detection logs. The Windows packaging command embeds `config.json`, so use example settings
in a clean checkout for any build you intend to share.

## Commands

- `npm run dev` — CLI directly from TypeScript
- `npm run build` — compile
- `npm start` — compiled CLI
- `npm test` — automated synthetic tests
- `npm run check` — type-check and tests
- `npm run desktop` — build and launch Electron
- `npm run package:windows` — create a portable Windows artifact under `release/`

See [ARCHITECTURE.md](ARCHITECTURE.md), [PERFORMANCE.md](PERFORMANCE.md),
[TESTING.md](TESTING.md), and [SECURITY.md](SECURITY.md).
