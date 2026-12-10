// Circuit engine: Modified Nodal Analysis with piecewise-linear device models.
//
// How it works (the same idea SPICE uses, simplified):
//   1. Every breadboard strip that something touches becomes a node with an unknown voltage.
//   2. Every component is "stamped" into a matrix G·V = I as a conductance g and an optional
//      internal EMF E, so the current through it a→b is  i = g·(Va − Vb − E).
//        resistor  : g = 1/R, E = 0
//        battery   : g = 1/r_internal, E = volts            (a = +)
//        capacitor : g = C/dt, E = voltage at last step     (backward-Euler)
//        diode/LED : on → g = 1/rd, E = Vf ; off → g ≈ 0    (piecewise-linear)
//        NPN       : B–E is a diode; C–E is either off, a current source β·Ib (active),
//                    or a small resistor with 0.1 V drop (saturated)
//        MOSFET    : D–S conductance set by Vgs
//   3. Non-linear parts pick a "state", we solve, check whether each state was right, repeat.
//   4. Time advances in small steps so capacitors charge and things can overheat.

import { PWM_PINS, pinName, stripOf, stripName, type Hole } from './board';
import { CHIPS, DRIVER_SPECS, LED_COLORS, SERVO_SPECS, chipType, ldrOhms, ntcOhms, type Part } from './parts';

export type MeterMode =
  | 'off' | 'V2' | 'V20' | 'V200' | 'A20m' | 'A200m'
  | 'O200' | 'O2k' | 'O20k' | 'O200k' | 'O2M' | 'diode';

export interface Meter {
  mode: MeterMode;
  redJack: 'VO' | 'mA';
  red: Hole | null;
  black: Hole | null;
  fuseOk: boolean;
}

export const newMeter = (): Meter => ({ mode: 'V20', redJack: 'VO', red: null, black: null, fuseOk: true });

export type Damage = 'burnt' | 'blown' | 'shorted';

export interface SimState {
  t: number;
  capV: Record<string, number>;
  motorS: Record<string, number>;
  motorI: Record<string, number>;
  stress: Record<string, number>; // seconds spent over a limit
  damage: Record<string, Damage>;
  kicks: Record<string, number>; // inductive spikes absorbed by a switch
  meterFuseStress: number;
  servo: Record<string, ServoState>;
  polyUntil: number; // USB polyfuse tripped until this time
  mcuResets: number;
  log: SimEvent[];
}

export interface ServoState { angle: number; target: number | null; i: number; v: number; stalled: boolean; moving: boolean; lastMove: number; min: number; max: number; signal: boolean }

export interface SimEvent { t: number; kind: 'damage' | 'warn' | 'info'; text: string; partId?: string }

export const newSimState = (): SimState => ({
  t: 0, capV: {}, motorS: {}, motorI: {}, stress: {}, damage: {}, kicks: {}, servo: {}, meterFuseStress: 0, polyUntil: 0, mcuResets: 0, log: [],
});

export interface Reading {
  v: number; // V(pin0) − V(pin1)
  i: number; // current entering pin0, leaving pin1 (A)
  p: number; // power dissipated (W)
  bright?: number; // LEDs 0..1+
  mode?: string; // transistor region / diode state
  ib?: number; ic?: number; vbe?: number; vce?: number; vgs?: number;
  rpm?: number;
  hot?: boolean;
  angle?: number;
  stalled?: boolean;
}

export interface SolveResult {
  powered: boolean;
  ground: string | null;
  nodeV: Record<string, number>;
  parts: Record<string, Reading>;
  meter: { text: string; unit: string; beep: boolean; note?: string; i: number };
  converged: boolean;
  mcu?: McuReadings;
}

// ───────────────────────────── linear algebra ─────────────────────────────
function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  for (let k = 0; k < n; k++) {
    let p = k, m = Math.abs(A[k][k]);
    for (let r = k + 1; r < n; r++) if (Math.abs(A[r][k]) > m) { m = Math.abs(A[r][k]); p = r; }
    if (m < 1e-18) return null;
    if (p !== k) { [A[k], A[p]] = [A[p], A[k]]; [b[k], b[p]] = [b[p], b[k]]; }
    for (let r = k + 1; r < n; r++) {
      const f = A[r][k] / A[k][k];
      if (f === 0) continue;
      for (let c = k; c < n; c++) A[r][c] -= f * A[k][c];
      b[r] -= f * b[k];
    }
  }
  const x = new Array(n).fill(0);
  for (let k = n - 1; k >= 0; k--) {
    let s = b[k];
    for (let c = k + 1; c < n; c++) s -= A[k][c] * x[c];
    x[k] = s / A[k][k];
  }
  return x;
}

// ───────────────────────────── element model ─────────────────────────────
interface Branch { a: string; b: string; g: number; E: number }
interface VCCS { from: string; to: string; cp: string; cn: string; gm: number; off: number }

const G_OFF = 1e-9;
const WIRE_R = 0.05;
const SW_R = 0.08;
const GMIN = 1e-9;

type DioState = 'off' | 'on' | 'bd';

interface Ctx {
  dio: Record<string, DioState>; // key partId or partId:be
  bjt: Record<string, 'off' | 'act' | 'sat'>;
  mosG: Record<string, number>;
  sub?: Ctx[]; // per-PWM-phase states
  drv?: Record<string, [boolean, boolean]>;
  ic?: Record<string, boolean[]>;
  icv?: Record<string, number>;
  /** op-amp output state per amplifier (partId + index): linear, or clipped at a rail */
  oa?: Record<string, 'lin' | 'hi' | 'lo'>;
  /** 74HC393 counts [A, B] and the last clock levels */
  cnt?: Record<string, [number, number]>;
  clk?: Record<string, [boolean, boolean]>;
  /** 7805: last input voltage (IN − GND) */
  vr?: Record<string, number>;
}
/** LM358 model: open-loop gain and output conductance (≈ 50 Ω); output swings 0 … VCC − 1.5 V. */
const OA_A = 1e5, OA_G = 1 / 50;

interface MeterInput { meter: Meter }

/** What the microcontroller is doing with its pins (set by the sketch runtime). */
export interface McuPins {
  mode: Record<number, 'in' | 'out' | 'pullup'>;
  out: Record<number, number>; // 0..255 (digital HIGH = 255)
  servo?: Record<number, number>; // pins generating servo pulses: pulse width in µs
}

export interface StepInput extends MeterInput {
  parts: Part[];
  pressed: Set<string>;
  dt: number;
  mcu?: McuPins;
}

export interface McuReadings {
  pinV: Record<number, number | null>; // vs Uno GND; null = pin not connected to anything
  pinI: Record<number, number>; // current sourced OUT of the pin (A, averaged)
  pinIpk: Record<number, number>; // worst-case instantaneous (PWM high phase)
  supplyI: number; // total current drawn from USB 5 V
  v5: number;
  powered: boolean;
}

const ledModel = (p: Part) => ({ vf: LED_COLORS[String(p.props.color)]?.vf ?? 1.8, rd: 10 });

