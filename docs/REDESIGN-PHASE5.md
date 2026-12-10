# Redesign Phase 5: the robot standard (15 Nov 2026)

## Hardware library (`src/models/hardware.ts`)

Fasteners and bearings are now built to their standard dimensions. The tests check the main dimensions against the standard tables: head diameter and height, across flats, washer outer diameter, standoff length and bearing OD × width.

| Item | Standard | M3 example |
|---|---|---|
| Pan head screw, cross recess | ISO 7045 | head Ø5.6 × 2.4 |
| Countersunk screw | ISO 7046 | — |
| Socket head cap screw | ISO 4762 | head Ø5.5 × 3, 2.5 mm hex |
| Hex nut | ISO 4032 | 5.5 AF × 2.4 |
| Nylon-insert lock nut | ISO 10511 | — |
| Washer | ISO 7089 | 3.2 / 7 / 0.5 |
| Ball bearings | — | 608, 623, 625, 688, MR85 |

- Sizes covered: M2, M2.5, M3 and M4.
- Hex standoffs and heat-set inserts have no ISO standard, so they use common catalogue sizes.
- Bearings are modelled as two rings with balls and a cage when unsealed. Sealed versions come as 2RS (rubber) or ZZ (metal shield).
- Screw shanks carry the ISO 68 basic thread profile as rings, at the real pitch.

**Every robot picks this up automatically.** The old `screw()`, `standoff()`, `screwMesh()`, `nutMesh()` and `standoffMesh()` helpers now build from the library, so all 30 projects get real heads, threads and hex standoffs without per-robot edits. Geometry is shared between copies; the hexapod alone has about 100 screws.

The STL export is unaffected, because it only ever wrote each printed part's own mesh. The interference, print-check and reconcile suites (200 tests) still pass.

**Library → Hardware** is a new tab. It shows each item rendered from these models, with its standard and what it's for. For example, nut traps are drawn at 5.6–5.7 mm so a 5.5 mm nut presses in.

## Wire looms (`src/studio/loom.ts`, used by the robot viewer)

- Wires between the same two parts, with no hand-routed waypoints, now travel together as a flat ribbon one wire-diameter (1.6 mm) apart.
- Lanes are ordered by pin position at the first end, so the ribbon doesn't twist where it leaves the board.
- Black nylon cable ties sit along the shared run: one per ~45 mm, at least one and at most four.
- Each wire still fans out to its own pin and keeps its own hover, labels and current-flow animation.

| Robot | Looms | Wires in looms |
|---|---|---|
| Hexapod | 8 | 22 of 45 |
| Rover | 16 | 46 of 55 |

The other hexapod wires are mostly servo leads that plug in directly.

## Visual mesh vs print mesh

Printed parts now show 0.2 mm FDM layer lines on their side walls when you zoom in.

- The lines are drawn in the shader as a small colour and normal ripple. The geometry, and so the STL, stays the clean print mesh.
- They fade out before they reach pixel size, so there's no moiré at normal zoom. I checked this in a crop.
- They follow each part's modelled up axis. That is how plates, brackets and the rover tub print. A slicer may orient other parts differently, and the code comment says so.

## Hexapod and rover

- Both robots get the ISO hardware, looms and layer lines above.
- **Rover pivots.** The rover's rocker pivots were a plain grey cylinder. They are now:
  - an 8 mm steel shaft in a **608-2RS bearing** seated in the body wall;
  - a shaft collar outside the rocker.

  The BOM entry lists all three (bearing, shaft, collar).
- I checked the result in the browser: close-ups of the pivot, the looms on the rover deck and the layer lines.

## Not done in this phase

- **No bespoke fillets.** Printed parts still use the 0.4 mm bevel from the extrusion. Real fillets would mean re-modelling each part as a separate visual mesh. With layer lines and the bevel the parts read as printed, so I did not do this.
- **Hand-routed wires are not bundled.** Wires with `via` waypoints are routed as before. Bundling them means merging their routes, which is a per-robot design decision.

## Verification

- 31 test files: 660 passed, 4 skipped. The new `tests/hardware-loom.test.ts` has 11 tests.
- Typecheck, build and single-file build pass.
- Lint is at 64 warnings, unchanged.
