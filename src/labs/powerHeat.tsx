// Stage 1: power and heating. On a fixed supply, a smaller resistor draws more current and runs hotter.
import { MNA_FIDELITY } from '../content/fidelity';
import { P, dc, e12, fmtOhm, fmtW, fmtmA, opts, pick, rng, run } from './circuit';
import { Battery, Flow, Gnd, Resistor, Scene, Wire } from './Sch';
import type { LabDef, Measured, Vals } from './types';

const RATING = 0.25;
export const heater = (V: number, R: number) => [P('battery', ['tp:1', 'tn:1'], { volts: V, rint: 0.01 }, 'bat'), P('resistor', ['tp:5', 'tn:5'], { ohms: R, watts: RATING }, 'r')];
export const heat = (V: number, R: number) => { const r = dc(heater(V, R)).parts.r; return { p: Math.abs(r.p), i: Math.abs(r.i) }; };

function HeaterScene({ V, R, p }: { V: number; R: number; p: number }) {
  return (
    <Scene label={`${V} V across a ${fmtOhm(R)} quarter-watt resistor, dissipating ${fmtW(p)}.`} h={190}>
      <Wire d="M90 72 V40 H250 V75 M250 135 V160 H90 V118" />
      <Flow d="M90 72 V40 H250 V160 H90 Z" ma={(p / Math.max(V, 0.1)) * 1000} />
      <Battery at={[90, 100]} v={V} />
      <Resistor a={[250, 75]} b={[250, 135]} label={<>{fmtOhm(R)} · ¼ W</>} hot={p / RATING} />
      <Gnd at={[90, 160]} />
      <text className="k-lbl" x={250} y={182} textAnchor="middle">{p > RATING ? 'too hot' : p > RATING / 2 ? 'warm' : 'cool'}</text>
    </Scene>
  );
}
const measure = (v: Vals): Measured => {
  const { p, i } = heat(+v.V, +v.R);
  return {
    readouts: [['Heat (power)', fmtW(p), true], ['Current', fmtmA(i)], ['Rating', '250 mW']],
    warn: p > RATING ? `${fmtW(p)} is over the ¼ W rating. A real one gets too hot to touch, darkens and can burn open.` : undefined,
    good: p <= RATING / 2 ? 'At or under half the rating: comfortably cool.' : undefined,
  };
};

