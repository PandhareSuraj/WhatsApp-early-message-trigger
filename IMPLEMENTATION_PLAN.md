# WhatsApp Trigger Engine — Implementation Plan

## Baseline and constraints

- Runtime: Node.js 24 on Windows (Baileys requires Node.js 20 or newer).
- Language: TypeScript, ESM.
- Baileys: exact npm dependency `baileys@7.2.4`.
- Source reference: WhiskeySockets/Baileys tag `v7.2.4`, commit
  `e3e205501c4f74157332651ea75fa6b7a195c549`.
- The npm registry metadata for `baileys@7.2.4` reports the same `gitHead`.
- The lockfile generated in Phase 2 will pin the package tarball integrity.
- No message body is needed for triggering and none will be persisted.
- Electron work begins only after the CLI, detector tests, and instrumentation pass.
- Experimental detection is optional. It will fall back to the standard detector unless a
  version-locked hook can prove successful decryption and sender identity without changing
  acknowledgement or delivery behavior.

## Phase gates

### Phase 1 — repository analysis

Deliver `ARCHITECTURE.md`, this plan, and the initial changelog. Verify every internal name,
path, event, and line number against the pinned source. Identify the earliest defensible
experimental hook and explicitly reject raw-frame triggering.

Exit gate: the receive pipeline, identity rules, acknowledgement order, buffering, auth
persistence, and recovery interfaces are documented from source.

### Phase 2 — TypeScript project setup

Create the ESM TypeScript project, exact dependencies, npm lockfile, scripts, lint/type-check
configuration, validated `config.json`, directory structure, and Git exclusions. Use Node's
built-in test runner where practical to minimize dependencies.

Exit gate: clean install, type-check, unit-test skeleton, and configuration validation pass.

### Phase 3 — connection and authentication

Implement one long-lived socket owner using `makeWASocket`, QR rendering driven by
`connection.update.qr`, `useMultiFileAuthState`, serialized `creds.update` persistence,
connection state, graceful stop/logout, and bounded exponential backoff with jitter. Treat
logged-out/device-removed/bad-session reasons as terminal instead of reconnecting forever.

Exit gate: synthetic lifecycle tests pass; a manual authorized-account run can pair, persist,
restart, reconnect, and stop without duplicate listeners.

### Phase 4 — standard detector

Consume only `messages.upsert`. Accept `type === "notify"`; reject append/history, `fromMe`,
status/broadcast/group/newsletter traffic by default, malformed keys, and unrelated senders.
Capture monotonic timestamps before logging.

Exit gate: new inbound one-to-one synthetic messages trigger; history, outgoing, malformed,
and unrelated events do not.

### Phase 5 — sender verification and deduplication

Normalize the configured number to digits and its PN JID. Resolve LID identities using the
socket's LID mapping store; accept only a confirmed PN match or a confirmed LID-to-PN mapping.
Reject unresolved LIDs. Deduplicate on stable message ID plus verified sender using a bounded
TTL/LRU-style in-memory cache with atomic check-and-set semantics.

Exit gate: normalization, PN, LID, rejection, expiry, capacity, concurrent duplicate, and
multiple-message tests pass.

### Phase 6 — reusable trigger engine

Define the normalized detection event and asynchronous action interface. Isolate action
failures, allow only configured actions, preload resources, and ensure API notification work
does not block detector dispatch. Implement local event and custom-function adapters.

Exit gate: action selection, ordering, failure isolation, and non-blocking API tests pass.

### Phase 7 — CLI text proof of concept

Compose connection, standard detector, sender filter, trigger engine, and text action. Print
connection state and `MESSAGE DETECTED`; capture T3/T4 before terminal output. Add stop signal
handling and explicit monitoring state.

Exit gate: authorized manual test detects the configured sender and ignores a control sender.

### Phase 8 — experimental detector investigation

Prototype a minimal patch against exactly Baileys 7.2.4. The candidate hook is inside
`handleMessage`, immediately after successful `await decrypt()` and rejection of ciphertext
failure stubs, but before receipt/ack and `upsertMessage`. The hook must expose only verified
message metadata and a monotonic observation time. It must never await user trigger work.

The patch is accepted only if it:

1. applies cleanly to the pinned package,
2. observes the same stable message identity and sender semantics as the standard event,
3. fires only after successful message-level decryption,
4. cannot suppress or delay normal receipts, acknowledgements, or upserts,
5. passes parity, duplicate, error, and fallback tests.

Otherwise experimental mode is reported unavailable and transparently uses standard mode.

### Phase 9 — instrumentation and reports

Implement T0–T5 in the CLI process with `process.hrtime.bigint()`. Correlate early and standard
events by stable key. Export CSV asynchronously and calculate count, min, mean, median, P95,
P99, and max using documented percentile rules. T6–T7 remain unavailable until Electron.

Exit gate: deterministic timer/statistics tests pass; reports contain no fabricated samples.

### Phase 10 — authorized integration testing

Use two owned/authorized accounts. Validate reconnection, restoration, PN/LID behavior,
redelivery, concurrent arrivals, and early/standard parity. Integration tests are opt-in and
must not send unsolicited traffic.

Exit gate: results and failures are recorded without committing credentials or message bodies.

### Phase 11 — optional desktop popup

Add Electron only now. Create and preload one hidden window, use context isolation and a narrow
IPC bridge, keep Node integration disabled, preload validated image/audio resources, show
without focus where supported, and reuse the same renderer/window for every trigger.

Exit gate: T6/T7 instrumentation and popup lifecycle tests pass; core imports no Electron code.

### Phase 12 — mobile notification comparison

Provide a 100-trial protocol and data-entry/reporting tool. Use a shared physical timing
reference (preferably high-frame-rate video showing both displays). Classify PC earlier,
simultaneous within measurement uncertainty, or later. Do not subtract unsynchronized device
clocks.

Exit gate: only measured trials are summarized; uncertainty and camera frame interval are
reported.

### Phase 13 — documentation and Windows packaging

Complete README, performance, testing, security, packaging, and troubleshooting documents.
Produce Windows build scripts without bundling auth state or logs. Audit dependency licenses
and unofficial-client risk language.

Exit gate: clean-machine install/build/test instructions are reproducible.

## Planned module boundaries

- `src/whatsapp`: owns the single Baileys socket, auth state, lifecycle, and reconnect policy.
- `src/detectors`: converts Baileys events/internal hook observations into candidates.
- `src/detectors/sender-filter.ts`: the only authority that produces a verified sender.
- `src/core`: orchestration and normalized domain events; no Baileys internals in action code.
- `src/triggers`: preloaded actions behind one interface.
- `src/performance`: monotonic timestamps, correlation, statistics, and async CSV output.
- `src/desktop`: optional adapter; never required by core or CLI.

## Testing strategy

Most tests use small synthetic adapter-level events rather than constructing a real socket.
Lifecycle behavior uses fake clocks and a fake socket factory. A separate opt-in integration
suite uses authorized accounts and an isolated auth directory. No test asserts timing from
terminal output, wall-clock time, or unsynchronized devices.
