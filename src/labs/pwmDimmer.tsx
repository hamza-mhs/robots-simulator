// Stage 6: analogWrite() switches a pin fully on and off; the average sets the brightness.
import { MCU_FIDELITY } from '../content/fidelity';
import { P, fmtV, fmtmA, near, opts, pick, rng, run } from './circuit';
import { Gnd, Led, Resistor, Scene, Wire } from './Sch';
import type { LabDef } from './types';

const PIN = 9, R = 220;
const parts = () => [P('uno', [], {}, 'uno'), P('wire', ['uno:D9', 'a:5'], {}, 'w'), P('resistor', ['b:5', 'b:9'], { ohms: R }, 'r'), P('led', ['c:9', 'c:13'], { color: 'green' }, 'led'), P('wire', ['d:13', 'uno:GND1'], {}, 'g')];
const memo = new Map<number, { i: number; v: number }>();
/** Average LED current and pin voltage at a duty (0–255), from the solver's PWM phase averaging. */
export function avg(duty: number) {
  if (memo.has(duty)) return memo.get(duty)!;
  const { res } = run(parts(), 0.02, { mcu: { mode: { [PIN]: 'out' }, out: { [PIN]: duty } } });
  const out = { i: Math.abs(res.parts.led.i), v: duty / 255 * (res.mcu?.v5 ?? 5) };
  memo.set(duty, out);
  return out;
}
const DUTIES = Array.from({ length: 33 }, (_, k) => Math.min(255, k * 8));

function Wave({ duty }: { duty: number }) {
  const w = duty / 255, per = 70, x0 = 40;
  let d = `M${x0} 70`;
  for (let k = 0; k < 4; k++) { const a = x0 + k * per; d += ` V${w > 0 ? 30 : 70} H${a + w * per} V70 H${a + per}`; }
  return (
    <g>
      <path className="k-wire dim" d={`M${x0} 30 H320 M${x0} 70 H320`} />
      <path className="k-curve" d={d} />
      <path className="k-curve old" d={`M${x0} ${70 - 40 * w} H320`} />
      <text className="k-lbl" x={34} y={34} textAnchor="end">5 V</text><text className="k-lbl" x={34} y={74} textAnchor="end">0 V</text>
      <text className="k-lbl" x={320} y={70 - 40 * w - 6} textAnchor="end">average {fmtV(avg(duty).v)}</text>
    </g>
  );
}
function DimScene({ duty, show = true }: { duty: number; show?: boolean }) {
  const a = avg(duty);
  return (
    <Scene label={`analogWrite(${PIN}, ${duty}): the pin is on ${Math.round(duty / 2.55)} % of the time; average LED current ${fmtmA(a.i)}.`} h={210}>
      <Wave duty={duty} />
      <rect x={20} y={110} width={70} height={60} rx={8} className="k-part" />
      <text className="k-lbl" x={55} y={137} textAnchor="middle">Uno</text><text className="k-lbl" x={55} y={155} textAnchor="middle">D9</text>
      <Wire d="M90 140 H130 M190 140 H230 M290 140 V170" />
      <Resistor a={[130, 140]} b={[190, 140]} label="220 Ω" />
      <Led a={[230, 140]} b={[290, 140]} bright={show ? Math.min(1, a.i / 0.012) : 0} />
      <Gnd at={[290, 170]} />
    </Scene>
  );
}