export function meterSource(m: Meter): { g: number; E: number; kind: 'none' | 'shunt' | 'volt' | 'ohm' | 'diode'; rint: number } {
  if (!m.red || !m.black || m.mode === 'off') return { g: 0, E: 0, kind: 'none', rint: 0 };
  if (m.redJack === 'mA') {
    // The mA jack goes through a ~1 Ω shunt (and a 200 mA fuse) to COM no matter what the dial says.
    return m.fuseOk ? { g: 1 / 1.0, E: 0, kind: 'shunt', rint: 1 } : { g: 0, E: 0, kind: 'none', rint: 0 };
  }
  if (m.mode.startsWith('V')) return { g: 1 / 10e6, E: 0, kind: 'volt', rint: 10e6 };
  if (m.mode.startsWith('A')) return { g: 0, E: 0, kind: 'none', rint: 0 }; // VΩ jack on an A range: nothing connected
  if (m.mode === 'diode') return { g: 1 / 2800, E: 2.8, kind: 'diode', rint: 2800 };
  const range: Record<string, number> = { O200: 200, O2k: 2e3, O20k: 2e4, O200k: 2e5, O2M: 2e6 };
  const r = range[m.mode] ?? 2000;
  return { g: 1 / r, E: 1.0, kind: 'ohm', rint: r };
}

function build(parts: Part[], st: SimState, inp: StepInput, ctx: Ctx, high: Set<number>) {
  const br: Branch[] = [];
  const cs: VCCS[] = [];
  const tag: Record<string, number[]> = {}; // partId → branch indices (for current readback)
  const add = (id: string, a: string, b: string, g: number, E = 0) => {
    (tag[id] ??= []).push(br.length);
    br.push({ a, b, g, E });
  };
  for (const p of parts) {
    const Q = p.pins.map(stripOf);
    const dmg = st.damage[p.id];
    const open = dmg === 'burnt' || dmg === 'blown';
    switch (p.kind) {
      case 'battery': add(p.id, Q[0], Q[1], 1 / Math.max(+p.props.rint, 0.01), +p.props.volts); break;
      case 'resistor': add(p.id, Q[0], Q[1], open ? G_OFF : 1 / Math.max(+p.props.ohms, 0.01)); break;
      case 'ldr': add(p.id, Q[0], Q[1], 1 / ldrOhms(+p.props.lux)); break;
      case 'ntc': add(p.id, Q[0], Q[1], 1 / ntcOhms(+p.props.temp)); break;
      case 'sonar': {
        const [VCC, TRIG, ECHO, GND] = Q;
        add(p.id, VCC, GND, 0.015 / 5); // ~15 mA module
        add(p.id + ':trig', TRIG, GND, 1e-6);
        add(p.id + ':echo', ECHO, GND, 1 / 100, 0); // ECHO idles LOW (the pulse itself is timed by pulseIn())
        break;
      }
      case 'ic': {
        const chip = CHIPS[String(p.props.chip)] ?? CHIPS['74HC08'];
        const ty = chipType(chip);
        const VCC = Q[(chip.vccPin ?? 14) - 1], GND = Q[(chip.gndPin ?? 7) - 1];
        const vcc = ctx.icv?.[p.id] ?? 0;
        const outs = ctx.ic?.[p.id] ?? [];
        if (ty === 'logic') {
          add(p.id, VCC, GND, 1 / 100000); // quiescent
          chip.gates.forEach((g, k) => {
            g.ins.forEach(n => add(p.id + ':in', Q[n - 1], GND, 1e-9));
            const hi = !!outs[k];
            // CMOS output: ~50 Ω to VCC (HIGH) or to GND (LOW); dead if unpowered
            add(p.id + ':o', Q[g.out - 1], GND, vcc > 1.5 ? 1 / 50 : G_OFF, vcc > 1.5 && hi ? vcc : 0);
          });
        } else if (ty === 'timer') {
          // NE555: 3 × 5 kΩ divider sets CTRL at ⅔ VCC; TRIG below ½·CTRL sets the latch, THRES above CTRL resets it
          const [, TRIG, OUT, RST, CTRL, THR, DIS] = Q;
          const on = vcc > 4, q = !!outs[0];
          add(p.id, VCC, GND, 0.003 / 5); // ~3 mA supply current at 5 V
          add(p.id + ':div', VCC, CTRL, 1 / 5000); add(p.id + ':div', CTRL, GND, 1 / 10000);
          add(p.id + ':in', TRIG, GND, 1e-9); add(p.id + ':in', THR, GND, 1e-9); add(p.id + ':in', RST, GND, 1e-7);
          // bipolar output: HIGH ≈ VCC − 1.7 V, LOW ≈ 0.1 V, ~10 Ω
          add(p.id + ':o', OUT, GND, on ? 1 / 10 : G_OFF, on && q ? Math.max(vcc - 1.7, 0) : 0.1);
          add(p.id + ':dis', DIS, GND, on && !q ? 1 / 15 : G_OFF);
        } else if (ty === 'opamp' || ty === 'comparator') {
          add(p.id, VCC, GND, (ty === 'opamp' ? 0.0007 : 0.0004) / 5);
          const on = vcc > 3;
          ([[Q[2], Q[1], Q[0]], [Q[4], Q[5], Q[6]]] as const).forEach(([IP, IN, O], k) => {
            add(p.id + ':in', IP, GND, 1e-9); add(p.id + ':in', IN, GND, 1e-9);
            if (ty === 'comparator') { add(p.id + ':o', O, GND, on && outs[k] ? 1 / 25 : G_OFF, 0); return; } // open collector: sinks or floats
            const m = ctx.oa?.[p.id + k] ?? 'lin';
            if (!on) add(p.id + ':o', O, GND, G_OFF);
            else if (m === 'lin') { add(p.id + ':o', O, GND, OA_G, 0); cs.push({ from: GND, to: O, cp: IP, cn: IN, gm: OA_G * OA_A, off: 0 }); }
            else add(p.id + ':o', O, GND, OA_G, m === 'hi' ? Math.max(vcc - 1.5, 0) : 0.005);
          });
        } else {
          // 74HC393: two 4-bit ripple counters; outputs drive like any 74HC output
          add(p.id, VCC, GND, 1 / 100000);
          const on = vcc > 1.5, c = ctx.cnt?.[p.id] ?? [0, 0];
          ([[3, 4, 5, 6], [11, 10, 9, 8]] as const).forEach((pins, k) => pins.forEach((pn, bit) => add(p.id + ':o', Q[pn - 1], GND, on ? 1 / 50 : G_OFF, on && (c[k] >> bit) & 1 ? vcc : 0)));
          for (const pn of [1, 2, 12, 13]) add(p.id + ':in', Q[pn - 1], GND, 1e-9);
        }
        break;
      }
      case 'vreg': {
        // 7805: a pass element from IN to OUT that holds OUT at 5 V above GND while IN has ~2 V of headroom
        const [IN, G, OUT] = Q;
        if (open) { add(p.id, IN, OUT, G_OFF); break; }
        const vin = ctx.vr?.[p.id] ?? 0;
        const vt = Math.min(+p.props.vout, Math.max(0, vin - +p.props.dropout));
        add(p.id, IN, OUT, 1 / 0.05, Math.max(vin - vt, 0));
        add(p.id + ':q', IN, G, vin > 0.5 ? 0.005 / Math.max(vin, 1) : G_OFF); // ~5 mA quiescent, out of GND pin
        break;
      }
      case 'wire': add(p.id, Q[0], Q[1], 1 / WIRE_R); break;
      case 'fuse': add(p.id, Q[0], Q[1], open ? G_OFF : 1 / 0.1); break;
      case 'switch': add(p.id, Q[0], Q[1], +p.props.closed ? 1 / SW_R : 1e-12); break;
      case 'button': add(p.id, Q[0], Q[1], inp.pressed.has(p.id) ? 1 / SW_R : 1e-12); break;
      case 'pot': {
        const R = +p.props.ohms, x = Math.min(Math.max(+p.props.pos, 0), 1);
        // knob at x: wiper sits x of the way from End 2 to End 1 (End 1 to +  ⇒  Vwiper = x · V)
        add(p.id, Q[0], Q[1], 1 / Math.max((1 - x) * R, 1));
        add(p.id, Q[1], Q[2], 1 / Math.max(x * R, 1));
        break;
      }
      case 'cap': {
        if (open) { add(p.id, Q[0], Q[1], G_OFF); break; }
        const C = +p.props.uF * 1e-6;
        const g = C / inp.dt;
        add(p.id, Q[0], Q[1], g, st.capV[p.id] ?? 0);
        break;
      }
      case 'led': case 'diode': case 'zener': case 'buzzer': {
        if (open) { add(p.id, Q[0], Q[1], G_OFF); break; }
        const m = p.kind === 'led' ? ledModel(p) : p.kind === 'buzzer' ? { vf: 1.5, rd: 120 } : { vf: 0.65, rd: 0.3 };
        const s = ctx.dio[p.id] ?? 'off';
        if (s === 'on') add(p.id, Q[0], Q[1], 1 / m.rd, m.vf);
        else if (s === 'bd') add(p.id, Q[0], Q[1], 1 / 2, -(+(p.props.vz ?? 5.1)));
        else add(p.id, Q[0], Q[1], G_OFF);
        break;
      }
      case 'motor': {
        // Armature resistance + back-EMF that grows with speed (speed is integrated in step()).
        add(p.id, Q[0], Q[1], 1 / +p.props.ohms, st.motorS[p.id] ?? 0);
        break;
      }
      case 'servo': {
        // electrically: the servo's motor + electronics as a load on V+ → GND whose current depends on what it's doing
        const sv = st.servo[p.id];
        const I = open || !sv ? 0.004 : sv.i;
        add(p.id, Q[1], Q[0], I / Math.max(1, sv?.v ?? 5));
        add(p.id + ':sig', Q[2], Q[0], 1e-7); // signal input ≈ high impedance
        break;
      }
      case 'hbridge': {
        const [I1, I2, VM, GND, O1, O2] = Q;
        const sp = DRIVER_SPECS[String(p.props.model)] ?? DRIVER_SPECS.TB6612;
        add(p.id + ':in', I1, GND, 1 / 200000); add(p.id + ':in', I2, GND, 1 / 200000); // internal pull-downs
        const [a, b] = ctx.drv?.[p.id] ?? [false, false];
        const outs: [string, boolean][] = [[O1, a], [O2, b]];
        outs.forEach(([o, hi]) => {
          if (!a && !b) { add(p.id + ':o', VM, o, G_OFF); add(p.id + ':o', o, GND, G_OFF); return; } // coast: outputs off
          const high = hi && !(a && b); // H/H = brake: both outputs pulled low
          add(p.id + ':o', VM, o, high ? 1 / sp.ron : G_OFF, high ? sp.drop : 0);
          add(p.id + ':o', o, GND, high ? G_OFF : 1 / sp.ron, high ? 0 : sp.drop);
        });
        add(p.id, VM, GND, 1 / 2000); // quiescent / logic draw
        break;
      }
      case 'npn': case 'pnp': {
        // a PNP is the same model with every voltage and current reversed (emitter is the most positive pin)
        const [E, B, C] = Q, n = p.kind === 'npn';
        if (dmg === 'shorted') { add(p.id, C, E, 1 / 1); break; }
        if (open) { add(p.id, B, E, G_OFF); break; }
        const be = ctx.dio[p.id + ':be'] ?? 'off';
        const rbe = 20, vbe = 0.65, beta = +p.props.beta;
        // 10 MΩ base–emitter leakage: an unconnected base settles at the emitter's voltage (off), as in a real
        // transistor, instead of wherever the solver's tiny node-to-ground conductance would pull it
        add(p.id + ':leak', B, E, 1e-7);
        if (n) add(p.id, B, E, be === 'on' ? 1 / rbe : G_OFF, be === 'on' ? vbe : 0);
        else add(p.id, E, B, be === 'on' ? 1 / rbe : G_OFF, be === 'on' ? vbe : 0);
        const mode = ctx.bjt[p.id] ?? 'act';
        if (be === 'on' && mode === 'act') {
          cs.push(n ? { from: C, to: E, cp: B, cn: E, gm: beta / rbe, off: vbe } : { from: E, to: C, cp: E, cn: B, gm: beta / rbe, off: vbe });
          add(p.id, C, E, 1e-6);
        } else if (be === 'on' && mode === 'sat') { if (n) add(p.id, C, E, 1 / 0.5, 0.1); else add(p.id, E, C, 1 / 0.5, 0.1); }
        else add(p.id, C, E, G_OFF);
        break;
      }
      case 'nmos': {
        const [Gt, D, S] = Q;
        if (dmg === 'shorted') { add(p.id, D, S, 1 / 1); break; }
        // gate is a ~2 nF capacitor to the source: it HOLDS its charge when left floating
        add(p.id + ':gate', Gt, S, 2e-9 / inp.dt, st.capV[p.id + ':g'] ?? 0);
        add(p.id, D, S, Math.max(ctx.mosG[p.id] ?? G_OFF, G_OFF));
        break;
      }
    }
  }
  // Arduino Uno: USB 5 V and 3.3 V rails, and each pin as a small Thevenin source
  if (parts.some(p => p.kind === 'uno')) {
    const dead = st.polyUntil > st.t;
    add('__uno5v', 'uno:5V', 'uno:GND', 1 / 0.3, dead ? 0 : 5);
    add('__uno3v3', 'uno:3V3', 'uno:GND', 1 / 1.5, dead ? 0 : 3.3);
    const used = new Set<string>();
    parts.forEach(p => p.pins.forEach(h => used.add(stripOf(h))));
    if (inp.meter.red) used.add(stripOf(inp.meter.red));
    if (inp.meter.black) used.add(stripOf(inp.meter.black));
    for (let n = 0; n < 20; n++) {
      const strip = 'uno:' + pinName(n);
      if (!used.has(strip) || st.damage[strip] || dead || !inp.mcu) continue;
      const mode = inp.mcu.mode[n] ?? 'in';
      if (mode === 'out') {
        const d = inp.mcu.out[n] ?? 0;
        const hi = d >= 255 || (d > 0 && (PWM_PINS.includes(n) || inp.mcu.servo?.[n] !== undefined) && high.has(n));
        // ATmega328P output stage ≈ 25 Ω to the rail (datasheet: ~4.2 V at 20 mA sourcing)
        add('__pin:' + n, strip, 'uno:GND', 1 / 25, hi ? 5 : 0);
      } else if (mode === 'pullup') add('__pin:' + n, strip, 'uno:GND', 1 / 35000, 5); // internal 20–50 kΩ pull-up
    }
  }
  // the multimeter is part of the circuit too
  const ms = meterSource(inp.meter);
  if (ms.kind !== 'none') add('__meter', stripOf(inp.meter.red!), stripOf(inp.meter.black!), ms.g, ms.E);
  return { br, cs, tag, ms };
}

