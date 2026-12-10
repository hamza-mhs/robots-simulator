// Stage 0: a circuit only works as a closed loop, and a voltmeter finds where the loop is broken.
import { MNA_FIDELITY } from '../content/fidelity';
import { P, dc, fmtV, fmtmA, meterVolts, pick, rng } from './circuit';
import { Battery, Flow, Gnd, Led, Resistor, Scene, Switch, Tp, Wire } from './Sch';
import type { LabDef, Vals } from './types';

const V = 9;
// Loop: battery+ ─w1─ TP1 ─switch─ TP2 ─w2─ TP3 ─470Ω─ TP4 ─w3─ TP5 ─LED─ TP6 ─w4─ battery−
export const WIRES = ['w1', 'w2', 'w3', 'w4'] as const;
type W = (typeof WIRES)[number];
export function loop(closed: boolean, broken: W | null = null) {
  const all = [
    P('battery', ['tp:1', 'tn:1'], { volts: V, rint: 0.01 }, 'bat'),
    P('wire', ['tp:3', 'a:3'], {}, 'w1'),
    P('switch', ['b:3', 'b:6'], { closed: closed ? 1 : 0 }, 'sw'),
    P('wire', ['c:6', 'c:10'], {}, 'w2'),
    P('resistor', ['d:10', 'd:14'], { ohms: 470 }, 'r'),
    P('wire', ['e:14', 'e:18'], {}, 'w3'),
    P('led', ['a:18', 'a:22'], { color: 'green' }, 'led'),
    P('wire', ['b:22', 'tn:22'], {}, 'w4'),
  ];
  return all.filter(p => p.id !== broken);
}
export const TPS: { k: string; label: string; hole: string; at: [number, number] }[] = [
  { k: 'bp', label: '+', hole: 'tp:2', at: [40, 40] },
  { k: 'tp1', label: 'A', hole: 'c:3', at: [70, 40] },
  { k: 'tp2', label: 'B', hole: 'c:6', at: [146, 40] },
  { k: 'tp3', label: 'C', hole: 'e:10', at: [176, 40] },
  { k: 'tp4', label: 'D', hole: 'a:14', at: [252, 40] },
  { k: 'tp5', label: 'E', hole: 'c:18', at: [300, 72] },
  { k: 'tp6', label: 'F', hole: 'c:22', at: [300, 128] },
];
const GND = 'tn:30';
const tp = (k: string) => TPS.find(t => t.k === k)!;
export const probe = (closed: boolean, broken: W | null, k: string) => meterVolts(loop(closed, broken), tp(k).hole, GND);
export const current = (closed: boolean, broken: W | null = null) => dc(loop(closed, broken)).parts.led?.i ?? 0;

function LoopScene({ closed, probeAt, onProbe, bright, label }: { closed: boolean; probeAt?: string; onProbe?: (k: string) => void; bright: number; label: string }) {
  const ma = bright > 0.02 ? 7.6 : 0;
  return (
    <Scene label={label}>
      <Wire d="M40 82 V40 H82 M134 40 H184 M244 40 H300 V70 M300 130 V160 H40 V118" />
      <Flow d="M40 82 V40 H300 V160 H40 Z" ma={ma} />
      <Battery at={[40, 100]} v={V} />
      <Switch a={[82, 40]} b={[134, 40]} closed={closed} label={closed ? 'closed' : 'open'} />
      <Resistor a={[184, 40]} b={[244, 40]} label="470 Ω" />
      <Led a={[300, 70]} b={[300, 130]} bright={bright} label="LED" />
      <Gnd at={[40, 160]} />
      {TPS.map(t => <Tp key={t.k} at={t.at} label={t.label} on={probeAt === t.k} onPick={onProbe ? () => onProbe(t.k) : undefined} />)}
      <text className="k-lbl" x={52} y={178}>black probe on − (ground)</text>
    </Scene>
  );
}

