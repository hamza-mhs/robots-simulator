// Stage 2: series shares the current, parallel shares the voltage.
import { MNA_FIDELITY } from '../content/fidelity';
import { P, dc, e12, fmtOhm, fmtV, fmtmA, near, opts, pick, rng } from './circuit';
import { Battery, Dot, Flow, Gnd, Resistor, Scene, Wire } from './Sch';
import type { LabDef, Vals } from './types';

export function net(mode: 'series' | 'parallel', V: number, R1: number, R2: number) {
  const bat = P('battery', ['tp:1', 'tn:1'], { volts: V, rint: 0.01 }, 'bat');
  return mode === 'series'
    ? [bat, P('resistor', ['tp:5', 'a:10'], { ohms: R1 }, 'r1'), P('resistor', ['b:10', 'tn:10'], { ohms: R2 }, 'r2')]
    : [bat, P('resistor', ['tp:5', 'tn:5'], { ohms: R1 }, 'r1'), P('resistor', ['tp:8', 'tn:8'], { ohms: R2 }, 'r2')];
}
export function solve(mode: 'series' | 'parallel', V: number, R1: number, R2: number) {
  const r = dc(net(mode, V, R1, R2)).parts;
  const i1 = Math.abs(r.r1.i), i2 = Math.abs(r.r2.i);
  return { i1, i2, v1: Math.abs(r.r1.v), v2: Math.abs(r.r2.v), total: mode === 'series' ? i1 : i1 + i2 };
}

function NetScene({ mode, V, R1, R2, show }: { mode: string; V: number; R1: number; R2: number; show: boolean }) {
  const s = solve(mode as never, V, R1, R2);
  if (mode === 'series') return (
    <Scene label={`Series: ${fmtOhm(R1)} then ${fmtOhm(R2)} on ${V} V.`}>
      <Wire d="M60 82 V40 H120 M180 40 H260 V70 M260 130 V160 H60 V118" />
      <Flow d="M60 82 V40 H260 V160 H60 Z" ma={show ? s.total * 1000 : 0} />
      <Battery at={[60, 100]} v={V} /><Gnd at={[60, 160]} />
      <Resistor a={[120, 40]} b={[180, 40]} label={<>R1 {fmtOhm(R1)}{show && ` · ${fmtmA(s.i1)}`}</>} />
      <Resistor a={[260, 70]} b={[260, 130]} label={<>R2 {fmtOhm(R2)}</>} />
      {show && <text className="k-lbl" x={272} y={150}>{fmtmA(s.i2)}</text>}
    </Scene>
  );
  return (
    <Scene label={`Parallel: ${fmtOhm(R1)} and ${fmtOhm(R2)} each across ${V} V.`}>
      <Wire d="M60 82 V40 H280 V70 M200 40 V70 M200 130 V160 M280 130 V160 H60 V118" />
      <Flow d="M60 82 V40 H200 V160 H60 Z" ma={show ? s.i1 * 1000 : 0} />
      <Flow d="M60 82 V40 H280 V160 H60 Z" ma={show ? s.i2 * 1000 : 0} />
      <Battery at={[60, 100]} v={V} /><Gnd at={[60, 160]} />
      <Resistor a={[200, 70]} b={[200, 130]} label={<>R1 {fmtOhm(R1)}</>} side={-1} />
      <Resistor a={[280, 70]} b={[280, 130]} label={<>R2 {fmtOhm(R2)}</>} />
      <Dot at={[200, 40]} /><Dot at={[200, 160]} />
      {show && <><text className="k-lbl" x={188} y={150} textAnchor="end">{fmtmA(s.i1)}</text><text className="k-lbl" x={292} y={150}>{fmtmA(s.i2)}</text></>}
    </Scene>
  );
}
const R1 = 1000;

