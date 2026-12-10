# Phase 6: advanced expansion (13 Nov 2026)

Spec 09 sets out the scope and the exit gate:
- **Scope:** "Add further components, richer embedded models, control/estimation electives and advanced robot subassemblies. AI and billing remain separate projects with their own gates."
- **Exit gate:** "content and model review capacity grows with catalog; unsupported projects remain labeled illustrative."

**Disagreement with the scope.** Doing all four expansion areas at once would repeat the original problem spec 01 names: a large catalog that is lightly backed. I took a bounded slice. Each addition had to meet the existing lab contract: predict, experiment, explain, a challenge solvable for 40 seeds, a transfer task, explain-it-yourself, sources, limits, and observations tested automatically. The exit gate's second half, honest labelling, gets real machinery rather than a promise.

## What's new
### Three guided labs (Build hub; lab contract checked by `tests/labs.test.ts`)
| Lab | Stage | Model | Observations tested |
|---|---|---|---|
| **One press, many clicks: debouncing** (`#/lab/button-bounce`) | 5 Time/state (richer embedded model) | Pin sampled every 1 ms; seeded contact chatter on press and release; three counting methods | Counting every edge gives 14 counts for 5 presses. Wait-until-steady 20 ms gives exactly 5, each with a latency between D and bounce + D. Accept-then-ignore 20 ms gives 5 at 0 ms latency. 50 ms misses 40 ms taps. 2 ms still double-counts. |
| **Hold a motor's speed with PID** (`#/lab/motor-pid`) | 10 Motion/control | First-order gear motor, 350-count encoder read every 20 ms, PID with anti-windup, PWM clamped 0–255 and applied one period late, a load step at 1.2 s | P only settles short, and the shortfall shrinks with Kp. P-only speed matches G/(1+G) within 6 %. Kp 12 hunts. Kp 2 with Ki 40 removes the error and recovers from the load. **No gains hold 150 rpm under load** (saturation). On this coarse encoder, D makes a steady PI hunt. |
| **Which way is up? Fusing a gyro and an accelerometer** (`#/lab/tilt-filter`) | Elective: estimation | 100 Hz IMU. The gyro has bias plus noise; the accelerometer has noise plus a shake while driving. Complementary filter. | Gyro only drifts by bias × time (within 15 %). Accelerometer only has more than 3× the error of α = 0.98. α = 0.98 beats both by 5× or more. Steady error matches bias × τ (within 15 %, over 8 seeds). A larger bias lowers the best α. |

**What the labs ask the student to do:**
- **Motor lab challenge:** meet a written spec against the load: on target within 0.5 s, overshoot ≤ 10 %, no hunting, recovers after the load.
- **Motor lab choice step:** asks what *no* controller can fix. The answer is the saturated motor; you need a stronger motor, more voltage or different gearing.
- **Tilt lab challenge:** tune α for a seeded sensor against an error limit.

**Models and sources.**
- Every model's numbers are stated as estimates: a plausible 6 V gear motor, a hobby MEMS IMU, and generated bounce patterns.
- The labs are labelled **Behavioural**.
- I checked the sources before citing them. The search corrected two of my links: Colton's balance filter and the Arduino debounce page.
- Ganssle's measurements set the bounce caveat: an average of about 1.6 ms, but up to 157 ms on one pushbutton.

### The content register (Library → Catalog, `src/content/catalog.ts`)
One row per lesson, lab, robot project and workspace (141 items). Each row shows:
- its model tier;
- a **status** that only rises with evidence:
  - *Illustrative*: no automated check for this item;
  - *Checked*: named automated checks back it;
  - *Validated*: numerical fixtures;
  - *Calibrated*: a physical build with instruments;
- the list of checks behind it;
- its human-review state.

The summary today:

| Items | Backed by automated checks | Illustrative | Reviewed by a subject expert | Measured on hardware |
|---|---|---|---|---|
| 141 | 56 | 85 | 0 | 0 |

**The review backlog is shown, not hidden.** Nothing has had an expert review, and the page says so.
- A lesson counts as "checked" only if a test exercises it: validated fixtures, or a sketch run by the sketch guard. A lesson that only runs on the general solver with no lesson-specific check is listed as illustrative. That is uncomfortable, but it is accurate.

**Illustrative labels on robots.**
- Every robot card in Projects, and each project page, now shows **Illustrative** or **Checked**, with a tooltip saying what that means.
- Only `arm`, `hexapod` and `mars-rover` are Checked: Phase 3 reconciled their firmware pins and joint limits and checked their print files.
- The other 32 are Illustrative.

`tests/catalog.test.ts` enforces this:
- Statuses must follow evidence: a "Checked" robot must have declared actuators, and every other robot must be Illustrative.
- Nothing may claim "calibrated".
- Every checked or validated item must name its checks.
- Labs need at least 3 observations plus the challenge check.
- Every item must state its review state.

## Verification
| Check | Result |
|---|---|
| `npm test` | **22 files, 542 passed, 3 skipped.** The skips are, by design: the g++ and Python "not found" notices, and the optional real-KiCad-board test. Phase 5 had 512. |
| `tests/labs.test.ts` | 103 checks across 14 runner labs, including all 16 new observations and 40-seed brute-force solvability of each new challenge |
| `tests/catalog.test.ts` (5) | register completeness and honesty rules above |
| Browser | all three labs render and run their experiment step; the Build hub lists 15 labs in 4 groups; Catalog shows 141 rows with summary; project cards show 32 Illustrative and 3 Checked; 0 page errors |
| `npm run typecheck`, `build`, `build:single` | pass |
| `npm run lint` | 0 errors, 65 warnings (unchanged Phase 0 set) |

## Not done, said plainly
- **No new breadboard components.** Adding parts to the solver means new numerical fixtures, and the time went to labs with tested models.
- **No advanced robot subassemblies** (Stewart platform, humanoid joint, flight-control test rig). Per spec 04, those need a single-joint and support-polygon foundation first. The register keeps the existing advanced robots labelled Illustrative instead.
- **No expert review.** The register makes the gap visible: 0 of 141 items reviewed. A reviewer workflow (sign-off with name and date, stored server-side) needs accounts turned on.
- **The three new labs are Behavioural.** Their parameters are estimates, and they are not calibrated against a motor, an IMU or a switch. Each lab's "With a kit" line says how to measure your own.
- **AI and billing:** not started, as spec 09 asks.
