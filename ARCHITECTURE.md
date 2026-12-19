# Baileys Receive Architecture

## Pinned reference

This analysis is based on WhiskeySockets/Baileys `v7.2.4`, commit
`e3e205501c4f74157332651ea75fa6b7a195c549`. The npm registry metadata for
`baileys@7.2.4` has the same `gitHead`. Paths and line numbers below refer to that commit.

Primary source: <https://github.com/WhiskeySockets/Baileys/tree/e3e205501c4f74157332651ea75fa6b7a195c549>

The local `.reference/Baileys` checkout is analysis material, not application source and must
not be modified or shipped.

## Receive pipeline

```text
WhatsApp server
    |
    | encrypted WebSocket message bytes                         T0 candidate only
    v
Socket/Client/websocket.ts: WebSocketClient.connect (21–47)
    |
    v
Socket/socket.ts: onMessageReceived (863–882)
    |
    v
Utils/noise-handler.ts: decodeFrame / drainFrames (138–149, 190–199)
    |  Noise transport decryption + binary-node decoding
    v
Socket/socket.ts: handleFrame (822–860)
    |  emits "frame", then derived "CB:*" events
    v
Socket/messages-recv.ts: "CB:message" listener (3175–3178)
    |
    v
processNode / processNodeWithBuffer (3093–3104, 3132–3172)
    |  ignored-JID filter, offline queue, event buffer
    v
handleMessage (2605–2898)
    |
    +--> decryptMessageNode constructs metadata (2621–2628)
    |       |
    |       +--> decodeMessageNode (Utils/decode-wa-message.ts:177–322)
    |       |     message id, chat, author, fromMe, PN/LID alternate fields
    |       |
    |       +--> LID mapping reconciliation (2632–2662)
    |
    +--> await decrypt() (2671–2673)
    |       Signal/group decryption and protobuf Message decode
    |
    +--> failure/retry validation (2674–2800)
    |
    +--> delivery receipt or stanza ack (2801–2864)
    |
    +--> cleanMessage + upsertMessage (2885–2888)
            |
            v
Socket/chats.ts: upsertMessage (1562–1702)
    |  emits messages.upsert, contacts/creds updates, processes protocol/history state
    v
Utils/event-buffer.ts: buffer/consolidate/flush (82 onward)
    |
    v
Application messages.upsert listener                              T5
```

## 1. WebSocket initialization

`packages/baileys/src/Socket/index.ts:6–31` defines `makeWASocket`, merges
`DEFAULT_CONNECTION_CONFIG`, and builds the layered socket.

`packages/baileys/src/Socket/socket.ts:82` defines `makeSocket`. It creates
`WebSocketClient` at line 169 and starts it through `startConnection` at lines 905–931.

`packages/baileys/src/Socket/Client/websocket.ts:21–47` defines
`WebSocketClient.connect()`. It creates the `ws` WebSocket at lines 29–35 and forwards
`close`, `error`, `upgrade`, `message`, `open`, `ping`, and `pong` events at lines 42–46.

The connection is persistent for the socket lifetime. Reconnecting is a socket lifecycle
operation; creating a socket per message is neither necessary nor appropriate.

## 2. Incoming WebSocket frame handling

`packages/baileys/src/Socket/socket.ts:1416` attaches the transport `message` listener to
`onMessageReceived` (`863–882`). The function passes bytes to `noise.decodeFrame`. Its callback
invokes `handleFrame` and isolates listener failures.

`handleFrame` (`822–860`) updates last-receive state, emits the internal `frame` event, then
derives callback names from the decoded binary node. A `<message>` node therefore produces the
actual internal event `CB:message` (not an invented hook).

## 3. Transport decryption and binary decoding

`packages/baileys/src/Utils/noise-handler.ts:113–200` defines `makeNoiseHandler`.
`decodeFrame` at `190–199` serializes frame decoding with a mutex, feeds encrypted bytes into
the Noise session, and drains complete frames. `drainFrames` at `138–149` calls
`decodeBinaryNode` only after the Noise session enters transport state (`141`). During the
handshake the callback receives raw bytes instead.

