# Redesign Phase 7: finish (15 Nov 2026)

## Performance

- **Adaptive resolution** (`src/bench3d/perf.ts`, used by the robot viewer, the 3D bench and the component explorer):
  - Each view watches its own frame time.
  - After 1.5 s of frames slower than ~33 ms it renders fewer pixels, in 20 % steps down to half the device ratio (never below 0.6×).
  - It steps back up after 4 s of headroom.
  - Measured on the software renderer at 2× device scale, hexapod page: 2.0 → 1.28 at 3 s, 1.02 at 6 s, 1.0 at 10 s.
- **Idle when unseen.** A 3D view that is scrolled out of sight or in a background tab skips its frame entirely.
  - Measured on the hexapod: 5,835 draw calls in 2 s in view, **0** when moved off-screen.
- **Default resolution.** "Medium" quality now caps the pixel ratio at 1.5 instead of 2. On a retina laptop that means 44 % fewer pixels per frame, with slightly softer edges.
  - "High" keeps 2.
  - "Low" uses 1 and no shadows.
- **3D graphics setting** on My work: Auto / Low / Medium / High, stored per device. It applies to 3D views opened after the change.
- **Fewer draw calls.** The cross recess on every screw is now one merged mesh instead of two. That saves about 100 draw calls on the hexapod.
- **Load sizes** (production build):

  | What | Size |
  |---|---|
  | Initial JavaScript | 278 KB gzipped |
  | three.js (loaded with the first 3D view) | 590 KB |
  | Code editor (loaded with the Code tab) | 506 KB |
  | Rapier physics (loaded only by Run on the five Phase 6 robots and the hexapod physics lesson) | 4.2 MB, 1.6 MB gzipped |

## Phones

- I checked eight routes at 390 px (iPhone 13 profile): Learn, a track, a lesson, Projects, a robot page, Sandbox, Library → Hardware, Explore components.
- No page scrolls sideways. The script checks every element's right edge against the viewport, ignoring elements inside scroll containers.
- The component explorer's picker scrolls sideways on phones instead of wrapping into three rows.

## Accessibility

- **axe-core 4.10** scan of 24 routes (Learn, tracks, lessons, Projects, robot pages, Sandbox, Library tabs, labs, Logic, My work), serious and critical rules only:
  - Sandbox: the panel tablist contained a non-tab button. Split.
  - Library: a tab count failed contrast (2.8:1). Now readable on the selected segment.
  - Logic lessons: the scrollable steps column couldn't take keyboard focus. Fixed.

  All 24 routes are now clean on serious and critical rules.
- **Skip to content.** It's the first Tab stop, and it moves focus to `<main>`. It's a button, because a `#fragment` link would change the hash route.
- **3D views are labelled.** Each canvas is `role="img"` with a description that points to the text equivalent (parts list, circuit view, piece list).
- **Reduced motion.** With *prefers-reduced-motion*, the robot Overview no longer auto-spins and the explorer's pieces jump instead of gliding. The existing CSS already removed transitions.
- **Robot page toolbar.** When the 3D view is narrower than its toolbars, for example on a 1280 px laptop with the side panel open, the tool row moves under the mode tabs instead of covering them. It uses a container query on the view, not the window width.

## Final verification

- 32 test files: 694 passed, 4 skipped. The 4 skipped tests need g++ or a database the sandbox doesn't have; they say so when skipped.
- Typecheck and production build pass.
- Lint is at 64 warnings, against a pre-redesign baseline of 65.
- **Single-file smoke test** (`file://`, the artefact that ships). Every step ran with no page or console errors:
  - Learn, a track, the 555 lesson in Split view, Explore components;
  - Projects;
  - the power rover in Run mode ("normal · 8.36 V · 0.32 A · 2.7 W …");
  - the reaction wheel after a push ("Upright within 0.3°");
  - Sandbox, Library → Hardware;
  - the quality setting on My work, which stores "low";
  - keyboard: the first Tab stop is "Skip to content", and Enter moves focus to `<main>`.
- **Regression caught in that run.** Splitting the bench tablist for accessibility reused an existing class name, which stacked the Meter and Checks tabs. I renamed the class and re-checked the tab bar in the single-file build.

## What only you can do (unchanged, still yours)

- Wire a real Uno and run the hardware bridge.
- Run KiCad DRC, and get a fab to review the Gerbers.
- Calibrate: servo current, FSR curve, load-cell factor, and the reaction-wheel motor constants are all marked as estimates.
- Choose reviewers, AI and billing settings, and relay hosting.
- Fit-check the printed parts of the Concept-gallery robots, so they can move to the main list.
