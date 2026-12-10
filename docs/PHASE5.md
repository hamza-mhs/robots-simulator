# Phase 5: PCB foundation (13 Nov 2026)

Spec 09: "Ship schematic-to-board guided lessons, constrained footprints, 3D inspection and explicit rule checks. Establish KiCad interoperability fixtures before manufacturing export."

The exit gate has three parts:
- known-good and known-bad boards are correctly classified for the supported rules;
- imports report loss;
- export dimensions and drill alignment are verified.

Spec 10's prompt narrows the slice: one low-voltage two-layer exercise, with shared net identity, exact footprints, simple routing, rule checks and 3D inspection. It also sets two limits: don't call a 3D viewer an electrical simulator, and don't claim to be a KiCad replacement.

## What a student gets: `#/pcb` (Build → Circuit board)
**"From breadboard to circuit board."** The student turns the LED circuit they built and simulated (Uno D9 → 220 Ω → LED → GND) into a 30 × 20 mm two-layer board, in six steps:
1. **Nets.** The schematic is drawn with the same net names the breadboard netlist produced (`D9`, `N1`, `GND`). The Uno becomes a 2-pin header J1. The step explains symbol versus footprint, then asks a question about which pads N1 joins.
2. **Footprints.** The student picks real KiCad footprints against datasheet facts:
   - LED: 5 mm or 3 mm.
   - Resistor: 10.16 mm, 7.62 mm or standing.

   The app says at once whether the lead fits the hole and the body fits the reserved space. Then comes a pin-1 question: the square pad is the cathode, which is how LEDs get soldered in backwards.
3. **Place.**
   - Drag parts from a tray onto the board; R rotates and arrow keys nudge. On a phone, tap a part and then tap where it goes.
   - Dashed courtyards show the space each part needs.
   - The step completes when nothing overlaps or hangs over the edge.
4. **Route.**
   - Draw tracks on the top or bottom layer with 45° snapping. A via (V) changes layer. A thin dashed line (the ratsnest) shows each connection still missing.
   - On touch screens, or when stuck, there is a **"route this net for me"** assist. It uses only straight or one-bend routes, and it **refuses** rather than break a rule.
5. **Check, then the repair challenge.**
   - Rule checks list each violation with its reason and a numbered marker on the board.
   - The repair challenge is a finished board with three planted mistakes: an LED turned round (shorts and a missing connection), a track too thin to make, and a track squeezed past other pads.
6. **Inspect and export.**
   - A 3D board: FR-4, mask, exposed pads, plated holes, tracks under the mask, silkscreen, and parts at datasheet size. It is labelled **"shape and placement only, not an electrical simulation."**
   - Downloads: a KiCad board file, and Gerber plus drill files.

Every screen shows three separate statuses:
- **Preview**: the board fails a rule check.
- **Rule-checked**: it passes every rule check.
- **Not fabrication-reviewed**: always shown, because only a person and the fab's own checks can give that status. The app never grants it.

The lesson autosaves locally. Undo and redo work (Ctrl+Z / Ctrl+Shift+Z), and a whole drag is one undo step. "Show a finished board" is the answer key.

**Open a KiCad board.** This view-only mode imports a `.kicad_pcb` and:
- lists everything it couldn't represent, by kind and count;
- runs the checks and explains why connections made through zones or inner layers show as unconnected;
- offers the **original file, unchanged**, for download.

## Footprints are KiCad's own
`src/pcb/kicad/` holds seven footprint files copied unmodified from KiCad's library (github.com/KiCad/kicad-footprints; commit and licence in `SOURCE.txt` and `KICAD-LICENSE.md`, CC-BY-SA 4.0 with KiCad's design exception). They are not re-typed numbers.
- The parser reads the KiCad 5 `module` and KiCad 6+ `footprint` forms.
- It reports unsupported content (custom pads, oval drills, polygons, …) instead of guessing.
- Tests pin the exact pad positions, sizes and drills, and check that the LED outline's flat side lands at pad 1.

## Rule checks (`src/pcb/drc.ts`)
| Rule | What it checks |
|---|---|
| width | track ≥ 0.25 mm |
| drill | hole ≥ 0.3 mm |
| annular | copper ring ≥ 0.15 mm (pads and vias) |
| lead | hole ≥ the part's lead + 0.1 mm (from the part's datasheet facts) |
| body | the part's body fits the footprint's courtyard (standing vs lying parts handled) |
| pins | every schematic pin has a pad with the same number |
| clearance / short | different nets ≥ 0.2 mm apart on a shared layer; touching = short. Exact geometry: tracks and round or oval pads as swept discs, rectangular pads as rotated polygons |
| edge | copper ≥ 0.5 mm from the edge; no part hanging off |
| courtyard | parts' courtyards may touch, not overlap |
| unrouted | per net, copper islands found by touching geometry on a shared layer (through-hole pads and vias join layers) |

**Exit gate, part 1: classification.** `tests/pcb.test.ts` runs:
- 2 known-good boards (the reference layout, and a variant routed through a via): both report zero violations and "rule-checked";
- 10 known-bad boards, each built to have one mistake: thin track, squeezed clearance, track through pads, unrouted net, board too small, overlapping parts, small via drill, thin via ring, 3 mm footprint for a 5 mm LED, LED turned round.

Each must report **exactly** its expected rule codes, no more and no fewer. Extra unit cases cover pins, lead, and a vertical resistor not being flagged. The repair board must show exactly its three planted mistakes.

The checks find violations of these rules only. Like KiCad's DRC, they do not prove the circuit works; the lesson says so.