This layer authenticates/decrypts the transport and decodes a binary node. It does **not** prove
that a node is a successfully decrypted end-to-end WhatsApp message.

## 4. Binary-node routing

`packages/baileys/src/Socket/messages-recv.ts:3175–3199` registers real internal listeners for
`CB:message`, `CB:call`, `CB:receipt`, `CB:status`, `CB:notification`, and
`CB:ack,class:message`. A `CB:message` node enters `processNode('message', ..., handleMessage)`.

`processNode` (`3132–3172`) applies ignored-JID handling, distinguishes offline nodes, and
either queues them or executes them inside the Baileys event buffer. Raw `frame` and
`CB:message` observations are useful T0/T1 instrumentation points but are not valid trigger
points.

## 5. Incoming message classification and sender extraction

`packages/baileys/src/Utils/decode-wa-message.ts:177–322` defines the actual
`decodeMessageNode`. It requires stanza `id` and `from`, determines chat/group/broadcast type,
computes `fromMe`, and fills `WAMessage.key` fields.

`extractAddressingContext` at `110–139` handles PN- versus LID-addressed envelopes. Depending
on `addressing_mode`, it extracts `participant_pn`/`sender_pn`/`peer_recipient_pn` or the
corresponding LID attributes. Direct chats use `from`; groups use `participant` as author.

Sender verification in this project will use message key JIDs and the mapping store. Display
name (`pushName`) is never an identity signal.

## 6. Message-level decryption and validation

`packages/baileys/src/Utils/decode-wa-message.ts:330–478` defines
`decryptMessageNode`. It first calls `decodeMessageNode`, then returns a `decrypt()` operation.
The operation examines `enc`/`plaintext` children, resolves the decryption JID, updates envelope
mapping, calls the Signal repository for `skmsg`, `pkmsg`, or `msg`, removes padding, decodes
the protobuf `Message`, and unwraps device-sent messages (`346–430` covers the critical start).

`packages/baileys/src/Socket/messages-recv.ts:2605–2898` defines `handleMessage`. It creates the
decryptor at `2621–2628`, reconciles announced PN/LID alternatives at `2632–2662`, serializes
per-chat work, and awaits decryption at `2671–2673`. Ciphertext failure stubs are handled at
`2674–2800`; they must never trigger an action.

## 7. Acknowledgements and receipts

`sendMessageAck` is defined at
`packages/baileys/src/Socket/messages-recv.ts:1255`. For a successfully decrypted ordinary
message, `handleMessage` builds and awaits its delivery receipt at `2801–2849`. History sync
receipts follow at `2851–2858`; newsletters use `sendMessageAck` at `2860–2863`. Error and retry
branches send the appropriate nack/ack earlier.

An experimental observer must be synchronous/non-blocking and must not replace, await, reorder,
or suppress any of this logic.

## 8. Event buffering and dispatch

`packages/baileys/src/Utils/event-buffer.ts:82` defines `makeEventBuffer`. `buffer()` is at
`109–129`; `flush()` is at `131–180`. Bufferable `messages.upsert` events are consolidated by
stable message key. The receive wrapper activates and flushes buffering in
`messages-recv.ts:3093–3104`.

`packages/baileys/src/Socket/chats.ts:1562–1702` defines the buffered `upsertMessage` function.
It emits `messages.upsert` at line 1563 and then processes contact, history, app-state, and
message side effects. Because the emitter may already be buffering, the public listener sees
the event on buffer flush rather than necessarily at line 1563.

## 9. Standard `messages.upsert`

The supported event is declared in
`packages/baileys/src/Types/Events.ts:77` as:

```ts
'messages.upsert': { messages: WAMessage[]; type: MessageUpsertType; requestId?: string }
```

Live messages reach `upsertMessage` as `notify`; offline messages are passed as `append` from
`messages-recv.ts:2887`. Standard mode will require `notify`, `key.fromMe === false`, a stable
message ID, an allowed one-to-one JID shape, and verified sender identity.

## 10. PN JID and LID mapping

