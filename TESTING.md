# Testing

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
