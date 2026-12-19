# WhatsApp Trigger Engine

This Windows app uses TypeScript and WhiskeySockets/Baileys to trigger a local action when
a specific sender messages your linked WhatsApp account. The example configuration displays
a 1,024-byte envelope image for three seconds. You can also print `MESSAGE DETECTED` in the terminal.

## Run the portable Windows app

[Download v0.4.2 for Windows 10/11 x64](https://github.com/PandhareSuraj/WhatsApp-early-message-trigger/releases/download/v0.4.2/WhatsApp-Trigger-Portable.exe)
or see the [release notes and checksum](https://github.com/PandhareSuraj/WhatsApp-early-message-trigger/releases/tag/v0.4.2).
The portable EXE includes its runtime and alert image. No Node.js installation or PowerShell is required.

1. Close earlier versions and open the new EXE. Scan the fresh QR using **WhatsApp → Linked
   devices → Link a device** on the receiving phone. Keep the QR private.
2. After linking, enter the sender number with the country code under **Sender and action settings**.
   Select **Text**, **Image** or **Left click**. For clicks, select a screen and use **Save & preview**.
3. Choose **Start monitoring** or **Start click monitoring**. Keep the app open or minimized.

Upgrading from v0.4.1 preserves the local profile. A new PC or an upgrade from v0.4.0
or earlier needs its own QR scan and sender setup. See [second-PC setup](SECOND-PC-SETUP.md) for details.

## Status

Implemented and automated-testable:

- exact `baileys@7.2.4` dependency and source analysis;
- QR linked-device authentication and persistent auth state;
- one persistent socket with reconnection, status, graceful stop, and logout support;
- supported `messages.upsert` detection with history/outgoing rejection;
- PN JID and confirmed LID-to-PN sender verification;
- bounded in-memory deduplication;
- text, preloaded image, Windows left click, preloaded sound, local event, asynchronous API, and custom actions;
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

The Windows EXE uses a device-bound profile in `%LOCALAPPDATA%\WhatsAppTriggerEngineLocal`.
After a logout, choose **Link this PC** to request a new QR. Replacing a local login
requires confirmation when the app has a saved session. This keeps the local sender and
position settings. Unlink retired sessions from your phone's **Linked devices** list.

### Position an alert

Use **Popup position** while monitoring. Select a screen, click the small screen diagram
or enter **X from left** and **Y from top**, then click **Save & preview**. The coordinates
refer to the top-left corner of the popup, in physical pixels from that screen's top-left.
The panel shows the detected resolution, Windows scaling, alert size and safe ranges.
It avoids the taskbar. Fractional scaling can round a position to a nearby pixel.
Choose **Center** and **Save & preview** to center it in the usable area.

The position is kept in `trigger.popupPosition` with numeric `displayId`, `x` and `y` fields.
Without a saved position, or if that screen is disconnected, the popup centers on the primary
screen. Use **Stop monitoring → Trigger action → Image** to switch
from text to the envelope, then **Start monitoring**. **Test trigger** uses the saved position.
Previews leave the detection count unchanged.

### Click at a screen position on Windows x64

1. Choose **Stop monitoring**, then **Trigger action → Left click**. Confirm the target phone
   number, including the country code, under **Sender and action settings**.
2. Select the screen. Enter X from the left and Y from the top in physical pixels, or click the
   map to choose a point. The top-left pixel is (0, 0). A 1920 × 1080 screen accepts X from
   0 to 1919 and Y from 0 to 1079. The full screen includes the taskbar.
3. Choose **Preview point** to show a green crosshair with a yellow center for five seconds.
   **Save & preview** also saves the coordinates. Both work before you enter a sender.
   Neither preview moves your pointer or sends a click.
4. Put a harmless test window under that point, move the panel out of the way, then choose
   **Start click monitoring**. Wait for **Open**. Each new verified direct message moves
   the pointer and sends one left click. The pointer stays at that position.
5. Choose **Stop monitoring** before moving windows. When shown as available, **Ctrl+Shift+F8**
   also stops click monitoring from another window.

**The click goes to whatever is under the pointer at that moment.** Only use a position where
an unexpected click would be harmless. An application can move, lose focus or ignore input.
The count tracks clicks Windows accepted. Closely spaced messages can be interpreted by
the receiving application as a double click.

The app keeps `trigger.clickPosition` separate from `trigger.popupPosition`. Each stores a
numeric `displayId`, `x` and `y`. Click mode always waits for manual Start after launch, even
with `--monitor`. Locking the PC, suspending or changing the display layout stops it.
Review the point before restarting. Clicks skipped while a mouse button or modifier is held
are never replayed.

## Configuration

Edit `config.json`. The target is digits-only after normalization. `experimental` is accepted
but visibly falls back to `standard` until the version-locked internal hook passes authorized
parity testing. Image files must be PNG/WebP and no larger than 1024 bytes by default.

Do not run two processes against one `auth/` directory. Do not share session files, QR codes,
or detection logs. The Windows build reads only the neutral `config.example.json` template
for its initial defaults. It never imports a developer profile or an older roaming login.
The source CLI and development desktop continue to use the paths in your local `config.json`.

## Commands

- `npm run dev` — CLI directly from TypeScript
- `npm run build` — compile
- `npm start` — compiled CLI
- `npm test` — automated synthetic tests
- `npm run check` — type-check and tests
- `npm run desktop` — build and launch Electron
- `npm run test:profile` — check Windows profile isolation and relinking offline
- `npm run package:windows` — create `release/portable/WhatsApp-Trigger-Portable.exe` on Windows x64

See [ARCHITECTURE.md](ARCHITECTURE.md), [PERFORMANCE.md](PERFORMANCE.md),
[TESTING.md](TESTING.md), and [SECURITY.md](SECURITY.md).
