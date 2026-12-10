// Stage 2: a voltage divider sags when you load it, and how stiff it must be.
import { MNA_FIDELITY } from '../content/fidelity';
import { P, dc, e12, fmtOhm, fmtV, fmtmA, near, opts, pick, rng, vBetween } from './circuit';
import { Battery, Dot, Gnd, Resistor, Scene, Tp, Wire } from './Sch';
import type { LabDef } from './types';

export function divider(V: number, R: number, RL: number | null) {
  const parts = [P('battery', ['tp:1', 'tn:1'], { volts: V, rint: 0.01 }, 'bat'), P('resistor', ['tp:5', 'a:10'], { ohms: R }, 'r1'), P('resistor', ['b:10', 'tn:10'], { ohms: R }, 'r2')];
  if (RL) parts.push(P('resistor', ['c:10', 'tn:14'], { ohms: RL }, 'rl'));
  const res = dc(parts);
  return { vout: vBetween(res, 'd:10', 'tn:30'), idiv: Math.abs(res.parts.r1.i), iload: RL ? Math.abs(res.parts.rl.i) : 0 };
}
export const loadedOk = (V: number, R: number, RL: number) => { const d = divider(V, R, RL); return d.vout >= 0.95 * (V / 2) && d.idiv <= 0.010; };

function DivScene({ V, R, RL }: { V: number; R: number; RL: number | null }) {
  const d = divider(V, R, RL);
  return (
    <Scene label={`Divider of two ${fmtOhm(R)} resistors on ${V} V${RL ? `, loaded by ${fmtOhm(RL)}` : ''}; output ${fmtV(d.vout)}.`}>
      <Wire d={`M60 82 V30 H180 V40 M180 160 H60 V118 M180 100 H${RL ? 260 : 220}${RL ? ' V110 M260 160 H180' : ''}`} />
      <Battery at={[60, 100]} v={V} /><Gnd at={[60, 160]} />
      <Resistor a={[180, 40]} b={[180, 100]} label={<>R1 {fmtOhm(R)}</>} side={-1} />
      <Resistor a={[180, 100]} b={[180, 160]} label={<>R2 {fmtOhm(R)}</>} side={-1} />
      <Dot at={[180, 100]} />
      {RL ? <><Resistor a={[260, 110]} b={[260, 160]} label={<>load {fmtOhm(RL)}</>} /><Dot at={[180, 160]} /></> : <text className="k-lbl" x={226} y={104}>no load</text>}
      <Tp at={[208, 100]} label="OUT" on />
    </Scene>
  );
}

