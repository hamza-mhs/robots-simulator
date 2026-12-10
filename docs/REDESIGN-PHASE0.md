# Redesign Phase 0: the vertical slice (13 Nov 2026)

The plan is the doc "CircuitLab redesign plan: 3D-first learning by building". Phase 0 builds one slice of every layer so the look and the interaction can be judged before anything is scaled up. **The next phase starts only after you approve the slice.**

## What's in it

### 1. A new structure
- **Navigation** has four destinations: Learn · Projects · Library · My workspace.
  - Build moved into Library → *Labs and workspaces*.
  - Every old route still works: `#/build`, `#/circuits`, the old stage path at `#/course`, and all lesson and project links.
- **Learn** (`#/learn`) opens on "What would you like to learn?": six goal cards and a Continue strip.
  - The card images are rendered from our own 3D models by `scripts/render-goals.cjs`, using the hidden route `#/render/<goal>`.
  - No AI imagery is used anywhere.
- **Track pages** (`#/learn/<track>`) have:
  - a search box and level filters (empty levels are hidden);
  - cards showing a render of the actual circuit, the title, one line, the level and two plain-word topics.
  - The circuit renders are made live by one shared off-screen renderer, so a page with many cards still uses a single WebGL context.
- **Explore components** (`#/learn/components`) shows every part as a 3D thumbnail, with how to tell its legs apart.

### 2. The 3D bench (`src/bench3d/`)
**Same data as before.** `Board3D` takes exactly the props of the 2D `Breadboard`: the same parts, holes and callbacks. Every lesson, draft and project opens in 3D with no conversion. The workspace offers **3D, Circuit (2D) and Split** views, and your choice is remembered.

**True scale.** 2.54 mm pitch with the real 830-hole layout and rails.
- The Arduino Uno headers are at their real positions.
- Parts are modelled at package size:
  - resistors with colour bands from their value;
  - 5 mm LEDs that glow with the current the solver calculates;
  - electrolytic capacitors with the stripe on the − leg;
  - TO-92 transistors;
  - DIP chips with their part number and pin-1 notch;
  - slide switches, tactile buttons, a trimmer pot, an LDR and a buzzer;
  - 9 V, AA and USB supplies;
  - a servo and a DC motor;
  - driver and sonar modules.

**Interaction.**
- Hovering a hole lights its whole metal strip and names it.
- Clicking places parts and wires exactly as in 2D. When a tool is active, the camera turns to look straight down.
- Switches flip and buttons press on the model itself.
- Phones open on the top view.

### 3. One workspace shell for every hands-on lesson and project
**Left column:** the step outline, then "Parts in this circuit" with 3D thumbnails. Hovering a part highlights it on the board.

**Centre:** the bench, with these around it:
- **input toggles** above it, labelled A = 0/1 and so on, plus the output LEDs;
- an **Add part** menu, and Undo/Redo;
- bottom tabs: **Truth table** (logic circuits), **Code** (Uno), **Meter** and **Checks**.

**The truth table fills in as you try each input combination on the real circuit.** It highlights the current row and shows a live gate symbol next to it.

**Right column:**
- one step at a time: an imperative title, one sentence, "Show me how", one "Why?", and **Check my circuit**;
- **Check my circuit** gives a hint when the circuit isn't right yet;
- lesson notes collapse after the first step.

Reading-only lessons keep the earlier layout.

### 4. The desk arm at the new visual standard
- **Studio look in the robot viewer:** image-based studio light, AgX tone mapping, a soft studio backdrop and a shadow-catching floor. The old grid canvases are still under *Canvas*.
- **Two-tone palette for every printed part** (warm off-white shells, graphite structure). The print geometry is unchanged, so every print, 3MF and interference check still applies.
- **The robot page opens on Overview:**
  - the model turns slowly;
  - the panel shows **FRONT** and **SIDE** views rendered from the same model (click one to turn the camera there);
  - it then shows how the robot works and the main parts, with *Start building* and *See the assemblies*.
  - *See the assemblies* is the exploded view with labels on.

## A real bug found and fixed: the chip pinout was mirrored
**What was wrong.** Every 74HC lesson placed pins 1–7 left to right along row e, the row above the centre gap. A real DIP chip seen from above with its notch on the left has pin 1 **bottom-left**, and the pins run anticlockwise. Copied onto a real breadboard, our wiring put +5 V on the GND pin.

**How it was fixed.**
- `dipPins()` now matches the real chip.
- Six lessons were mirrored top to bottom, so the circuits, text, hints and checks all agree:
  - *Your first logic chip*;
  - *NAND is universal*;
  - *Half adder*;
  - *NAND latch*;
  - *Staircase light*;
  - *Full adder*.
- The 2D chip drawing now handles either orientation.
- The "finished build" snapshots were regenerated.
- A learner's saved sandbox draft keeps the pins it was drawn with.

**The new test `tests/logic-chips.test.ts`:**
- checks the pinout against a real chip;
- walks all six lessons to completion on the simulator.

## Verification
| Check | Result |
|---|---|
| `npm test` | 28 files, **607 passed**, 4 skipped (the same tool-missing notices as before). This includes the 7 new chip tests. |
| `npm run typecheck`, `build`, `build:single` | pass |
| Lint | 65 warnings, the unchanged baseline |
| Browser (Chromium, software GL) | Checked: Learn page, track page, AND lesson in 3D, Top and Split views, placing a jumper in 3D, input toggle, robot Overview with FRONT and SIDE renders, phone layouts at 390 px. 0 page errors. |

## Known limits of the slice (for Phase 1 and 2)
- **No animated current flow in 3D yet.** The 2D view still has it.
- **Generic boxes for some parts.** NTC, fuse and MOSFET have simple stand-in models.
- **Thumbnails take a few seconds on software rendering.** That is how the test browser renders; on a real GPU they are near-instant.
- **The robot's wires are still the old thin curves.** Wire looms with cable ties come in Phase 5.
- **The Projects page and the remaining robots are still in the old style.** Phase 1 covers the pages; Phase 5 covers the robots.
- **No separate visual mesh for the arm yet.** It has the new materials, but fillets and real fasteners arrive with the hardware library in Phase 5.
