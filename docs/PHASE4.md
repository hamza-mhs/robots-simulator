# Phase 4: controlled hardware (13 Nov 2026)

Spec 06 asks for real boards through the browser, under rules strict enough to give students:
- a confirmed device;
- explicit arming;
- a stop that always works;
- outputs that go safe whenever the controlling side disappears;
- no arbitrary code sent to the board;
- no flashing from the web.

**What this phase does not prove:** this container has no Arduino and no AVR compiler. Everything below was verified against the firmware **compiled for the PC**, with Arduino stubs, and against a simulated board in a real browser. The first real Uno is still the acceptance test (see the end of this document).

## What a student gets: `#/hardware` (Build → Real hardware)
- **USB board.** "Connect a board" opens the browser's port picker. It only opens on a click, because the browser requires a user gesture.
  - The page waits for the Uno, which restarts when its port opens, to send HELLO and declare its pins.
  - It checks the board against the **Uno sensor starter** manifest: board type, firmware version, and each pin's mode and range. Every mismatch is listed in plain words.
  - **Arm** stays disabled until there are none.
- **Unsupported browsers** get the reason instead of a broken button. That covers Safari, Firefox, phones, http pages and embedded frames. Web Serial works in Chrome and Edge on desktop.
- **Simulated board.** The same protocol and firmware rules, running in the page. It is labelled *"Simulated board: nothing physical is connected"* in amber on the status bar, and on the phone when shared.
- **Telemetry next to the model.** A0 is shown live at 10 Hz:
  - the raw reading, its voltage and a 10-second trace;
  - beside it, what the same LDR model as the "Light sensor" lab predicts at the light level you pick, and the difference.
  The note says plainly that real LDRs vary by ±50 % or more: the gap is the lesson, not an error.
- **Outputs.** The LED brightness slider (D6) and servo angle slider (D9, limited to 15–165°) only work while armed. They return to off every time you arm.
  - The board picture shows what the board has **acknowledged**, not what the slider asks for.
  - Only the newest value per pin is sent, with one request in flight, so a fast slider can't queue a backlog.
- **STOP** is always on the status bar, and **Esc** does the same thing. Outputs also stop when you hide the tab, close the page, leave the route or disconnect.
  - Even if the browser never gets to send STOP, for example if the cable is pulled or the laptop sleeps, the board makes itself safe **0.5 s** after it stops hearing heartbeats.
- **Protocol log.** The exact lines going over the cable, with telemetry and heartbeats hidden unless asked for. Students can see that the board only ever obeys named operations.
- **Wiring and safety panel**, from the manifest: parts, connections, and the servo current warning.
- **Firmware download.** `circuitlab_uno.zip` contains the sketch, `cldp.h` and a README. You upload it with the Arduino IDE; the app never flashes.

## The protocol: CLDP/1 (`src/hardware/protocol.ts`, `firmware/circuitlab_uno/cldp.h`)
`$CL1,<TYPE>,<seq>,<ms>[,key=value]*<CRC16>\n`

The format is plain text, so a 2 KB Uno can build and parse it without libraries.
- The CRC is CRC-16/CCITT-FALSE, checked against the standard check value.
- Lines are at most 160 characters. Keys and values use small fixed alphabets, with at most 12 pairs and no duplicates.
- A damaged line is dropped, and the stream resynchronises on the next `$`.
- Over-long input is discarded up to its newline, so garbage can't grow memory. The test pushes 1 MB of noise through the parser.

The device applies these rules to each command, in this order:
1. The session id must be 1–65535, digits only.
2. While armed, only the session that armed the board is obeyed (FAULT `session`).
3. `seq` must be above the last accepted value from that session. The 4 most recent sessions are remembered, so an old ARM replayed after someone else used the board is still refused (FAULT `replay`).
4. Only these operations exist: `hello`, `arm`, `disarm`, `stop`, `set`, `servo` (FAULT `op`).
5. `set` and `servo` only work while armed (FAULT `unarmed`).
6. The pin must be declared for that operation, and the value must be inside its declared range (FAULT `pin` / `range`).
7. While armed, if no heartbeat arrives from the bound session for 500 ms: outputs go safe, the board disarms and sends FAULT `wdt`. Re-arming is explicit.

The host session (`src/hardware/session.ts`):
- validates against the board's declared pins before sending anything;
- sends heartbeats every 200 ms while armed;
- tracks the clock offset;
- treats a fresh HELLO (the board reset, for example a brown-out) or a device heartbeat saying `armed=0` as "outputs are off".

## Firmware (`firmware/circuitlab_uno/`)
- `cldp.h` is the protocol state machine in plain C++11: no heap, no `String`, no Arduino calls. It is the same file on the Uno and on the PC.
- `circuitlab_uno.ino` connects it to the pins.
  - At boot, PWM and servo pins are driven low. Inputs are inputs.
  - When safe, the servo is **detached** (no pulses, so it goes limp), not parked at an angle.
  - It sets the servo angle before attaching, so the first pulse is the requested angle rather than a jump to 90°.
  - The AVR hardware watchdog (1 s) resets a hung board. After a reset every pin is an input.
  - It reads at most 64 serial bytes per loop, so a flood of input can't starve the watchdog or telemetry.
  - A per-board id is generated once and kept in EEPROM. It is an identifier, not a secret.

**A change from the plan, and why.** HANDOFF planned the LED on D9 and the servo on D10. On an Uno, the Servo library takes Timer1, which disables `analogWrite()` on **both** D9 and D10, so that LED could not have dimmed. The LED is on **D6** (Timer0) and the servo on **D9**.

