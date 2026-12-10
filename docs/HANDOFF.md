# Work-in-progress handoff (read first when resuming)

Working tree: /home/claude/circuitlab/app · Spec: /tmp/claude-0/-home-claude/506bbc92-7541-5fee-82ac-33233ea51d94/scratchpad/spec/circuitlab-specification/ (09-DELIVERY-PLAN.md = phases)
Mode: fully autonomous. User (13 Nov 10:22): "start doing all phases 1 by 1". Work in this container; deliver a zip per phase to /mnt/user-data/outputs + SendUserFile.
Dev server: `npx vite --port 5199 --strictPort` (restart if the container was recycled). Screens: .scratch/vp.cjs <prefix> <routes…>.

## Auto-resume rule
On every resumed turn: FIRST schedule the next safety wake-up (send_later +305 min, same message), THEN continue the next unchecked item, ticking items here as they finish.
Stop the chain (schedule nothing) only when Phase 6 is delivered, or a step needs the user (then message them).

## Done
- Phase 0 (docs/BASELINE.md) and Phase 1 (docs/CHANGES.md), delivered as circuitlab-phase1.zip.
- Phase 2 (docs/PHASE2.md), delivered as circuitlab-phase2.zip.
- Phase 3 (docs/PHASE3.md), delivered as circuitlab-phase3.zip.
- Phase 4 (docs/PHASE4.md), delivered as circuitlab-phase4.zip.
- Phase 5 (docs/PHASE5.md), delivered as circuitlab-phase5.zip.
- Phase 6 (docs/PHASE6.md), delivered as circuitlab-phase6.zip. ALL SIX PHASES DELIVERED. Remaining work = user actions listed in PHASE4/5/6 'Not done'.

