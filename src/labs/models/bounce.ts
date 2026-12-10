// A push button with contact bounce, read by a sketch that polls the pin every millisecond.
// The input has a pull-up, so the pin reads HIGH (1) released and LOW (0) pressed. Each press and each
// release chatters for up to `bounceMs` before settling. The bounce pattern is seeded, so a run replays
// exactly. Real switches vary widely (often under 10 ms, sometimes far more): this is a behavioural model.
import { rng } from '../circuit';

export type Method = 'naive' | 'lockout' | 'stable';
export interface Presses { at: number[]; holdMs: number; bounceMs: number; seed: number }

/** Times (ms) at which the raw pin level flips, starting HIGH. */
export function flips(p: Presses): number[] {
  const out: number[] = [];
  p.at.forEach((t0, i) => {
    for (const [start, edge] of [[t0, 'press'], [t0 + p.holdMs, 'release']] as const) {
      const r = rng(p.seed * 1000 + i * 2 + (edge === 'press' ? 0 : 1));
      const n = 2 + Math.floor(r() * 3) * 2; // an even number of extra flips (2, 4 or 6), so it settles the right way
      const ts = [start, ...Array.from({ length: n }, () => start + 0.2 + r() * (p.bounceMs - 0.2))].sort((a, b) => a - b);
      out.push(...ts);
    }
  });
  return out.sort((a, b) => a - b);
}
export function level(fl: number[], t: number): 0 | 1 { let n = 0; for (const f of fl) { if (f <= t) n++; else break; } return n % 2 ? 0 : 1; }

export interface Result { counted: number; at: number[]; latency: number[] }
/** Run a debounce method, sampling every 1 ms, over the whole sequence. */
export function count(p: Presses, method: Method, d: number): Result {
  const fl = flips(p);
  const end = (p.at[p.at.length - 1] ?? 0) + p.holdMs + 200;
  let state: 0 | 1 = 1, prevRaw: 0 | 1 = 1, tAccept = -1e9, tRawChange = 0;
  const at: number[] = [];
  for (let t = 0; t <= end; t++) {
    const raw = level(fl, t);
    if (raw !== prevRaw) tRawChange = t;
    if (method === 'naive') { if (raw !== state) { state = raw; if (raw === 0) at.push(t); } }
    else if (method === 'lockout') { if (raw !== state && t - tAccept >= d) { state = raw; tAccept = t; if (raw === 0) at.push(t); } }
    else if (raw !== state && t - tRawChange >= d) { state = raw; if (raw === 0) at.push(t); }
    prevRaw = raw;
  }
  // latency: from each real press's first contact to the first count after it
  const latency = p.at.map(t0 => { const c = at.find(x => x >= t0); return c === undefined ? Infinity : c - t0; });
  return { counted: at.length, at, latency };
}
