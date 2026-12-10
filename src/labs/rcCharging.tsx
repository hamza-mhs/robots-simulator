// Stage 3: a capacitor charges through a resistor along an exponential; τ = RC sets the pace.
import { MNA_FIDELITY } from '../content/fidelity';
import { P, fmtOhm, fmtS, near, opts, pick, rng, run, vBetween } from './circuit';
import { Battery, Cap, Gnd, Resistor, Scene, Wire } from './Sch';
import type { LabDef } from './types';

const V = 5;
export const RS = [1000, 2000, 4700, 10000, 20000, 47000];
export const CS = [10, 47, 100, 470];
const memo = new Map<string, { t: number; v: number }[]>();
/** Transient V(t) across the capacitor, sampled to 5τ (backward Euler, dt = τ/200). Memoised. */
export function charge(R: number, uF: number) {
  const k = R + ':' + uF;
  if (memo.has(k)) return memo.get(k)!;
  const tau = R * uF * 1e-6, dt = tau / 200, pts: { t: number; v: number }[] = [{ t: 0, v: 0 }];
  run([P('battery', ['tp:1', 'tn:1'], { volts: V, rint: 0.01 }, 'bat'), P('resistor', ['tp:5', 'a:10'], { ohms: R }, 'r'), P('cap', ['b:10', 'tn:10'], { uF, vmax: 16 }, 'c')],
    5 * tau, { dt, every: 4, onSample: (t, res) => pts.push({ t, v: vBetween(res, 'c:10', 'tn:30') }) });
  memo.set(k, pts);
  return pts;
}
/** Time at which V crosses a fraction of the supply (linear interpolation between samples). */
export function timeTo(R: number, uF: number, frac: number) {
  const pts = charge(R, uF), target = frac * V;
  for (let i = 1; i < pts.length; i++) if (pts[i].v >= target) { const a = pts[i - 1], b = pts[i]; return a.t + ((target - a.v) / (b.v - a.v)) * (b.t - a.t); }
  return Infinity;
}
export const measuredTau = (R: number, uF: number) => timeTo(R, uF, 1 - Math.exp(-1));
const fmtC = (uF: number) => uF + ' µF';

function Plot({ R, uF, compare }: { R: number; uF: number; compare?: { R: number; uF: number } }) {
  const tau = R * uF * 1e-6, other = compare ? compare.R * compare.uF * 1e-6 : 0;
  const tMax = 5 * Math.max(tau, other);
  const path = (r: number, c: number) => charge(r, c).map((p, i) => `${i ? 'L' : 'M'}${(40 + (p.t / tMax) * 280).toFixed(1)} ${(150 - (p.v / V) * 110).toFixed(1)}`).join(' ');
  const tt = measuredTau(R, uF), tx = 40 + (tt / tMax) * 280;
  return (
    <Scene label={`Capacitor voltage rising towards ${V} V; reaches 63 % after ${fmtS(tt)}.`} h={190}>
      <path className="k-wire" d="M40 40 V150 H320" />
      <path className="k-wire dim" d={`M40 ${150 - 110} H320 M40 ${150 - 110 * 0.632} H${tx} V150`} />
      {compare && <path className="k-curve old" d={path(compare.R, compare.uF)} />}
      <path className="k-curve" d={path(R, uF)} />
      <text className="k-lbl" x={34} y={44} textAnchor="end">{V} V</text>
      <text className="k-lbl" x={34} y={150 - 110 * 0.632 + 4} textAnchor="end">63 %</text>
      <text className="k-lbl" x={tx} y={168} textAnchor="middle">τ = {fmtS(tt)}</text>
      <text className="k-lbl" x={320} y={168} textAnchor="end">{fmtS(tMax)}</text>
      <text className="k-lbl" x={44} y={182}>0</text>
    </Scene>
  );
}
function RcScene({ R, uF }: { R: number; uF: number }) {
  return (
    <Scene label={`${V} V charging a ${fmtC(uF)} capacitor through ${fmtOhm(R)}.`} h={150}>
      <Wire d="M60 62 V30 H130 M190 30 H260 V58 M260 98 V130 H60 V98" />
      <Battery at={[60, 80]} v={V} /><Gnd at={[60, 130]} />
      <Resistor a={[130, 30]} b={[190, 30]} label={fmtOhm(R)} />
      <Cap a={[260, 58]} b={[260, 98]} label={fmtC(uF)} />
    </Scene>
  );
}

