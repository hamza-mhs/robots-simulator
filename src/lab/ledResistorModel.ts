// LED-resistor lab: the circuit model and every grading rule, kept free of UI so it can be tested.
// All numbers shown to the learner come from the real MNA solver (src/engine/solver.ts), the same
// engine the validated LED fixtures check, not from a separate formula.
import { makePart, type Part } from '../engine/parts';
import { LED_COLORS } from '../engine/parts';
import { newMeter, newSimState, step } from '../engine/solver';

export const RD = 10;            // the LED model's series resistance (Ω), see solver ledModel
export const RINT = 0.01;        // "ideal" supply: 10 mΩ internal resistance
export const I_MAX = 0.010;      // challenge ceiling (A)
export const I_MIN = 0.002;      // challenge floor: still visibly lit (A)

/** E12 resistor values from 100 Ω to 10 kΩ (the drawer of a typical starter kit). */
export const E12_RANGE: number[] = [100, 1000].flatMap(d => [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82].map(m => (m * d) / 10)).concat(10000);

export type LedColor = 'red' | 'yellow' | 'green' | 'blue';
export interface Reading { i: number; vR: number; pR: number; vLed: number; bright: number; lit: boolean }

export function simulate(V: number, R: number, color: LedColor = 'green', reversed = false): Reading {
  const parts: Part[] = [
    makePart('battery', ['tp:1', 'tn:1'], { volts: V, rint: RINT }, 'bat'),
    makePart('resistor', ['tp:5', 'a:5'], { ohms: R }, 'r'),
    makePart('led', reversed ? ['tn:9', 'b:5'] : ['b:5', 'tn:9'], { color }, 'd'),
  ];
  const res = step(newSimState(), { parts, pressed: new Set(), dt: 1e-3, meter: { ...newMeter(), mode: 'off' as never } }).res;
  const d = res.parts.d, r = res.parts.r;
  const i = Math.max(0, reversed ? -d.i : d.i) < 1e-7 ? 0 : Math.abs(d.i);
  return { i, vR: Math.abs(r.v), pR: Math.abs(r.p), vLed: Math.abs(d.v), bright: d.bright ?? 0, lit: i > 1e-4 };
}

/** The simple hand formula the lesson teaches (ignores the LED's 10 Ω). */
export const handCurrent = (V: number, R: number, color: LedColor) => Math.max(0, V - LED_COLORS[color].vf) / R;
export const knee = (c: LedColor) => LED_COLORS[c].vf;

// ── seeded challenge ──
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export interface Challenge { seed: number; V: number; color: LedColor }
export function makeChallenge(seed: number): Challenge {
  const r = rng(seed);
  const V = [5, 6, 9, 12][Math.floor(r() * 4)];
  const color = (['red', 'yellow', 'green', 'blue'] as LedColor[])[Math.floor(r() * 4)];
  return { seed, V, color };
}
/** Every E12 value that satisfies the rule (there is never just one right answer). */
export const validChoices = (c: Challenge) => E12_RANGE.filter(R => { const i = simulate(c.V, R, c.color).i; return i <= I_MAX && i >= I_MIN; });

export type ChallengeVerdict = { ok: true; i: number } | { ok: false; i: number; why: 'too-much' | 'too-little' };
export function gradeChallenge(c: Challenge, R: number): ChallengeVerdict {
  const i = simulate(c.V, R, c.color).i;
  if (i > I_MAX) return { ok: false, i, why: 'too-much' };
  if (i < I_MIN) return { ok: false, i, why: 'too-little' };
  return { ok: true, i };
}

// ── transfer: 3.3 V, red LED, about 5 mA ──
export const TRANSFER = { V: 3.3, color: 'red' as LedColor, target: 0.005, lo: 0.004, hi: 0.006 };
export type Topology = 'series-before' | 'series-after' | 'parallel';
export type TransferDiag =
  | { ok: true; i: number }
  | { ok: false; kind: 'topology' | 'not-a-number' | 'units-kilo' | 'forgot-vf' | 'too-much' | 'too-little'; i?: number };

/** Feedback separates a wiring (topology) mistake from an arithmetic one (spec 03). */
export function gradeTransfer(topology: Topology | null, input: string): TransferDiag {
  if (topology === 'parallel') return { ok: false, kind: 'topology' };
  const R = Number(String(input).replace(/[Ωω\s]|ohms?/gi, '').replace(',', '.'));
  if (!isFinite(R) || R <= 0) return { ok: false, kind: 'not-a-number' };
  const { V, color, lo, hi } = TRANSFER;
  const i = simulate(V, R, color).i;
  if (i >= lo && i <= hi) return { ok: true, i };
  if (R < 10) { const ik = simulate(V, R * 1000, color).i; if (ik >= lo && ik <= hi) return { ok: false, kind: 'units-kilo', i }; }
  const noVf = V / TRANSFER.target; // 660 Ω: used the whole supply voltage
  if (Math.abs(R - noVf) / noVf < 0.12) return { ok: false, kind: 'forgot-vf', i };
  return { ok: false, kind: i > hi ? 'too-much' : 'too-little', i };
}

/** Self-explanation: never auto-failed, only nudged once if it doesn't connect R to current. */
export function explanationNudge(text: string): string | null {
  const t = text.toLowerCase();
  const words = t.split(/\s+/).filter(Boolean).length;
  if (words < 6) return 'Try a full sentence: what does the resistor do to the current?';
  const mentionsR = /resist|\bohm|\br\b|Ω/.test(t), mentionsI = /current|\bma\b|amp|\bi\b|flow/.test(t);
  if (!mentionsR || !mentionsI) return 'Close. Can you link the resistor to the current in one sentence?';
  return null;
}

export const fmtmA = (i: number) => (i * 1000).toFixed(i * 1000 < 10 ? 2 : 1) + ' mA';
export const fmtOhm = (R: number) => (R >= 1000 ? (R / 1000).toFixed(R % 1000 ? 1 : 0).replace(/\.0$/, '') + ' kΩ' : R + ' Ω');