## Phase 2: trustworthy circuit and logic lab (spec 09 + 02/03/04)
Exit: every authored lesson has a model tier, sources and automated expected observations; deterministic replay and bounded runaway-code tests pass.
- [x] A (done: src/sandbox/*, .scratch/isolation.cjs passes, all 30 sketch lessons run) Isolate sketch execution: opaque-origin sandboxed iframe (srcdoc, CSP connect-src 'none') → blob Worker running Mcu; main page keeps a proxy with the same surface; watchdog kills a hung worker; capability errors for unsupported libraries. Browser tests: parent localStorage unreachable, hang killed, blink still works. Then lift the sign-in release blocker in docs.
- [x] B (done: tests/sandbox-protocol.test.ts, seeded random()) Deterministic replay + runaway-code tests (Node: solver+Mcu loop, same inputs → identical pin/serial logs).
- [x] C (done: src/labs/* 10 labs + LED lab, tests/labs.test.ts 70 checks, Build hub + Learn links) Generic lab engine (data-driven steps from the LED lab) + 10–14 foundation labs, each with expected observations checked by tests: open circuit, power/heating, series vs parallel, divider (loaded), diode polarity, RC charging, transistor switch + flyback, floating input/pull-up, PWM dimmer, LDR + ADC, half adder (logic), plus LED resistor ported.
- [x] D (done: Workbench setParts history, Ctrl+Z/Y, buttons) Undo/redo in the sandbox (wiring + value edits), restorable reset.
- [x] E (done: scope timebase+hold, PinTimeline, PowerBudget, engine/netlist.ts + tests, Export menu) Meters: oscilloscope trace (probe V vs time) + check multimeter modes; netlist export with stable IDs.
- [x] F Verify, docs/PHASE2.md, zip circuitlab-phase2.zip, send. (DELIVERED)

## Phase 3: robotics quality (spec 09 + 05). Targets: 'arm', 'hexapod', 'mars-rover'.
Exit: joint/pin IDs reconcile, export checks pass, mechanical limits are visible, hardware validation claims backed by measurements.
- [x] A (done: tests/reconcile.test.ts 159 checks; fixed car/line-follower/radar step keys, tank-arm info) Reconciliation test for all 35 projects (wires/via/steps/BOM info resolve; tests/support/fakeCanvas.ts lets models build in Node). Fix defects found: car+line-follower step add 'nylon', radar 'standoff', missing PartInfo (line-follower sg90/horn/sonarMount, gesture-arm uno/shield/lid/joystick, tank-arm m3x30/horn, 'wiring'/'jumpers' keys).
- [x] B (done: ActuatorDef + RunHooks.joints for arm/hexapod/mars-rover; arm run = firmware logic; hexapod annotated firmware clamps; rover motor − leads wired, PWM slider) JointDef table on ProjectDef (servo inst, wire, pin, firmware statement, min/max/rest in firmware degrees) for arm (4), hexapod (18, parse CH table), mars-rover; RunHooks.joints() reports firmware-degree angles; test: run-mode angles stay within limits under auto + random inputs. FOUND: arm run mode reports e.g. "elbow −25°" (outside firmware MINA/MAXA) → make arm run mode firmware-equivalent (stick = speed, constrain).
- [x] C (done: src/studio/Limits.tsx in Run mode) Limits visible: joint gauge panel in Run mode (angle vs min/max, amber near limit).
- [x] D (done: src/studio/calibration.tsx tab + calibration.csv in pack; tests/calibration.test.ts; rover sim speed = firmware 250 mm/s) Calibrated parameter slots: per project params (datasheet/estimate/measured with date+instrument, stored locally), Calibration tab, included in download pack; never label "calibrated" without measurements.
- [x] E (done: src/studio/printcheck.ts, tests/printcheck.test.ts; fixed arm base wall, finger pivot, femur horn holes, rover solid body; FIT-CHECKS.md in pack) Dimension-checked exports: STL checks (manifold edges, closed volume, mm, bbox vs declared dims, fits a 220×220×250 bed) in tests + a fit-check report in the pack; "manufacturing verified" blocked.
- [x] F (done: src/labs/oneLegIk.tsx, Robots group on Build hub, link on hexapod pages) One-leg IK guided lab (coxa/femur/tibia, uses validated ik2), linked as prerequisite on hexapod pages.
- [x] G Verify, docs/PHASE3.md, zip circuitlab-phase3.zip, send. (DELIVERED)
## Phase 4: controlled hardware (spec 06). Hardware validation itself needs the user's board.
Design: CLDP/1 text frames `$CL1,<TYPE>,<seq>,<ms>[,k=v]*<CRC16-CCITT hex>\n`, ≤160 chars, types HELLO CAP TEL HB CMD ACK FAULT;
commands are named ops (set/servo/arm/disarm/stop) on declared pins only; sid-scoped; seq strictly increasing (replay → FAULT);
actuators only while ARMED; no host HB for 500 ms → safe state + FAULT wdt, re-arm explicitly; AVR hardware watchdog 1 s.
- [x] A (done: tests/hardware.test.ts 23 checks) src/hardware/protocol.ts (crc16, encode, bounded LineParser, decode/validate) + VirtualDevice (same state machine) + HostSession (handshake, clock offset, HB, arm/stop) + tests.
- [x] B (done: firmware/circuitlab_uno/{cldp.h,.ino}, firmware/test harness+stubs, tests/firmware-conformance.test.ts: scenario + 5×600-step fuzz byte-identical, mutation-checked; NO avr-gcc here → not compiled for AVR, RAM estimated ~1.1 KB) firmware/circuitlab_uno/circuitlab_uno.ino + firmware/test (Arduino stubs, g++) → conformance test: same vectors through TS device and compiled C++.
- [x] C (done: src/hardware/{HardwarePage,links}.tsx, Build hub card; browser-tested in sim mode) #/hardware page: Web Serial capability detection + fallback, connect by gesture, confirm device vs manifest, live telemetry vs sim, explicit ARM + STOP, disconnect → safe; "Simulated board" mode clearly labelled. No flashing.
- [x] D (done: src/hardware/manifests.ts UNO_STARTER + confirmDevice; conformance test checks firmware caps == manifest) Manifest (board, fw hash, pins, components, netlist) for the first slice (Uno sensor starter: LDR A0, LED **D6**, servo **D9**). NOTE: on an Uno the Servo library disables analogWrite on D9 AND D10, so the LED cannot be PWM on D9 with a servo attached → LED moved to D6 (Timer0).
- [x] E (done: server/relay/relay.mjs + tests/relay.test.ts 16; relayClient, ShareControl, HardwareJoin; e2e desktop+phone via local relay passed) server/relay (Node ws): single-use 60 s pairing, desktop accepts, view/control roles, session scoping, rate limit, size limit, idle expiry, origin check, controller-heartbeat loss → safe; tests. Client used only when VITE_RELAY_URL set.
- [x] F Verify, docs/PHASE4.md, zip circuitlab-phase4.zip, send. (DELIVERED)
## Phase 5: PCB foundation (spec 07/09): schematic → board lessons, footprints, DRC, 3D board view, KiCad interop fixtures.
Exit (09): known-good and known-bad boards correctly classified for the supported rules; imports report loss; export dimensions and drill alignment verified. Statuses kept separate: preview / rule-checked / fabrication-reviewed (app never sets the last).
Exercise: "LED indicator" board: J1 1x02 header (D9, GND), R1 220R axial 0207 P10.16, D1 LED 5 mm; nets from buildNetlist of the breadboard circuit (D9, N1, GND; uno pins → J1).
Footprints: real KiCad library files (github.com/KiCad/kicad-footprints mirror, KiCad 5 format, CC-BY-SA 4.0 + exception) copied to src/pcb/kicad/. Independent checkers installed: pip pygerber 2.4.3, kiutils.
- [x] A Plan (this list).
- [x] B (done: tests/pcb.test.ts) src/pcb/{sexpr,footprints,board,geom}.ts: bounded s-expr parser (size/depth/node limits), footprint parser (module|footprint), board model, copper geometry. Tests.
- [x] C (done: 2 good + 10 bad fixtures exact, + pins/lead/vertical unit cases) src/pcb/drc.ts: width, drill, annular, clearance/short, edge, courtyard, unrouted (connectivity), footprint-vs-schematic pins. Fixtures: 1 known-good + ≥8 known-bad (one defect each) → exact classification.
- [x] D (done: tests/pcb-io.test.ts incl. kiutils+pygerber check via tests/support/pcb_check.py, self-test with shifted drill) src/pcb/kicadPcb.ts export/import (KiCad 7 subset) with loss report + preserved original; src/pcb/gerber.ts (RS-274X + Excellon). Tests: round-trip; kiutils parses our export (python, skip if absent); pygerber parses gerbers, outline = board dims, every drill hit on a pad flash on both copper layers.
- [x] E (done: src/pcb/{PcbPage,PcbEditor,Pcb3D,pcbScene,route}.tsx; browser walkthrough desktop + phone tap-to-place; real KiCad 9 demo board import 0.2 s, DRC 0.5 s) #/pcb page: 6 guided steps (nets → footprints+pin 1 → place → route → check & repair challenge → 3D inspect + export/import), mobile assisted placement/routing, Build hub + Learn link.
- [x] F Verify, docs/PHASE5.md, zip circuitlab-phase5.zip, send. (DELIVERED)
## Phase 6: advanced expansion (spec 09): further components, richer embedded models, control/estimation electives, advanced robot subassemblies. AI and billing stay separate projects.
Exit: content and model review capacity grows with catalog; unsupported projects remain labeled illustrative.
- [x] A Plan: slice = 3 new guided labs (embedded model, control, estimation) + content register with honest statuses.
- [x] B src/labs/buttonBounce.tsx + models/bounce.ts (stage 5: contact bounce, lockout vs wait-until-steady debounce).
- [x] C src/labs/motorPid.tsx + models/motor.ts (stage 10: PID speed control with encoder quantisation, load, saturation, anti-windup).
- [x] D src/labs/tiltFilter.tsx + models/tilt.ts (elective: complementary filter, gyro bias drift vs accelerometer shake).
- [x] E src/content/{status,catalog}.ts + Library → Catalog tab + Illustrative/Checked chips on robot cards and pages; tests/catalog.test.ts.
- [x] F Verify, docs/PHASE6.md, zip circuitlab-phase6.zip, send. (DELIVERED) → ALL PHASES DELIVERED; auto-resume chain stopped.

## Close-out (after all six phases): "whatever is left", in order of value. Auto-resume: trig_01T3eS35F2cqNDEBLuiMSZ5h (+305 min chain).
Needs the user (cannot be done here): real Uno test, open in KiCad, fab review, calibration measurements, expert review itself, AI/billing (separate projects per spec 09).
- [~] 1 AVR compile: BLOCKED here. GitHub release downloads 403; the only route found (a prebuilt avr-gcc inside the npm tarball quirkbot-avr-gcc) was refused by the session's safety policy (running a third-party native binary). Left for the user: Arduino IDE → Verify shows flash/RAM.
- [x] 2 (done: Stage.tools; s7 links #/pcb, s3 links #/hardware; PID lab moved to s4 'Motors and control') Learn: a "PCB foundations" stage linking the board lesson; link new labs from their Learn stages.
- [x] 3 (done: src/labs/supportPolygon.tsx + models/stability.ts, validated tier, 6 observations) Support-polygon / static-stability lab (spec 04 foundation for advanced robots).
- [x] 4 Interference (src/studio/interference.ts, tests/interference.test.ts: 24 clashes found and fixed) + 3MF (threeMfFiles, partShells, models/merge.ts keeps pieces; trimesh check tests/threemf.test.ts) + printcheck now detects inward-facing faces (fixed ExtrudeGeometry hole winding: orientHoles) + per-part print status/3MF buttons in Parts tab. Catalog scan: 19 illustrative-project parts still fail checks (now shown on their Parts tab).
- [x] 5 (done: PNP 2N2907 in parts/solver/breadboard/symbol/readings/diagnose/SPICE; 10 MΩ B–E leakage fixes floating-base turn-on for both BJTs; tests/pnp.test.ts 6 fixtures; no regressions) One new breadboard component with solver fixtures (e.g. logic-level N-MOSFET) if not present.
- [x] 6 (done: migration 20261113100000_reviews.sql, tests/reviews-rls.test.ts 8, src/account/reviews.ts, Catalog sign-off UI, docs/SUPABASE.md) Content review sign-off: Supabase table + RLS + reviewer UI behind the accounts flag (pglite RLS tests).
- [x] 7 Verify, docs/CLOSEOUT.md, zip circuitlab-closeout.zip, send. (DELIVERED) Close-out complete; only user-side items remain. Auto-resume stopped.

## Redesign (plan: "CircuitLab redesign plan: 3D-first learning by building")
- [x] Phase 0, the vertical slice: new nav and Learn, the 3D bench, the workspace shell, the arm's new look, and the chip pinout fix. See `docs/REDESIGN-PHASE0.md`. Approved by the user ("complete whats left go ahead", 14 Nov): run Phases 1–7 without stopping, zip per phase.
- [x] Phase 1: app-wide UI (Projects with Concept gallery, Library, My workspace, Sandbox in the shell). `docs/REDESIGN-PHASE1.md`
- [x] Phase 2: 3D bench complete (TO-220, HC-SR04, current flow, sweep of 874 parts). `docs/REDESIGN-PHASE2.md`
- [x] Phase 3: code experience (CodeMirror 6, per-part code, files, project zip). `docs/REDESIGN-PHASE3.md`
- [x] Phase 4: circuits and logic catalogue: 5 chip models + 7805, 12 tested builds (of 45 planned), component explorer (docs/REDESIGN-PHASE4.md)
- [x] Phase 5: robot standard: ISO hardware library used by every robot, wire looms with ties, FDM layer lines (visual only), rover 608 pivots (docs/REDESIGN-PHASE5.md)
- [x] Phase 6: five new robots (servo joint, force gripper, weight sorter, power-aware rover, reaction wheel) on tested Rapier worlds (docs/REDESIGN-PHASE6.md)
- [x] Phase 7: finish: adaptive resolution + idle-when-unseen 3D, quality setting, phones at 390 px, axe clean on 24 routes, skip link, reduced motion (docs/REDESIGN-PHASE7.md). REDESIGN COMPLETE; remaining items are the user-only list in PHASE7.md.

## Polish round (started 14 Nov, after the redesign)
User asked: polish all UI, make sure every project works, detail the 3D models; decided: Radix primitives styled with the existing CSS (not shadcn/Tailwind), and a 3D detail pass on all 40 robots evenly. Keep going across sessions (auto-resume via send_later).
- [x] Audit sweep: 78 lessons, 0 errors (production preview); robots: 40 of 40 build and run on the production preview with 0 console errors (the quadcopter 'Invalid hook call' was a dev-server dep re-optimisation artefact after adding Radix; it does not occur in the build)
- [x] Fix audit findings (so far): armour shell flying in Overview + card shots, run-mode overlays on product cards, search rows blown up by a .concept class clash (renamed .concept-gallery), Library/Labs/My workspace misaligned left edge, bench 3/4 view cutting off the battery in Split, run-mode camera too tight for robots with scenery, follow camera lost on slow frames
- [x] Radix (src/ui/kit.tsx + kit.css): robot sliders/switches, topic + inspector selects, tooltips on robot and bench toolbars, search as a focus-trapped dialog with listbox roles; native range inputs restyled to match
- [~] 3D detail pass, all 40 robots: every PCB now has a solder-mask texture with traces, vias and tinned mounting rings; DC jack, ball caster, XT60, fan, buzzer, LDR, pump, electromagnet, relay, break-beam, USB mic, INA219 terminal re-modelled (pins unchanged); rover grouser wheel re-modelled (TPU tyre with rounded shoulders and 16 chevron grousers, five-spoke hub, D-bore boss, set screw; still closed shells for the print and 3MF checks); free wires bow by their horizontal run (loom.ts archOf), so wires to mast-top sensors no longer loop far above them
  - Round 2 (polish-2): robot dog thighs and shins are printed links (rounded bosses, horn screw pattern, pivot hole, lightening slot; printed.ts legLinkG, closed shells); humanoid U-brackets have rounded horn ends, a 4-hole horn pattern, a lightening slot and web bolt holes; project card shots now frame the visible meshes' projected box (shots.ts fitBox), so tall robots (biped, balancer, talking head, drone tracker) are no longer cropped and hidden armour no longer shrinks the hexapods
  - Still open: routed wire paths (via points) on the busiest decks (robot dog, mars rover) and a wire-vs-part clearance check (the tests check pins, not clearance)
- [x] UI polish + verification: tsc clean, 694 tests pass / 4 skipped, oxlint 64 warnings (baseline), axe clean on projects, robot pages (incl. Run), sandbox, library, components, me; greenhouse status no longer ends with a dangling separator; packaged as polish-1, then polish-2 (re-swept the changed robots: 0 errors)
