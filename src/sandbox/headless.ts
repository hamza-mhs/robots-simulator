// Run a breadboard + sketch with no browser, using exactly the page's frame protocol: each frame
// the circuit inputs go to the runtime (`handle`, the code the isolated worker runs), and the pins it
// returns drive the circuit during the next frame. Used by the replay tests and by labs that need an
// observation from a running sketch.
import type { Part } from '../engine/parts';
import { advance, newMeter, newSimState, type Ctx, type McuPins, type SimState, type SolveResult } from '../engine/solver';
import { handle, sanitizeSnapshot, type McuSnapshot } from './protocol';

export interface InputEvent { t: number; press?: string; release?: string }
export interface HeadlessRun {
  st: SimState; res: SolveResult | null; snap: McuSnapshot | null;
  serial: string[]; pinLog: McuSnapshot['pinLog']; loadError?: string;
  samples: { t: number; pins: McuPins; res: SolveResult }[];
}

export function runHeadless(o: { parts: Part[]; code?: string; seconds: number; frameSteps?: number; events?: InputEvent[]; sampleEvery?: number }): HeadlessRun {
  const steps = o.frameSteps ?? 16, dt = 0.001;
  const slots = new Map();
  const st = newSimState();
  const pressed = new Set<string>();
  const events = [...(o.events ?? [])].sort((a, b) => a.t - b.t);
  const hasUno = o.parts.some(p => p.kind === 'uno');
  let loadError: string | undefined;
  if (hasUno && o.code) {
    const [r] = handle(slots, { type: 'load', v: 1, id: 1, src: o.code });
    if (r.type === 'loaded' && !r.ok) loadError = r.error;
  }
  let pins: McuPins = { mode: {}, out: {}, servo: {} };
  let snap: McuSnapshot | null = null;
  let serial: string[] = [], pinLog: McuSnapshot['pinLog'] = {};
  let res: SolveResult | null = null, ctx: Ctx | undefined, seq = 0, resets = 0;
  const samples: HeadlessRun['samples'] = [];
  const frames = Math.ceil(o.seconds / (steps * dt));
  const meter = { ...newMeter(), mode: 'off' as never };
  for (let f = 0; f < frames; f++) {
    let next: McuSnapshot | null = null;
    while (events.length && events[0].t <= st.t) { const e = events.shift()!; if (e.press) pressed.add(e.press); if (e.release) pressed.delete(e.release); }
    if (hasUno && o.code && !loadError) {
      if (st.mcuResets !== resets) { resets = st.mcuResets; handle(slots, { type: 'reset', v: 1, id: 1 }); pins = { mode: {}, out: {}, servo: {} }; }
      const partV: Record<string, number> = {};
      for (const p of o.parts) if (p.kind === 'sonar') partV[p.id] = res?.parts[p.id]?.v ?? 0;
      const [r] = handle(slots, {
        type: 'frame', v: 1, id: 1, seq: ++seq, t0: st.t, dt, steps, powered: st.polyUntil <= st.t,
        pinV: Array.from({ length: 20 }, (_, n) => res?.mcu?.pinV[n] ?? null), partV,
        pressed: [...pressed], damage: Object.keys(st.damage).filter(k => st.damage[k]), parts: f === 0 ? o.parts : undefined,
      });
      // the page receives this reply during the frame and applies it from the next frame on
      next = r?.type === 'state' ? sanitizeSnapshot(r.s) : null;
    }
    for (let i = 0; i < steps; i++) {
      const out = advance(st, { parts: o.parts, meter, pressed, dt, mcu: hasUno ? pins : undefined }, ctx);
      ctx = out.ctx; res = out.res;
    }
    if (next) { snap = next; pins = next.pins; if (next.serial) serial = next.serial; if (next.pinLog) pinLog = next.pinLog; }
    if (o.sampleEvery && res && f % o.sampleEvery === 0) samples.push({ t: st.t, pins: { ...pins }, res });
  }
  return { st, res, snap, serial, pinLog, loadError, samples };
}
