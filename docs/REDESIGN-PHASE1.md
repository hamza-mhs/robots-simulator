# Redesign Phase 1: app-wide UI (14 Nov 2026)

Every main page now uses the Phase 0 look.

**Projects** (`#/projects`), headed "Build something real.":
- **Filters:** one searchable grid with level filters and a topic menu. The topics are *Circuit builds* plus each robot category.
- **Card images are rendered from the actual model:** each finished robot with the studio look, and each circuit on the 3D bench.
- **Checked robots and circuit projects form the main list.** The checked robots are the arm, the hexapod and the rover.
- **The other 28 robots sit in a separate Concept gallery.** It says plainly that their printed parts haven't passed the fit and print checks yet, so they are ideas rather than build guides. A robot moves to the main list when it passes. `#/circuits` opens the grid filtered to circuit builds.

**Sandbox.** It now uses the workspace shell: 3D, Circuit or Split view; Add part; bottom tabs for Code, Meter and Checks. Save to workspace sits in a compact header.

**Library and My workspace.** Both use the same page width, gutters and heading scale as Learn and Projects. Library opens on *Labs and workspaces*.

**Shared thumbnails.** All thumbnail renders frame only the subject; floors and shadow-catchers are excluded from framing.

**Verification:**
- 607 tests pass;
- typecheck, build and single-file build pass;
- lint is at the 65-warning baseline;
- Projects, Library, My workspace and Sandbox were checked in the browser.
