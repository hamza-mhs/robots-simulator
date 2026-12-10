# Phase 0 + Phase 1 changes (13 Nov 2026)

Specification: `circuitlab-specification/` 00–11. Phase 0 report: `docs/BASELINE.md`.
Everything listed as passing below was run in this repository on 13 Nov 2026.

## Verification
| Check | Command | Result |
|---|---|---|
| Tests | `npm test` | **9 files, 129 tests, all pass** |
| Typecheck | `npm run typecheck` | pass |
| Lint | `npm run lint` | 0 errors, 65 warnings (same as baseline; none in new code) |
| Build | `npm run build` and `npm run build:single` | pass |
| Layout | `.scratch/vp.cjs`, 4 sizes × 8 routes | **0 px horizontal overflow everywhere** (baseline: 61–105 px at 768 px), no page errors |
| 3D smoke | `.scratch/smoke2.cjs` on every 5th robot (7 of 35): all modes, steps and tabs | 0 errors |
| Lab walk-through | `.scratch/labflow.cjs` at 1366 and 390 px, keyboard and form controls | completes; evidence recorded; reload resumes |
| Workspace | `.scratch/wsflow.cjs`, two tabs | save, reopen, stale save → conflict copy, nothing overwritten |
| Sign-in | `.scratch/authflow.cjs` with a dummy project | redirect is Supabase `/auth/v1/authorize`, provider google, PKCE S256; cancelled return shows the error and a retry |

Screenshots: `docs/baseline/before-*` (Phase 0) and `docs/baseline/after-*` (now).

## What changed for learners
- **Five destinations** (spec 02): Learn, Projects (3D robots + circuit projects), Build (sandbox,
  logic lab, physics lab, guided labs), My workspace, Library (parts + terms). Every old link still
  works (`#/circuits`, `#/sandbox`, `#/logic`, `#/physics`, `#/p/<id>`, `#/build/<id>`, `#/lesson/<id>`).
  Phones get a bottom tab bar with 48 px targets.
- **LED-resistor guided lab** (`#/lab/led-resistor`), the spec 03 exemplar, built in full: predict →
  test (solver-driven, E12 values) → why (maths folded) → seeded challenge (any value giving 2–10 mA
  passes; three hints; worked answer only after trying, then new numbers) → reversed-LED fault →
  3.3 V transfer whose feedback separates a wiring mistake from an arithmetic one (forgot V_f, kΩ
  typed as Ω, too big, too small) → one-sentence explanation. Resume after reload, keyboard and
  touch, `aria-live` results, reduced motion respected. Sources, limits and review status included.
  Linked from Learn stage 1 and Build.
- **Library → Terms**: 42 short definitions (circuits, PCB design, manufacturing, embedded,
  robotics). One sentence each, detail behind a tap, links into lessons.
- **Honest fidelity chips** (spec 04) on lessons, labs, the sandbox, the logic lab and every 3D
  project: Concept / Behavioural / Validated / Calibrated, with what is computed, what is left out
  and which fixtures back a "Validated" claim.
- **My workspace**: saved circuits (open, rename, delete), "what you've shown" (evidence per lab),
  account, export all data as JSON, delete everything on this device.
- **Sandbox → Save to workspace**: named, revisioned circuits in IndexedDB.

## Fixed defects
- 768 px: every page scrolled sideways (7-item nav). Fixed by the 5-destination shell.
- 390 px lesson header: "Hands-on build" badge rendered as an empty oval.
- **3D studio canvas filled only the top half** on every robot page, at every size. A later
  `.sv { position: relative }` rule overrode `position: absolute; inset: 0`, so the WebGL canvas fell
  back to its default 2:1 size. Found while checking mobile.
- Phone studio toolbar overlapped the Build/Run/Exploded tabs; the tools now scroll in their own row.
- Logic lesson **x-seg** had no reference solution (found by the new fixtures).

## Platform
- **Tests** (vitest): electrical, logic and IK golden fixtures; sketch guard; LED lab model and
  grading; progress v2; IndexedDB drafts (fake-indexeddb); **row-level security on real Postgres**
  (PGlite) with two users.
- **Sketch guard** (`src/engine/sketchGuard.ts`): learner code can no longer reach `window`,
  storage, network, DOM or the Function constructor. Defence in depth, not a sandbox.
- **Progress v2** (`circuitlab-progress-v2`): attempts, hints and evidence per lesson. v1 is imported
  once as `legacy-v1` (completion without evidence) and the v1 key is kept untouched as a backup.
- **Drafts**: IndexedDB with expected-revision saves; a stale save is kept as a conflict copy.
- **Accounts (off by default)**: Google sign-in through Supabase with PKCE, owner-only RLS, a
  `save_document` RPC that enforces revisions, import with preview, export, and account deletion
  through an edge function. See `docs/SUPABASE.md`.
- **Feature flags**: assistant, prompt_build and billing are all `false` (`src/config/flags.ts`).

## Where I departed from the spec, and why
- **The LED exemplar uses the solver's green LED (2.0 V knee + 10 Ω), not a pure 2 V source.** The
  lab then shows the solver's 8.82 mA next to the hand formula's 9.09 mA and explains the gap. That
  keeps one model across the app; the lab's own test validates the declared equation across all
  E12 values. The model's 2.2 V at 20 mA matches the Kingbright WP7113SGD datasheet typical.
- **"Double R" uses 330 → 680 Ω**, since 660 Ω isn't a standard value a learner could pick.
- **Accounts are built but must not be switched on publicly yet** (next section).

## Release blockers and known limits
1. **Learner sketches still run in the page's origin.** Spec 07 forbids that next to account tokens.
   Move sketch execution to a sandboxed, separate-origin iframe before enabling Supabase on a public
   site.
2. The phone remote still rides on the Vite dev server: development only.
3. A live Google sign-in and the delete-account edge function were not exercised (no credentials in
   this environment); the redirect, PKCE parameters, error return and all SQL policies were.
4. The LED lab is marked "Not yet reviewed by a subject expert". Spec 03 also asks to "measure actual
   novice completion"; that needs real learners and analytics consent, which this build doesn't collect.
5. Workspace documents cover sandbox circuits only; logic-lab chips still use their own local storage.
