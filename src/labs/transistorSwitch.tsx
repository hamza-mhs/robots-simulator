// Stage 3: a small base current switches a big collector current, and a motor needs a flyback diode.
import { MNA_FIDELITY } from '../content/fidelity';
import { P, e12, fmtOhm, fmtV, fmtmA, near, opts, pick, rng } from './circuit';
import { advance, newMeter, newSimState, type Ctx, type SimState, type SolveResult } from '../engine/solver';
import type { Part } from '../engine/parts';
import { Battery, Diode, Dot, Gnd, Motor, Npn, Resistor, Scene, Switch, Wire } from './Sch';
import type { LabDef } from './types';

const VM = 6;
/** 6 V motor supply on the top rails; logic supply on the bottom rails; shared ground; NPN low-side switch. */
export function rig(o: { vl?: number; rb: number; on: boolean; flyback: boolean }): Part[] {
  const parts = [
    P('battery', ['tp:1', 'tn:1'], { volts: VM, rint: 0.05 }, 'bm'),
    P('battery', ['bp:1', 'bn:1'], { volts: o.vl ?? 5, rint: 0.01 }, 'bl'),
    P('wire', ['bn:3', 'tn:3'], {}, 'gnd'),
    P('switch', ['bp:6', 'f:10'], { closed: o.on ? 1 : 0 }, 'pin'),
    P('resistor', ['g:10', 'g:14'], { ohms: o.rb }, 'rb'),
    P('npn', ['tn:20', 'h:14', 'a:24'], { beta: 100 }, 'q'),
    P('motor', ['tp:24', 'b:24'], {}, 'm'),
  ];
  if (o.flyback) parts.push(P('diode', ['c:24', 'tp:26'], {}, 'd'));
  return parts;
}
type Snap = { res: SolveResult; st: SimState };
function simulate(phases: { parts: Part[]; seconds: number }[]): Snap {
  const st = newSimState(); const meter = { ...newMeter(), mode: 'off' as const };
  let ctx: Ctx | undefined, res: SolveResult | null = null;
  for (const ph of phases) for (let i = 0; i < ph.seconds / 0.001; i++) { const o = advance(st, { parts: ph.parts, meter, pressed: new Set(), dt: 0.001 }, ctx); ctx = o.ctx; res = o.res; }
  return { res: res!, st };
}
type Steady = { ib: number; ic: number; vce: number; speed: number };
const memo = new Map<string, Steady>();
/** Steady state after 1.5 s switched on (motor up to speed). */
export function steady(rb: number, vl = 5): Steady {
  const k = rb + ':' + vl;
  if (memo.has(k)) return memo.get(k)!;
  const { res, st } = simulate([{ parts: rig({ vl, rb, on: true, flyback: true }), seconds: 1.5 }]);
  const q = res.parts.q;
  const out = { ib: Math.abs(q.ib ?? 0), ic: Math.abs(q.ic ?? 0), vce: Math.abs(q.vce ?? 0), speed: st.motorS.m ?? 0 };
  memo.set(k, out);
  return out;
}
/** Switch the motor on and off `n` times. */
export function cycles(flyback: boolean, n = 4) {
  const on = rig({ rb: 1000, on: true, flyback }), off = rig({ rb: 1000, on: false, flyback });
  const { st, res } = simulate(Array.from({ length: n }, () => [{ parts: on, seconds: 0.4 }, { parts: off, seconds: 0.4 }]).flat());
  return { shorted: st.damage.q === 'shorted', kicks: st.kicks.q ?? 0, motorIOff: Math.abs(res.parts.m?.i ?? 0) };
}

