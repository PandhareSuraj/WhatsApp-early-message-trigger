# Changelog

All notable project changes will be documented here. No performance result is recorded unless
it was produced by a real run and retained with its measurement metadata.

## [Windows app 0.4.2](https://github.com/PandhareSuraj/WhatsApp-early-message-trigger/releases/tag/v0.4.2)

- Fixed invisible click previews on fractionally scaled Windows screens. Window coordinates
  are now integers and the marker uses the physical origin of the preview window.
- Both preview buttons show a high-contrast crosshair for five seconds. They work without a
  sender number and never send mouse input. The app reports a misplaced window as an error.
- Added placement, control panel and Windows pixel tests. The v0.4.1 profile stays in place.

## [Windows app 0.4.1](https://github.com/PandhareSuraj/WhatsApp-early-message-trigger/releases/tag/v0.4.1)

- Portable settings and WhatsApp credentials now use encrypted local storage bound to both
  the Windows user and computer. A first launch after upgrading requires a fresh QR scan.
- Added **Link this PC** for recovery after logout. A connection conflict leaves the saved
  login intact. QR pairing by itself never enables clicks.
- Removed the developer's local sender from the Windows packaging workflow.
- Added Windows profile and recovery checks and simulated copying a profile between devices.

## [Windows app 0.4.0](https://github.com/PandhareSuraj/WhatsApp-early-message-trigger/releases/tag/v0.4.0)

- Added **Left click** alongside **Text** and **Image**. The selected monitor and physical
  X/Y coordinates are independent of the popup position. Preview shows a crosshair.
- Added a Windows x64 mouse driver using Koffi and one batched move, left-down and left-up.
  The driver runs only for verified direct messages during explicitly started monitoring.
- Added a Ctrl+Shift+F8 stop shortcut when available. Locking, sleep and display changes
  stop click monitoring. Cancelled pending sender checks cannot dispatch after Stop.
- Added synthetic detector, coordinate, failure, control panel and native input checks.

## Windows app 0.3.0

- Added monitor selection, a clickable placement diagram, pixel coordinates, and a live position preview.
- Saved display and position settings with the local profile. Limited placement to the Windows work area.
- Displayed the active popup type and duration. Checked the window before counting successful triggers.
- Added an offline Electron check that drives synthetic messages through the detector and verifies the rendered image.

### Portable Windows app 0.2.0

- Added a single x64 EXE with automatic QR pairing and monitoring, a bundled image and per-user settings.
- Limited the private build to the selected sender and sample configuration. Sessions and reports remain local.
- Loaded the popup before starting the monitor and attached the detector before opening the socket.
- Kept the preview and stop buttons available during pairing and added profile and cancellation tests.

### Earlier changes

- Added a shareable example configuration and kept the live target number in the local `config.json`.
- Added the 1,024-byte image popup and second-PC setup guide.
- Made standard detection the desktop default for the authorized integration test.
- Added a native Windows toast trigger for the CLI integration path.

### Phase 2 — TypeScript project setup

- Added the strict ESM TypeScript project, exact dependency versions, npm lockfile, and scripts.
- Added validated configuration with sender, detector, trigger, performance, and reconnect settings.
- Added Git exclusions for credentials, build output, logs, environment files, and reports.
- Added configuration and phone-number normalization tests.

### Phase 3 — WhatsApp connection and authentication

- Added multi-file linked-device authentication persistence.
- Added a single reusable Baileys socket owner with QR delivery, status tracking, serialized
  credential writes, graceful stop/logout, listener cleanup, and configurable reconnection.
- Added deterministic reconnection and lifecycle tests.

### Phase 4 — Standard message detection

- Added a listener-managed `messages.upsert` detector restricted to live `notify` messages.
- Added outgoing, history, malformed, and unrelated-event rejection with T5 capture.

### Phase 5 — Sender verification

- Added exact phone normalization, PN JID matching, confirmed LID-to-PN mapping, default group
  and broadcast rejection, and bounded TTL/capacity deduplication.

### Phase 6 — Reusable trigger engine

- Added a common action contract with preparation, failure isolation, result reporting, and disposal.
- Added text, preloaded image, preloaded sound, local event, asynchronous API, and custom actions.

### Phase 7 — CLI text trigger

- Added the CLI composition root, default text trigger, connection status output, monitoring
  status, experimental-to-standard fallback notice, and graceful signal shutdown.

### Phase 8 — Experimental detector investigation

- Added a capability gate and visible fallback to standard mode.
- Recorded why no private patch is activated before authorized post-decryption parity tests.

### Phase 9 — Latency instrumentation

- Added monotonic timestamp utilities, CSV-safe asynchronous reporting, and min/average/median/
  P95/P99/max statistics.
- Wired CLI trigger results to report export on graceful shutdown without fabricating samples.

### Phase 10 — Integration testing

- Added the authorized-account integration checklist. Live pairing and message trials remain
  pending user QR authentication; no integration result is claimed.

### Phase 11 — Desktop popup

- Added an optional Electron control panel, pre-created hidden always-on-top popup, secure IPC,
  text/image presentation, start/stop/test controls, counters, latency display, and report export.

### Phase 12 — Mobile notification comparison

- Added the 100-trial shared-camera protocol and empty CSV template. No physical results are claimed.

### Phase 13 — Documentation and packaging

- Added Windows install/run/package instructions, performance methodology, testing checklist,
  security guidance, and portable Electron packaging configuration.
- Produced and smoke-tested the unsigned portable Windows executable.
- Corrected packaged config/auth paths to use the per-user application-data directory.
- Removed the history-sync suppression that Baileys warns would prevent initial LID mappings.
- Added in-panel linked-device QR rendering for packaged first-run authentication.

### Phase 1 — Baileys repository analysis

- Pinned the technical reference to `baileys@7.2.4`, tag `v7.2.4`, commit
  `e3e205501c4f74157332651ea75fa6b7a195c549`.
- Documented the real WebSocket, Noise transport, binary-node, message decryption,
  acknowledgement, event-buffer, `messages.upsert`, LID mapping, and auth lifecycle paths.
- Identified the post-decryption/pre-receipt region in `handleMessage` as the earliest candidate
  for reliable sender-specific experimental observation.
- Explicitly rejected raw frames and `CB:message` as trigger confirmation points.
- Added the phase-gated implementation plan.