export const seriesParallel: LabDef = {
  id: 'series-parallel', version: 1, title: 'Series and parallel', minutes: 12, stage: 2, stageLink: 's1',
  objective: 'Predict how current and voltage split between two resistors in series and in parallel.',
  prerequisites: ['Ohm\'s law (I = V / R)'],
  concepts: ['series', 'parallel', 'kcl', 'kvl'],
  misconceptions: ['current-used-up-along-series', 'bigger-resistor-takes-more-current-in-parallel'],
  equipmentFree: 'All in the simulator. With a kit: two resistors, a 9 V battery and a meter on its mA range (in series with each branch in turn).',
  accessibility: 'Every current is printed as a number next to its resistor; the flow animation is decoration.',
  fidelity: MNA_FIDELITY,
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'r1',
      q: 'R1 = 1 kΩ and R2 = 2.2 kΩ are in parallel across 9 V. Which carries more current?',
      options: [{ k: 'r1', label: 'R1 (1 kΩ)' }, { k: 'r2', label: 'R2 (2.2 kΩ)' }, { k: 'same', label: 'Both the same' }],
      scene: () => <NetScene mode="parallel" V={9} R1={R1} R2={2200} show={false} /> },
    { kind: 'experiment', title: 'Measure', task: 'Switch between series and parallel and change R2. R1 stays at 1 kΩ.',
      start: { mode: 'parallel', R2: 2200 },
      controls: [{ key: 'mode', label: 'Wiring', options: [{ v: 'series', label: 'Series' }, { v: 'parallel', label: 'Parallel' }] }, { key: 'R2', label: 'R2', options: opts(e12(100, 10000), fmtOhm) }],
      scene: (v: Vals) => <NetScene mode={String(v.mode)} V={9} R1={R1} R2={+v.R2} show />,
      measure: v => { const s = solve(v.mode as never, 9, R1, +v.R2); return { readouts: [['Through R1', fmtmA(s.i1), true], ['Through R2', fmtmA(s.i2), true], ['From the battery', fmtmA(s.total)], ['Across R2', fmtV(s.v2)]] }; },
      mustSee: [{ label: 'Parallel with R2 = 2.2 kΩ', when: v => v.mode === 'parallel' && v.R2 === 2200 }, { label: 'Series with R2 = 2.2 kΩ', when: v => v.mode === 'series' && v.R2 === 2200 }, { label: 'Parallel with R2 = 1 kΩ (equal)', when: v => v.mode === 'parallel' && v.R2 === 1000 }],
      result: () => { const p = solve('parallel', 9, R1, 2200), s = solve('series', 9, R1, 2200); return `Parallel: R1 ${fmtmA(p.i1)}, R2 ${fmtmA(p.i2)}, each with the full 9 V. Series: both ${fmtmA(s.i1)}, and the 9 V splits ${fmtV(s.v1)} + ${fmtV(s.v2)}.`; } },
    { kind: 'explain', title: 'Why', plain: 'In parallel, each resistor connects straight across the battery, so each gets the full 9 V. Each then takes its own current, I = V / R: the smaller resistor takes more. The battery supplies the sum. In series there is only one path, so the same current flows through both, and the 9 V splits between them in proportion to their resistance.',
      misconception: { ifPredicted: 'r2', text: 'A bigger resistance resists more, so it lets less current through. In parallel the current splits inversely to the resistances.' },
      maths: ['Parallel: I₁ = V / R₁, I₂ = V / R₂, total I = I₁ + I₂ (Kirchhoff\'s current law).', 'Series: I = V / (R₁ + R₂), and V₁ = I·R₁, V₂ = I·R₂ (the drops add up to V: Kirchhoff\'s voltage law).', 'Two resistors in parallel act like one of R₁R₂ / (R₁ + R₂): always smaller than either.'] },
    { kind: 'challenge', title: 'Hit a total current',
      make: s => { const r = rng(s); const V = pick(r, [5, 9, 12]); const target = pick(r, e12(1000, 4700)); return { V, R2t: target, I: solve('parallel', V, R1, target).total }; },
      prompt: p => <>R1 = 1 kΩ and your R2 are in parallel across <b>{p.V} V</b>. Pick R2 so the battery supplies <b>{fmtmA(+p.I)} (± 8 %)</b>.</>,
      controls: () => [{ key: 'R2', label: 'R2', options: opts(e12(100, 10000), fmtOhm) }],
      start: () => ({ R2: 100 }),
      scene: (p, v, checked) => <NetScene mode="parallel" V={+p.V} R1={R1} R2={+v.R2} show={checked} />,
      grade: (p, v) => { const t = solve('parallel', +p.V, R1, +v.R2).total; return near(t, +p.I, 0.08) ? { ok: true, title: 'Right on', msg: `${fmtOhm(+v.R2)} gives ${fmtmA(t)} in total.` } : { ok: false, title: t > +p.I ? 'Too much current' : 'Too little current', msg: `${fmtOhm(+v.R2)} gives ${fmtmA(t)}. ${t > +p.I ? 'Pick a bigger R2.' : 'Pick a smaller R2.'}` }; },
      hints: p => ['Each branch gets the full supply voltage on its own.', 'Total current = current through R1 + current through R2.', `R1 takes ${p.V} V / 1 kΩ = ${fmtmA(+p.V / 1000)}, so R2 must take about ${fmtmA(+p.I - +p.V / 1000)}: R2 ≈ ${p.V} V ÷ that.`],
      worked: p => `R2 ≈ ${fmtOhm(+p.R2t)}: ${p.V} V / 1 kΩ + ${p.V} V / ${fmtOhm(+p.R2t)} = ${fmtmA(+p.I)}.` },
    { kind: 'numeric', title: 'New situation', unit: 'mA', placeholder: 'e.g. 3', q: 'Two 1 kΩ resistors in parallel across a 5 V supply. How much current does the supply deliver?',
      grade: n => near(n, 10, 0.03) ? { ok: true, title: 'Correct', msg: 'Each branch takes 5 V / 1 kΩ = 5 mA; together 10 mA.' }
        : near(n, 2.5, 0.05) ? { ok: false, title: 'That\'s the series answer', msg: 'In series it would be 5 V / 2 kΩ = 2.5 mA. In parallel each resistor gets the full 5 V.' }
        : near(n, 5, 0.05) ? { ok: false, title: 'That\'s one branch', msg: 'One branch takes 5 mA. The supply feeds both.' }
        : { ok: false, title: 'Not quite', msg: 'Work out each branch with I = V / R, then add them.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does the smaller resistor in a parallel pair carry more current?', nudge: 'Close. Mention that both have the same voltage.',
      mention: [/volt|same|both/i, /current|amp|flow/i], model: 'Both resistors get the same voltage, and with the same voltage a smaller resistance lets more current through (I = V / R).' },
  ],
  sources: [{ label: 'Kirchhoff\'s rules (OpenStax University Physics Vol. 2, §10.3)', href: 'https://openstax.org/books/university-physics-volume-2/pages/10-3-kirchhoffs-rules' }, { label: 'Resistors in series and parallel (OpenStax University Physics Vol. 2, §10.2)', href: 'https://openstax.org/books/university-physics-volume-2/pages/10-2-resistors-in-series-and-parallel' }],
  limitations: ['Ideal supply and ideal wires.', 'Resistor tolerance (±5 %) is not modelled.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Parallel: I₁ / I₂ = R₂ / R₁ within 0.5 %', holds: () => e12(100, 10000).every(R2 => { const s = solve('parallel', 9, R1, R2); return near(s.i1 / s.i2, R2 / R1, 0.005); }) },
    { claim: 'Parallel: battery current = I₁ + I₂ = V/R₁ + V/R₂ within 0.5 %', holds: () => near(solve('parallel', 9, R1, 2200).total, 9 / 1000 + 9 / 2200, 0.005) },
    { claim: 'Series: same current through both (to 10 ppm: the solver\'s 1 nS node leakage), and V₁ / V₂ = R₁ / R₂', holds: () => { const s = solve('series', 9, R1, 2200); return near(s.i1, s.i2, 1e-5) && near(s.v1 / s.v2, 1000 / 2200, 0.005); } },
    { claim: 'Series current = V / (R₁ + R₂) within 0.5 %', holds: () => near(solve('series', 9, R1, 2200).i1, 9 / 3200, 0.005) },
  ],
};
