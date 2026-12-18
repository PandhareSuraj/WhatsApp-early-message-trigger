# Performance and Measurement

## Local stages

- T0: encrypted WebSocket transport observation (experimental instrumentation only).
- T1: decoded binary node classified as `<message>`.
- T2: reliable sender verification after the applicable detector stage.
- T3: trigger dispatch.
- T4: action entry, captured before terminal/popup work.
- T5: `messages.upsert` listener entry.
- T6: Electron renderer receives popup data.
- T7: estimated graphical presentation time.

The standard detector can observe T2–T5. T0/T1 require a safe internal instrumentation hook;
they remain blank. Electron currently timestamps IPC send/receipt metadata, but T7 requires a
renderer presentation estimator and physical validation before it is treated as meaningful.

`process.hrtime.bigint()` is monotonic within the process. Nanosecond representation is clock
precision, not proof of nanosecond execution or display accuracy.

## CSV metrics

Rows contain raw monotonic nanoseconds and derived milliseconds. Missing stages remain empty.
Reports calculate count, minimum, arithmetic mean, median, nearest-rank P95/P99, and maximum.
Writes happen asynchronously during export, not in the detection path.

No benchmark CSV is shipped because no authorized detections have been measured yet.

## Mobile comparison protocol

1. Use two accounts you own or are authorized to use.
2. Place the PC display and phone display in the same high-frame-rate camera view.
3. Show a shared visual timing reference in the frame.
4. Record at least 100 independently initiated incoming messages.
5. Record detector mode, action type, camera frame rate, PC-visible frame, phone-visible frame,
   uncertainty, and anomalies.
6. Classify each trial as PC earlier, simultaneous within uncertainty, or PC later.
7. Never subtract PC and phone wall-clock timestamps unless they were independently calibrated.

The project must not claim guaranteed earlier notification until this protocol produces evidence.
