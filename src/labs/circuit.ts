// Helpers labs use to ask the real solver questions. Every number a lab shows comes from here.
import { stripOf } from '../engine/board';
import { makePart, type Kind, type Part } from '../engine/parts';
import { advance, newMeter, newSimState, step, type Ctx, type McuPins, type Meter, type SimState, type SolveResult } from '../engine/solver';

export const P = (kind: Kind, pins: string[], props: Record<string, number | string> = {}, id?: string): Part => makePart(kind, pins as never, props, id);
const off = (): Meter => ({ ...newMeter(), mode: 'off' });

/** DC operating point (one solver step from rest). */
export function dc(parts: Part[], o: { pressed?: Set<string>; mcu?: McuPins; meter?: Meter } = {}): SolveResult {
  return step(newSimState(), { parts, pressed: o.pressed ?? new Set(), dt: 1e-3, meter: o.meter ?? off(), mcu: o.mcu }).res;
}
/** Node voltage between two holes. */
export const vBetween = (res: SolveResult, a: string, b: string) => (res.nodeV[stripOf(a as never)] ?? 0) - (res.nodeV[stripOf(b as never)] ?? 0);

/** What the 10 MΩ multimeter (20 V range) actually displays between red and black. */
export function meterVolts(parts: Part[], red: string, black: string, o: { pressed?: Set<string> } = {}): number {
  const res = dc(parts, { ...o, meter: { ...newMeter(), mode: 'V20', red: red as never, black: black as never } });
  const n = parseFloat(res.meter.text);
  return isFinite(n) ? n : 0;
}

/** Transient run with the time-stepping solver (capacitors, motors, damage). */
export function run(parts: Part[], seconds: number, o: { dt?: number; pressed?: Set<string>; mcu?: McuPins; every?: number; onSample?: (t: number, res: SolveResult, st: SimState) => void } = {}) {
  const st = newSimState(); const dt = o.dt ?? 1e-3; const meter = off();
  let ctx: Ctx | undefined, res: SolveResult | null = null;
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    const out = advance(st, { parts, meter, pressed: o.pressed ?? new Set(), dt, mcu: o.mcu }, ctx);
    ctx = out.ctx; res = out.res;
    if (o.onSample && (i % (o.every ?? 1) === 0 || i === n - 1)) o.onSample(st.t, res, st);
  }
  return { st, res: res! };
}

export const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
export const e12 = (lo: number, hi: number) => [1, 10, 100, 1000, 10000, 100000].flatMap(d => E12.map(m => m * d)).filter(r => r >= lo && r <= hi);

export const fmtV = (v: number) => (Math.abs(v) < 10 ? v.toFixed(2) : v.toFixed(1)) + ' V';
export const fmtmA = (i: number) => { const m = Math.abs(i) * 1000; return m < 0.01 ? '0 mA' : m < 1 ? (m * 1000).toFixed(0) + ' µA' : (m < 10 ? m.toFixed(2) : m.toFixed(1)) + ' mA'; };
export const fmtOhm = (R: number) => (R >= 1e6 ? +(R / 1e6).toFixed(2) + ' MΩ' : R >= 1000 ? +(R / 1000).toFixed(2) + ' kΩ' : +R.toFixed(1) + ' Ω');
export const fmtW = (p: number) => (p < 1 ? (p * 1000).toFixed(p < 0.01 ? 1 : 0) + ' mW' : p.toFixed(2) + ' W');
export const fmtS = (t: number) => (t < 1 ? (t * 1000).toFixed(0) + ' ms' : t.toFixed(2) + ' s');
export const opts = (vals: number[], f: (v: number) => string) => vals.map(v => ({ v, label: f(v) }));

/** mulberry32: reproducible challenge values from a seed. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];
export const near = (a: number, b: number, rel: number) => Math.abs(a - b) <= rel * Math.abs(b);
