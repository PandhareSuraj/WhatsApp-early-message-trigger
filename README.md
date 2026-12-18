# WhatsApp Trigger Engine

This Windows app uses TypeScript and WhiskeySockets/Baileys to trigger a local action when
a specific sender messages your linked WhatsApp account. The example configuration displays
a 1,024-byte envelope image for three seconds. You can also print `MESSAGE DETECTED` in the terminal.

## Run the portable Windows app

If you have a personal build, copy **WhatsApp-Trigger-Portable.exe** to a Windows 10/11 x64
PC and double-click it. On the receiving phone, open WhatsApp → **Linked devices → Link a
device** and scan the QR. Monitoring starts automatically. Keep the window open or minimized.
The EXE includes its own runtime, alert image and configured sender. Keep it private.
See [second-PC setup](SECOND-PC-SETUP.md) for details.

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

## Build from source on Windows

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

In the portable app, each Windows user has a private profile in the `portable` subfolder of
Electron's user-data directory. To save a change, stop monitoring, edit the settings, then
click **Start monitoring**. Each launch reuses the saved settings and linked session.

### Position an alert

Use **Popup position** while monitoring. Select a screen, click the small screen diagram
or enter **X from left** and **Y from top**, then click **Save & preview**. The coordinates
refer to the top-left corner of the popup, in physical pixels from that screen's top-left.
The panel shows the detected resolution, Windows scaling, alert size and safe ranges.
It avoids the taskbar. Fractional scaling can round a position to a nearby pixel.
Choose **Center** and **Save & preview** to center it in the usable area.

The position is kept in `trigger.popupPosition` with numeric `displayId`, `x` and `y` fields.
Without a saved position, or if that screen is disconnected, the popup centers on the primary
screen. Use **Stop monitoring → Sender and popup settings → Popup type → Image** to switch
from text to the envelope, then **Start monitoring**. **Test trigger** uses the saved position.
Previews leave the detection count unchanged.

## Configuration

Edit `config.json`. The target is digits-only after normalization. `experimental` is accepted
but visibly falls back to `standard` until the version-locked internal hook passes authorized
parity testing. Image files must be PNG/WebP and no larger than 1024 bytes by default.

Do not run two processes against one `auth/` directory. Do not share session files, QR codes,
or detection logs. The Windows packaging command uses the sender from your local `config.json`
and the standard image settings from `config.example.json`. The sender is readable inside the
EXE. Distribute your personal build only to trusted recipients.

## Commands

- `npm run dev` — CLI directly from TypeScript
- `npm run build` — compile
- `npm start` — compiled CLI
- `npm test` — automated synthetic tests
- `npm run check` — type-check and tests
- `npm run desktop` — build and launch Electron
- `npm run package:windows` — create `release/portable/WhatsApp-Trigger-Portable.exe` on Windows x64

See [ARCHITECTURE.md](ARCHITECTURE.md), [PERFORMANCE.md](PERFORMANCE.md),
[TESTING.md](TESTING.md), and [SECURITY.md](SECURITY.md).