export const openCircuit: LabDef = {
  id: 'open-circuit', version: 1, title: 'Find the break in a circuit', minutes: 10, stage: 0, stageLink: 's1',
  objective: 'Explain why current needs a closed loop, and use a voltmeter to find where a loop is broken.',
  prerequisites: ['What a battery, switch, resistor and LED are'],
  concepts: ['closed-loop', 'voltage-reference', 'fault-finding'],
  misconceptions: ['open-switch-has-zero-volts', 'current-used-up-by-parts'],
  equipmentFree: 'All in the simulator. With a kit: a 9 V battery, switch, 470 Ω resistor, LED and a multimeter on its 20 V range.',
  accessibility: 'Every probe point is a button you can reach with Tab and press with Enter; readings are announced.',
  fidelity: MNA_FIDELITY,
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, q: 'The switch is open, so the LED is off. What does a voltmeter read across the open switch (from A to B)?', correct: '9',
      options: [{ k: '0', label: '0 V', note: 'no current, no voltage' }, { k: '9', label: '9 V', note: 'the whole battery' }, { k: '4.5', label: 'About 4.5 V', note: 'half of it' }],
      scene: () => <LoopScene closed={false} bright={0} label="9 V battery, open switch, 470 Ω resistor and LED in a loop." /> },
    { kind: 'experiment', title: 'Measure', task: 'Black probe stays on ground. Tap the points to move the red probe. Try it with the switch open and closed.',
      start: { closed: false, at: 'tp2' },
      controls: [{ key: 'closed', label: 'Switch', options: [{ v: false, label: 'Open' }, { v: true, label: 'Closed' }] }],
      probes: { key: 'at' },
      scene: (v: Vals, set) => <LoopScene closed={!!v.closed} probeAt={String(v.at)} onProbe={k => set('at', k)} bright={v.closed ? 1 : 0} label={`Switch ${v.closed ? 'closed' : 'open'}, red probe on point ${tp(String(v.at)).label}.`} />,
      measure: v => {
        const r = probe(!!v.closed, null, String(v.at));
        return { readouts: [[`Point ${tp(String(v.at)).label} to ground`, fmtV(r), true], ['LED current', fmtmA(current(!!v.closed))]] };
      },
      mustSee: [
        { label: 'Probe after the open switch (B, C, D or E)', when: v => !v.closed && ['tp2', 'tp3', 'tp4', 'tp5'].includes(String(v.at)) },
        { label: 'Probe before the open switch (A)', when: v => !v.closed && v.at === 'tp1' },
        { label: 'Close the switch and probe D', when: v => !!v.closed && v.at === 'tp4' },
      ],
      result: () => `Open: everything on the battery's side of the gap reads ${V} V, everything after it reads about 0 V, so the full ${V} V sits across the gap. Closed: current flows and the voltage drops a little across each part.` },
    { kind: 'explain', title: 'Why', plain: `With the loop broken, no current flows. With no current, a resistor drops no voltage (V = I × R, and I = 0), so every point still joined to the + terminal sits at the full ${V} V and every point joined to − sits at 0 V. The whole battery voltage appears across the break. To find a break, probe along the loop: the reading jumps from ${V} V to about 0 V across the broken part.`,
      misconception: { ifPredicted: '0', text: '"No current, so no voltage" is the most common first guess. Voltage is a difference in push between two points; it is there whether or not anything flows.' },
      maths: ['Ohm\'s law for each part: V = I × R. With I = 0 every resistor drops 0 V.', `Around the loop the drops add up to the battery voltage (Kirchhoff's voltage law). If the parts drop 0 V, the gap must drop all ${V} V.`, 'The meter itself is 10 MΩ, so it draws about a microamp. That tiny current is why a point beyond an LED can still read a few volts: the LED conducts just enough to pass it.'] },
    { kind: 'challenge', title: 'Find the broken wire', liveReadouts: true,
      make: s => { const r = rng(s); return { broken: pick(r, [...WIRES]), at: 'tp1', probes: 0 }; },
      prompt: () => <>The switch is closed but the LED stays dark: one of the four jumper wires is broken inside. Probe the points, then say which wire it is.</>,
      start: () => ({ at: 'tp1', answer: 'w1' }),
      controls: () => [
        { key: 'at', label: 'Red probe on', kind: 'segmented', options: TPS.map(t => ({ v: t.k, label: t.label })) },
        { key: 'answer', label: 'Broken wire', options: [{ v: 'w1', label: '+ to A' }, { v: 'w2', label: 'B to C' }, { v: 'w3', label: 'D to E' }, { v: 'w4', label: 'F to −' }] },
      ],
      scene: (p, v, _c, set) => {
        const r = probe(true, p.broken as W, String(v.at));
        return <>
          <LoopScene closed bright={0} probeAt={String(v.at)} onProbe={k => set('at', k)} label={`Switch closed, LED dark, red probe on ${tp(String(v.at)).label}.`} />
          <div className="lab-read"><div className="big"><dt>Point {tp(String(v.at)).label} to ground</dt><dd>{fmtV(r)}</dd></div></div>
        </>;
      },
      grade: (p, v) => v.answer === p.broken
        ? { ok: true, title: 'Found it', msg: 'The reading jumps from 9 V to about 0 V across that wire, and nowhere else. Swap the wire and the LED lights.' }
        : { ok: false, title: 'Not that one', msg: 'Measure on both sides of that wire. A good wire reads the same voltage at both ends.' },
      hints: () => ['With the loop broken there is no current, so good wires and resistors drop no voltage.', 'Every point before the break reads 9 V (or close to it); every point after it reads near 0 V.', 'Probe A, B, C… in order. The break is just before the first point that reads near 0 V. If every point reads high, it is the last wire, back to −.'],
      worked: p => { const order = ['bp', 'tp1', 'tp2', 'tp3', 'tp4', 'tp5', 'tp6']; return `Here the readings were ${order.map(k => `${tp(k).label} ${fmtV(probe(true, p.broken as W, k))}`).join(', ')}. The broken wire is ${{ w1: '+ to A', w2: 'B to C', w3: 'D to E', w4: 'F to −' }[p.broken as W]}.`; } },
    { kind: 'choice', title: 'New situation', evidence: 'transfer', button: 'Check',
      q: 'A different 12 V loop has three resistors and no current. Black probe on ground, the meter reads: A 12 V, B 12 V, C 12 V, D 0 V, E 0 V. Where is the break?', correct: 'CD',
      options: [{ k: 'AB', label: 'Between A and B' }, { k: 'BC', label: 'Between B and C' }, { k: 'CD', label: 'Between C and D' }, { k: 'DE', label: 'Between D and E' }],
      after: 'The reading drops from 12 V to 0 V between C and D, so the break is there. Points that still read 12 V are joined to + through parts carrying no current.' },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does the whole battery voltage appear across an open switch?', nudge: 'Close. Try linking "no current" to "no voltage drop across the other parts".',
      mention: [/current|flow|amp/i, /drop|volt|push|across/i],
      model: 'With the loop open no current flows, so the other parts drop no voltage, which leaves the whole battery voltage across the gap.' },
  ],
  sources: [
    { label: 'Kirchhoff\'s voltage law and Ohm\'s law (any introductory circuits text, e.g. OpenStax University Physics Vol. 2, ch. 10)', href: 'https://openstax.org/books/university-physics-volume-2/pages/10-3-kirchhoffs-rules' },
    { label: 'Meter model: 10 MΩ input on the DC voltage ranges, as on common DT-9205A-style meters (src/engine/solver.ts meterSource)' },
  ],
  limitations: ['Ideal wires and an ideal 9 V source (10 mΩ internal resistance).', 'The LED is a straight-line model (no current below 2.0 V, then 10 Ω).', 'A real broken wire can be intermittent: here it is cleanly open.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Closed loop lights the LED (≈ 14.8 mA)', holds: () => Math.abs(current(true) - (9 - 2) / (470 + 10 + 0.01)) < 1e-4 },
    { claim: 'Open switch: no current', holds: () => current(false) < 1e-7 },
    { claim: 'Open switch: the meter reads ≈ 9 V before the gap (A) and ≈ 0 V after it (B)', holds: () => Math.abs(probe(false, null, 'tp1') - 9) < 0.02 && Math.abs(probe(false, null, 'tp2')) < 0.05 },
    { claim: 'For each broken wire, the reading drops below 1 V only after that wire', holds: () => WIRES.every(w => {
      const order = ['bp', 'tp1', 'tp2', 'tp3', 'tp4', 'tp5', 'tp6'];
      const after: Record<W, string> = { w1: 'tp1', w2: 'tp3', w3: 'tp5', w4: '' };
      const firstLow = order.find(k => probe(true, w, k) < 1) ?? '';
      return firstLow === after[w];
    }) },
  ],
};
