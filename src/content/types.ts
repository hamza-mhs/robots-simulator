import { stripOf } from '../engine/board';
import { makePart, type Kind, type Part } from '../engine/parts';
import type { Damage, Meter, SimState, SolveResult } from '../engine/solver';
import type { McuView as Mcu } from '../engine/mcu';

export type Block =
  | string // paragraph; supports **bold**, `code`
  | { h: string }
  | { why: string; title?: string }
  | { warn: string }
  | { list: string[]; ordered?: boolean }
  | { eq: string; note?: string }
  | { code: string; lang?: string }
  | { table: string[][] };

export interface CheckCtx {
  parts: Part[];
  res: SolveResult | null;
  st: SimState;
  meter: Meter;
  pressed: Set<string>;
  mcu?: Mcu;
  code?: string;
  w?: Record<string, any>; // state published by interactive widgets (physics lab, logic lab)
}

/** One step of a guided project: explanation first, then something to do that the simulator checks. */
export interface Step {
  title: string;
  body: Block[];
  check?: (c: CheckCtx) => boolean; // omitted → the learner marks it done
  hint?: string;
  code?: string; // offered as "Load this code" into the editor
}

export interface Task { text: string; hint?: string; check: (c: CheckCtx) => boolean }
export interface Quiz { q: string; options: string[]; answer: number; why: string }

export type WidgetId =
  | 'ohm' | 'divider' | 'rc' | 'colorcode' | 'pwm' | 'servo' | 'arduino-blink' | 'arduino-button'
  | 'arduino-analog' | 'torque' | 'battery' | 'cad' | 'ik2' | 'tracewidth' | 'robot-hexapod'
  | 'robot-rover' | 'robot-arm' | 'logic-levels' | 'hbridge' | 'regulator' | 'binary' | 'gates' | 'logic-circuits' | 'logic-seq' | 'physics-hexapod';

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  kind: 'build' | 'concept' | 'fault' | 'project';
  summary: string;
  body: Block[];
  setup?: () => Part[];
  damage?: Record<string, Damage>;
  meter?: Partial<Meter>;
  tasks?: Task[];
  widget?: WidgetId;
  quiz?: Quiz[];
  code?: string; // starting sketch for lessons with an Uno
  steps?: Step[];
  level?: 1 | 2 | 3; // projects: small / medium / complex
  parts?: string[];
  learn?: string[];
  preview?: WidgetId;
  after?: Block[]; // shown once tasks are done: the "why it worked" debrief
}

export interface Stage {
  id: string;
  n: number;
  title: string;
  tagline: string;
  depth: 'full' | 'explainers' | 'intro';
  color: string;
  lessons: Lesson[];
  next?: string[]; // what later milestones will add
  tools?: { href: string; title: string; minutes: number; what: string }[]; // hands-on workspaces for this stage
}

// ─── helpers for building lesson circuits ───
export const P = (kind: Kind, pins: string[], props: Record<string, number | string> = {}, id?: string): Part =>
  makePart(kind, pins, props, id);
export const batt = (volts = 9, rint = 1.5, pins = ['tp:1', 'tn:1']) => P('battery', pins, { volts, rint }, 'bat');

// ─── helpers for checks ───
export const leds = (c: CheckCtx) => c.parts.filter(p => p.kind === 'led');
export const litLeds = (c: CheckCtx, min = 0.004, max = 0.022) =>
  leds(c).filter(p => {
    const r = c.res?.parts[p.id];
    return r && !c.st.damage[p.id] && r.i >= min && r.i <= max;
  });
export const anyLit = (c: CheckCtx, min = 0.004, max = 0.022) => litLeds(c, min, max).length > 0;

/** Voltage the meter would be displaying (only when it really is in a voltage mode on the VΩ jack). */
export function meterVolts(c: CheckCtx): number | null {
  const m = c.meter;
  if (!c.res || !m.red || !m.black || m.redJack !== 'VO' || !m.mode.startsWith('V')) return null;
  const v = c.res.nodeV;
  return (v[stripOf(m.red)] ?? 0) - (v[stripOf(m.black)] ?? 0);
}
export const probesOn = (c: CheckCtx, a: string, b: string) => {
  const m = c.meter;
  if (!m.red || !m.black) return false;
  const s = [stripOf(m.red), stripOf(m.black)].sort().join('|');
  return s === [a, b].sort().join('|');
};
export const probesAcross = (c: CheckCtx, p: Part | undefined, pins: [number, number] = [0, 1]) =>
  !!p && probesOn(c, stripOf(p.pins[pins[0]]), stripOf(p.pins[pins[1]]));
export const meterAmps = (c: CheckCtx) =>
  c.meter.redJack === 'mA' && c.meter.fuseOk && c.meter.mode.startsWith('A') ? (c.res?.meter.i ?? 0) : null;
export const ofKind = (c: CheckCtx, k: Kind) => c.parts.filter(p => p.kind === k);
export const loggedDamage = (c: CheckCtx, word: string) => c.st.log.some(e => e.kind === 'damage' && e.text.includes(word));

/** Sticky observations for checks that need history ("we've seen both states"). Keyed on the sim state. */
const memo = new WeakMap<object, Map<string, Set<string>>>();
export function seen(c: CheckCtx, key: string, value: string | null): Set<string> {
  let m = memo.get(c.st);
  if (!m) { m = new Map(); memo.set(c.st, m); }
  let s = m.get(key);
  if (!s) { s = new Set(); m.set(key, s); }
  if (value !== null) s.add(value);
  return s;
}
