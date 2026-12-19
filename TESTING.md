# Testing

Run `npm.cmd run test:popup` on an unlocked Windows desktop to exercise the detector and
Electron alert together using synthetic messages and the sample PNG. It briefly shows
the envelope at the top right and center, checks the rendered colors and window bounds,
deduplicates a repeated ID and checks automatic hiding. No WhatsApp connection is opened.
For a live test, verify **Image** in the panel and click **Save & preview**. Confirm the
popup appears at the chosen position and the count stays unchanged. Then send a fresh
direct message from an authorized test sender while the control panel is minimized.

## Windows profile isolation

Use `npm.cmd run test:profile` on Windows x64. The test opens a temporary profile and
exercises Windows user and machine protection with a simulated connection. It checks
first-run linking, an empty target, explicit Start, logout, connection replacement,
cancel and relink. Pass `-- release/v0.4.2/win-unpacked/resources/app.asar` to check
the bundled files. The synthetic portable tests simulate a full folder copy with an
independent device identity and verify that no earlier settings or keys are loaded.

For the physical two-PC test, use only the EXE. Check that each new PC requests its own
QR and starts with a blank sender. Pair each separately. Set different test senders and
positions, then restart each one and verify its own profile returns. Confirm both links
in WhatsApp. Never copy real credential files for a test.

## Windows click checks

Use an unlocked Windows x64 desktop. Keep the test window unobstructed and release the
mouse buttons and modifier keys. No WhatsApp session is used for these checks.

- `npm.cmd run test:preview` uses an unobstructed test window and samples the pixel at
  X 614, Y 493 on the primary display. It checks the yellow center, focus and automatic
  dismissal. It sends no mouse input. The default simulated scale is 125%. You can
  set `TEST_PREVIEW_SCALE` to `1` or `1.5` to repeat at 100% or 150%.
- `npm.cmd run test:controls` exercises the panel against a temporary configuration and
  offline connection. It checks manual startup, range validation, independent saved
  positions, preview, locked fields, display change and Stop.
- `npm.cmd run test:click` sends **one real left click** to a temporary test window.
  It checks foreground focus and window ownership at the pixel before dispatch. It verifies
  the preview, the resulting mouse event, its coordinates and duplicate rejection.
  To check a packaged build, append `-- release/v0.4.2/win-unpacked/resources/app.asar`.
- For live verification, choose a blank, safe area of a test window, preview it and start
  click monitoring. Send one new direct message from the configured test sender. Confirm
  one click and one count increment. Stop and repeat with another message to confirm inactivity.

## Automated tests

Run:

```powershell
npm run check
```

The suite uses synthetic events and covers configuration, normalization, PN/LID matching,
wrong/outgoing/history/group/broadcast rejection, bounded duplicates, multiple messages,
simultaneous duplicates, reconnect decisions, listener cleanup, credential persistence,
experimental fallback, action failure, image validation, and performance calculations/CSV.

## Authorized integration checklist

Integration tests are manual/opt-in because they require real accounts and must never send
unsolicited traffic.

1. Remove or safely archive an old `auth/` only when intentionally re-pairing.
2. Start the CLI, scan the QR, and wait for `connection: open`.
3. Stop and restart; verify no QR is required and the same session is restored.
4. Send from the configured account; verify exactly one trigger.
5. Send from a control account; verify no trigger.
6. Send from the linked account itself; verify no trigger.
7. Disconnect networking temporarily; verify bounded reconnect and recovery.
8. Observe direct PN and LID-addressed cases and retain only identifiers/timings, not content.
9. Verify CSV row count equals accepted trigger count.
10. Log out from WhatsApp; verify terminal status and no reconnect loop.

## Experimental acceptance

The experimental hook stays disabled until at least 100 authorized messages show one-to-one
parity with standard detection, no failure-stub triggers, no duplicate triggers, and no changed
receipt/upsert behavior. Any discrepancy fails the gate and retains standard fallback.