export const dividerLoad: LabDef = {
  id: 'divider-load', version: 1, title: 'When a voltage divider sags', minutes: 12, stage: 2, stageLink: 's1',
  objective: 'Predict how a load pulls a divider\'s output down, and choose resistor values stiff enough for a given load.',
  prerequisites: ['Series and parallel', 'A two-resistor divider'],
  concepts: ['voltage-divider', 'loading', 'thevenin-intuition'],
  misconceptions: ['divider-output-fixed', 'any-resistor-pair-works'],
  equipmentFree: 'All in the simulator. With a kit: two equal resistors, a third as the load, and a meter on the output.',
  accessibility: 'The output voltage is always printed; the drawing is a supplement.',
  fidelity: MNA_FIDELITY,
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'lot',
      q: 'Two 10 kΩ resistors make 4.5 V from 9 V. Connect a 1 kΩ load to the output. The output will…',
      options: [{ k: 'same', label: 'Stay at 4.5 V' }, { k: 'little', label: 'Drop a little (about 4 V)' }, { k: 'lot', label: 'Drop a lot (below 1 V)' }],
      scene: () => <DivScene V={9} R={10000} RL={1000} /> },
    { kind: 'experiment', title: 'Measure', task: 'Change the divider\'s resistors and the load.',
      start: { R: 10000, RL: 0 },
      controls: [{ key: 'R', label: 'R1 = R2', options: opts([1000, 10000, 100000], fmtOhm) }, { key: 'RL', label: 'Load', options: [{ v: 0, label: 'None' }, ...opts([100000, 10000, 1000], fmtOhm)] }],
      scene: v => <DivScene V={9} R={+v.R} RL={+v.RL || null} />,
      measure: v => { const d = divider(9, +v.R, +v.RL || null); return { readouts: [['Output', fmtV(d.vout), true], ['Through the divider', fmtmA(d.idiv)], ['Into the load', fmtmA(d.iload)]] }; },
      mustSee: [{ label: '10 kΩ divider, no load', when: v => v.R === 10000 && !+v.RL }, { label: '10 kΩ divider, 1 kΩ load', when: v => v.R === 10000 && v.RL === 1000 }, { label: '1 kΩ divider, 1 kΩ load', when: v => v.R === 1000 && v.RL === 1000 }],
      result: () => `A 1 kΩ load drops the 10 kΩ divider from 4.50 V to ${fmtV(divider(9, 10000, 1000).vout)}. A 1 kΩ divider holds up better (${fmtV(divider(9, 1000, 1000).vout)}) but wastes ${fmtmA(divider(9, 1000, null).idiv)} all the time.` },
    { kind: 'explain', title: 'Why', plain: 'The load sits in parallel with the bottom resistor. Two resistors in parallel act like one smaller resistor, so the bottom of the divider gets "weaker" and its share of the voltage falls. The fix is a stiffer divider: smaller resistors, so the load\'s current is small next to the divider\'s own. The price is current wasted through the divider all the time.',
      misconception: { ifPredicted: 'same', text: 'A divider only gives V/2 when nothing draws current from its output. Anything you connect becomes part of the divider.' },
      maths: ['Unloaded: Vout = V × R2 / (R1 + R2).', 'Loaded: replace R2 with R2 ∥ RL = R2·RL / (R2 + RL).', '10 kΩ ∥ 1 kΩ ≈ 909 Ω, so Vout ≈ 9 × 909 / 10 909 ≈ 0.75 V.', 'Rule of thumb: keep the divider current at least 10× the load current for under ~5 % sag.'] },
    { kind: 'challenge', title: 'Make it stiff enough',
      make: s => { const r = rng(s); return { V: pick(r, [5, 9, 12]), RL: pick(r, [10000, 22000, 47000]) }; },
      prompt: p => <>A <b>{p.V} V</b> supply, two equal resistors, and a <b>{fmtOhm(+p.RL)}</b> load. Keep the loaded output within <b>5 %</b> of {fmtV(+p.V / 2)}, without wasting more than <b>10 mA</b> through the divider.</>,
      controls: () => [{ key: 'R', label: 'R1 = R2', options: opts(e12(100, 100000), fmtOhm) }],
      start: () => ({ R: 100000 }),
      scene: (p, v) => <DivScene V={+p.V} R={+v.R} RL={+p.RL} />,
      grade: (p, v) => {
        const d = divider(+p.V, +v.R, +p.RL);
        const ro: [string, string, boolean?][] = [['Output', fmtV(d.vout), true], ['Through the divider', fmtmA(d.idiv)]];
        if (d.idiv > 0.010) return { ok: false, title: 'Wasteful', msg: `${fmtmA(d.idiv)} through the divider. Use bigger resistors.`, readouts: ro };
        if (d.vout < 0.95 * (+p.V / 2)) return { ok: false, title: 'Sags too much', msg: `${fmtV(d.vout)} is more than 5 % low. Use smaller resistors.`, readouts: ro };
        return { ok: true, title: 'Stiff enough', msg: `${fmtV(d.vout)} with ${fmtmA(d.idiv)} through the divider.`, readouts: ro };
      },
      hints: p => ['The load is in parallel with the bottom resistor.', 'For about 5 % sag, the divider current should be roughly 10× the load current.', `The load draws about ${fmtmA(+p.V / 2 / +p.RL)}, so aim for roughly 10× that through the divider: R ≈ ${p.V} V ÷ (2 × 10 × load current).`],
      worked: p => { const ok = e12(100, 100000).filter(R => loadedOk(+p.V, R, +p.RL)); return `Any of ${ok.map(fmtOhm).join(', ')} works here.`; } },
    { kind: 'numeric', title: 'New situation', unit: 'V', placeholder: 'e.g. 2.1', q: '5 V supply, 10 kΩ over 10 kΩ, and a 10 kΩ load on the output. What is the output voltage?',
      grade: n => near(n, 5 / 3, 0.03) ? { ok: true, title: 'Correct', msg: '10 kΩ ∥ 10 kΩ = 5 kΩ, so 5 V × 5 / 15 ≈ 1.67 V.' }
        : near(n, 2.5, 0.03) ? { ok: false, title: 'That\'s the unloaded output', msg: 'The 10 kΩ load is in parallel with the bottom resistor: 10 kΩ ∥ 10 kΩ = 5 kΩ.' }
        : near(n, 10 / 3, 0.03) ? { ok: false, title: 'Upside down', msg: 'The load is on the bottom resistor, so the bottom gets smaller, not the top.' }
        : { ok: false, title: 'Not quite', msg: 'Combine the bottom resistor with the load in parallel first, then use the divider formula.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does connecting a load pull a divider\'s output down?', nudge: 'Close. Mention where the load sits relative to the bottom resistor.',
      mention: [/parallel|bottom|lower|together/i, /resist|smaller|volt|output/i], model: 'The load is in parallel with the bottom resistor, which makes the bottom smaller, so it gets a smaller share of the supply voltage.' },
  ],
  sources: [{ label: 'Voltage dividers and loading (Horowitz & Hill, The Art of Electronics, 3rd ed., §1.2.3)' }, { label: 'Resistors in series and parallel (OpenStax University Physics Vol. 2, §10.2)', href: 'https://openstax.org/books/university-physics-volume-2/pages/10-2-resistors-in-series-and-parallel' }],
  limitations: ['Ideal supply and wires.', 'The load is a plain resistor; real loads (an ADC input, a transistor base) are not always linear.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Unloaded equal divider gives V/2 within 0.1 %', holds: () => [1000, 10000, 100000].every(R => near(divider(9, R, null).vout, 4.5, 0.001)) },
    { claim: '10 kΩ divider with a 1 kΩ load drops to V·(R∥RL)/(R + R∥RL) ≈ 0.75 V', holds: () => { const p = 10000 * 1000 / 11000; return near(divider(9, 10000, 1000).vout, 9 * p / (10000 + p), 0.005); } },
    { claim: 'A 1 kΩ divider with a 100 kΩ load sags less than 1 %', holds: () => divider(9, 1000, 100000).vout > 0.99 * 4.5 },
    { claim: 'Load current = Vout / RL', holds: () => { const d = divider(9, 10000, 10000); return near(d.iload, d.vout / 10000, 0.005); } },
  ],
};
