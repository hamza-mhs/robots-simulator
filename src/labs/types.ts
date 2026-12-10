// Guided-lab contract (spec 03 "Lesson contract"). A lab is data plus a few pure model functions;
// LabRunner turns it into the predict → test → explain → practise → transfer → explain-it flow.
// `observations` are the lab's expected results under its model; tests/labs.test.ts runs every one.
import type { ReactNode } from 'react';
import type { Fidelity } from '../content/fidelity';

export type Vals = Record<string, number | string | boolean>;
export interface Opt { k: string; label: string; note?: string }
export interface Control { key: string; label: string; options: { v: number | string | boolean; label: string }[]; kind?: 'slider' | 'segmented' }
export type Readout = [label: string, value: string, big?: boolean];
export interface Measured { readouts: Readout[]; warn?: string; good?: string }
export interface Verdict { ok: boolean; title: string; msg: string; readouts?: Readout[] }

export type Step =
  | { kind: 'predict'; title: string; q: string; options: Opt[]; correct: string; vals: Vals; scene: (v: Vals) => ReactNode }
  | { kind: 'experiment'; title: string; task: string; start: Vals; controls: Control[]; scene: (v: Vals, set: (key: string, value: Vals[string]) => void) => ReactNode; measure: (v: Vals) => Measured;
      /** each entry must have been seen at least once before Next unlocks */
      mustSee: { label: string; when: (v: Vals) => boolean }[]; result: (v: Vals) => string; probes?: { key: string } }
  | { kind: 'explain'; title: string; plain: string; visual?: ReactNode; maths: string[]; misconception?: { ifPredicted: string; text: string } }
  | { kind: 'challenge'; title: string; make: (seed: number) => Vals; prompt: (p: Vals) => ReactNode; controls: (p: Vals) => Control[]; start: (p: Vals) => Vals;
      grade: (p: Vals, v: Vals) => Verdict; hints: (p: Vals) => [string, string, string]; worked: (p: Vals) => string; scene: (p: Vals, v: Vals, checked: boolean, set: (key: string, value: Vals[string]) => void) => ReactNode; liveReadouts?: boolean }
  | { kind: 'choice'; title: string; q: string; options: Opt[]; correct: string; scene?: (revealed: boolean) => ReactNode; reveal?: () => Measured; after: string; button?: string;
      /** what this choice is evidence of (default: diagnosing a fault) */ evidence?: 'fault' | 'transfer' }
  | { kind: 'numeric'; title: string; q: string; unit: string; placeholder?: string; topology?: { q: string; options: Opt[]; wrong: Record<string, string> };
      grade: (value: number, raw: string) => Verdict; scene?: () => ReactNode }
  | { kind: 'own'; title: string; q: string; model: string; mention: [RegExp, RegExp]; nudge: string };

export interface Source { label: string; href?: string }
export interface LabDef {
  id: string;
  version: number;
  title: string;
  objective: string;
  minutes: number;
  stage: number;          // curriculum stage (spec 03 table)
  stageLink?: string;     // Learn stage id to show it on
  prerequisites: string[];
  concepts: string[];
  misconceptions: string[];
  equipmentFree: string;
  accessibility: string;
  fidelity: Fidelity;
  steps: Step[];
  sources: Source[];
  limitations: string[];
  review: { reviewer: string; date: string };
  /** Expected observations under the model, each checked by tests/labs.test.ts. */
  observations: { claim: string; holds: () => boolean }[];
}