function findGround(parts: Part[], m: Meter): string | null {
  const b = parts.find(p => p.kind === 'battery');
  if (b) return stripOf(b.pins[1]);
  if (parts.some(p => p.kind === 'uno')) return 'uno:GND';
  // no battery: the meter's own test source (Ω / diode modes) can still drive the circuit
  if (m.black && m.red && m.redJack === 'VO' && (m.mode.startsWith('O') || m.mode === 'diode')) return stripOf(m.black);
  return null;
}

/** Advance the simulation by one time step and return everything the UI needs. */
export function step(st: SimState, inp: StepInput, ctxIn?: Ctx, high: Set<number> = new Set()): { res: SolveResult; ctx: Ctx } {
  const parts = inp.parts;
  const ground = findGround(parts, inp.meter);
  const ctx: Ctx = ctxIn ?? { dio: {}, bjt: {}, mosG: {} };
  const emptyRes = (): SolveResult => ({
    powered: false, ground, nodeV: {}, parts: Object.fromEntries(parts.map(p => [p.id, { v: 0, i: 0, p: 0 }])),
    meter: meterRead(inp.meter, 0, 0, null), converged: true,
  });
  if (!ground) return { res: emptyRes(), ctx };

  const strips = new Set<string>();
  parts.forEach(p => p.pins.forEach(h => strips.add(stripOf(h))));
  if (inp.meter.red) strips.add(stripOf(inp.meter.red));
  if (inp.meter.black) strips.add(stripOf(inp.meter.black));
  let built = build(parts, st, inp, ctx, high);
  built.br.forEach(e => { strips.add(e.a); strips.add(e.b); });
  const nodes = [...strips].filter(s => s !== ground);
  const ix: Record<string, number> = {};
  nodes.forEach((s, i) => (ix[s] = i));
  const n = nodes.length;

  let V: number[] = new Array(n).fill(0);
  let converged = false;
  const vOf = (s: string) => (s === ground ? 0 : V[ix[s]]);

  for (let iter = 0; iter < 60; iter++) {
    built = build(parts, st, inp, ctx, high);
    const A = Array.from({ length: n }, () => new Array(n).fill(0));
    const rhs = new Array(n).fill(0);
    for (let k = 0; k < n; k++) A[k][k] += GMIN;
    for (const e of built.br) {
      const a = e.a === ground ? -1 : ix[e.a], b = e.b === ground ? -1 : ix[e.b];
      if (a === b) continue;
      if (a >= 0) { A[a][a] += e.g; rhs[a] += e.g * e.E; }
      if (b >= 0) { A[b][b] += e.g; rhs[b] -= e.g * e.E; }
      if (a >= 0 && b >= 0) { A[a][b] -= e.g; A[b][a] -= e.g; }
    }
    for (const c of built.cs) {
      // current gm·(Vcp − Vcn − off) leaves node `from` and enters node `to`
      const f = c.from === ground ? -1 : ix[c.from], t = c.to === ground ? -1 : ix[c.to];
      const p = c.cp === ground ? -1 : ix[c.cp], q = c.cn === ground ? -1 : ix[c.cn];
      for (const [row, sgn] of [[f, 1], [t, -1]] as const) {
        if (row < 0) continue;
        if (p >= 0) A[row][p] += sgn * c.gm;
        if (q >= 0) A[row][q] -= sgn * c.gm;
        rhs[row] += sgn * c.gm * c.off;
      }
    }
    const x = solveLinear(A, rhs);
    if (!x) break;
    V = x;

    // re-evaluate non-linear states
    let changed = false;
    for (const p of parts) {
      const Q = p.pins.map(stripOf);
      const dmg = st.damage[p.id];
      if (dmg) continue;
      if (p.kind === 'led' || p.kind === 'diode' || p.kind === 'zener' || p.kind === 'buzzer') {
        const vd = vOf(Q[0]) - vOf(Q[1]);
        const m = p.kind === 'led' ? ledModel(p) : p.kind === 'buzzer' ? { vf: 1.5, rd: 120 } : { vf: 0.65, rd: 0.3 };
        const s = ctx.dio[p.id] ?? 'off';
        let ns: DioState = s;
        if (s === 'on' && vd < m.vf) ns = 'off';
        else if (s === 'off' && vd > m.vf + 1e-6) ns = 'on';
        if (p.kind === 'zener') {
          const vz = +(p.props.vz ?? 5.1);
          if (s === 'bd' && vd > -vz) ns = 'off';
          else if (s !== 'bd' && vd < -vz - 1e-6) ns = 'bd';
        }
        if (ns !== s) { ctx.dio[p.id] = ns; changed = true; }
      } else if (p.kind === 'npn' || p.kind === 'pnp') {
        const [E, B, C] = Q, sg = p.kind === 'npn' ? 1 : -1;
        const vbe = sg * (vOf(B) - vOf(E)), vce = sg * (vOf(C) - vOf(E));
        const k = p.id + ':be';
        const be = ctx.dio[k] ?? 'off';
        if (be === 'on' && vbe < 0.65) { ctx.dio[k] = 'off'; ctx.bjt[p.id] = 'act'; changed = true; } // cut off: forget saturation
        else if (be === 'off' && vbe > 0.65 + 1e-6) { ctx.dio[k] = 'on'; changed = true; }
        const mode = ctx.bjt[p.id] ?? 'act';
        if (ctx.dio[k] === 'on') {
          const ib = (vbe - 0.65) / 20;
          if (mode === 'act' && vce < 0.12) { ctx.bjt[p.id] = 'sat'; changed = true; }
          else if (mode === 'sat') {
            const icSat = (vce - 0.1) / 0.5;
            // leave saturation if the collector current it would need exceeds β·Ib, or runs backwards (a Darlington's first transistor)
            if (icSat > +p.props.beta * ib * 1.0001 || icSat < 0) { ctx.bjt[p.id] = 'act'; changed = true; }
          }
        }
      } else if (p.kind === 'ic') {
        const chip = CHIPS[String(p.props.chip)] ?? CHIPS['74HC08'];
        const ty = chipType(chip);
        const G = Q[(chip.gndPin ?? 7) - 1];
        const vcc = vOf(Q[(chip.vccPin ?? 14) - 1]) - vOf(G);
        const vin = (n: number) => vOf(Q[n - 1]) - vOf(G);
        ctx.ic ??= {}; ctx.icv ??= {};
        const old = ctx.ic[p.id] ?? [];
        let want: boolean[] = old;
        if (ty === 'logic') want = chip.gates.map(g => vcc > 1.5 && chip.fn(g.ins.map(n => vin(n) > vcc / 2)));
        else if (ty === 'timer') {
          const vctl = vin(5), q = !!old[0];
          // trigger has priority over threshold (datasheet function table); RESET below ~0.7 V forces LOW
          want = [vcc > 4 && vin(4) > 0.7 && (vin(2) < vctl / 2 ? true : vin(6) > vctl ? false : q)];
        } else if (ty === 'comparator') want = [vin(3) < vin(2), vin(5) < vin(6)].map(x => vcc > 3 && x); // IN+ below IN− → output sinks
        else if (ty === 'opamp') {
          ctx.oa ??= {};
          ([[3, 2, 1], [5, 6, 7]] as const).forEach(([ip, inn, o], k) => {
            const key = p.id + k, m = ctx.oa![key] ?? 'lin';
            const ideal = OA_A * (vOf(Q[ip - 1]) - vOf(Q[inn - 1])), vo = vin(o), top = vcc - 1.5;
            let nm = m;
            if (m === 'lin') { if (vo > top + 1e-6) nm = 'hi'; else if (vo < 0.005 - 1e-6) nm = 'lo'; }
            else if (m === 'hi' && ideal < top) nm = 'lin';
            else if (m === 'lo' && ideal > 0.005) nm = 'lin';
            if (nm !== m) { ctx.oa![key] = nm; changed = true; }
          });
        }
        if (want.length !== old.length || want.some((w, k) => w !== !!old[k]) || Math.abs(vcc - (ctx.icv[p.id] ?? 0)) > 0.02) { ctx.ic[p.id] = want; ctx.icv[p.id] = vcc; changed = true; }
      } else if (p.kind === 'vreg') {
        const v = vOf(Q[0]) - vOf(Q[1]);
        ctx.vr ??= {};
        if (Math.abs(v - (ctx.vr[p.id] ?? 0)) > 1e-4) { ctx.vr[p.id] = v; changed = true; }
      } else if (p.kind === 'hbridge') {
        const [I1, I2, , GND] = Q;
        const want: [boolean, boolean] = [vOf(I1) - vOf(GND) > 2.0, vOf(I2) - vOf(GND) > 2.0];
        const cur = (ctx.drv ??= {})[p.id] ?? [false, false];
        if (want[0] !== cur[0] || want[1] !== cur[1]) { ctx.drv[p.id] = want; changed = true; }
      } else if (p.kind === 'nmos') {
        const [Gt, D, S] = Q;
        void D;
        const vgs = vOf(Gt) - vOf(S);
        const k = Math.min(Math.max((vgs - +p.props.vth) / 2.5, 0), 1);
        const g = k <= 0 ? G_OFF : (k * k) / +p.props.rdson;
        const old = ctx.mosG[p.id] ?? G_OFF;
        if (Math.abs(Math.log10(g) - Math.log10(old)) > 0.01) { ctx.mosG[p.id] = g; changed = true; }
      }
    }
    if (!changed) { converged = true; break; }
  }

  // ── 74HC393 clocking: count on each falling CLK edge, once per solved step; MR HIGH clears
  for (const p of parts) {
    if (p.kind !== 'ic' || chipType(CHIPS[String(p.props.chip)]) !== 'counter' || st.damage[p.id]) continue;
    const Q = p.pins.map(stripOf);
    const vcc = vOf(Q[13]) - vOf(Q[6]), hi = (n: number) => vOf(Q[n - 1]) - vOf(Q[6]) > vcc / 2;
    ctx.cnt ??= {}; ctx.clk ??= {};
    const c: [number, number] = [...(ctx.cnt[p.id] ?? [0, 0])] as [number, number];
    const lv: [boolean, boolean] = [hi(1), hi(13)], prev = ctx.clk[p.id];
    if (vcc > 1.5) for (const k of [0, 1] as const) {
      if (prev && prev[k] && !lv[k]) c[k] = (c[k] + 1) & 15;
      if (hi(k === 0 ? 2 : 12)) c[k] = 0;
    } else { c[0] = 0; c[1] = 0; }
    ctx.cnt[p.id] = c; ctx.clk[p.id] = lv;
  }

  // ── read back currents
  const nodeV: Record<string, number> = { [ground]: 0 };
  nodes.forEach((s, i) => (nodeV[s] = V[i]));
  const brI = built.br.map(e => e.g * (vOf(e.a) - vOf(e.b) - e.E));
  const readings: Record<string, Reading> = {};
  for (const p of parts) {
    const Q = p.pins.map(stripOf);
    const idx = built.tag[p.id] ?? [];
    const v = vOf(Q[0]) - vOf(Q[Q.length - 1]);
    let i = idx.length ? brI[idx[0]] : 0;
    const r: Reading = { v, i, p: 0 };
    if (p.kind === 'pot') { r.v = vOf(Q[1]); i = brI[idx[0]]; r.i = i; r.p = idx.reduce((s, k) => s + Math.abs(brI[k] * (vOf(built.br[k].a) - vOf(built.br[k].b))), 0); }
    else if (p.kind === 'npn' || p.kind === 'pnp') {
      // for a PNP these are Veb and Vec (positive when it conducts), and Ic flows emitter → collector
      const [E, B, C] = Q, sg = p.kind === 'npn' ? 1 : -1;
      r.vbe = sg * (vOf(B) - vOf(E)); r.vce = sg * (vOf(C) - vOf(E));
      const ib = st.damage[p.id] ? 0 : (ctx.dio[p.id + ':be'] === 'on' ? (r.vbe - 0.65) / 20 : 0);
      let ic: number;
      if (st.damage[p.id] === 'shorted') ic = r.vce;
      else if (ctx.dio[p.id + ':be'] === 'on' && (ctx.bjt[p.id] ?? 'act') === 'act') ic = +p.props.beta * ib + 1e-6 * r.vce;
      else if (ctx.dio[p.id + ':be'] === 'on') ic = (r.vce - 0.1) / 0.5;
      else ic = G_OFF * r.vce;
      r.ib = ib; r.ic = ic; r.i = ic; r.v = r.vce;
      r.mode = st.damage[p.id] ? st.damage[p.id] : ctx.dio[p.id + ':be'] !== 'on' ? 'cut-off' : (ctx.bjt[p.id] ?? 'act') === 'act' ? 'active' : 'saturated';
      r.p = ic * r.vce + ib * r.vbe;
    } else if (p.kind === 'nmos') {
      const [Gt, D, S] = Q;
      r.vgs = vOf(Gt) - vOf(S);
      r.v = vOf(D) - vOf(S);
      r.i = brI[idx[0]] ?? 0;
      r.p = r.i * r.v;
      r.mode = st.damage[p.id] ?? ((ctx.mosG[p.id] ?? 0) > 1 ? 'fully on' : (ctx.mosG[p.id] ?? 0) > 1e-6 ? 'partly on' : 'off');
    } else {
      r.p = p.kind === 'battery' ? -v * i : v * i;
      if (p.kind === 'cap') r.p = 0;
    }
    if (p.kind === 'led') r.bright = st.damage[p.id] ? 0 : Math.max(0, i) / 0.02;
    if (p.kind === 'led' || p.kind === 'diode' || p.kind === 'zener') r.mode = st.damage[p.id] ?? ctx.dio[p.id] ?? 'off';
    if (p.kind === 'motor') r.rpm = ((st.motorS[p.id] ?? 0) / 5.1) * 200;
    if (p.kind === 'servo') {
      r.v = vOf(Q[1]) - vOf(Q[0]);
      const sv = st.servo[p.id];
      r.angle = sv?.angle ?? 90; r.stalled = sv?.stalled; r.p = r.v * r.i;
      r.mode = st.damage[p.id] ? 'burnt out' : !sv?.signal ? 'no signal' : sv.stalled ? 'STALLED' : sv.moving ? 'moving' : 'holding';
    }
    if (p.kind === 'ic') {
      const chip = CHIPS[String(p.props.chip)] ?? CHIPS['74HC08'], ty = chipType(chip);
      const outs = ctx.ic?.[p.id] ?? [];
      r.v = vOf(Q[(chip.vccPin ?? 14) - 1]) - vOf(Q[(chip.gndPin ?? 7) - 1]);
      const need = ty === 'timer' ? 4 : ty === 'opamp' || ty === 'comparator' ? 3 : 1.5;
      r.mode = r.v < need ? 'unpowered'
        : ty === 'logic' ? outs.map(o => (o ? '1' : '0')).join(' ')
        : ty === 'timer' ? (outs[0] ? 'output HIGH' : 'output LOW')
        : ty === 'comparator' ? outs.map((o, k) => `${k ? 'B' : 'A'}: ${o ? 'sinking (LOW)' : 'off'}`).join(' · ')
        : ty === 'opamp' ? [0, 1].map(k => `${k ? 'B' : 'A'}: ${({ lin: 'linear', hi: 'clipped high', lo: 'clipped low' } as const)[ctx.oa?.[p.id + k] ?? 'lin']}`).join(' · ')
        : `A = ${(ctx.cnt?.[p.id] ?? [0, 0])[0]}, B = ${(ctx.cnt?.[p.id] ?? [0, 0])[1]}`;
      r.i = idx.length ? brI[idx[0]] : 0;
    }
    if (p.kind === 'vreg') {
      const vin = vOf(Q[0]) - vOf(Q[1]);
      r.v = vOf(Q[2]) - vOf(Q[1]); r.i = idx.length ? brI[idx[0]] : 0;
      r.p = Math.max(0, (vin - r.v) * r.i);
      r.mode = st.damage[p.id] ?? (vin < 1 ? 'no input' : vin < +p.props.vout + +p.props.dropout ? 'dropout: input too low' : r.p > 2 ? 'too hot without a heatsink' : 'regulating');
    }
    if (p.kind === 'sonar') r.v = vOf(Q[0]) - vOf(Q[3]);
    if (p.kind === 'hbridge') {
      const [a, b] = ctx.drv?.[p.id] ?? [false, false];
      r.v = vOf(Q[2]) - vOf(Q[3]);
      r.mode = !a && !b ? 'coast' : a && b ? 'brake' : a ? 'forward' : 'reverse';
      const ok = built.tag[p.id + ':o'] ?? [];
      r.i = ok.filter(k => built.br[k].a === Q[2]).reduce((t, k) => t + brI[k], 0) + (idx.length ? brI[idx[0]] : 0);
      r.p = ok.reduce((t, k) => t + Math.abs(brI[k] * (vOf(built.br[k].a) - vOf(built.br[k].b))), 0);
    }
    readings[p.id] = r;
  }

  // ── meter
  let meterI = 0;
  const mIdx = built.tag['__meter'];
  if (mIdx) meterI = brI[mIdx[0]];
  const mV = inp.meter.red && inp.meter.black ? vOf(stripOf(inp.meter.red)) - vOf(stripOf(inp.meter.black)) : 0;
  const meter = meterRead(inp.meter, mV, meterI, built.ms);

  let mcu: McuReadings | undefined;
  if (parts.some(p => p.kind === 'uno')) {
    const g = nodeV['uno:GND'] ?? 0;
    const pinV: Record<number, number | null> = {}, pinI: Record<number, number> = {};
    let supplyI = 0;
    const k5 = built.tag['__uno5v'], k3 = built.tag['__uno3v3'];
    if (k5) supplyI -= brI[k5[0]];
    if (k3) supplyI -= brI[k3[0]];
    for (let n = 0; n < 20; n++) {
      const s = 'uno:' + pinName(n);
      pinV[n] = nodeV[s] !== undefined && s !== ground ? nodeV[s] - g : nodeV[s] !== undefined ? 0 : null;
      const k = built.tag['__pin:' + n];
      pinI[n] = k ? -brI[k[0]] : 0;
      if (pinI[n] > 0) supplyI += pinI[n];
    }
    mcu = { pinV, pinI, pinIpk: { ...pinI }, supplyI, v5: (nodeV['uno:5V'] ?? 0) - g, powered: st.polyUntil <= st.t };
  }
  return {
    res: { powered: true, ground, nodeV, parts: readings, meter, converged, mcu },
    ctx,
  };
}

