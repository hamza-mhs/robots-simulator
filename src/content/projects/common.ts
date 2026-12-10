import { pinName, stripOf } from '../../engine/board';
import { joined } from '../../engine/solver';
import type { McuView as Mcu } from '../../engine/mcu';
import type { CheckCtx } from '../types';
import { P } from '../types';

export const uno = () => P('uno', [], {}, 'uno');
export const pack = (volts = 6, rint = 0.15, pins = ['tp:1', 'tn:1']) => P('battery', pins, { volts, rint }, 'pack');
export const unoGndToRail = (rail = 'tn:2') => P('wire', ['uno:GND1', rail], { color: '#2b2b2b' }, 'gndlink');
export const running = (c: CheckCtx) => !!c.mcu?.loaded && !c.mcu.error;
export const out = (c: CheckCtx, n: number) => c.mcu?.pins.out[n] ?? 0;

/** An LED lit at a safe current whose anode connects (via wires/resistors) to Arduino pin n. */
export function ledOnPin(c: CheckCtx, n: number, min = 0.003) {
  return c.parts.some(p => p.kind === 'led' && !c.st.damage[p.id] && (c.res?.parts[p.id]?.i ?? 0) > min && (c.res?.parts[p.id]?.i ?? 0) < 0.025
    && joined(c.parts, stripOf(p.pins[0]), 'uno:' + pinName(n), ['wire', 'resistor']));
}
export const wiredTo = (c: CheckCtx, strip: string, n: number | string) => joined(c.parts, strip, typeof n === 'number' ? 'uno:' + pinName(n) : n, ['wire']);

/** Durations (ms) of completed HIGH pulses on a pin, newest last. */
export function pulses(m: Mcu | undefined, n: number): number[] {
  const log = m?.pinLog[n] ?? [];
  const outp: number[] = [];
  for (let i = 1; i < log.length; i++) if (log[i - 1].v >= 128 && log[i].v < 128) outp.push((log[i].t - log[i - 1].t) * 1000);
  return outp;
}
export const lastLine = (c: CheckCtx) => { const s = c.mcu?.serial ?? []; return s[s.length - 1] ?? ''; };
export const serialHas = (c: CheckCtx, re: RegExp, n = 60) => (c.mcu?.serial ?? []).slice(-n).some(l => re.test(l));
export const lastNumber = (c: CheckCtx) => { const m = lastLine(c).match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
export const prop = (c: CheckCtx, id: string, k: string) => c.parts.find(p => p.id === id)?.props[k];
export const sv = (c: CheckCtx, id: string) => c.st.servo[id];
export const rpm = (c: CheckCtx, id: string) => c.res?.parts[id]?.rpm ?? 0;
