# Redesign Phase 4: circuits and logic catalogue (15 Nov 2026)

## What shipped

- **Five new chip models in the solver**, each tested against the formula it is meant to reproduce (`tests/chips.test.ts`, 12 tests):

  | Part | Behaviour | Measured in the test |
  |---|---|---|
  | NE555 timer (DIP-8) | Astable and one-shot | Astable period 0.1479 s, against 0.1458 s from 1.44/((R1+2R2)C): within 1.5 %. One-shot pulse 1.0995 s, against 1.1·R·C = 1.1 s. |
  | LM358 op-amp | Gain set by the feedback resistors; output clips at VCC − 1.5 V | Gain of 2 is accurate to 1 %. A 1 kΩ load on the follower stays within 10 mV. |
  | LM393 comparator | Open-collector output, needs a pull-up | — |
  | 74HC393 counter | 4-bit binary, counts falling edges, MR clears it | — |
  | 7805 regulator (new TO-220 part) | Regulates while there is 2 V of headroom, drops out below that | Flags "too hot without a heatsink" when it dissipates more than about 1 W. |

- **DIP pinout fixed everywhere.** Pin 1 now sits bottom-left with the notch on the left, numbering anticlockwise, as on a real breadboard. The 74HC lessons and their solution snapshots were moved to match.
- **12 new guided builds.** Each has a walkthrough test, a "doesn't complete itself" test, and a regression test for the Darlington lock-up found in the solver.

  | Track | Builds |
  |---|---|
  | Components (8) | 555 blinker, 555 one-shot timer, comparator dark alarm, op-amp amplifier, op-amp buffer, 7805 regulator, two-transistor blinker, Darlington touch switch |
  | Logic (4) | NOT, OR, majority vote, binary counter |

- **Solver fix.** A BJT that went from saturation to off kept its saturated state, so a Darlington could lock on. It now resets to active when B–E turns off, and leaves saturation when the saturation current goes negative.
- **Component explorer** (Learn → Explore components → *Look inside*). There are five 3D models you can take apart with a *Together / Apart* slider. Pieces are numbered; click a number or the piece itself to read what it does. Each model shows the three datasheet numbers that matter.

  | Part | Pieces |
  |---|---|
  | LED | Lens, anvil, die, post, bond wire |
  | Electrolytic capacitor | Can with vent and stripe, foil roll, bung, leads |
  | Resistor | Core, spiral film, end caps, banded lacquer |
  | Tactile button | Base with legs, contacts, snap dome, plunger, cover plate |
  | DIP-14 | Body halves, lead frame, die, bond wires |

  Package sizes follow the standard drawings; the insides are representative. The LED die and bond wire are drawn about 2× real size so they are visible, and the page says so. The explorer loads lazily: a 13 KB chunk, 6 KB gzipped.

## Against the plan

The plan said 45 new builds; 12 shipped, and the library now holds 78 lessons. I put the time into making the chip models correct and tested, rather than into volume. Each of the 12 builds is verified end to end. The other ~33 are mostly variations on these chips: PWM dimmer, 555 siren, window comparator, counter with display, and so on. They can be added later without new engine work.

## Verification

- 30 test files: 649 passed, 4 skipped.
- Typecheck, build and single-file build pass.
- Lint has 64 warnings, the same count as before.
- I checked the explorer screens on desktop at both slider ends, and on a phone at 390 px.
