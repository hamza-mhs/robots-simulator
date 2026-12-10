# CircuitLab: robotics from zero

An interactive course plus simulator. It runs from "what is voltage" up to an 18-servo hexapod:
electricity → breadboard circuits → semiconductors → microcontrollers → motors & power →
CAD & 3D printing → kinematics → PCBs → simulation & LLM integration.

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
npm run build          # static site in dist/ (deploy to Vercel / Netlify / GitHub Pages as-is)
npm run build:single   # ONE self-contained HTML file in dist-single/ (double-click to open, share as a file)
```

Routing is hash-based (`#/lesson/s1-first-led`), so it works from `file://` and on any static host with no server config.

## What's in Milestones 1–4

| Area | State |
|---|---|
| Circuit engine (`src/engine/`) | Modified Nodal Analysis solver with piecewise-linear diodes/LEDs/Zeners, NPN (cut-off/active/saturation), logic-level MOSFET with gate charge, capacitors (backward Euler), DC motor with back-EMF, LDR, fuse, pot, switches. Damage model: LEDs burn, resistors overheat, fuses blow, electrolytics vent, transistors fail short, missing flyback diodes kill switches. |
| Virtual DT9205A multimeter | Jacks matter: mA jack = 1 Ω shunt + 200 mA fuse; V = 10 MΩ; Ω/diode modes inject their own test current (so powered-circuit Ω readings are wrong, like the real thing); 3½-digit display with "1" overrange; continuity beep; 6-second scope trace. |
| Diagnostics (`diagnose.ts`) | Explains why a circuit fails: both legs in one strip, dangling legs, split rails, reversed LED, LED overcurrent, battery short/sag, floating MOSFET gate, BJT not saturated, missing flyback diode. |
| Stage 1 (full) | 15 lessons: 10 builds + 5 fault labs, auto-checked tasks, "why" boxes, debriefs. |
| Stage 2 (full) | 8 lessons: colour codes/datasheets, diodes, RC, BJT, MOSFET + flyback, Zener, LDR sensor, analog alarm mini-project. |
| Arduino Uno (Milestone 2) | Uno on the bench with clickable headers. Sketch editor (syntax highlight, Ctrl+Enter upload, error line numbers) + serial monitor. Arduino C++ subset is transpiled line-for-line to JS generators, so `delay()` pauses the sketch while the circuit keeps simulating. Pins: 25 Ω output stage, ~35 kΩ INPUT_PULLUP, floating inputs read random values, analogWrite PWM solved as duty-weighted phases, 40 mA pin death, 500 mA USB polyfuse trip + reset, common-ground detection. |
| Stage 3 (full) | Concept steppers plus 6 hands-on Uno lessons: first upload, killing a pin, buttons/pull-ups/floating, pot→ADC→PWM with meter averaging, millis() multitasking, two supplies without a common ground. |
| Motors & servos (Milestone 3) | Servo part (SG90 / MG90S / MG996R): decodes Servo-library pulses (544–2400 µs), speed and torque scale with supply voltage, adjustable load on the horn, stall → full stall current → burnout after 4 s, needs power + common ground to respond. `Servo` library in sketches (attach/write/writeMicroseconds/read/detach, arrays of servos). One-channel H-bridge (TB6612 MOSFET vs L298N bipolar with ~2 V loss): IN1/IN2 logic, coast/brake, PWM speed. |
| Stage 4 (full) | Explainers plus 5 hands-on lessons: DC motor, first servo + sweep, three servos tripping the USB fuse (fix: separate pack + common ground), stalling a servo under load, H-bridge direction/PWM speed and L298N vs TB6612. |
| Projects (Milestone 4) | **23 guided projects** (10 small, 8 medium, 5 complex), each a sequence of explained steps with automatic checks, real wiring and real Arduino code: traffic light, Morse beacon, night light, reaction game, binary counter, battery monitor, XOR staircase light, knob servo, electronic dice, servo thermometer, pedestrian crossing (state machine), parking sensor (HC-SR04), thermostat with hysteresis, light-seeking tracker, motor speed controller, 3-chip full adder, latching tripwire alarm, combination lock, obstacle-avoiding rover, 2-joint IK arm, teach-and-replay arm, hexapod leg on the bench, hexapod in physics. |
| Digital logic stage | Binary, gate explorer with truth tables, gate-level circuits (half/full adder, mux, SR latch, D latch, edge-triggered D flip-flop), and 4 breadboard builds with real **74HC00/02/04/08/32/86** chips (simulated electrically: powered, push-pull outputs, feedback memory, floating-input diagnostics). |
| New parts | HC-SR04 ultrasonic (with `pulseIn()` timing), NTC thermistor (β = 3950), 74HC logic family. Sketch API adds `pulseIn`, `bitRead/Write/Set/Clear`, `acos/asin/atan/tan/log/exp/sq/degrees/radians`. |
| Physics lab (Milestone 4) | Rapier (WebAssembly rigid-body engine) hexapod: 19 bodies, 18 revolute joints with force-based position motors capped at each servo's stall torque, foot friction, gravity, 240 Hz. Choose servo (SG90 / MG90S / MG996R), frame mass, gait, stride, height, spread; see sag, falls, distance walked and per-leg femur load. |
| Navigation | Contents drawer on every lesson/project, Ctrl+K search over everything, Projects page with level filters, projects linked from each stage. |
| Stages 6–7 | Explainers with interactive widgets: Arduino line-stepper (Blink / INPUT_PULLUP / analog→PWM), logic levels, PWM, H-bridge, servo pulses, torque check, LiPo budget, parametric CAD with STL export, 2-link IK, 3D hexapod (tripod/ripple/wave), rover, arm. |
| Stages 7–8 | Intro lessons (PCB workflow, IPC-2221 trace width, minimal ATmega328P, sim ladder, LLM architecture) + roadmap. |
| Projects | 10 projects, from LED to LLM hexapod, linked to lessons; live 3D viewers. |