`packages/baileys/src/Signal/libsignal.ts:114–350` creates the Signal repository
and its `LIDMappingStore`; the store exposes `getLIDForPN`, `getPNForLID`, and mapping storage.
`decode-wa-message.ts:110–139` reads alternate identities from the authenticated stanza.
`messages-recv.ts:2632–2662` checks and stores fresh mappings and migrates Signal sessions.

Project matching rules:

1. normalize a sample number such as `12025550123` to PN JID `12025550123@s.whatsapp.net`;
2. accept a direct PN JID only when its normalized user exactly matches;
3. for a direct LID JID, require `getPNForLID` to resolve to the configured PN;
4. use authenticated alternate fields only through Baileys' decoded message/mapping flow;
5. reject unresolved or conflicting mappings;
6. reject `fromMe`, groups, broadcasts/status, newsletters, and hosted/bot JIDs unless a future
   explicit configuration adds them.

## 11. Authentication persistence and connection recovery

The Windows portable entry point in `src/desktop/entry.ts` selects local application
storage before Electron opens the panel. `windows-profile.ts` wraps the local profile
key using the current Windows account and computer. `private-files.ts` authenticates
each encrypted record and writes it through a temporary file followed by rename.
`portable.ts` separates user settings from a replaceable session key. `local-auth.ts`
implements Baileys' AuthenticationState with BufferJSON serialization and separate
encrypted key records. First-run pairing attaches no detector. The monitor starts only
after configuration. A 401 retires the local session after the previous socket has
stopped. A 440 connection replacement leaves the stored login alone.

The source CLI and development desktop use the following Baileys helper.

`packages/baileys/src/Utils/use-multi-file-auth-state.ts:86` defines
`useMultiFileAuthState`. The implementation uses async file I/O, per-path mutexes, temp-file
plus rename writes, backup rotation, and corruption recovery. Its own source warns not to share
one auth folder across processes (`82–84`).

`socket.ts` emits `creds.update` (for example lines 1319, 1514, 1531, and 1708); the application
must attach `saveCreds` exactly once. QR values arrive on `connection.update` at line 1467.
Successful open is emitted at 1587. Close details are emitted at `972–979` and include the
disconnect error and initiator.

Baileys exposes lifecycle signals, but application backoff policy remains the connection
module's responsibility. It will classify terminal auth failures separately, use bounded
exponential backoff with jitter for retryable closes, cancel pending retries on stop, and reuse
one socket owner without accumulating listeners.

## Earliest reliable sender-specific detection point

The earliest defensible trigger point is **inside `handleMessage`, after `await decrypt()` has
completed and after the result has been confirmed not to be a ciphertext/decryption-failure
stub, with sender identity resolved from the decoded key and LID mapping**. On the pinned source
this is logically between the successful validation path around
`messages-recv.ts:2671–2801` and the normal receipt/upsert work.

There is no supported public Baileys event at that exact point. The public `CB:message` event is
earlier but has not completed message-level decryption; `messages.upsert` is later but supported
and stable. Therefore:

- Mode A uses `messages.upsert` without a patch.
- Mode B may use a minimal version-locked package patch that adds a non-blocking observer after
  successful decryption/validation and before receipt/upsert.
- Until that patch passes parity and failure tests, Mode B is unavailable and falls back to
  Mode A.
- A raw WebSocket frame, decoded binary node, `frame`, or `CB:message` event can record T0/T1
  but can never execute the sender-specific trigger.

## Timestamp placement

- T0: first transport `message` observation; instrumentation only, not confirmation.
- T1: decoded `<message>` binary-node classification.
- T2: post-decryption sender verification (experimental hook) or verified public upsert.
- T3: trigger engine dispatch, captured before any output.
- T4: action entry, captured before terminal/window/audio work.
- T5: application `messages.upsert` listener entry.
- T6/T7: Electron IPC receipt and estimated presentation; unavailable in the CLI.

All comparable CLI timestamps use `process.hrtime.bigint()` in one process. Precision of the
clock representation is not a claim about scheduling, I/O, display, or camera accuracy.
