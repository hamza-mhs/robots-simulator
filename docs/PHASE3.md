# Phase 3: robotics quality (13 Nov 2026)

Spec 09: "Upgrade rover, arm and hexapod rather than all 35 entries simultaneously. Add model detail,
calibrated parameter slots, wiring consistency and dimension-checked exports. Add one-leg IK
prerequisite path."
Exit gate: "joint/pin IDs reconcile, export checks pass, mechanical limits are visible and hardware
validation claims are backed by measurements."

Targets: **Joystick robot arm** (`arm`), **18-servo hexapod** (`hexapod`), **rocker-bogie rover** (`mars-rover`).

## Verification
| Check | Result |
|---|---|
| `npm test` | **16 files, 429 tests, all pass** (Phase 2: 225) |
| `npm run typecheck` | pass |
| `npm run lint` | 0 errors, 65 warnings: the Phase 0 set, diffed file by file |
| `npm run build`, `npm run build:single` | pass |
| 3D smoke (`.scratch/smoke2.cjs`) on every project touched (arm, hexapod, mars-rover, car, line-follower, radar, tank-arm): all modes, steps, tabs | 0 errors |
| Run-mode limits panel, calibration tab, one-leg lab (browser) | work; measurements persist across reload; 0 page errors |

## Exit gate, item by item
**Joint/pin IDs reconcile.** `tests/reconcile.test.ts` builds all 35 projects' 3D assemblies in Node
(`tests/support/fakeCanvas.ts`) and checks:
- every wire end and routing point is a named anchor on a real part;
- every build step adds parts that exist and draws wires that exist;
- every wire appears in some step;
- every visible part has hover information.

For the three targets, each actuator is declared once (`ActuatorDef` on the project: 3D part, brain pin or channel, firmware text, limits in firmware units, and where the limit comes from). The test then checks:
- the part exists;
- servos are wired to the pin the firmware drives;
- each motor has **both** leads on its H-bridge, with the bridge inputs on the firmware's pins;
- the firmware contains the exact statements;
- **run mode never leaves the limits**, under the default inputs, 6 random input sets, both extremes, and every action button (wave, dance, turn, look around).

**Export checks pass.** `src/studio/printcheck.ts` builds each printed part's STL from its own
geometry only (never a screw, servo or label attached to it). It welds the vertices and checks:
- every shell is closed (each edge used an even number of times);
- size in mm, with positive volume;
- the part fits a 220 × 220 × 250 mm bed.

`tests/printcheck.test.ts` runs it on every printed part of the three robots and tests the checker itself on known-good and known-bad meshes. The download pack now includes `stl/FIT-CHECKS.md`. It states the parts are **not manufacturing-verified**: the files are sound, but fit and strength need a test print.

**Mechanical limits are visible.** Run mode shows a live "Joints and limits" panel. It shows each actuator in firmware units, the rest position, amber near a limit and red at it, with the limit's source on hover. The hexapod's 18 servos are grouped one row per leg.

**Hardware validation backed by measurements.** No project claims calibration. A Calibration tab per robot lists the parameters the model assumes. Each shows its source (datasheet, firmware, design or estimate), a reference and how to measure it. You record your own value with date and instrument, and see the difference against a stated tolerance. Results export as `calibration.csv`, protected against spreadsheet formulas. `tests/calibration.test.ts` checks firmware-sourced values against the firmware text.

## Defects the new checks found, and what I did
| Where | Defect | Fix |
|---|---|---|
| Rover | All six motors had only their `+` lead wired; the `−` leads never reached the H-bridges, so as drawn **no wheel could turn** | Added the six `−` wires (OUT2/OUT4) to the motor-driver step |
| Rover | Run mode drove at 70 mm/s; the firmware times moves at 250 mm/s (40 ms/cm). Its speed slider went to 1.6×, beyond PWM 255 | Simulation uses the firmware's speed, capped at the N20's no-load ceiling (≈ 293 mm/s); slider is now the real PWM (80–255); the gap between firmware assumption and physics estimate is a calibration slot |
| Arm | Run mode used its own radian formulas: it could show "elbow −25°", outside the firmware's `MINA/MAXA`; the rest pose needed elbow 180°, past the 170° limit | Run mode now runs the firmware's logic (stick = speed, 1.5°/15 ms, dead zone, `constrain` to MINA/MAXA) through an explicit horn-calibration mapping |
| Hexapod (annotated firmware) | `acos()` with no clamp (out-of-reach targets → NaN pulses) and no pulse limit; the downloadable firmware had both, so the two copies disagreed | Same lines now clamp `c` to −1…1 and pulses to 600–2400 µs (line numbers kept, so step highlights still match) |
| Hexapod femur | Horn screw holes 8 mm from each pivot sat **outside** the 7 mm-radius ends: the part couldn't be screwed to its horn | Ends widened to 10.5 mm; test checks pivot spacing = firmware `FEMUR` |
| Arm base | Wall was a zero-thickness surface; a slicer would drop it | 3 mm solid wall |
| Arm finger | Pivot hole centred on the outline's edge | Rounded pivot end around the hole |
| Rover body | Exported as a **solid 950 cm³ block** (≈ 1.2 kg PETG) though it's an electronics box | Printable open tub, 3 mm walls (139 cm³), closed by the deck |
| Car, line-follower, radar | Steps added parts under keys that don't exist (`nylon`, `standoff`): the spacers never appeared at their step | Point at the real `nylonSpacer` parts; removed dead entries |
| Tank arm | Screws and horns with no hover information | Added |

## One-leg IK path
New guided lab **"One leg: put the foot there"** (`#/lab/one-leg-ik`), linked from the hexapod-family project pages and a new "Robots" group on the Build hub. It uses the same two-link solver as the firmware and simulator, shows the reachable zone, and teaches the firmware's angle convention (knee + 90°) and why out-of-reach targets must be refused, not clamped into fake success. The tests caught one of my own mistakes here: the challenge could ask for a target 128 mm away, beyond the leg's 125 mm reach. A "close enough" check had let it pass. Targets are now limited to reachable ones with 10 mm to spare, and a test enforces it.

## Not done, said plainly
- **Model detail.** I fixed geometry that was wrong (holes outside parts, zero-thickness walls, solid boxes) but did not add decorative detail such as fasteners, chamfers or cable slack.
- **Collision and visual meshes are still the same mesh** (spec 05 asks to separate them).
- **Mechanical interference is not checked:** two printed parts could overlap in the assembly without a test noticing.
- **No STEP or 3MF export.** STL only, with millimetres documented.
- **Rocker ±25° and bogie ±35° limits are design estimates**, labelled as such.
- **Hardware validation itself needs a real build:** the slots are ready, but no measurements exist yet.