Every hands-on lesson has an automated walkthrough check (solution circuit → all tasks pass, no task passes on an untouched board).

## Robot studio (`#/projects`, `#/p/:id`)

A grid of robot cards. Opening one shows a big 3D canvas (orbit 360°, including underneath) with three modes:

- **Build it**: a step timeline with play/pause and ‹ › (or arrow keys). Each step flies its parts into place and grows the wires pin to pin, with labels at both ends. The side panel says what to do, why, what to be careful about, which wires go where, the estimated power on each supply rail, and the lines of code that matter for that step.
- **Run it**: the finished robot working (walking, driving, sweeping, tracking, balancing, talking), with a few controls and a live current estimate per rail.
- **Exploded**: every part pulled apart, grouped by job.

Hover any part or wire for what it is, why it's there, why it sits where it does, what happens without it, and its voltage/current. Below the canvas: How it works, the full code with a plain-English note per line, Parts & files (BOM, per-part STL, GLB, code, zip pack) and What can break.

Robots (33): 18-servo hexapod (35 atomic steps, down to each servo screw), talking hexapod, scout hexapod (ESP32-S3 camera streamed to a phone remote, sonar, Claude voice, safety-interlocked Class 2 laser; also as two armoured versions, Wedge and Rhino, with a raked carapace, chin/tail wedges, thigh plates and claw blades), obstacle-avoiding car, line-following racer, joystick robot arm, gesture-controlled arm, ultrasonic "radar" scanner, drone-tracking camera, 8-servo robot dog, self-balancing robot, 5" quadcopter (Betaflight), RC car + home-made transmitter (nRF24), talking robot head (Claude + camera), 24 GHz mmWave radar station with a sweep display, sky-watch drone sound detector (alarm only), two-legged walker, mini-sumo, robot drummer (MOSFET + flyback diode per solenoid), robot hand with a flex-sensor glove, rocker-bogie rover with a Claude mission planner, 17-servo mini humanoid (Claude picks moves from a fixed menu via tool use), SO-101 leader/follower arms with a GR00T policy: you teleoperate the follower with the leader arm to record demos on a MacBook, fine-tune on a rented cloud NVIDIA GPU, then run the policy on the GPU server (or, unofficially, on the Mac via a community MLX port); the simulator does not run GR00T, plus ten sensor-heavy builds: 10-joint robot snake (ToF + IMU), mecanum rover that maps a room with 4 laser sensors, 6-servo Stewart platform that levels itself, XY pen plotter (G-code, limit-switch homing), tic-tac-toe SCARA arm with an electromagnet and Claude, self-watering greenhouse (soil, BME280, LDR, pump, fan, vent, colour dashboard), dual-axis solar tracker with an INA219 power meter, Pixar-style desk lamp (hand following + clap wake), tracked rover with a 4-DOF arm, FPV ESP32-CAM and nRF24 remote, and a colour-sorting conveyor (TCS34725 + break-beam timing).