export function meterRead(m: Meter, v: number, i: number, ms: ReturnType<typeof meterSource> | null): SolveResult['meter'] {
  const blank = { text: '', unit: '', beep: false, i: 0 };
  if (m.mode === 'off') return blank;
  if (!m.red || !m.black) {
    if (m.mode.startsWith('O') || m.mode === 'diode') return { text: '1', unit: unitOf(m.mode), beep: false, i: 0, note: 'Open circuit (probes not touching anything): the DT9205A shows a lone "1".' };
    return { text: fmtRange(m.mode, 0), unit: unitOf(m.mode), beep: false, i: 0 };
  }
  if (m.redJack === 'mA') {
    if (!m.fuseOk) return { text: fmtRange(m.mode, 0), unit: unitOf(m.mode), beep: false, i: 0, note: 'Internal 200 mA fuse is blown: the mA jack reads nothing until it is replaced.' };
    if (m.mode.startsWith('A')) {
      return { text: fmtRange(m.mode, i), unit: unitOf(m.mode), beep: false, i, note: undefined };
    }
    if (m.mode.startsWith('V')) return { text: fmtRange(m.mode, v), unit: unitOf(m.mode), beep: false, i, note: 'Red lead is in the mA jack, so the meter is a 1 Ω shunt between the probes, not a voltmeter.' };
    return { text: '1', unit: unitOf(m.mode), beep: false, i, note: 'Red lead is in the mA jack.' };
  }
  if (m.mode.startsWith('A')) return { text: fmtRange(m.mode, 0), unit: unitOf(m.mode), beep: false, i: 0, note: 'Current ranges use the mA jack. With red in VΩ, nothing flows through the meter.' };
  if (m.mode.startsWith('V')) return { text: fmtRange(m.mode, v), unit: unitOf(m.mode), beep: false, i };
  if (!ms) return blank;
  // Ω and diode: the meter pushes its own small test current and infers R from the voltage it sees.
  const Vt = ms.E;
  if (m.mode === 'diode') {
    if (v >= Vt * 0.98 || v < 0) return { text: '1', unit: 'V', beep: false, i, note: v < 0 ? 'Something in the circuit is driving the probes: test diodes with power OFF.' : undefined };
    return { text: v.toFixed(3), unit: 'V', beep: v < 0.05, i };
  }
  const I = (Vt - v) / ms.rint;
  if (I <= 1e-12) return { text: '1', unit: unitOf(m.mode), beep: false, i };
  const R = v / I;
  if (R < 0) return { text: fmtRange(m.mode, R), unit: unitOf(m.mode), beep: false, i, note: 'Negative resistance means the circuit is powered. Turn power off before measuring Ω.' };
  return { text: fmtRange(m.mode, R), unit: unitOf(m.mode), beep: false, i };
}