export const powerHeat: LabDef = {
  id: 'power-heat', version: 1, title: 'Why resistors get hot', minutes: 10, stage: 1, stageLink: 's1',
  objective: 'Predict how a resistor\'s heat changes with its resistance on a fixed supply, and pick a part that stays within its power rating.',
  prerequisites: ['Ohm\'s law (I = V / R)'],
  concepts: ['power', 'joule-heating', 'power-rating'],
  misconceptions: ['bigger-resistor-always-hotter', 'resistance-consumes-current'],
  equipmentFree: 'All in the simulator. With a kit: don\'t try the burn test; a ¼ W resistor at 1.7 W can reach well over 100 °C.',
  accessibility: 'Heat is shown as a number and a word (cool / warm / too hot), not only as colour.',
  fidelity: { ...MNA_FIDELITY, limits: [...MNA_FIDELITY.limits, 'Burn-out is a stress timer (about 0.6 s above 2.5× rating), not a thermal model'] },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'double',
      q: 'Same 9 V supply. Swap the 470 Ω resistor for a 220 Ω one (about half). The heat in the resistor will…',
      options: [{ k: 'half', label: 'About halve', note: 'less resistance, less heat' }, { k: 'same', label: 'Stay the same' }, { k: 'double', label: 'About double', note: 'more current' }],
      scene: () => <HeaterScene V={9} R={470} p={heat(9, 470).p} /> },
    { kind: 'experiment', title: 'Measure', task: 'Change the supply and the resistor. Watch the power: a ¼ W resistor is rated for 250 mW.',
      start: { V: 9, R: 470 },
      controls: [{ key: 'V', label: 'Supply', options: opts([3, 5, 9, 12], v => v + ' V') }, { key: 'R', label: 'Resistor', options: opts(e12(22, 2200), fmtOhm) }],
      scene: v => <HeaterScene V={+v.V} R={+v.R} p={heat(+v.V, +v.R).p} />, measure,
      mustSee: [{ label: '9 V with 470 Ω', when: v => v.V === 9 && v.R === 470 }, { label: '9 V with 220 Ω', when: v => v.V === 9 && v.R === 220 }, { label: 'Any setting over 250 mW', when: v => heat(+v.V, +v.R).p > RATING }],
      result: () => `At 9 V: 470 Ω makes ${fmtW(heat(9, 470).p)}; 220 Ω makes ${fmtW(heat(9, 220).p)}. About half the resistance, about double the heat, and now it's over the rating.` },
    { kind: 'explain', title: 'Why', plain: 'Power is voltage times current: P = V × I. On a fixed supply the voltage across the resistor doesn\'t change, but halving the resistance doubles the current (I = V / R), so the heat doubles too. Put together: P = V² / R. That\'s why a small resistor straight across a battery is the hottest thing on the board.',
      misconception: { ifPredicted: 'half', text: 'Less resistance means less heat only when the current is fixed (P = I² × R), for example a resistor in series with something else that sets the current. Across a fixed voltage it\'s the other way round.' },
      maths: ['P = V × I, and I = V / R, so P = V² / R.', '9 V across 470 Ω: 81 / 470 ≈ 172 mW. Across 220 Ω: 81 / 220 ≈ 368 mW.', 'Designers usually keep a resistor at or below half its rating (here 125 mW) so it runs cool and lasts.'] },
    { kind: 'challenge', title: 'Pick a safe resistor',
      make: s => { const r = rng(s); return { V: pick(r, [5, 6, 9, 12]) }; },
      prompt: p => <>A <b>{p.V} V</b> supply and a ¼ W resistor straight across it. Pick a value that keeps it at or under <b>half its rating (125 mW)</b> while still letting at least <b>5 mA</b> flow.</>,
      controls: () => [{ key: 'R', label: 'Resistor', options: opts(e12(47, 4700), fmtOhm) }],
      start: () => ({ R: 47 }),
      scene: (p, v, checked) => <HeaterScene V={+p.V} R={+v.R} p={checked ? heat(+p.V, +v.R).p : 0} />,
      grade: (p, v) => {
        const { p: w, i } = heat(+p.V, +v.R);
        const ro: [string, string, boolean?][] = [['Heat', fmtW(w), true], ['Current', fmtmA(i)]];
        if (w > 0.125) return { ok: false, title: 'Too hot', msg: `${fmtOhm(+v.R)} makes ${fmtW(w)}. Pick a bigger resistor.`, readouts: ro };
        if (i < 0.005) return { ok: false, title: 'Too little current', msg: `Only ${fmtmA(i)}. Pick a smaller resistor.`, readouts: ro };
        return { ok: true, title: 'Safe', msg: `${fmtOhm(+v.R)} makes ${fmtW(w)} with ${fmtmA(i)} flowing.`, readouts: ro };
      },
      hints: p => ['Heat depends on the voltage across the resistor and on its resistance.', 'P = V² / R. Half of ¼ W is 0.125 W.', `R must be at least ${p.V}² / 0.125 = ${Math.round(+p.V * +p.V / 0.125)} Ω, and at most ${p.V} / 0.005 = ${Math.round(+p.V / 0.005)} Ω for 5 mA.`],
      worked: p => { const ok = e12(47, 4700).filter(R => { const h = heat(+p.V, R); return h.p <= 0.125 && h.i >= 0.005; }); return `Any of ${ok.map(fmtOhm).join(', ')} works at ${p.V} V.`; } },
    { kind: 'choice', title: 'Spot the danger', button: 'Switch on',
      q: 'Someone puts a 47 Ω ¼ W resistor straight across a 9 V battery. Within a few seconds it…', correct: 'burn',
      options: [{ k: 'warm', label: 'Gets slightly warm' }, { k: 'burn', label: 'Overheats and burns out' }, { k: 'none', label: 'Nothing: resistors can\'t overheat' }],
      reveal: () => { const { p } = heat(9, 47); const r = run(heater(9, 47), 2); return { readouts: [['Heat', fmtW(p), true], ['Rating', '250 mW'], ['After 2 s', r.st.damage.r ? 'burnt out' : 'intact']] }; },
      after: '9² / 47 ≈ 1.7 W, almost seven times the rating. In the simulator it burns out in under a second; a real one smokes, darkens and usually fails open.' },
    { kind: 'numeric', title: 'New situation', unit: 'mW', placeholder: 'e.g. 120', q: 'A 5 V USB supply feeds a 100 Ω resistor. How much power does the resistor turn into heat?',
      grade: n => {
        if (Math.abs(n - 250) <= 12.5) return { ok: true, title: 'Correct', msg: '5² / 100 = 0.25 W = 250 mW. Right at a ¼ W part\'s limit: pick a ½ W resistor or a bigger value.' };
        if (Math.abs(n - 50) <= 3) return { ok: false, title: 'That\'s the current', msg: '5 V / 100 Ω = 50 mA is the current. Power is V × I = 5 × 0.05.' };
        if (Math.abs(n - 0.25) < 0.02) return { ok: false, title: 'Check the units', msg: '0.25 W is right, but the box is in milliwatts: 0.25 W = 250 mW.' };
        if (Math.abs(n - 500) <= 25) return { ok: false, title: 'Check the formula', msg: 'P = V² / R = 25 / 100.' };
        return { ok: false, title: 'Not quite', msg: 'Use P = V² / R with V = 5 and R = 100, then convert watts to milliwatts.' };
      } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does a smaller resistor on the same supply get hotter?', nudge: 'Close. Try connecting the smaller resistance to the current, and the current to the heat.',
      mention: [/current|amp|flow/i, /heat|hot|power|watt/i], model: 'On a fixed voltage a smaller resistance lets more current through, and power is voltage times current, so it turns more energy into heat.' },
  ],
  sources: [{ label: 'Joule heating, P = VI = I²R = V²/R (OpenStax University Physics Vol. 2, §9.5)', href: 'https://openstax.org/books/university-physics-volume-2/pages/9-5-electrical-energy-and-power' }, { label: 'Derating to ~50 % of rated power is common practice; see e.g. Vishay "Resistor power rating and derating" application notes' }],
  limitations: ['Ideal supply (10 mΩ internal resistance).', 'No temperature model: the resistance doesn\'t change as it heats.', 'Burn-out uses a time-over-threshold rule, not real thermal mass.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Power matches V²/R within 0.5 % across supplies and E12 values', holds: () => [3, 5, 9, 12].every(V => e12(22, 2200).every(R => Math.abs(heat(V, R).p - V * V / R) <= 0.005 * V * V / R)) },
    { claim: 'Halving R on a fixed supply doubles the heat (470 → 235 Ω, within 1 %)', holds: () => Math.abs(heat(9, 235).p / heat(9, 470).p - 2) < 0.02 },
    { claim: '47 Ω across 9 V burns out within 2 s', holds: () => run(heater(9, 47), 2).st.damage.r === 'burnt' },
    { claim: '4.7 kΩ across 12 V stays under 125 mW and intact', holds: () => heat(12, 4700).p < 0.125 && !run(heater(12, 4700), 2).st.damage.r },
  ],
};
