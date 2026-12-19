# WhatsApp Trigger Engine on a second Windows PC

The example settings watch incoming direct messages from one sender. Link the account that **receives** those messages. Sending from that same linked account will be ignored.

## Use the single EXE on Windows 10/11 x64

1. [Download WhatsApp-Trigger-Portable.exe v0.4.2](https://github.com/PandhareSuraj/WhatsApp-early-message-trigger/releases/download/v0.4.2/WhatsApp-Trigger-Portable.exe)
   on the new PC. It includes the runtime and alert image. No Node.js installation or PowerShell is needed.
2. Close any older version and open the downloaded file. On a new PC, the app starts with
   **Not configured** and requests a fresh QR. If you have already linked v0.4.1 on this PC,
   v0.4.2 keeps your local login and settings. Skip the QR step if already linked.
3. On the phone that receives messages, open WhatsApp → **Linked devices → Link a device**.
   Scan the new PC's QR privately. Linking alone does not enable any triggers.
4. Enter the sender's full phone number with country code, digits only. Choose **Image** or
   **Text** and select **Start monitoring**. For a mouse click, follow the instructions below.
5. Wait for **Open** and **Monitoring = yes**. Test with a new direct message from your chosen
   sender. Leave the app open or minimized. On this PC, later launches reuse this Windows
   user's saved session.

### If the session expired or you want to change accounts

Stop monitoring and select **Link this PC** or **Link again**. Confirm if prompted and
scan the fresh QR. The app replaces only the login for the current Windows user on this PC.
It keeps your local sender and positions. Review **Linked devices** on your phone and remove
any retired or unrecognized links. This app does not revoke logins remotely.

Copy only the EXE between PCs. The update ignores old roaming settings and credentials,
including ones that might have been copied or synchronized. You will have to configure each
PC once. The old files stay where they were. Keep the app's local data out of sync folders.

### Alert settings

Under **Popup position**, choose the screen. Click its diagram or set X and Y in pixels
from the left and top of the screen. Choose **Save & preview** to try the alert and remember
the location. You can reposition it while monitoring. Choose **Center** then **Save & preview**
to return to the middle of the usable screen.

To change the sender or alert, click **Stop monitoring**, edit **Sender and action settings**
and click **Start monitoring**. The portable app saves these changes in this Windows user's
application data. It creates its own linked session on each PC. If you retire a PC, unlink
that device in WhatsApp. Never copy the session folder.

For automatic mouse input, stop monitoring, select **Trigger action → Left
click** and choose the screen on this PC. Enter X and Y in pixels from its top-left corner.
**Preview point** shows a green crosshair with a yellow center for five seconds.
**Save & preview** also saves the coordinates. Check the target sender and put
a safe test window at the selected position before choosing **Start click monitoring**.
Every matching direct message moves the pointer and clicks the window at that point.
Use **Stop monitoring** or the displayed **Ctrl+Shift+F8** shortcut to stop. Click mode
waits for you to start it again each time the app opens.

An unsigned build can show an unknown-publisher warning. Verify the source of the file before
running it. Use the source instructions below only if you are installing from a ZIP.

## 1. Get the project for a source installation

For a fresh setup, open the [GitHub repository](https://github.com/PandhareSuraj/WhatsApp-early-message-trigger) and choose **Code → Download ZIP**. The instructions below assume the default filename `WhatsApp-early-message-trigger-main.zip`.

If you already have a private `WhatsApp-Trigger-Setup.zip` from the original PC, use the alternative extraction command in step 3. Keep that file private because it can include your configured phone number.

Leave the original PC's `auth` folder on that PC. Each computer needs its own linked-device session. Keep the new installation in a private, local folder outside OneDrive and other shared or synced folders.

## 2. Install Node.js once on the new PC

These instructions assume a 64-bit Windows PC with an internet connection. The original installation used Node.js 24.15.0.

1. Visit the [official Node.js download page](https://nodejs.org/en/download/).
2. Choose **Node.js 24 LTS**, **Windows**, **x64** and the **Windows Installer (.msi)**. Keep npm and the PATH option enabled during installation.
3. Open the folder containing the ZIP in File Explorer. Click the address bar, type `powershell` and press Enter. Use a normal PowerShell window. Run each command below separately.

```powershell
node --version
npm.cmd --version
```

Expect a Node version starting with `v24.` and an npm version number. If either command is unrecognized, reopen PowerShell after installing Node.js.

## 3. Extract, install and test

Start in the folder containing the ZIP. Use a fresh destination. If the destination already holds another installation, choose a different empty folder and use it throughout.

**For the GitHub download**, run these commands.

```powershell
Expand-Archive -LiteralPath '.\WhatsApp-early-message-trigger-main.zip' -DestinationPath "$env:LOCALAPPDATA\WhatsAppTriggerDownload"
Move-Item -LiteralPath "$env:LOCALAPPDATA\WhatsAppTriggerDownload\WhatsApp-early-message-trigger-main" -Destination "$env:LOCALAPPDATA\WhatsAppTriggerEngine"
Set-Location -LiteralPath "$env:LOCALAPPDATA\WhatsAppTriggerEngine"
Copy-Item .\config.example.json .\config.json
notepad.exe .\config.json
```

Replace the sample `whatsapp.targetNumber` with the sender's number including country code, digits only. Save the file and close Notepad.

**For a private setup ZIP**, use these commands instead. Check the existing number in `config.json` before starting.

```powershell
Expand-Archive -LiteralPath '.\WhatsApp-Trigger-Setup.zip' -DestinationPath "$env:LOCALAPPDATA\WhatsAppTriggerEngine"
Set-Location -LiteralPath "$env:LOCALAPPDATA\WhatsAppTriggerEngine"
```

**For either installation**, run these commands in the project folder.

```powershell
npm.cmd ci --include=dev
npm.cmd run check
npm.cmd run desktop
```

  Wait for each command to finish before typing the next one. Stop at the first error. The first install downloads the pinned packages and Electron. The [npm clean install command](https://docs.npmjs.com/cli/v11/commands/npm-ci/) uses the supplied lockfile. Keep the development dependencies because this project uses them for the desktop runtime, compiler and tests.

All tests should pass. The last command builds the project and opens the desktop panel. Leave PowerShell open while the panel runs. Opening `control.html` in a browser cannot start the monitor.

## 4. Preview the image and link WhatsApp

Check these settings in the panel. Scroll down to reach the buttons if needed.

| Field | Setting |
| --- | --- |
| Target phone number | The sender's full number including country code |
| Detection mode | Standard |
| Trigger action | Image |
| Image path | `assets/trigger.png` |
| Popup duration | `3000` ms for three seconds, or `1000` ms for one second |

1. Click **Test trigger**. The green envelope should appear and disappear. This preview keeps the live count unchanged.
2. Click **Start monitoring** once. Scroll to the top of the panel to see the QR.
3. On the receiving phone, open WhatsApp. On Android, tap the three-dot menu. On iPhone, open Settings. Select **Linked devices → Link a device** and scan the QR displayed on the new PC. See [WhatsApp's linking guide](https://faq.whatsapp.com/1317564962315842/).
4. Wait for **Connection = open** and **Monitoring = yes**. Never send the QR or the contents of `auth` to anyone.

## 5. Verify a real message

1. With the new PC awake and unlocked, send one fresh direct message from the configured sender to the linked receiving account.
2. Confirm that the envelope appears, **Trigger count** increases by one and **Last detection** changes. A message from another number should leave the count unchanged.
3. If needed, select **Export report** before closing the app. Reports in `logs` include identifiers and timings. Keep them private. The displayed latency ends at action dispatch and does not measure when the screen visibly changed.

## 6. Run again later

Click **Stop monitoring** before closing the panel. The next time, open PowerShell and run the following from any folder.

```powershell
Set-Location -LiteralPath "$env:LOCALAPPDATA\WhatsAppTriggerEngine"
npm.cmd start
```

With the included image configuration, this starts the built app and requests monitoring automatically. An active saved session normally reconnects without scanning again. Keep one instance open. You can minimize the panel and PowerShell. Closing the panel ends monitoring.

Use **Stop monitoring** before changing settings in the panel. Panel edits apply to the current run. To keep a one-second popup after restart, edit `config.json` in the new installation and set `"popupDurationMs": 1000`. To use your own image, choose a valid PNG or WebP up to 1,024 bytes, update `imagePath` and restart monitoring to preload it.

## If something goes wrong

| Symptom | What to check |
| --- | --- |
| ZIP or package.json missing | Confirm the ZIP name and the current folder. Run `Get-Location` and `Test-Path .\package.json` after extraction. The second command should return `True`. |
| PowerShell blocks npm.ps1 | Use `npm.cmd` exactly as shown. No execution-policy change is needed. |
| Electron is missing or no compiled entry exists | Close the app. In the extracted folder run `npm.cmd ci --include=dev`, then `npm.cmd run desktop`. Check internet access if the download fails. |
| No QR | An open connection already has a session. Otherwise scroll up, check the network, then stop and start once to obtain a fresh QR. |
| Preview works but live messages do not | Verify the receiving account, the full sender number including country code, **open** and **yes**. Test with a new one-to-one message. Outgoing messages, groups, history and unresolved identities are ignored by default. |
| Popups appear on both PCs | If you only want the new PC to alert, stop monitoring on the old PC. To retire the old session, identify and unlink just that device from the receiving phone. |

This project uses Baileys, an unofficial WhatsApp Web library. Compatibility and account access can change. Use only accounts you are authorized to link.