function RigScene({ rb, on, flyback, vl = 5, s }: { rb: number; on: boolean; flyback: boolean; vl?: number; s?: ReturnType<typeof steady> | null }) {
  const spin = on && s ? Math.min(1, s.speed / 5) : 0;
  // logic side on the left, motor side above the transistor; Npn base at (200, 120): collector (228, 90), emitter (228, 150)
  return (
    <Scene label={`${vl} V logic pin through ${fmtOhm(rb)} into an NPN transistor switching a ${VM} V motor${flyback ? ' with a flyback diode' : ''}.`} h={226}>
      <Wire d="M40 142 V120 H60 M108 120 H130 M190 120 H200 M40 178 V206 H228 V150" />
      <Battery at={[40, 160]} v={vl} /><Gnd at={[40, 206]} />
      <Switch a={[60, 120]} b={[108, 120]} closed={on} label={on ? 'pin HIGH' : 'pin LOW'} />
      <Resistor a={[130, 120]} b={[190, 120]} label={<>R<tspan baselineShift="sub" fontSize="9">B</tspan> {fmtOhm(rb)}</>} />
      <Npn at={[200, 120]} />
      <text className="k-v" x={228} y={14} textAnchor="middle">+{VM} V</text>
      <Wire d="M228 20 V37 M228 67 V90" />
      <Motor at={[228, 52]} spin={spin} />
      {flyback ? <><Wire d="M228 28 H276 V37 M228 78 H276 V67" /><Diode a={[276, 67]} b={[276, 37]} label="flyback" /><Dot at={[228, 28]} /><Dot at={[228, 78]} /></>
        : <text className="k-lbl" x={252} y={56}>no flyback diode</text>}
      {s && on && <text className="k-lbl" x={240} y={108}>{fmtmA(s.ic)}</text>}
      {s && on && <text className="k-lbl" x={160} y={142} textAnchor="middle">{fmtmA(s.ib)}</text>}
    </Scene>
  );
}