Every build is split into micro-steps (`studio/microsteps.ts`): parts go in a few at a time and each wire group (power, I²C, SPI, servo plugs) is its own step. Exploded view plays as an animation with numbered callouts. Every Run mode has action buttons (walk, turn, wave, sit, dance, nod…). Hovering a part and clicking pins its card, which carries buy links for Digilog, Electrobes and Daraz (`studio/buy.ts`: product links checked Nov 2026, store search as fallback, with a suggested alternative where a part isn't stocked locally).

**Power check** (`src/studio/electric.ts`): every project is checked against the rules a real build has to pass: supply vs demand per rail (typical and peak), regulator headroom at a flat battery, regulator input limits, linear-regulator heat, part voltage ranges (with PWM caps), 5 V outputs into 3.3 V inputs (unless a divider is drawn), GPIO current, wire gauge vs current, shared ground, battery runtime, plus project-specific maths (LED resistors, transistor saturation, MOSFET gate drive). Results and formulas are on the Power check tab. Figures are estimates from datasheet typicals.

**Seeing it work**: once a robot is switched on, light pulses travel along the wires (speed grows with current; ground flows back to the supply; signals blink). The How it works tab draws a block diagram (power, senses, brain, helpers, outputs, with each bus named) and a sequence diagram of one pass of the main loop.

**Physically consistent 3D** (`src/models/mount.ts`): boards sit in female sockets on perfboards or on standoffs/nylon spacers with real screws; servos hang by their tabs in printed windows, towers or cradles with M2 tab screws; motors bolt to plates or sit in clamps; small modules without holes go on foam tape. Passives are modelled where the circuit needs them (gate resistors and pull-downs on MOSFETs, flyback diodes, bulk capacitors on servo and motor rails, dividers). Enclosures are printed shells: the **X-ray** button (or "See through this part" on a pinned part card) ghosts them so you can see inside. A development checker (three-mesh-bvh, not shipped) tests every robot in its rest pose for floating parts (not connected to the floor through touching parts) and parts overlapping by more than 1 mm; designed overlaps (press fits, sockets, belts in clamps, push rods in guide holes, a camera inside a hollow eyeball) are marked as such.

Code: `src/studio/` (`Viewer.tsx`, `ProjectPage.tsx`, `core.ts`, `projects/*.ts`). 3D parts with named pin anchors: `src/models/components.ts`. Add a robot by writing a `ProjectDef` and registering it in `projects/index.ts`.

## Logic lab (`#/logic`, `#/logic/:lesson`)

A gate editor in SVG: drag parts from the bar (or click to add), drag from an output dot to an input dot to wire, click switches to flip them, Delete removes, wheel/buttons zoom, drag empty space to pan. The simulator (`src/logic/sim.ts`) flattens custom chips into primitives and relaxes the netlist until it settles; loops that never settle are flagged as unstable. Edge-triggered flip-flops sample D at the previous settled value.

35 lessons in 7 sections (basics, gates from NAND, adders, mux/decoder, memory, ALU + mystery boxes, Test yourself). Gates use standard ANSI symbols. Each lesson shows its Boolean maths; Simulate walks through every truth-table row and shows the verdict; the side panel explains *why* the output settles in that order (signal levels, step by step), draws a timing diagram, and derives the minimal sum-of-products (Quine–McCluskey). "Show me how" rebuilds the reference solution one gate and one wire at a time. Free build lets you set your own goal table and test against it. Combinational lessons are checked live against a goal truth table; memory lessons run a step-by-step test you can play on your own circuit. "Save as chip" turns any circuit into a reusable part (switches → inputs, lights → outputs). Progress, circuits and chips are kept in localStorage. `.scratch/logic.ts` holds a reference solution for every lesson at par and checks empty circuits never pass.

## Project layout

```
src/
  engine/      board geometry, parts catalog, MNA solver + meter + damage, diagnostics
  content/     curriculum: stage1.ts, stage2.ts, stages3to8.ts, projects (index.ts)
  workbench/   breadboard SVG, toolbox, inspector, multimeter panel
  widgets/     interactive explainers (Calc, Arduino, IK2, Cad, Robot3D)
  ui/          lesson page, rich text, progress store (localStorage)
  models/      dimensioned 3D parts with pin anchors, robot assemblies
  studio/      robot studio: viewer, project page, project definitions
```

Adding a lesson = adding an object to a stage file: `setup()` returns starting parts, `tasks[].check(ctx)` reads the live solve result.

## Known model limits (honest list)

- Inductive kick is modelled as an **event** (spike detected when coil current collapses with no freewheel path), not a waveform.
- Diodes/LEDs are piecewise-linear (knee + series resistance), not Shockley exponential. Readings are within ~0.1 V of datasheet typicals.
- Motor model is a lumped back-EMF approximation of a 6 V TT gear-motor.
- The sketch runtime supports the common Arduino subset (setup/loop, digital/analog I/O, PWM, timing, Serial output, enums, arrays, #define). No classes/structs, pointers, interrupts or libraries (Servo/Wire) yet. Busy-wait loops on inputs are caught as infinite loops, because inputs update between 1 ms steps.
- The physics lab's load % is a static estimate (weight shared by feet on the ground × lever arm); the sag and falls themselves come from the engine. Simulated servos have no backlash, delay or voltage sag.
- The kinematic 3D viewers (rover, arm, hexapod preview) are geometry only; the physics lab is the dynamic one.
- C integer division inside expressions isn't emulated (`now / 200` gives a fraction); integers are truncated on declaration and in `int` function returns. The project code avoids relying on it.


## Drive a robot from your phone

1. In the `app` folder run `npm run remote` (same as `npm run dev`, but shared on your Wi-Fi).
2. Open a robot on the PC, switch to **Run it**, press **Phone remote** in the toolbar and scan the QR code with your iPhone (same Wi-Fi). Or type the address it shows, ending in `#/remote`.
3. In Safari, Share → Add to Home Screen makes it open full-screen like an app.

The left pad drives (up = forward, sideways = turn), the right pad aims the Scout's head (let go and it goes back to tracking), and the buttons trigger Dance, Wave, Look, Turn, Talk and the laser. Position, heading, balance and servo load stream back to the phone.

It works only from the dev server: the single-file `circuitlab.html` has no server for the phone to talk to. `npm run remote` makes the dev server reachable by anyone on your network, so use it on a network you trust.

## Phase 1 (Nov 2026)
- What changed, test results and release blockers: `docs/CHANGES.md`
- Phase 0 baseline and audit: `docs/BASELINE.md`
- Turning on Google sign-in (off by default): `docs/SUPABASE.md`
- Phase 2 (isolated sketch runtime, guided labs, undo/redo, instruments, netlist): `docs/PHASE2.md`
- Phase 3 (arm, hexapod and rover reconciled across 3D/wiring/firmware, print checks, calibration, one-leg IK lab): `docs/PHASE3.md`
- Phase 4 (real Arduino over Web Serial at `#/hardware`, CLDP/1 protocol, firmware in `firmware/`, optional phone-sharing relay in `server/relay/`): `docs/PHASE4.md`
- Phase 5 (breadboard → two-layer board lesson at `#/pcb`: KiCad footprints, rule checks, 3D, KiCad and Gerber export, KiCad import with loss report): `docs/PHASE5.md`
- Phase 6 (debounce, PID and sensor-fusion labs; Library → Catalog register with honest Illustrative/Checked statuses): `docs/PHASE6.md`
- Close-out (interference check and 24 model fixes, 3MF export, winding check, stability lab, PNP transistor, expert review sign-off): `docs/CLOSEOUT.md`
- Redesign Phase 0 (goal-first Learn, 3D breadboard bench, workspace shell, robot Overview, chip pinout fix): `docs/REDESIGN-PHASE0.md`
- Redesign Phase 1 (Projects with Concept gallery, Library, My workspace, Sandbox in the shell): `docs/REDESIGN-PHASE1.md`
- Redesign Phase 2 (3D bench complete, current flow): `docs/REDESIGN-PHASE2.md`
- Redesign Phase 3 (CodeMirror editor, per-part code, project files and zip): `docs/REDESIGN-PHASE3.md`
- Redesign Phase 4 (555, LM358, LM393, 74HC393, 7805 models; 12 builds; component explorer): `docs/REDESIGN-PHASE4.md`
- Redesign Phase 5 (ISO hardware library, wire looms, FDM layer lines, rover 608 pivots): `docs/REDESIGN-PHASE5.md`
- Redesign Phase 6 (five robots on tested Rapier physics: servo joint, force gripper, weight sorter, power-aware rover, reaction wheel): `docs/REDESIGN-PHASE6.md`
- Redesign Phase 7 (adaptive 3D resolution, phones, accessibility, final verification): `docs/REDESIGN-PHASE7.md`
- `npm test` runs the numerical fixtures, the sketch guard, the LED lab, progress, drafts and RLS tests.
