# Experimental detector patch status

No patch is activated.

The pinned Baileys 7.2.4 source has no supported event after message-level decryption and before
receipt/upsert processing. `ARCHITECTURE.md` identifies the candidate region in
`packages/baileys/src/Socket/messages-recv.ts`, but enabling a private hook before authorized
parity testing would violate the reliability gate.

A future patch must be generated against commit
`e3e205501c4f74157332651ea75fa6b7a195c549`, expose only successfully decrypted metadata, invoke
observers without awaiting them, preserve all acknowledgements/receipts/upserts, and pass the
Phase 8 acceptance criteria in `IMPLEMENTATION_PLAN.md`.

Until then, requesting `experimental` produces a visible standard-mode fallback.