function unitOf(mode: MeterMode) {
  return ({ V2: 'V', V20: 'V', V200: 'V', A20m: 'mA', A200m: 'mA', O200: 'Ω', O2k: 'kΩ', O20k: 'kΩ', O200k: 'kΩ', O2M: 'MΩ', diode: 'V', off: '' } as const)[mode];
}

/** Format like a 3½-digit display: max 1999 counts, a lone "1" when over range. */
function fmtRange(mode: MeterMode, x: number): string {
  const spec: Record<string, [number, number]> = {
    // [scale to display units, decimals]
    V2: [1, 3], V20: [1, 2], V200: [1, 1], A20m: [1e3, 2], A200m: [1e3, 1],
    O200: [1, 1], O2k: [1e-3, 3], O20k: [1e-3, 2], O200k: [1e-3, 1], O2M: [1e-6, 3],
  };
  const s = spec[mode];
  if (!s) return '';
  const val = x * s[0];
  const counts = Math.abs(val) * 10 ** s[1];
  if (counts > 1999) return val < 0 ? '-1' : '1';
  return val.toFixed(s[1]).replace(/^-0(\.0+)?$/, '0$1');
}

// ───────────────────────────── time stepping & damage ─────────────────────────────
function stress(st: SimState, key: string, over: boolean, dt: number, limit: number) {
  st.stress[key] = over ? (st.stress[key] ?? 0) + dt : Math.max(0, (st.stress[key] ?? 0) - dt * 0.5);
  return st.stress[key] >= limit;
}

