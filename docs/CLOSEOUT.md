# Close-out: what was left after the six phases (13 Nov 2026)

You asked me to finish whatever was left. I went through the "Not done" lists of Phases 3–6 and did everything that can be done without your hardware, your accounts or a human expert. Below is what's done, what it found, and what still needs you.

## Done
### 1. Mechanical interference check: it found 24 real clashes, all fixed
`src/studio/interference.ts` estimates the volume two printed parts share in the assembled robot:
- it samples a 1 mm grid over where their boxes overlap;
- it tests each point for being inside both closed meshes.

Parts that only touch share no volume, so they aren't flagged. `tests/interference.test.ts` checks the arm, the hexapod and the rover at rest **and at three moments while running**. The checker itself is tested on overlapping, touching and nested boxes.

What it found in models that had already passed Phase 3:
| Robot | Clash | Fix |
|---|---|---|
| Rover | Each bogie arm ran through its rocker at the pivot (both 8 mm arms in the same plane) | The bogie hangs on the rocker's outside face |
| Rover | All six wheels were sunk 1 mm into their arms | 0.5 mm clearance; the front wheel is set out 8 mm so all three wheels track in line |
| Hexapod | The femur bar's 10.5 mm round end (my own Phase 3 change) passed through the hip bracket's top plate | Plate stops at z = 0.6 mm over the femur servo, clearing the bar including both bevels |
| Hexapod | The "TPU boot" foot was a **solid ball**, overlapping the leg blade: as an STL it could never have been fitted | Redesigned as a rounded tip with a tapered slot the blade pushes into |
| Arm | The gripper plate's side wall ran through both gears | Wall moved outward, 0.4 mm clear of the gear tips |
| Arm | Fingers overlapped the plate above them and the pivot pin | Fingers 4.4 mm thick (fit between gear and plate); pivot hole 1.9 mm (1.6 mm after bevel) on the 1.5 mm pin |

### 2. The print checker now catches inward-facing faces, which led to a modelling fix for every part
The Phase 3 checker counted how many triangles use each edge, but not in which direction. It now also requires each edge to be used once in each direction.

**What it caught:** the hexapod hip bracket's screw-hole walls faced inward. Slicers can mis-fill parts like that.

**The cause:** three.js only reorders hole windings when it has to reverse a shape's outline.

**The fix:** `orientHoles()` in `src/models/printed.ts` gives every hole the opposite winding to its outline, before every extrusion.

### 3. 3MF export, checked by an independent reader
- Every printed part now downloads as `.3mf` as well as `.stl`, individually from the Parts tab and inside the project zip. 3MF states its units (millimetres) and shares vertices.
- 3MF requires every mesh to be manifold. Parts built from several touching pieces (for example a tub made of five walls) are therefore written as one object per piece. `src/models/merge.ts` keeps track of the pieces when geometry is merged.
- `tests/threemf.test.ts` reads all 24 printed parts of the three checked robots back with **trimesh**, a third-party library. Every object is watertight, the volume matches our checker within 0.5 %, and the size within 0.05 mm.

### 4. Print status on every project's Parts tab
Each printed part now shows either **print-checked** or **"Not printable as modelled: …"** with the reason.

I scanned all 244 printed parts across the 35 projects. **19 parts in illustrative projects still fail:**
- open shells in the talking head, desk lamp and the scout wedge/rhino armour;
- parts too big for a 220 mm bed in the drummer, tic-tac-toe, greenhouse and colour sorter.

They are now labelled as failing rather than offered as if they were fine. Fixing them is model work for each project. They are consistent with those projects' "Illustrative" label.

### 5. A "Will it tip?" stability lab (spec 04's foundation for advanced robots)
`#/lab/support-polygon` covers support polygons, the point under the centre of mass, slopes, the tripod gait, battery placement and body height. The challenge is to climb a seeded ramp with a tripod gait and keep a margin.

- **Tier: validated.** The tipping angle is tested against a hand calculation, and the margin must change sign within ±1° of it for every leg spread and height.
- **A mistake the tests caught:** my first worked example used the stability margin (53.6 mm) as the backwards reach. The real reach is 58 mm, which makes the tipping angle 33°, not 31°.

### 6. A new breadboard part: PNP transistor 2N2907
It works as a high-side switch. It is wired through every layer: the solver, breadboard drawing, schematic symbol, readings (shown as Veb/Vec), fault diagnosis, SPICE export and the toolbox.

`tests/pnp.test.ts` checks it:
- saturation and the active region against hand calculations;
- that it mirrors the NPN to within 0.1 %;
- that it is off with the base left open;
- that the base wired straight to ground destroys it, with an explanation.

**A solver fix this exposed:** an unconnected base used to float to ground, which turned the PNP on. I added a 10 MΩ base–emitter leakage to both transistor types. The other 594 tests were unchanged by it.

### 7. Expert review sign-off (needs the account server)
- **Database:** migration `20261113100000_reviews.sql` adds a `reviewers` list (added by an administrator only) and an append-only `content_reviews` table.
  - Anyone can read reviews. Only a listed reviewer can add one, and only in their own name; the name is copied from the reviewer list, not typed by the caller.
  - Reviews can't be edited or deleted through the API.
  - If a reviewer deletes their account, their reviews stay, under their recorded name.
  - `tests/reviews-rls.test.ts` runs 10 checks on real Postgres (PGlite).
- **In the app:**
  - Library → Catalog shows the latest review for each item, and reviewers get a **Sign off** link.
  - A sign-off only counts for the version reviewed; when a lab's version goes up, its row says it needs a new review.
  - Setup steps are in `docs/SUPABASE.md`.

### 8. Learn links
- Stage 7 "From breadboard to PCB" links the board lesson.
- Stage 3 links the real-hardware page.
- The PID lab moved to stage 4 "Motors and control".
- Roadmap lines that are now built were removed from "Coming later".

## Verification
| Check | Result |
|---|---|
| `npm test` | **26 files, 600 passed, 4 skipped.** The skips are the three "tool not found" notices (g++, Python parsers, trimesh) that only run when the tool is missing, plus the optional real-KiCad-board test. Phase 6 had 542 passing. |
| Clean install from the zip | Tests pass and the build succeeds |
| `npm run typecheck`, `build`, `build:single` | pass |
| `npm run lint` | 0 errors, 65 warnings (unchanged Phase 0 set) |
| Browser | stability lab runs; hexapod Parts tab shows 8 print-checked parts with working `.3mf` downloads; the talking head shows its 5 failing parts with reasons; the PNP is in the toolbox; Catalog renders; Learn stage 7 links the board lesson; 0 page errors |

## Could not be done here
- **Compiling the firmware for a real ATmega328P.** GitHub release downloads are blocked from this workspace. The one route I found, a prebuilt avr-gcc inside an npm package, means running a third-party native binary, and the session's safety policy refused that. I didn't try to get around the refusal. In the Arduino IDE, press **Verify** and read the flash and RAM lines.
- **Needs you:**
  - test with a real Uno: arm it, pull the cable, and check the servo goes limp;
  - open the board file in KiCad and run its rule check;
  - have a fab review the Gerbers;
  - take the calibration measurements;
  - appoint and add expert reviewers.
- **Separate projects, as spec 09 says:** AI and billing.
- **Remaining model work:**
  - the 19 failing parts in illustrative projects;
  - separate collision and visual meshes;
  - STEP export;
  - advanced robot subassemblies (the stability lab is the groundwork for them).
