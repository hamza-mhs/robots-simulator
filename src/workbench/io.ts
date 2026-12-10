// Naming and state helpers for a circuit's inputs (switches, buttons) and outputs (LEDs).
import type { Part } from '../engine/parts';
import type { SolveResult } from '../engine/solver';

/** Readable name for a lesson part id: swA → A, ledS → S, q → Q, lamp → Lamp. Auto ids get a number. */
export function ioName(p: Part, i: number): string {
  const id = p.id;
  if (/^(switch|button|led)-/.test(id)) return (p.kind === 'led' ? 'LED ' : p.kind === 'button' ? 'Button ' : 'Switch ') + (i + 1);
  const m = /^(sw|led|btn)([A-Z][A-Za-z0-9]*)$/.exec(id);
  if (m) return m[2] === 'C' && p.kind === 'switch' && id === 'swC' ? 'Cin' : m[2];
  if (id === 'led') return 'Y';
  return id.length <= 3 ? id.toUpperCase() : id[0].toUpperCase() + id.slice(1);
}
export const ledOn = (res: SolveResult | null, id: string) => !!res?.powered && (res.parts[id]?.i ?? 0) > 0.003;

export function ioParts(parts: Part[]) {
  const ins = parts.filter(p => p.kind === 'switch' || p.kind === 'button');
  const outs = parts.filter(p => p.kind === 'led');
  return { ins, outs };
}