export const transistorSwitch: LabDef = {
  id: 'transistor-switch', version: 1, title: 'Switch a motor with a transistor', minutes: 14, stage: 3, stageLink: 's2',
  objective: 'Size a base resistor so an NPN transistor switches fully on, and explain why a motor needs a flyback diode.',
  prerequisites: ['LED and resistor', 'Diodes'],
  concepts: ['bjt-switch', 'saturation', 'flyback-diode'],
  misconceptions: ['pin-can-drive-motor', 'any-base-resistor-works', 'flyback-optional'],
  equipmentFree: 'All in the simulator. With a kit: 2N2222, 1 kΩ, a small 6 V motor, a 1N4007 and an Arduino pin.',
  accessibility: 'Currents and the motor\'s state are printed; the spinning ring is decoration.',
  fidelity: { ...MNA_FIDELITY, limits: [...MNA_FIDELITY.limits, 'Transistor: region-switched (off / active β = 100 / saturated), not Ebers–Moll', 'Flyback damage is a rule (repeated switch-offs without a diode), not a computed spike voltage', 'Motor: first-order back-EMF model of a small gear motor'] },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'slow',
      q: 'The pin drives the base through 1 kΩ and the motor runs. Swap in 47 kΩ. The motor…',
      options: [{ k: 'same', label: 'Runs the same', note: 'the pin is still HIGH' }, { k: 'slow', label: 'Barely turns, if at all' }, { k: 'burn', label: 'Burns the transistor' }],
      scene: () => <RigScene rb={1000} on flyback s={steady(1000)} /> },
    { kind: 'experiment', title: 'Measure', task: 'Change the base resistor. Watch the base current, the collector current and V_CE (near 0 V means fully on).',
      start: { rb: 1000 },
      controls: [{ key: 'rb', label: 'Base resistor', options: opts([220, 470, 1000, 4700, 10000, 47000], fmtOhm) }],
      scene: v => <RigScene rb={+v.rb} on flyback s={steady(+v.rb)} />,
      measure: v => { const s = steady(+v.rb); return { readouts: [['Base (pin) current', fmtmA(s.ib), true], ['Motor current', fmtmA(s.ic), true], ['V_CE', fmtV(s.vce)]], good: s.vce < 0.3 ? 'Saturated: the transistor is fully on.' : undefined, warn: s.ib > 0.02 ? `${fmtmA(s.ib)} from the pin: over the Uno's 20 mA recommended limit.` : undefined }; },
      mustSee: [{ label: '1 kΩ', when: v => v.rb === 1000 }, { label: '47 kΩ', when: v => v.rb === 47000 }, { label: '220 Ω', when: v => v.rb === 220 }],
      result: () => `1 kΩ: ${fmtmA(steady(1000).ib)} into the base switches the motor fully on (V_CE ${fmtV(steady(1000).vce)}). 47 kΩ: only ${fmtmA(steady(47000).ib)}, so at most about 100× that, ${fmtmA(steady(47000).ic)}, can flow. 220 Ω works too, but takes ${fmtmA(steady(220).ib)} from the pin.` },
    { kind: 'explain', title: 'Why', plain: 'A transistor is a current amplifier: the collector can carry up to about β (here 100) times the base current. The pin can only supply about 20 mA, but the motor needs hundreds, so the pin controls the base and the transistor carries the load. For a switch you want it fully on (saturated, V_CE near 0 V), so you give the base more than enough: about a tenth of the load current. The base resistor sets that current, just like an LED\'s resistor.',
      misconception: { ifPredicted: 'same', text: 'HIGH isn\'t enough on its own: with 47 kΩ the base gets under 0.1 mA, and the transistor can only pass about 100× that.' },
      maths: ['I_B = (V_pin − 0.65 V) / R_B. With 5 V and 1 kΩ: ≈ 4.35 mA.', 'Fully on needs I_B ≥ I_C / β. Designers use a "forced β" of about 10 for a solid switch: I_B ≈ I_C / 10.', 'Turning a motor off, its coil tries to keep the current flowing and makes a voltage spike. A diode across the motor (band to +) gives that current a safe loop.'] },
    { kind: 'challenge', title: 'Size the base resistor',
      make: s => { const r = rng(s); return { vl: pick(r, [5, 3.3]) }; },
      prompt: p => <>Your microcontroller pin gives <b>{p.vl} V</b>. Pick R<sub>B</sub> so the transistor is <b>fully on (V<sub>CE</sub> under 0.3 V)</b> while the pin supplies <b>at most 10 mA</b>.</>,
      controls: () => [{ key: 'rb', label: 'Base resistor', options: opts(e12(100, 47000), fmtOhm) }],
      start: () => ({ rb: 47000 }),
      scene: (p, v, checked) => <RigScene rb={+v.rb} on flyback vl={+p.vl} s={checked ? steady(+v.rb, +p.vl) : null} />,
      grade: (p, v) => { const s = steady(+v.rb, +p.vl); const ro: [string, string, boolean?][] = [['Pin current', fmtmA(s.ib), true], ['V_CE', fmtV(s.vce), true], ['Motor current', fmtmA(s.ic)]];
        return s.ib > 0.010 ? { ok: false, title: 'Too much pin current', msg: `${fmtmA(s.ib)} from the pin. Pick a bigger resistor.`, readouts: ro }
          : s.vce >= 0.3 ? { ok: false, title: 'Not fully on', msg: `V_CE is ${fmtV(s.vce)}: the transistor is only partly on and gets hot. Pick a smaller resistor.`, readouts: ro }
          : { ok: true, title: 'Fully on, pin safe', msg: `${fmtmA(s.ib)} from the pin switches ${fmtmA(s.ic)}.`, readouts: ro }; },
      hints: p => ['The base resistor sets the base current, like an LED\'s resistor.', 'For a solid switch, give the base about a tenth of the load current, but keep the pin under 10 mA.', `The motor draws roughly ${fmtmA(steady(1000).ic)} when running. I_B ≈ that ÷ 10, and R_B = (${p.vl} − 0.65) ÷ I_B.`],
      worked: p => { const ok = e12(100, 47000).filter(R => { const s = steady(R, +p.vl); return s.ib <= 0.010 && s.vce < 0.3; }); return `At ${p.vl} V any of ${ok.map(fmtOhm).join(', ')} works.`; } },
    { kind: 'choice', title: 'Spot the danger', button: 'Switch it on and off',
      q: 'The flyback diode is missing. You switch the motor on and off four times. Then…', correct: 'short',
      options: [{ k: 'nothing', label: 'Nothing: it just works' }, { k: 'short', label: 'The transistor fails, often stuck on' }, { k: 'reverse', label: 'The motor runs backwards' }],
      scene: revealed => <RigScene rb={1000} on={false} flyback={false} s={revealed ? steady(1000) : null} />,
      reveal: () => { const c = cycles(false), ok = cycles(true); return { readouts: [['Spikes', String(c.kicks), true], ['Transistor', c.shorted ? 'failed short' : 'ok'], ['Motor current with the pin LOW', fmtmA(c.motorIOff)], ['Same test with the diode', ok.shorted ? 'failed' : 'no damage']] }; },
      after: 'Every switch-off the coil kicks back with a spike of tens of volts across the transistor. After a few, it fails, usually short, so the motor keeps running with the pin LOW. A 1N4007 across the motor, band to +, prevents it.' },
    { kind: 'numeric', title: 'New situation', unit: 'Ω', placeholder: 'e.g. 470', q: 'A 3.3 V pin must switch a 100 mA load. You want a forced β of 10 (I_B = I_C / 10). What is the largest base resistor you can use?',
      grade: n => (n >= 240 && n <= 290) ? { ok: true, title: 'Correct', msg: 'I_B = 100 mA / 10 = 10 mA; R_B = (3.3 − 0.65) / 0.010 ≈ 265 Ω. That\'s already at the pin\'s comfortable limit, which is why bigger loads use a MOSFET.' }
        : near(n, 330, 0.05) ? { ok: false, title: 'Forgot V_BE', msg: 'The base–emitter junction keeps about 0.65 V: use (3.3 − 0.65) / 0.010.' }
        : near(n, 2650, 0.05) ? { ok: false, title: 'That\'s β = 100', msg: 'With the full β = 100 the transistor only just turns on. Use the forced β of 10 for a solid switch.' }
        : n < 1 && n > 0 ? { ok: false, title: 'Check the units', msg: 'The box takes ohms.' }
        : { ok: false, title: 'Not quite', msg: 'I_B = I_C / 10, then R_B = (V_pin − 0.65) / I_B.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does a motor switched by a transistor need a diode across it?', nudge: 'Close. Mention what the coil does when the current is switched off.',
      mention: [/coil|motor|induct|current/i, /spike|kick|volt|diode|path|loop/i], model: 'When the transistor switches off, the motor\'s coil keeps pushing current and makes a voltage spike; the diode gives that current a safe path instead of through the transistor.' },
  ],
  sources: [{ label: '2N2222A datasheet (e.g. onsemi P2N2222A): I_C max 600 mA, h_FE 100–300 at 150 mA', href: 'https://www.onsemi.com/pdf/datasheet/p2n2222a-d.pdf' }, { label: 'ATmega328P datasheet: 40 mA absolute max per I/O pin (20 mA recommended)' }, { label: 'Inductive kickback and flyback diodes (Horowitz & Hill, The Art of Electronics, 3rd ed., §1.6.7)' }],
  limitations: ['β fixed at 100; real 2N2222s vary from about 75 to 300.', 'The flyback spike is not computed as a voltage: the model counts unprotected switch-offs and fails the transistor after three.', 'The motor is a first-order model of a small gear motor; real motors also have brush noise.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: '5 V through 1 kΩ: I_B ≈ (5 − 0.65)/1 kΩ, saturated (V_CE < 0.3 V) and the motor spins', holds: () => { const s = steady(1000); return near(s.ib, 4.35e-3, 0.05) && s.vce < 0.3 && s.speed > 2; } },
    { claim: '47 kΩ: active region, I_C ≈ β·I_B (within 5 %)', holds: () => { const s = steady(47000); return s.vce > 0.3 && near(s.ic, 100 * s.ib, 0.05); } },
    { claim: 'Without a flyback diode, four on/off cycles short the transistor', holds: () => cycles(false).shorted },
    { claim: 'With the flyback diode, the same cycles do no damage', holds: () => !cycles(true).shorted },
  ],
};