## Conformance: the firmware and the reference device must agree byte for byte
`tests/firmware-conformance.test.ts` compiles the real `.ino` and `cldp.h` with `g++ -Wall -Wextra -Werror` against small Arduino stubs (`firmware/test/stubs`). It drives it through `firmware/test/harness.cpp`, which mimics `loop()` reading 64 bytes per pass. It feeds the same scripts to the TypeScript `VirtualDevice` and requires **identical output**: every frame, plus the electrical state of every pin (`low`, `pwm:n`, `servo:deg`).
- One hand-written scenario covers:
  - the normal path: unarmed, arm, set, servo, stop, re-arm;
  - refusals: out of range, wrong pin, unknown op, another session, replay;
  - the watchdog;
  - framing faults: lower-case CRC, CL2, unknown type, missing fields, duplicate keys, sid 0, 99999 and 007, seq 2³², 4- and 5-digit values, CR line endings, 13 fields, a trailing comma, 400 bytes of noise, a frame split across reads, noise before `$`, device-type frames from the host, a CMD without a sid.
- Five seeded random scripts of 600 steps mix a main controller, intruding sessions, replays, heartbeats, time jumps, corrupted bytes and noise. A coverage check confirms the random runs actually reach every fault code, real PWM and servo outputs, and over 200 ACKs.
- **Mutation-checked.** I broke the TypeScript replay rule (`<=` → `<`) and the session table size (4 → 5) on purpose, and the test failed both times.
- The firmware's declared pins are parsed from the `.ino` and checked against the manifest, so the app and the firmware can't drift apart.
- Where `g++` is missing, the suite says so with a visible skipped test rather than passing silently.

## Phone sharing (optional): `server/relay/relay.mjs`, `#/hardware/join`
This is only active when the app is built with `VITE_RELAY_URL`. Without it, the app opens no socket for hardware.

**The relay** is a strict switchboard and knows nothing about hardware:
- **Pairing.**
  - The desktop gets a 6-digit code, valid **once** for **60 s**. The code is spent the moment a phone presents it, even if the desktop then refuses.
  - Wrong codes are limited to 5 per minute per address.
  - The desktop must **accept** each phone by name, as *watching* or *control*.
- **Who can do what.**
  - Viewers can't send commands, and only one controller is allowed at a time.
  - Guests only ever reach their own desktop.
- **Limits.** Messages are JSON of at most 1 KB, rate-limited per connection. Idle connections expire after 2 minutes.
- **Origins.** Only origins listed in `RELAY_ORIGINS` may connect.
- **Endings.** When the desktop leaves, its phones are told and disconnected.

**The desktop stays the safety authority.**
- A phone can **never arm**: arming happens only at the computer the board is plugged into.
- Phone commands go through the same checked path as the desktop's own sliders.
- If the controlling phone's heartbeat stops for 1.2 s, the desktop stops the outputs and demotes the phone to watching.

Run the relay: `RELAY_ORIGINS=https://your-app.example npm run relay` (port 8787). Deploy it behind TLS (`wss://`); browsers on https pages refuse `ws://`. `server/relay/package.json` has its single dependency (`ws`).

## Verification
| Check | Result |
|---|---|
| `npm test` | **19 files, 478 passed, 1 skipped** (Phase 3: 429). The skip is the "g++ missing" notice, which only runs when g++ is absent. |
| `tests/hardware.test.ts` (23) | framing, CRC check value, bounded parser, device rules, cross-session replay, watchdog, HostSession ↔ device |
| `tests/firmware-conformance.test.ts` (10) | scenario plus 5 × 600 random steps byte-identical; coverage; manifest; blank-EEPROM id |
| `tests/relay.test.ts` (16) | real WebSockets: origin refusal, single-use and expiring codes, guess limiting, reject, pending, view-only, scoping, malformed commands, one controller, size limit, rate limit, desktop/guest leaving, idle expiry |
| Browser, simulated board (Chromium) | identify, match, arm, LED and servo confirmed; Esc stops; hiding the tab stops; disconnect; phone width has no sideways scroll; 0 page errors |
| Browser end to end, desktop and phone through a local relay | pair by code, desktop accepts control; phone can't act before arming; phone moves the LED and servo on the desktop's board; phone STOP works; when the phone's heartbeats stop, the desktop stops outputs and demotes it; 0 page errors |
| `npm run typecheck`, `npm run build`, `npm run build:single` | pass |
| `npm run lint` | 0 errors, 65 warnings (the unchanged Phase 0 set) |

## Not done, said plainly
- **No real board tested.** The first Uno is the acceptance test:
  1. Flash the zip.
  2. Connect.
  3. Confirm the match.
  4. Arm, then move the LED and servo.
  5. Pull the USB cable while armed: the servo must go limp within about 0.5 s.
  6. Check that the A0 trace responds to a hand over the LDR.

  I can't do this from here.
- **Not compiled for AVR.** No avr-gcc was reachable here (the Arduino download servers are blocked). I estimate RAM use at about 1.1 KB of the Uno's 2 KB, but that is unmeasured. Compile it in the Arduino IDE and read the "Global variables use…" line.
- **One board, one manifest.** Only the Uno sensor starter is described. ESP32 or other boards need their own firmware glue and manifest. The protocol core is portable.
- **Firmware identity is self-reported.** HELLO says which firmware is running, but the browser cannot prove what is flashed. The page calls this "matches", not "verified".
- **Not tested in Firefox or Safari**, because they have no Web Serial. Those browsers get the explanation and the simulated board.
- **The relay holds no accounts.** Pairing is by a short-lived code plus an explicit accept at the desktop. Tying sessions to signed-in users is future work, once accounts are switched on.
- **The older phone remote (`#/remote`)** for the 3D simulation still runs only from the dev server, as before. It never touches hardware. The relay is the path for anything real.
