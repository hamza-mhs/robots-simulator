// Message protocol between the page and the isolated sketch runtime.
//
// The page owns the circuit; the runtime owns the learner's sketch. Once per animation frame the
// page sends the circuit inputs (pin voltages, which parts exist, buttons held, damage, power) for
// the coming window of `steps` × `dt`; the runtime advances the sketch through that window at the
// same 1 ms sub-steps as before and replies with its pin state, serial output and timing logs.
// The page applies those pins during the *next* frame, so sketch outputs reach the circuit about one
// frame (~16 ms) later than in-page execution did. Pin timestamps in `pinLog` stay exact.
//
// `handle` is pure apart from the Mcu instances it is given, so the whole exchange is tested in
// Node (tests/sandbox-protocol.test.ts) with exactly the code the worker runs.
import { Mcu } from '../engine/mcu';
import type { Part } from '../engine/parts';
import type { McuPins, SolveResult } from '../engine/solver';

export const PROTOCOL = 1;

export type ToRuntime =
  | { type: 'load'; v: 1; id: number; src: string }
  | { type: 'reset'; v: 1; id: number }
  | { type: 'dispose'; v: 1; id: number }
  | { type: 'frame'; v: 1; id: number; seq: number; t0: number; dt: number; steps: number; powered: boolean;
      pinV: (number | null)[]; partV: Record<string, number>; pressed: string[]; damage: string[]; parts?: Part[] };

export interface McuSnapshot {
  pins: McuPins;
  serial?: string[];          // present only when it changed
  serialSig: string;
  pinLog?: Record<number, { t: number; v: number }[]>;
  reads: Record<number, number>;
  tone: Record<number, number>;
  txFlash: number;
  loaded: boolean;
  running: boolean;
  error: { msg: string; line?: number } | null;
  loopCount: number;
  t: number;
}
export type FromRuntime =
  | { type: 'ready'; v: 1 }
  | { type: 'loaded'; v: 1; id: number; ok: boolean; error?: string; line?: number }
  | { type: 'state'; v: 1; id: number; seq: number; s: McuSnapshot }
  | { type: 'hung' }
  | { type: 'crash'; msg: string };

interface Slot { mcu: Mcu; parts: Part[]; serialSig: string; logSig: string }

/** Runtime side: apply one message, return the replies. */
export function handle(slots: Map<number, Slot>, m: ToRuntime): FromRuntime[] {
  if (!m || m.v !== PROTOCOL) return [];
  let slot = slots.get(m.id);
  if (m.type === 'dispose') { slots.delete(m.id); return []; }
  if (!slot) { slot = { mcu: new Mcu(), parts: [], serialSig: '', logSig: '' }; slots.set(m.id, slot); }
  const M = slot.mcu;
  if (m.type === 'load') {
    const r = M.load(m.src);
    const ok = r.ok && !M.error;
    return [{ type: 'loaded', v: 1, id: m.id, ok, error: M.error?.msg ?? r.error, line: M.error?.line ?? r.line }];
  }
  if (m.type === 'reset') { M.reset(); return [{ type: 'state', v: 1, id: m.id, seq: -1, s: snapshot(slot, true) }]; }
  if (m.type === 'frame') {
    if (m.parts) slot.parts = m.parts;
    const res = { mcu: { pinV: m.pinV }, parts: Object.fromEntries(Object.entries(m.partV).map(([k, v]) => [k, { v }])) } as unknown as SolveResult;
    const pressed = new Set(m.pressed);
    const damage = Object.fromEntries(m.damage.map(k => [k, true])) as never;
    const steps = Math.max(1, Math.min(100, m.steps | 0));
    for (let i = 0; i < steps; i++) {
      M.tick(m.t0 + i * m.dt, res, slot.parts, pressed, damage, m.powered);
      if (M.error) break;
    }
    return [{ type: 'state', v: 1, id: m.id, seq: m.seq, s: snapshot(slot, false) }];
  }
  return [];
}

function snapshot(slot: Slot, force: boolean): McuSnapshot {
  const M = slot.mcu;
  const serialSig = M.serialCount + ':' + M.serial.length;
  const logSig = JSON.stringify(Object.fromEntries(Object.entries(M.pinLog).map(([k, v]) => [k, v.length + ':' + (v[v.length - 1]?.t ?? 0)])));
  const s: McuSnapshot = {
    pins: { mode: { ...M.pins.mode }, out: { ...M.pins.out }, servo: { ...M.pins.servo } },
    serialSig, reads: { ...M.reads }, tone: { ...M.tone }, txFlash: M.txFlash,
    loaded: M.loaded, running: M.running, error: M.error, loopCount: M.loopCount, t: M.t,
  };
  if (force || serialSig !== slot.serialSig) { s.serial = M.serial.slice(-200); slot.serialSig = serialSig; }
  if (force || logSig !== slot.logSig) { s.pinLog = M.pinLog; slot.logSig = logSig; }
  return s;
}

// ── page side: never trust what comes back ──
const num = (x: unknown, d = 0) => (typeof x === 'number' && isFinite(x) ? x : d);
const pinKey = (k: string) => { const n = +k; return Number.isInteger(n) && n >= 0 && n <= 19 ? n : -1; };
function numMap(o: unknown, lo: number, hi: number): Record<number, number> {
  const out: Record<number, number> = {};
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { const n = pinKey(k); if (n >= 0) out[n] = Math.max(lo, Math.min(hi, num(v))); }
  return out;
}
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');

export function sanitizeSnapshot(raw: unknown): McuSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const pins = (r.pins ?? {}) as Record<string, unknown>;
  const mode: McuPins['mode'] = {};
  if (pins.mode && typeof pins.mode === 'object') for (const [k, v] of Object.entries(pins.mode)) { const n = pinKey(k); if (n >= 0 && (v === 'in' || v === 'out' || v === 'pullup')) mode[n] = v; }
  const s: McuSnapshot = {
    pins: { mode, out: numMap(pins.out, 0, 255), servo: numMap(pins.servo, 0, 3000) },
    serialSig: str(r.serialSig, 40),
    reads: numMap(r.reads, 0, 1023), tone: numMap(r.tone, 0, 100000), txFlash: num(r.txFlash),
    loaded: r.loaded === true, running: r.running === true,
    error: r.error && typeof r.error === 'object' ? { msg: str((r.error as { msg: unknown }).msg, 600) || 'Sketch error', line: num((r.error as { line: unknown }).line, 0) || undefined } : null,
    loopCount: num(r.loopCount), t: num(r.t),
  };
  if (Array.isArray(r.serial)) s.serial = r.serial.slice(-200).map(x => str(x, 500));
  if (r.pinLog && typeof r.pinLog === 'object') {
    s.pinLog = {};
    for (const [k, v] of Object.entries(r.pinLog)) {
      const n = pinKey(k); if (n < 0 || !Array.isArray(v)) continue;
      s.pinLog[n] = v.slice(-40).map(e => ({ t: num((e as { t: unknown })?.t), v: Math.max(0, Math.min(255, num((e as { v: unknown })?.v))) }));
    }
  }
  return s;
}