## Interchange (`src/pcb/kicadPcb.ts`, `src/pcb/gerber.ts`)
**Export.** The `.kicad_pcb` file uses the KiCad 7 format (version 20221018) and contains:
- nets;
- top-side footprints with pads, silk and courtyard;
- tracks, vias, and an Edge.Cuts rectangle.

Pad angles are written the way KiCad stores them in board files (absolute). The board sits at (100, 100) mm on an A4 sheet.

**Import.** It reads KiCad 5 to 9 files and supports nets, top-side footprints (rect, circle, oval and roundrect pads with round drills), straight tracks, through vias, and a rectangular outline. Everything else is counted in the loss report:
- zones, arcs, text, dimensions;
- bottom-side parts, inner layers, blind or buried vias;
- non-rectangular outlines.

The original file is kept.

**Safety on hostile input.** The S-expression reader is bounded: 8 MB, nesting depth 64, 600 000 elements, 4 KB per value. Tests feed it deep nesting, a huge element count, unbalanced and unterminated input, and an oversized file.

**Fabrication files.** Gerber RS-274X with X2 file attributes for:
- top and bottom copper;
- top and bottom mask;
- top silkscreen;
- edge cuts.

There is also an Excellon drill file. All are in mm, with the board's lower-left corner at (0, 0) in every file. The zip's README states the status, the rules used, and what's missing (silk text, paste layers, panelisation).

**Exit gate, parts 2 and 3: loss reports, dimensions and drill alignment.** `tests/pcb-io.test.ts`:
- **Round trip:** export, then import, gives the same parts, positions, rotations, tracks, pad positions and nets, with nothing lost, and the result passes the checks.
- **Loss report:** zones, text, an arc, a bottom-side part and a dimension injected into a file are each counted, and the original is preserved byte for byte.
- **KiCad 5 import:** a KiCad 5 file (`module` form, unquoted names, four-line outline, rotated part) imports with pads in the right places.
- **Drill alignment, own parser:** every drill hit coincides with a pad flash on both copper layers.
- **Independent check with third-party parsers** (`tests/support/pcb_check.py`, run with `python3 -I`):
  - **kiutils** reads our `.kicad_pcb` and finds the same footprints, library ids, positions, rotations, pad numbers and nets.
  - **pygerber** renders the copper layers. The edge layer measures 30.1 × 20.1 mm, which is 30 × 20 plus the 0.1 mm line. Every drill hit lands on copper, with copper all round it.
  - The check is **self-tested**: the same script run on a drill file shifted by 0.5 mm reports misalignment.
- **A real KiCad 9 board.** Point `KICAD_REAL_BOARD` at any `.kicad_pcb` to run this; the board isn't bundled, for licence and size reasons. I ran it on KiCad's own 4-layer demo `kit-dev-coldfire-xilinx_5213`:
  - Import: 2.7 MB in 0.2 s; 146 parts, 2 333 track segments and 253 vias.
  - Losses reported: 602 inner-layer tracks, 14 bottom-side parts, 3 zones, 5 texts, 8 polygons and 3 oval drills.
  - Rule checks: 0.5 s. They report the expected consequences: connections through the missing zones and inner layers show as unrouted, and tracks narrower than our default 0.25 mm are flagged.

## Verification
| Check | Result |
|---|---|
| `npm test` | **21 files, 512 passed, 3 skipped.** The skips are, by design: the "g++ missing" and "Python parsers missing" notices, and the optional real-board test, which runs when `KICAD_REAL_BOARD` is set and passed here. |
| `tests/pcb.test.ts` (26) | footprints, bounded parser, shared nets, 2 good + 10 bad boards classified exactly, pins/lead/vertical cases, ratsnest, assisted router (completes the layout cleanly; refuses when blocked), lesson boards |
| `tests/pcb-io.test.ts` (9 + 1 optional) | round trip, loss report, KiCad 5 import, hostile files, fab layers, drill alignment, kiutils and pygerber check plus its self-test, real board |
| Browser (Chromium, desktop) | the whole lesson by pointer: answer, choose footprints, drag 3 parts from the tray, rotate, route D9 by hand, assist the other two nets, check (rule-checked), repair board (10 violations listed), 3D render, download `.kicad_pcb` and Gerber zip, re-import the download (nothing lost); 0 page errors |
| Browser (iPhone 13 emulation) | tap a part, tap the board: placed; no sideways scroll |
| Single-file build (`file://`) | `#/pcb` and `#/hardware` load; simulated board works |
| `npm run typecheck`, `build`, `build:single` | pass |
| `npm run lint` | 0 errors, 65 warnings (unchanged Phase 0 set) |

## Not done, said plainly
- **Not opened in KiCad itself.** No KiCad could be installed here. kiutils reads our file and matches KiCad's documented format, but the real test is opening `LED_indicator.kicad_pcb` in KiCad 7 or later and running its DRC. Things I believe but haven't confirmed in KiCad:
  - absolute pad angles in board files;
  - the `fp_line … (stroke …)` form.
- **Gerbers not loaded by a fab.** pygerber is an independent renderer, not a fab's CAM system. Load the zip into your fab's viewer before ordering. That is exactly why "fabrication-reviewed" is never set.
- **One exercise, through-hole only.** No SMD parts or paste layers. No copper pours or zones. No arcs. No net classes. Fixed rule values (no per-fab presets).
- **The assisted router is deliberately simple:** straight and one-bend routes only. It is a touch-screen aid, not an autorouter.
- **Learn.** The board lesson is reached from the Build hub ("Circuit board"). Learn has no PCB stage yet (spec 03 lists "11 PCB foundations"). The glossary already has the PCB terms.
- **Ladder steps not covered yet** (spec 05): 5 (decoupling, return paths) and 7 (assemble and compare against measurements).