export const rcCharging: LabDef = {
  id: 'rc-charging', version: 1, title: 'How fast does a capacitor charge?', minutes: 12, stage: 3, stageLink: 's2',
  objective: 'Predict how resistance and capacitance set a charging time, and use τ = RC to design a delay.',
  prerequisites: ['Ohm\'s law', 'What a capacitor stores'],
  concepts: ['capacitor', 'time-constant', 'exponential'],
  misconceptions: ['capacitor-charges-linearly', 'charging-time-independent-of-r'],
  equipmentFree: 'All in the simulator. With a kit: 5 V, 10 kΩ, 470 µF and a meter or an Arduino analog pin logging the voltage.',
  accessibility: 'The time constant is printed as a number; the curve is a visual aid.',
  fidelity: { ...MNA_FIDELITY, tier: 'validated', fixtures: ['RC charging (analytic exponential)', 'rc-charging lab: measured τ vs RC'], limits: [...MNA_FIDELITY.limits, 'Validated for this RC circuit only (tests/fixtures + tests/labs)'] },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'double',
      q: 'A 10 kΩ resistor charges a 100 µF capacitor from 5 V. Swap in 20 kΩ. The time to reach about two-thirds of 5 V will…',
      options: [{ k: 'half', label: 'Halve' }, { k: 'same', label: 'Stay the same', note: 'the capacitor decides' }, { k: 'double', label: 'Double' }],
      scene: () => <RcScene R={10000} uF={100} /> },
    { kind: 'experiment', title: 'Measure', task: 'Change R and C and watch the charging curve. The marked time is τ, when it reaches 63 %.',
      start: { R: 10000, C: 100 },
      controls: [{ key: 'R', label: 'Resistor', options: opts(RS, fmtOhm) }, { key: 'C', label: 'Capacitor', options: opts(CS, fmtC) }],
      scene: v => <><RcScene R={+v.R} uF={+v.C} /><Plot R={+v.R} uF={+v.C} compare={v.R !== 10000 || v.C !== 100 ? { R: 10000, uF: 100 } : undefined} /></>,
      measure: v => ({ readouts: [['τ (63 %)', fmtS(measuredTau(+v.R, +v.C)), true], ['To ~99 %', fmtS(timeTo(+v.R, +v.C, 0.99))], ['R × C', fmtS(+v.R * +v.C * 1e-6)]] }),
      mustSee: [{ label: '10 kΩ with 100 µF', when: v => v.R === 10000 && v.C === 100 }, { label: '20 kΩ with 100 µF', when: v => v.R === 20000 && v.C === 100 }, { label: 'Any resistor with 470 µF', when: v => v.C === 470 }],
      result: () => `10 kΩ × 100 µF: τ ≈ ${fmtS(measuredTau(10000, 100))}. With 20 kΩ it's ${fmtS(measuredTau(20000, 100))}: double the resistance, double the time. The faint curve is the 10 kΩ / 100 µF one.` },
    { kind: 'explain', title: 'Why', plain: 'At first the capacitor is empty, so the whole 5 V sits across the resistor and the current is as big as it will ever be. As the capacitor fills, its voltage rises, the resistor\'s share falls, so the current, and the rate of filling, slow down. That gives the curve that rises fast then levels off. The pace is set by τ = R × C: after τ it\'s at 63 %, after 5τ it\'s practically full.',
      misconception: { ifPredicted: 'same', text: 'The capacitor sets how much charge it holds, but the resistor sets how fast that charge can arrive. Both matter, equally: τ = R × C.' },
      maths: ['V(t) = V_supply × (1 − e^(−t / RC)).', 'At t = τ: 1 − e⁻¹ ≈ 63.2 %. At 3τ: 95 %. At 5τ: 99.3 %.', '10 kΩ × 100 µF = 10 000 × 0.0001 = 1 s.', 'The simulator steps the capacitor with backward Euler at τ/200 per step; the measured τ matches R × C within 0.5 %.'] },
    { kind: 'challenge', title: 'Design a delay',
      make: s => { const r = rng(s); return { tau: pick(r, [0.1, 0.2, 0.47, 1, 2.2]) }; },
      prompt: p => <>Pick R and C so the capacitor reaches 63 % after <b>{fmtS(+p.tau)} (± 10 %)</b>.</>,
      controls: () => [{ key: 'R', label: 'Resistor', options: opts(RS, fmtOhm) }, { key: 'C', label: 'Capacitor', options: opts(CS, fmtC) }],
      start: () => ({ R: 1000, C: 10 }),
      scene: (_p, v, checked) => checked ? <Plot R={+v.R} uF={+v.C} /> : <RcScene R={+v.R} uF={+v.C} />,
      grade: (p, v) => { const t = measuredTau(+v.R, +v.C); return near(t, +p.tau, 0.1) ? { ok: true, title: 'Right on', msg: `τ = ${fmtS(t)}.` } : { ok: false, title: t > +p.tau ? 'Too slow' : 'Too fast', msg: `τ = ${fmtS(t)}. ${t > +p.tau ? 'Make R or C smaller.' : 'Make R or C bigger.'}` }; },
      hints: () => ['Both parts set the pace, equally.', 'τ = R × C, with R in ohms and C in farads (100 µF = 0.0001 F).', 'Pick a capacitor first, then R = τ ÷ C. For example 100 µF: R = τ ÷ 0.0001.'],
      worked: p => { const ok = RS.flatMap(R => CS.filter(C => near(R * C * 1e-6, +p.tau, 0.1)).map(C => `${fmtOhm(R)} with ${fmtC(C)}`)); return `For ${fmtS(+p.tau)}: ${ok.join(', or ')}.`; } },
    { kind: 'numeric', title: 'New situation', unit: 's', placeholder: 'e.g. 2', q: '10 kΩ charges 100 µF. About how long until it is practically full (about 99 %)?',
      grade: n => near(n, 5, 0.1) ? { ok: true, title: 'Correct', msg: 'τ = 10 kΩ × 100 µF = 1 s, and practically full takes about 5τ = 5 s.' }
        : near(n, 1, 0.1) ? { ok: false, title: 'That\'s one τ', msg: 'After one τ it\'s only at 63 %. "Practically full" takes about 5τ.' }
        : near(n, 0.001, 0.2) || near(n, 1000, 0.1) ? { ok: false, title: 'Check the units', msg: '100 µF = 0.0001 F, so τ = 10 000 × 0.0001 = 1 s.' }
        : { ok: false, title: 'Not quite', msg: 'Work out τ = R × C first, then think how many τ until 99 %.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does a capacitor charge quickly at first and then slow down?', nudge: 'Close. Mention what happens to the current as the capacitor\'s voltage rises.',
      mention: [/current|flow|charge/i, /volt|resist|less|smaller|slow|fall/i], model: 'As the capacitor\'s voltage rises, less voltage is left across the resistor, so less current flows and it fills more slowly.' },
  ],
  sources: [{ label: 'RC circuits (OpenStax University Physics Vol. 2, §10.5)', href: 'https://openstax.org/books/university-physics-volume-2/pages/10-5-rc-circuits' }, { label: 'Golden fixture: RC charging within 1 % full scale (tests/fixtures/electrical.test.ts)' }],
  limitations: ['Ideal capacitor: no leakage, no ESR, no tolerance (real electrolytics are often ±20 %).', 'Ideal 5 V source.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Measured τ equals R × C within 1 % for every R and C offered', holds: () => RS.every(R => CS.every(C => near(measuredTau(R, C), R * C * 1e-6, 0.01))) },
    { claim: 'Doubling R doubles τ (within 1 %)', holds: () => near(measuredTau(20000, 100) / measuredTau(10000, 100), 2, 0.01) },
    { claim: 'After 5τ the capacitor is above 99 % of the supply', holds: () => { const p = charge(10000, 100); return p[p.length - 1].v > 0.99 * V; } },
    { claim: 'V(t) follows 5(1 − e^(−t/τ)) within 1 % of full scale', holds: () => charge(4700, 47).every(p => Math.abs(p.v - V * (1 - Math.exp(-p.t / (4700 * 47e-6)))) < 0.01 * V) },
  ],
};
