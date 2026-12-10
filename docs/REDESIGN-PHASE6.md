# Redesign Phase 6: five new robots on real physics (15 Nov 2026)

These are the five strongest from the 24-robot idea list. Each has the full project record:
- 3D build with ISO hardware;
- BOM with hover explanations;
- wiring that the electrical checker passes;
- build steps;
- firmware;
- "what breaks";
- a Run mode that is a **Rapier rigid-body world**.

The same worlds run headless in `tests/rigs.test.ts`, so every claim on a page is a test.

| Robot | Brain | What the physics does | What the tests check (measured) |
|---|---|---|---|
| **Servo joint test rig** | Nano | The arm hangs on a hinge with gravity. The MG996R is a stiff position loop capped at 0.92 N·m stall, with back-EMF damping. The INA219 current is modelled from the torque. | 200 g at 10 cm holds within 1° and draws 0.5–0.9 A. 1 kg at 12 cm stalls and droops to within 2.5° of acos(0.92 / needed torque), at ≈2.5 A. |
| **Force-sensing gripper** | ESP32 | Fingers on prismatic joints with a 12 N limit each. The objects are a block, a sponge (two bodies on a spring) and a ball. The FSR force is the solver's contact impulse, passed through the typical FSR 402 curve and a 10 kΩ divider. | Sponge held at 4 N ± 15 % after real travel. A rigid block overshoots a 1 N target, then lifts with the palm. Opening drops it. ADC counts rise with force. |
| **Weight-sorting conveyor** | Nano | Items ride a friction-driven belt onto a weighing bed on a stiff spring (the load cell). Grams come from the measured deflection plus HX711-sized noise. A servo arm swings across the belt for heavy items. | Four items (30/90/45/110 g) weighed within ±1.5 g. All four land in the right bins at a 60 g threshold. |
| **Power-aware rover** | ESP32 | A two-wheel chassis with a DC-motor torque–speed line per wheel. The battery is a Li-ion curve minus I·R. The INA219 reads the model's volts and amps. It patrols by encoders and gyro over a 12° ramp. | Completes the patrol. In power-saver mode the 0.25 s average stays under 3.9 W against a 3.5 W budget. Below 6.4 V the motors stop. |
| **Reaction-wheel balancer** | ESP32 | The pendulum sits on a 608 bearing. Equal and opposite motor torques act on the frame and flywheel. A 200 Hz state-feedback controller runs with sensor noise, and its torque falls with wheel speed. | Catches a 3.4° lean and settles within 0.5°. The wheel speed bleeds back down (K3). It survives a push. With the motor off it falls. |

## Rover power-saver: what the simulator actually showed

I measured both modes over one minute of patrol.

| Mode | Peak current | Energy per metre |
|---|---|---|
| Normal | 1.6 A | 6.7 J/m |
| Power-saver | 0.8 A | 7.0 J/m |

Power-saver does **not** save energy per metre here, because the electronics' constant draw is spread over a slower trip. The project page says so. Its benefit is less voltage sag and gentler treatment of the cells.

## Design fixes the checkers forced

- **Rover motors.** The electrical checker flagged the TT motors (rated 3–6 V) on an 8.4 V pack. The firmware ceiling is now 70 % PWM, which averages ≈6 V from a full pack, and the part declares `pwmMax: 0.7`.
- **Servo joint wires.** The servo's supply and ground wires are now 20 AWG. The checker flagged jumper wire at 2.5 A.
- **Gripper contacts.** Rapier's default contact softness let a 20 g block be squashed 6 mm. The small-object worlds now use cm tolerances and stiffer contacts.
- **Rover caster.** Its friction made it wedge at the foot of the ramp. A ball caster rolls, so it now has zero sliding friction.
- **Rover odometry.** It counted turns on the spot as distance. It now averages the signed wheel travel.

## Honesty labels

- All five robots are labelled **Behavioural** (Rapier). Each lists its model and limits in `src/content/fidelity.ts`.
- All five sit in the **Concept gallery**. Their printed parts have not been through the fit and print checks that the arm, hexapod and rover passed.
- Motor and sensor constants are datasheet- or vendor-typical, and marked as such on each page:
  - MG996R and MG90S torque;
  - TT motor figures;
  - FSR curve;
  - 2600 mAh cells.
- The reaction-wheel motor's torque and speed are **estimates** for a 24 mm brushless motor with a built-in driver, and the page says to measure them.

## Not done

- **No measurements on hardware.** None of these numbers have been checked against a real build. Calibration remains the user's job.
- **No swing-up for the reaction wheel.** It starts near upright, as the real one does when held by hand.

## Verification

- 32 test files: 694 passed, 4 skipped. The new `tests/rigs.test.ts` has 14 tests.
- The reconcile suite covers all five robots: every wire end is a real pin, every step adds real parts, and every visible part explains itself.
- Typecheck, build and single-file build pass.
- Lint is at 64 warnings, unchanged.
- I opened every robot in the browser in Overview and Run mode.