/** Run one step, then integrate state (caps, motors) and apply damage rules. */
export function advance(st: SimState, inp: StepInput, ctx?: Ctx) {
  const prevMotorI = { ...st.motorI };
  const out = stepPwm(st, inp, ctx);
  const { res } = out;
  st.t += inp.dt;
  const dt = inp.dt;
  const ev = (kind: SimEvent['kind'], text: string, partId?: string) => {
    st.log.push({ t: st.t, kind, text, partId });
    if (st.log.length > 60) st.log.shift();
  };
  if (!res.powered) return out;

  for (const p of inp.parts) {
    const r = res.parts[p.id];
    if (!r) continue;
    if (p.kind === 'cap') st.capV[p.id] = r.v;
    if (p.kind === 'nmos') st.capV[p.id + ':g'] = r.vgs ?? 0;
    if (st.damage[p.id]) continue;
    switch (p.kind) {
      case 'led':
        if (stress(st, p.id, r.i > 0.04, dt, 0.25)) {
          st.damage[p.id] = 'burnt';
          ev('damage', `LED burnt out: ${(r.i * 1000).toFixed(0)} mA is more than its 20 mA rating (absolute max ≈ 30 mA). It needs a series resistor.`, p.id);
        }
        break;
      case 'resistor': {
        const W = +p.props.watts;
        r.hot = r.p > W;
        if (stress(st, p.id, r.p > 2.5 * W, dt, 0.6)) {
          st.damage[p.id] = 'burnt';
          ev('damage', `Resistor burnt: dissipating ${r.p.toFixed(2)} W in a ${W} W part. P = I²R. Use a bigger value or a higher-wattage resistor.`, p.id);
        }
        break;
      }
      case 'fuse':
        if (stress(st, p.id, Math.abs(r.i) > +p.props.amps, dt, 0.04)) {
          st.damage[p.id] = 'blown';
          ev('damage', `Fuse blew at ${Math.abs(r.i).toFixed(2)} A (rated ${p.props.amps} A). That's it doing its job: find the fault, then replace it.`, p.id);
        }
        break;
      case 'cap': {
        const vmax = +p.props.vmax;
        if (stress(st, p.id, r.v < -1.0 || r.v > vmax * 1.1, dt, 0.3)) {
          st.damage[p.id] = 'blown';
          ev('damage', r.v < 0
            ? 'Electrolytic capacitor reversed: the oxide layer breaks down, it heats and vents. Stripe (−) goes to the lower voltage.'
            : `Capacitor over-voltage: ${r.v.toFixed(1)} V across a ${vmax} V part. Pick a rating ≥ 1.5× the supply.`, p.id);
        }
        break;
      }
      case 'npn': case 'pnp':
        if (stress(st, p.id, (r.ic ?? 0) > 0.8 || (r.ib ?? 0) > 0.2 || r.p > 1.2, dt, 0.2)) {
          st.damage[p.id] = 'shorted';
          ev('damage', (r.ib ?? 0) > 0.2
            ? (p.kind === 'npn' ? 'Transistor destroyed: base connected to the supply with no resistor. The B–E junction is a diode; it needs current limiting like an LED.' : 'Transistor destroyed: base pulled straight to ground with no resistor. The E–B junction is a diode; it needs current limiting like an LED.')
            : `Transistor overheated (${(r.ic ?? 0).toFixed(2)} A, ${r.p.toFixed(1)} W). ${p.kind === 'npn' ? '2N2222' : '2N2907'} is good for ~600 mA. Dead transistors usually fail SHORT, so the load stays on.`, p.id);
        }
        break;
      case 'diode':
        if (stress(st, p.id, r.i > 1.5, dt, 0.5)) { st.damage[p.id] = 'burnt'; ev('damage', 'Diode overloaded (> 1 A continuous for a 1N4007).', p.id); }
        break;
      case 'battery':
        if (-r.i > 2.5 && stress(st, p.id + ':short', true, dt, 0.15) && (st.stress[p.id + ':warned'] ?? 0) === 0) {
          st.stress[p.id + ':warned'] = 1;
          ev('warn', `Short circuit: ${(-r.i).toFixed(1)} A flowing out of the battery. Only its internal resistance is limiting it, so the battery is heating up. Real LiPos can catch fire like this.`, p.id);
        }
        if (-r.i < 1) st.stress[p.id + ':warned'] = 0;
        break;
      case 'servo': {
        const spec = SERVO_SPECS[String(p.props.model)] ?? SERVO_SPECS.SG90;
        const sv = (st.servo[p.id] ??= { angle: 90, target: null, i: 0.004, v: 0, stalled: false, moving: false, lastMove: -1, min: 90, max: 90, signal: false });
        const Vs = r.v;
        sv.v = Vs;
        const powered = Vs > 3.5;
        const S = p.pins.map(stripOf);
        // where does the signal come from, and do the grounds agree?
        const src = inp.mcu?.servo ? Object.keys(inp.mcu.servo).map(Number).find(n => inp.mcu!.mode[n] === 'out' && joined(inp.parts, S[2], 'uno:' + pinName(n), ['wire', 'resistor'])) : undefined;
        const commonGnd = joined(inp.parts, S[0], 'uno:GND', ['wire', 'fuse']);
        sv.signal = src !== undefined && commonGnd && powered && (res.mcu?.powered ?? false);
        if (sv.signal) {
          const us = inp.mcu!.servo![src!];
          sv.target = Math.max(0, Math.min(180, ((us - 544) / (2400 - 544)) * 180));
        }
        const scale = Math.max(0, Math.min(1.3, Vs / 4.8));
        const torque = spec.torque * scale;
        const load = +(p.props.load ?? 0);
        const err = sv.target === null ? 0 : sv.target - sv.angle;
        sv.stalled = sv.signal && Math.abs(err) > 1 && load > torque;
        sv.moving = sv.signal && !sv.stalled && Math.abs(err) > 0.5;
        if (sv.moving) {
          const speed = spec.speed * Math.max(0, Math.min(1.25, (Vs - 3.5) / 1.3)) * Math.max(0.15, 1 - load / Math.max(torque, 0.01));
          sv.angle += Math.sign(err) * Math.min(Math.abs(err), speed * dt);
          sv.lastMove = st.t;
          sv.min = Math.min(sv.min, sv.angle); sv.max = Math.max(sv.max, sv.angle);
        }
        const stallI = spec.stallA * scale;
        sv.i = !powered ? 0.004
          : sv.stalled ? stallI
          : sv.moving ? 0.35 * stallI + stallI * Math.min(1, load / Math.max(torque, 0.01)) * 0.5
          : sv.signal ? 0.008 + stallI * 0.6 * Math.min(1, load / Math.max(torque, 0.01))
          : 0.006;
        if (stress(st, p.id + ':stall', sv.stalled, dt, 4)) {
          st.damage[p.id] = 'burnt';
          ev('damage', `Servo burnt out after stalling for 4 s at ${stallI.toFixed(2)} A: ${load} kg·cm on the horn is more than this ${p.props.model} can lift (~${torque.toFixed(1)} kg·cm at ${Vs.toFixed(1)} V). ${p.props.model === 'SG90' ? 'Plastic gears often strip first.' : 'The motor windings overheat.'} Use a stronger servo, a shorter lever, or less weight.`, p.id);
        }
        if (powered && Vs < 4.2 && sv.moving && (st.stress[p.id + ':sag'] ?? 0) === 0) {
          st.stress[p.id + ':sag'] = 1;
          ev('warn', `Servo supply sagging to ${Vs.toFixed(2)} V while moving: it's slower and weaker. The supply or wiring can't deliver the current.`, p.id);
        }
        break;
      }
      case 'motor': {
        // back-EMF state: s' = 40·I − 1.18·s  (TT gear-motor-ish: ~200 rpm, ~150 mA free-running at 6 V)
        const s = st.motorS[p.id] ?? 0;
        st.motorS[p.id] = s + dt * (40 * r.i - 1.18 * s);
        // inductive kick: current collapsed with no freewheel path
        const prev = prevMotorI[p.id] ?? 0;
        st.motorI[p.id] = r.i;
        if (Math.abs(prev) > 0.05 && Math.abs(r.i) < Math.abs(prev) * 0.2) {
          const hasFlyback = inp.parts.some(d => d.kind === 'diode' && !st.damage[d.id]
            && ((stripOf(d.pins[1]) === stripOf(p.pins[0]) && stripOf(d.pins[0]) === stripOf(p.pins[1]))
              || (stripOf(d.pins[1]) === stripOf(p.pins[1]) && stripOf(d.pins[0]) === stripOf(p.pins[0]))));
          if (!hasFlyback) {
            st.motorS[p.id] = 0;
            const sw = inp.parts.find(q => (q.kind === 'npn' || q.kind === 'pnp' || q.kind === 'nmos') && !st.damage[q.id]
              && q.pins.some(h => stripOf(h) === stripOf(p.pins[0]) || stripOf(h) === stripOf(p.pins[1])));
            if (sw) {
              st.kicks[sw.id] = (st.kicks[sw.id] ?? 0) + 1;
              ev('warn', `Inductive kick #${st.kicks[sw.id]}: switching off ${(Math.abs(prev) * 1000).toFixed(0)} mA through the motor coil with no flyback diode. The coil forces a spike of tens of volts across the ${sw.kind === 'nmos' ? 'MOSFET' : 'transistor'}.`, sw.id);
              if (st.kicks[sw.id] >= 3) {
                st.damage[sw.id] = 'shorted';
                ev('damage', 'The switch failed short after repeated spikes. Add a 1N4007 across the motor, band toward +.', sw.id);
              }
            } else ev('info', 'Motor switched off without a flyback diode: the coil produced a voltage spike (a spark at the switch contacts).', p.id);
          }
        }
        break;
      }
    }
  }
  // Arduino pins and USB supply
  const mc = res.mcu;
  if (mc) {
    for (let n = 0; n < 20; n++) {
      const key = 'uno:' + pinName(n);
      if (st.damage[key]) continue;
      const ipk = Math.abs(mc.pinIpk[n] ?? 0);
      if (stress(st, key, ipk > 0.04, dt, 0.15)) {
        st.damage[key] = 'burnt';
        ev('damage', `Arduino pin ${pinName(n)} destroyed: it was ${(mc.pinIpk[n] > 0 ? 'sourcing' : 'sinking')} ${(ipk * 1000).toFixed(0)} mA (absolute max 40 mA, recommended 20 mA). Real pins die exactly like this: an LED without a resistor, or a pin wired straight to GND or 5 V.`);
      }
    }
    if (st.polyUntil <= st.t && stress(st, '__poly', mc.supplyI > 0.5, dt, 0.2)) {
      st.polyUntil = st.t + 4;
      st.stress['__poly'] = 0; // the fuse cools while tripped
      st.mcuResets++;
      ev('damage', `USB polyfuse tripped: the board drew ${mc.supplyI.toFixed(2)} A (limit ~500 mA). The Uno lost power and reset. It recovers after the fuse cools (~4 s). Motors and servos need their own supply.`);
    }
  }
  // meter fuse
  if (inp.meter.redJack === 'mA' && inp.meter.fuseOk && Math.abs(res.meter.i) > 0.2) {
    st.meterFuseStress += dt;
    if (st.meterFuseStress > 0.03) {
      inp.meter.fuseOk = false;
      ev('damage', `Multimeter fuse blown: ${(Math.abs(res.meter.i)).toFixed(2)} A went through the mA jack. An ammeter is a near-short. Never put it ACROSS a source: it goes IN SERIES, in the loop.`);
    }
  } else st.meterFuseStress = 0;
  return out;
}

