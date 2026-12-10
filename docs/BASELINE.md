# Phase 0 baseline (13 Nov 2026)

What the app actually is and does today, measured rather than assumed. Specification: `circuitlab-specification/` (00–11).
Everything below was run in this repository; nothing is reported as passing that wasn't executed.

## Source authority
- Working tree compared file-by-file with the supplied `circuitlab (2).zip`: `src/`, `package.json`, `package-lock.json`, `vite.config.ts`, `index.html`, `README.md` are **identical**. One source of truth.
- `.tmpx/` (delivery snapshots) and `.scratch/` (test scripts) are not application source.

## Toolchain results (before any Phase 1 change)
| Check | Command | Result |
|---|---|---|
| Typecheck | `tsc -b` | pass (exit 0) |
| Lint | `oxlint src` | 0 errors, 65 warnings (mostly React-hooks purity/refs in widgets; none block) |
| Build | `vite build` | pass; `Physics` chunk 4.3 MB (Rapier WASM inlined), `projects` 0.68 MB, `index` 0.76 MB |
| Tests | none existed | added in this phase, see below |

## Content inventory (generated: `docs/INVENTORY.json`, `tests/inventory.test.ts`)
- 9 stages, **66 lessons** (concept, build, fault kinds)
- **23 circuit project lessons** (small / medium / robot subsystem)
- **35 logic-lab lessons** (34 graded by exhaustive truth table or sequence)
- **35 3D studio projects**: hexapod, car, line-follower, arm, gesture-arm, radar, drone-tracker, robot-dog, balancer, ai-hexapod, scout-hexapod, scout-wedge, scout-rhino, quadcopter, rc-car, talking-head, mmwave-radar, sky-watch, biped, mini-sumo, robot-drummer, robot-hand, mars-rover, humanoid, gr00t-arm, snake, mecanum, stewart, plotter, tictactoe, greenhouse, solar-tracker, desk-lamp, tank-arm, color-sorter

## Golden numerical fixtures (`npm test`)
| Fixture | Reference | Gate (spec 04) | Measured |
|---|---|---|---|
| Resistive divider 10 V, 1 k / 2.2 k | analytic DC | ≤ 0.1 % relative | **6.9 × 10⁻⁷** relative |
| KCL at a 3-branch node | Σ currents | ≤ 1 nA + 10⁻⁶·I | **5.6 nA** at I ≈ 14 mA (GMIN leakage, 10⁻⁹ S per node) |
| RC charging 10 kΩ / 100 µF, dt = 1 ms, 3 τ | 5(1 − e^(−t/τ)) | ≤ 1 % full scale | **0.019 %** worst case |
| LED + resistor, 4 supply/R pairs | (V − Vf)/(R + rd + Rint) | ≤ 0.1 % | pass (model: knee Vf by colour, rd = 10 Ω) |
| Reversed LED | no forward conduction | < 1 µA | pass |
| Logic lessons, reference solutions | exhaustive truth tables / sequences | exact | 34/34 pass; empty start circuits correctly fail |
| Half / full adder | arithmetic identity | exact | pass |
| NOT gate fed back to itself | must report unstable, not hang | — | pass |
| 2-link IK (widget), 90 + 70 mm, grid of 600+ targets × both elbow branches | forward kinematics | tip residual ≤ 0.1 mm | pass |
| Hexapod leg IK (50 + 75 mm) | forward kinematics | ≤ 0.1 mm | pass |
| Unreachable IK target | must be flagged | — | pass (both solvers return `reachable=false`; the angle is clamped for drawing only) |

Defect found and fixed by the fixtures: the graded logic lesson **x-seg** (7-segment "a") had no reference solution, so nothing proved it was solvable. Added one (7 gates); it passes.

## Execution boundaries (security audit, source-level)
1. **Learner sketches** are transpiled from the Arduino subset to JavaScript and run with `new Function` on the main page (`src/engine/mcu.ts`). Before this phase a sketch could reach `window`, `localStorage`, `fetch`, `document` and the `Function` constructor. Harmless with no accounts; **not acceptable once a sign-in session lives in the same origin.**
   *Fixed in this phase (defence in depth, not a sandbox):* `src/engine/sketchGuard.ts` allowlists free identifiers, blocks `.constructor/.__proto__/.prototype` and friends, wraps computed keys with a run-time check, rejects `import()`, `with`, classes and getters. Test: every shipped sketch (SKETCHES + all lesson/step code) still loads; 13 escape attempts are refused.
   *Still required (Phase 2):* move sketch execution to a sandboxed, separate-origin iframe or worker with an allowlisted message protocol, execution budget and kill switch.
2. **Phone remote** (`src/studio/remote.ts`, `vite.config.ts` relay) rides on the Vite dev server's HMR websocket. Unauthenticated: anyone on the LAN who can reach the dev server can send commands. Development only; it is not, and must not become, production infrastructure (spec 06). No change in this phase beyond documentation.
3. **Progress** was a single `localStorage` map lessonId → timestamp, completion only, no evidence.
4. **Downloads** (`src/studio/downloads.ts`) produce GLB/STL/CSV/ZIP client-side. CSV fields are author-controlled today; formula-injection escaping is needed before user-authored text can reach a CSV (spec 07).

## Simulation capability matrix (what each engine is, honestly)
| Layer | Engine | What it is | Not |
|---|---|---|---|
| Electrical | `src/engine/solver.ts` | Modified nodal analysis; backward-Euler capacitors; piecewise-linear diodes/LEDs (knee + series rd); region-switched BJT/MOSFET; PWM by phase averaging | SPICE; no AC/small-signal; no temperature model; wires ideal (0.05 Ω) |
| Logic | `src/logic/sim.ts` | Event relaxation of gate netlists; flattens custom chips; detects non-settling loops | No propagation delay / timing model |
| Embedded | `src/engine/mcu.ts` | Arduino **subset** transpiled to JS: digital/analog I/O, PWM, delay/millis, Serial, Servo | C++ compiler; no pointers, classes, interrupts, Wire/I²C; not AVR/ESP32 emulation |
| Mechanical | `src/physics/hexapodSim.ts` (Rapier) | Rigid bodies, torque-limited joints, SI units, planar leg IK, gaits | Calibrated servo, battery chemistry, backlash |
| 3D studio | `src/studio/*` | Assembly visualisation, quasi-static body IK, support polygon, static servo torque estimate | Dynamics; collision meshes separate from render meshes don't exist yet |

## UI defects observed (screenshots: `docs/baseline/before-*.png`, 4 sizes × 4 routes)
- **768 px wide: every page scrolls sideways by 61–105 px**: the 7-item top navigation doesn't fit.
- **390 px wide, lesson header:** the "Hands-on build" badge renders as a large empty oval.
- No page errors at any size.

## Dependency licenses (direct runtime)
three MIT · acorn MIT · jszip MIT-or-GPL-3.0 (MIT chosen) · qrcode-generator MIT · @dimforge/rapier3d-compat Apache-2.0 · react MIT.

## How to reproduce
```
npm ci
npm run typecheck   # tsc -b
npm run lint        # oxlint
npm test            # vitest: fixtures, sketch guard, inventory
npm run build
```
