# Phase 2: trustworthy circuit and logic lab (13 Nov 2026)

Spec 09: "Expand to 10–15 reviewed foundation lessons, useful meters, shared netlist/3D identities,
undo/redo and fault feedback. Isolate code execution and add capability errors."
Exit gate: "all authored lessons have model tier, sources and automated expected observations;
deterministic replay and bounded runaway-code tests pass."

Everything below was run in this repository. Nothing is reported as passing that wasn't executed.

## Verification
| Check | Result |
|---|---|
| `npm test` | **13 files, 225 tests, all pass** (Phase 1: 129) |
| `npm run typecheck` | pass |
| `npm run lint` | 0 errors, 65 warnings, the same set as the Phase 0 baseline (diffed file by file) |
| `npm run build`, `npm run build:single` | pass; main chunk 776 kB (baseline 753 kB); sketch runtime is its own 137 kB chunk, loaded on first use |
| Isolation in a real browser (`.scratch/isolation.cjs`), dev server **and** the single-file build from `file://` | runtime origin `null`; app `localStorage`, IndexedDB, parent DOM and `fetch` all blocked from the frame and its worker; a hung sketch killed after 1.5 s; page stays responsive (≤ 138 ms); a fixed sketch runs straight after |
| Every shipped sketch lesson uploaded in the browser (`.scratch/codesweep.cjs`, 30 lessons) | all run in the isolated runtime, 0 errors (the servo-power lesson resets the board on purpose) |
| Every guided lab walked end to end (`.scratch/labshot.cjs`) | 0 page errors, 0 px overflow; challenges solved by the walker except PWM, whose walker can't land the slider on the exact values it asks for (checked by eye instead) |
| Layout matrix (4 sizes × Build, sandbox, My workspace, 4 labs) | 0 px horizontal overflow after fixing a 68 px sandbox-toolbar overflow on phones |

Screenshots: `docs/baseline/p2-*`.

## Exit gate, item by item
- **Model tier on every authored lesson**: `tests/fidelity.test.ts` resolves every lesson, circuit project, 3D project and lab to a tier with a model description, and checks that every "Validated" claim names its fixtures.
- **Sources and automated expected observations**: met by the **11 guided labs** (`tests/labs.test.ts`: contract, 39 observations, 400 seeded challenges brute-forced as solvable and failable). The 66 older lessons have tiers and per-task checks but **no source lists or declared observations**; they predate the lab contract. So this item is met for the reviewed core, **not** for the whole catalogue. Bringing the older lessons up to the contract is content work still to do; I haven't papered over it.
- **Deterministic replay**: `tests/sandbox-protocol.test.ts`: same circuit, sketch and input events give identical serial output and pin timelines, including a floating input. `random()` is now seeded like the real board (repeats after reset until `randomSeed()`).
- **Bounded runaway code**: infinite loops, infinite recursion and busy-waits stop with an explanation within one frame; a frame never runs more than 100 sub-steps whatever the page asks; non-loop hangs (exponential recursion) are killed by the watchdog (browser test).
- **"Reviewed"**: every lab says "Not yet reviewed by a subject expert". I checked the physics and the numbers against sources and the solver, but a review by someone other than the author is the point of that field, so it stays honest.

## What changed
**Learner code isolation (`src/sandbox/`)**: sketches run in a blob Worker inside a sandboxed, opaque-origin iframe with `connect-src 'none'`. The page talks to it through a versioned message protocol and sanitises every value it gets back. Sketch outputs reach the circuit about one frame (~16 ms) later than before; logged pin times stay exact, and the fidelity label says so. **This lifts the Phase 1 sign-in release blocker** (docs/SUPABASE.md).

**Capability errors**: `#include <Wire.h>`, displays, Wi-Fi, interrupts, port registers and dynamic memory now fail with a sentence that names the feature, its line and the supported alternative, instead of "Unexpected token".

**Guided labs (`src/labs/`)**: one runner, ten new labs plus the Phase 1 LED lab, in curriculum order. Each runs predict → test → why → seeded challenge (three hints, reveal only after trying, then new numbers) → fault or transfer → explain-it, with resume, keyboard and touch support, live announcements and evidence to progress v2. All numbers come from the solver, or for the pull-up lab, from real sketches in the isolated runtime.

| Lab | Learn stage | Notable checks |
|---|---|---|
| Find the break in a circuit | Electricity | probes with the real 10 MΩ meter model; the reading drops only after the broken wire |
| Why resistors get hot | Electricity | P = V²/R to 0.5 %; 47 Ω on 9 V burns in under 2 s |
| Pick the right resistor for an LED | Electricity | (Phase 1) |
| Series and parallel | Electricity | branch ratios, KCL, KVL |
| When a voltage divider sags | Electricity | loaded output matches R∥R_L |
| A diode that saves your board | Components | reversed supply blows the capacitor only without the diode |
| How fast does a capacitor charge? | Components | measured τ = RC within 1 % for all 24 R/C pairs (**Validated**) |
| Switch a motor with a transistor | Components | saturation vs active region; no flyback diode → transistor fails short |
| Buttons, pull-ups and floating inputs | Microcontrollers | real sketch; floating reads both 0 and 1; pull-up/pull-down cases |
| Dimming with PWM | Microcontrollers | average current ∝ duty to 2 % |
| A light sensor and the ADC | Microcontrollers | best fixed resistor near √(R_dark·R_bright) |

Two of my own claims were wrong and the tests caught them: full-on PWM current is 11.8 mA, not 13 mA, because the model includes the pin's ~25 Ω output resistance, which the lesson now teaches. And a 100 µF capacitor made a "DC" reading wrong until the lab let it settle.

**Sandbox**:
- **Undo/redo** (buttons, Ctrl/⌘ + Z, Ctrl/⌘ + Shift + Z or Ctrl + Y). A drag or slider counts as one step, and "Clear board" can be undone.
- **Scope**: timebase choices (2, 6 or 20 s), hold, and an honest "one sample per frame" label.
- **Pin timeline**: a logic analyser for the Uno's output pins, from exact transition times.
- **Power budget** panel: batteries, USB current against 500 mA, and the busiest pin against 20 mA.
- **Export** of a netlist (JSON) and SPICE text with stable part and pin IDs (`src/engine/netlist.ts`, 5 tests). These IDs are what Phase 3's 3D wiring must reconcile against.

**Navigation**: the Build hub lists the guided labs by stage with done ticks. Learn stages link their labs, and My workspace links lab evidence back to the lab.

## Known limits (carried forward)
- The one-frame output latency makes µs-scale feedback between sketch and circuit coarser than before. No shipped lesson depends on it; the ultrasonic sensor's `pulseIn` still works, because it models timing inside the runtime.
- The flyback "spike" is a rule (count of unprotected switch-offs), not a computed voltage.
- Phone remote: still development-only (spec 06; Phase 4).
- 3D models are not yet tied to netlist IDs (Phase 3).