/** Are two strips connected through only the given (low-resistance) part kinds? */
export function joined(parts: Part[], a: string, b: string, kinds: string[]): boolean {
  if (a === b) return true;
  const seen = new Set([a]), q = [a];
  while (q.length) {
    const s = q.shift()!;
    for (const p of parts) {
      if (!kinds.includes(p.kind)) continue;
      const S = p.pins.map(stripOf);
      if (!S.includes(s)) continue;
      for (const x of S) { if (x === b) return true; if (!seen.has(x)) { seen.add(x); q.push(x); } }
    }
  }
  return false;
}

/**
 * PWM: a pin toggles at ~490 Hz, far faster than our 1 ms step. Instead of simulating each edge,
 * solve the circuit once per distinct "which pins are high" phase and average by duty cycle.
 * (Exactly right for resistive loads; a good approximation for LEDs/motors which respond to the average.)
 */
function stepPwm(st: SimState, inp: StepInput, ctx?: Ctx): { res: SolveResult; ctx: Ctx } {
  const pwm: [number, number][] = [];
  if (inp.mcu) for (const [k, m] of Object.entries(inp.mcu.mode)) {
    const n = +k, d = inp.mcu.out[n] ?? 0;
    if (m === 'out' && d > 0 && d < 255 && (PWM_PINS.includes(n) || inp.mcu.servo?.[n] !== undefined)) pwm.push([n, d]);
  }
  if (!pwm.length) return step(st, inp, ctx, new Set());
  const th = [...new Set(pwm.map(p => p[1]))].sort((a, b) => a - b);
  const phases: { w: number; high: Set<number> }[] = [];
  let prev = 0;
  for (const t of th) { phases.push({ w: (t - prev) / 255, high: new Set(pwm.filter(p => p[1] >= t).map(p => p[0])) }); prev = t; }
  phases.push({ w: (255 - prev) / 255, high: new Set() });
  const base: Ctx = ctx ?? { dio: {}, bjt: {}, mosG: {} };
  base.sub ??= [];
  const outs = phases.map((ph, i) => {
    const c = i === 0 ? base : (base.sub![i] ??= { dio: {}, bjt: {}, mosG: {} });
    return { ...step(st, inp, c, ph.high), w: ph.w };
  });
  const r0 = outs[0].res;
  if (!r0.powered) return { res: r0, ctx: base };
  const res: SolveResult = { ...r0, nodeV: {}, parts: {} };
  for (const k of Object.keys(r0.nodeV)) res.nodeV[k] = outs.reduce((s, o) => s + o.w * (o.res.nodeV[k] ?? 0), 0);
  const dom = outs.reduce((a, b) => (b.w > a.w ? b : a));
  for (const id of Object.keys(r0.parts)) {
    const avg: Reading = { ...dom.res.parts[id] };
    for (const f of ['v', 'i', 'p', 'bright', 'ib', 'ic', 'vbe', 'vce', 'vgs'] as const) {
      if (r0.parts[id][f] === undefined) continue;
      avg[f] = outs.reduce((s, o) => s + o.w * ((o.res.parts[id][f] as number) ?? 0), 0);
    }
    res.parts[id] = avg;
  }
  if (r0.mcu) {
    const m: McuReadings = { ...r0.mcu, pinV: {}, pinI: {}, pinIpk: {} };
    for (let n = 0; n < 20; n++) {
      m.pinV[n] = r0.mcu.pinV[n] === null ? null : outs.reduce((s, o) => s + o.w * (o.res.mcu!.pinV[n] ?? 0), 0);
      m.pinI[n] = outs.reduce((s, o) => s + o.w * o.res.mcu!.pinI[n], 0);
      m.pinIpk[n] = outs.reduce((a, o) => (Math.abs(o.res.mcu!.pinI[n]) > Math.abs(a) ? o.res.mcu!.pinI[n] : a), 0);
    }
    m.supplyI = outs.reduce((s, o) => s + o.w * o.res.mcu!.supplyI, 0);
    res.mcu = m;
  }
  const mi = outs.reduce((s, o) => s + o.w * o.res.meter.i, 0);
  const m = inp.meter;
  const mv = m.red && m.black ? (res.nodeV[stripOf(m.red)] ?? 0) - (res.nodeV[stripOf(m.black)] ?? 0) : 0;
  res.meter = meterRead(m, mv, mi, meterSource(m));
  return { res, ctx: base };
}

export { stripName };
export type { Ctx };