export const pwmDimmer: LabDef = {
  id: 'pwm-dimmer', version: 1, title: 'Dimming with PWM', minutes: 10, stage: 6, stageLink: 's3',
  objective: 'Explain how analogWrite() dims an LED by switching, and pick a duty cycle for a target average current.',
  prerequisites: ['LED and resistor', 'digitalWrite()'],
  concepts: ['pwm', 'duty-cycle', 'average-value'],
  misconceptions: ['analogwrite-outputs-analog-voltage', 'pwm-removes-need-for-resistor'],
  equipmentFree: 'All in the simulator. With a kit: Uno, LED and 220 Ω on pin 9; a meter on DC volts shows the average.',
  accessibility: 'Duty, average voltage and current are printed; the waveform is a supplement.',
  fidelity: { ...MCU_FIDELITY, limits: [...MCU_FIDELITY.limits, 'PWM is solved as the time-average of its on and off phases, not cycle by cycle'] },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'quarter',
      q: 'analogWrite(9, 255) gives the LED about 12 mA. Change it to analogWrite(9, 64). The LED\'s average current will be about…',
      options: [{ k: 'quarter', label: 'A quarter (about 3 mA)' }, { k: 'half', label: 'Half' }, { k: 'same', label: 'The same, but flickering' }],
      scene: () => <DimScene duty={255} /> },
    { kind: 'experiment', title: 'Measure', task: 'Slide the analogWrite value. Watch the waveform and the average.',
      start: { duty: 255 },
      controls: [{ key: 'duty', label: 'analogWrite(9, …)', options: opts(DUTIES, d => String(d)) }],
      scene: v => <DimScene duty={+v.duty} />,
      measure: v => { const a = avg(+v.duty); return { readouts: [['Average LED current', fmtmA(a.i), true], ['On for', Math.round(+v.duty / 2.55) + ' %'], ['Average pin voltage', fmtV(a.v)]] }; },
      mustSee: [{ label: '255', when: v => v.duty === 255 }, { label: '64', when: v => v.duty === 64 }, { label: '0', when: v => v.duty === 0 }],
      result: () => `255: ${fmtmA(avg(255).i)}. 64: ${fmtmA(avg(64).i)}, a quarter. The pin is never "half on": it's fully on a quarter of the time.` },
    { kind: 'explain', title: 'Why', plain: 'An Uno pin can only be fully on (5 V) or off. analogWrite() switches it about 490 times a second (980 on pins 5 and 6), and the number sets the fraction of each cycle it\'s on: 64 out of 255 is a quarter. That\'s far too fast to see, so your eye averages it. While it\'s on, the full current flows, so the LED still needs its resistor.',
      misconception: { ifPredicted: 'same', text: 'At 490 Hz the flicker is invisible, but the average really drops: a quarter of the time on is a quarter of the average current.' },
      maths: ['Average = on-value × duty, with duty = value / 255.', '64 / 255 ≈ 25 %: about 12 mA × 0.25 ≈ 3 mA average.', 'Eyes respond roughly logarithmically, so 25 % current looks brighter than "a quarter". Smooth fades use a curve, not a straight line.'] },
    { kind: 'challenge', title: 'Hit a brightness',
      make: s => ({ target: pick(rng(s), [0.002, 0.003, 0.004, 0.005, 0.006]) }),
      prompt: p => <>Make the LED\'s <b>average current {fmtmA(+p.target)} (± 15 %)</b>.</>,
      controls: () => [{ key: 'duty', label: 'analogWrite(9, …)', options: opts(DUTIES, d => String(d)) }],
      start: () => ({ duty: 0 }),
      scene: (_p, v, checked) => <DimScene duty={+v.duty} show={checked} />,
      grade: (p, v) => { const i = avg(+v.duty).i; return near(i, +p.target, 0.15) ? { ok: true, title: 'Right on', msg: `analogWrite(9, ${v.duty}) gives ${fmtmA(i)} on average.` } : { ok: false, title: i > +p.target ? 'Too bright' : 'Too dim', msg: `${v.duty} gives ${fmtmA(i)}. ${i > +p.target ? 'Lower' : 'Raise'} the value.` }; },
      hints: () => ['The average current is a fraction of the full-on current.', `Fully on (255) the LED takes about ${fmtmA(avg(255).i)}.`, 'value ≈ 255 × target ÷ full-on current.'],
      worked: p => { const ok = DUTIES.filter(d => near(avg(d).i, +p.target, 0.15)); return `Values ${ok.join(', ')} give about ${fmtmA(+p.target)}.`; } },
    { kind: 'numeric', title: 'New situation', unit: 'V', placeholder: 'e.g. 2.5', q: 'analogWrite(pin, 191) on a 5 V Uno pin. What average voltage does a meter on DC volts read?',
      grade: n => (n >= 3.6 && n <= 3.9) ? { ok: true, title: 'Correct', msg: '191 / 255 ≈ 75 %, and 75 % of 5 V ≈ 3.75 V.' }
        : near(n, 191, 0.01) ? { ok: false, title: 'That\'s the setting', msg: '191 is the duty out of 255, not volts.' }
        : near(n, 1.25, 0.05) ? { ok: false, title: 'Upside down', msg: 'That\'s the off fraction. 191 / 255 is the fraction it\'s ON.' }
        : near(n, 0.75, 0.05) ? { ok: false, title: 'Almost', msg: '75 % is right; now multiply by 5 V.' }
        : { ok: false, title: 'Not quite', msg: 'Average = 5 V × value / 255.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: how does analogWrite() make an LED dimmer?', nudge: 'Close. Mention switching on and off, and the fraction of time.',
      mention: [/on|off|switch|pulse|flick/i, /average|time|fraction|duty|percent|%/i], model: 'It switches the pin fully on and off very fast, and the fraction of time it\'s on sets the average current, which our eyes see as brightness.' },
  ],
  sources: [{ label: 'Arduino reference: analogWrite() (490 Hz on most Uno pins, 980 Hz on 5 and 6)', href: 'https://docs.arduino.cc/language-reference/en/functions/analog-io/analogWrite/' }, { label: 'ATmega328P datasheet, Timer/Counter PWM modes' }],
  limitations: ['PWM is solved as an average of the on and off phases; ripple and edges are not simulated.', 'The pin has about 25 Ω output resistance in the model, so full-on is ~11.8 mA, not the 13 mA the LED formula alone gives.', 'Perceived brightness is not modelled: the lab reports current.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'Average current is proportional to the duty (within 2 % of full-on × duty/255)', holds: () => DUTIES.filter(d => d >= 16 && d < 255).every(d => near(avg(d).i, avg(255).i * d / 255, 0.02)) },
    { claim: 'Duty 0 gives no current', holds: () => avg(0).i < 1e-6 },
    { claim: 'Full on matches the DC LED model with the pin\'s ~25 Ω output resistance: (5 − 2.0) / (220 + 10 + 25) ≈ 11.8 mA (± 3 %)', holds: () => near(avg(255).i, 3 / 255, 0.03) },
  ],
};
