# Redesign Phase 3: code experience (14 Nov 2026)

- **A real code editor.** The sketch now opens in **CodeMirror 6**, replacing the highlight-only text box. It has:
  - C++ highlighting, line numbers and folding;
  - search (Ctrl/Cmd+F), bracket matching and undo history;
  - Ctrl/Cmd+Enter to upload;
  - an error line marked in red.

  It loads only when the Code tab opens: a 518 KB chunk, 169 KB gzipped. That is larger than the "few hundred KB" estimated in the plan, and I'm noting the miss here.
- **Files.** The Code tab has a file tree. `sketch.ino` is editable; the generated files are read-only:
  - `parts.csv`: what to buy;
  - `wiring.csv`: every leg, its hole, and what that hole connects to;
  - `README.md`: how to open the sketch in the Arduino IDE.

  You can download any one file, or the whole project as a `.zip`.
- **How the code drives a part.** Select a part on the bench and the Code tab works out which Arduino pins the part is wired to. It follows wires and series resistors, and skips the power rails. It then:
  - highlights every sketch line that uses those pins, by number (`13`, `A0`) or through a constant or `#define` that names them;
  - lists the calls in plain words (`digitalWrite()` switches the pin HIGH (5 V) or LOW (0 V)).
- **Not built: highlighting the line that is executing.** The simulator runs the sketch translated to JavaScript and doesn't report which line it is on. Adding that needs per-line instrumentation of the translated code. It is left out rather than faked.
- **Tests.** `tests/code-pinmap.test.ts` (5 tests) runs on the shipped traffic-light solution. Each LED resolves to its own pin through its resistor and links to its `pinMode` and `digitalWrite` lines. It also checks constants and #defines, analogRead on A0, parts on the power rails, and the generated files.
- **Verification:**
  - 28 test files: 612 passed, 4 skipped;
  - typecheck, build and single-file build pass;
  - lint is at 64 warnings, one below the baseline;
  - the editor was checked in the dev build and in the single-file HTML.
