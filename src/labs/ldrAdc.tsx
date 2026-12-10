// Stage 6: a light-dependent resistor in a divider turns light into a voltage the ADC can read.
import { MCU_FIDELITY } from '../content/fidelity';
import { ldrOhms } from '../engine/parts';
import { P, dc, e12, fmtOhm, fmtV, near, opts, pick, rng } from './circuit';
import { Dot, Gnd, Ldr, Resistor, Scene, Wire } from './Sch';
import type { LabDef } from './types';

export function sensor(lux: number, R: number, ldrOnTop = true) {
  const top = ldrOnTop ? P('ldr', ['uno:5V', 'a:10'], { lux }, 'ldr') : P('resistor', ['uno:5V', 'a:10'], { ohms: R }, 'r');
  const bot = ldrOnTop ? P('resistor', ['b:10', 'uno:GND2'], { ohms: R }, 'r') : P('ldr', ['b:10', 'uno:GND2'], { lux }, 'ldr');
  const res = dc([P('uno', [], {}, 'uno'), top, bot, P('wire', ['c:10', 'uno:A0'], {}, 'w')]);
  const v = res.mcu?.pinV[14] ?? 0;
  return { v, adc: Math.max(0, Math.min(1023, Math.round((v / 5) * 1023))), rldr: ldrOhms(lux) };
}
const LUX = [10, 100, 300, 1000, 10000];
const luxName = (l: number) => ({ 10: 'Dim room (10 lx)', 100: 'Living room (100 lx)', 300: 'Office (300 lx)', 1000: 'Overcast day (1000 lx)', 10000: 'Daylight (10 000 lx)' } as Record<number, string>)[l] ?? l + ' lx';
const FIXED = e12(100, 1000000).filter(R => [1, 2.2, 4.7].some(m => near(R / Math.pow(10, Math.floor(Math.log10(R))), m, 0.01)));
const swing = (lo: number, hi: number, R: number) => sensor(hi, R).adc - sensor(lo, R).adc;
const bestSwing = (lo: number, hi: number) => Math.max(...FIXED.map(R => swing(lo, hi, R)));

function LdrScene({ lux, R, top }: { lux: number; R: number; top: boolean }) {
  const s = sensor(lux, R, top);
  return (
    <Scene label={`5 V, ${top ? 'LDR on top and ' + fmtOhm(R) + ' below' : fmtOhm(R) + ' on top and the LDR below'}, at ${luxName(lux)}: A0 reads ${s.adc}.`} h={200}>
      <text className="k-v" x={160} y={22} textAnchor="middle">5 V</text>
      <Wire d="M160 28 V40 M160 160 V172" />
      {top ? <Ldr a={[160, 40]} b={[160, 100]} label={<>LDR {fmtOhm(s.rldr)}</>} side={-1} /> : <Resistor a={[160, 40]} b={[160, 100]} label={fmtOhm(R)} side={-1} />}
      {top ? <Resistor a={[160, 100]} b={[160, 160]} label={fmtOhm(R)} side={-1} /> : <Ldr a={[160, 100]} b={[160, 160]} label={<>LDR {fmtOhm(s.rldr)}</>} side={-1} />}
      <Dot at={[160, 100]} /><Wire d="M160 100 H240" />
      <rect x={240} y={80} width={80} height={40} rx={8} className="k-part" />
      <text className="k-lbl" x={280} y={98} textAnchor="middle">A0</text><text className="k-v" x={280} y={113} textAnchor="middle">{s.adc}</text>
      <Gnd at={[160, 172]} />
      <circle cx={36} cy={42} r={6 + 10 * Math.log10(lux) / 4} fill="#ffd36b" opacity={0.2 + 0.6 * Math.log10(lux) / 4} />
      <text className="k-lbl" x={36} y={80} textAnchor="middle">{lux} lx</text>
    </Scene>
  );
}

export const ldrAdc: LabDef = {
  id: 'ldr-adc', version: 1, title: 'A light sensor and the ADC', minutes: 12, stage: 6, stageLink: 's3',
  objective: 'Predict how a light-dependent resistor in a divider changes analogRead(), and choose a fixed resistor for the best range.',
  prerequisites: ['Voltage dividers', 'analogRead()'],
  concepts: ['adc', 'sensor-divider', 'resolution'],
  misconceptions: ['analogread-measures-resistance', 'any-fixed-resistor-works'],
  equipmentFree: 'All in the simulator. With a kit: an LDR (GL5528-type), resistors, an Uno and the serial monitor.',
  accessibility: 'Every reading is printed; the light circle is decoration.',
  fidelity: { ...MCU_FIDELITY, limits: [...MCU_FIDELITY.limits, 'LDR: R = 10 kΩ × (lux / 10)^−0.75, a typical GL55-series curve; real parts vary ±50 % and respond slowly in the dark'] },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'up',
      q: 'The LDR is on top, a 10 kΩ resistor below, and A0 reads the middle. Shine more light on it. analogRead(A0) will…',
      options: [{ k: 'up', label: 'Go up' }, { k: 'down', label: 'Go down' }, { k: 'same', label: 'Stay the same', note: 'the ADC reads volts, not light' }],
      scene: () => <LdrScene lux={100} R={10000} top /> },
    { kind: 'experiment', title: 'Measure', task: 'Change the light, the fixed resistor and which way round they are.',
      start: { lux: 100, R: 10000, top: true },
      controls: [{ key: 'lux', label: 'Light', options: LUX.map(l => ({ v: l, label: l.toLocaleString('en-GB') + ' lx' })), kind: 'slider' }, { key: 'R', label: 'Fixed resistor', options: opts([1000, 10000, 100000], fmtOhm) }, { key: 'top', label: 'LDR', options: [{ v: true, label: 'On top' }, { v: false, label: 'On the bottom' }] }],
      scene: v => <LdrScene lux={+v.lux} R={+v.R} top={!!v.top} />,
      measure: v => { const s = sensor(+v.lux, +v.R, !!v.top); return { readouts: [['analogRead(A0)', String(s.adc), true], ['A0 voltage', fmtV(s.v)], ['LDR resistance', fmtOhm(s.rldr)]] }; },
      mustSee: [{ label: 'Dim room, LDR on top, 10 kΩ', when: v => v.lux === 10 && v.R === 10000 && !!v.top }, { label: 'Daylight, LDR on top, 10 kΩ', when: v => v.lux === 10000 && v.R === 10000 && !!v.top }, { label: 'LDR on the bottom', when: v => !v.top }],
      result: () => `LDR on top with 10 kΩ: ${sensor(10, 10000).adc} in a dim room, ${sensor(10000, 10000).adc} in daylight. Swap them and the reading falls with light instead.` },
    { kind: 'explain', title: 'Why', plain: 'An LDR\'s resistance falls as light rises: about 10 kΩ in a dim room, a few hundred ohms in daylight. With the LDR on top of a divider, less resistance on top means a bigger share of the 5 V for the bottom resistor, so A0 rises. The ADC turns that voltage into a number: 0 for 0 V, 1023 for 5 V. The fixed resistor decides which light levels get the most range. A good choice is close to the LDR\'s resistance in the middle of the range you care about.',
      misconception: { ifPredicted: 'same', text: 'The ADC does read volts, but the divider turns the LDR\'s resistance into a voltage. That\'s the whole trick of a sensor divider.' },
      maths: ['V_A0 = 5 V × R_fixed / (R_LDR + R_fixed) (LDR on top).', 'analogRead = round(V_A0 / 5 V × 1023): about 4.9 mV per step.', 'For two light levels with LDR resistances R₁ and R₂, the biggest change comes from R_fixed ≈ √(R₁ × R₂).'] },
    { kind: 'challenge', title: 'Get the most range',
      make: s => { const r = rng(s); return { lo: pick(r, [10, 100]), hi: pick(r, [1000, 10000]) }; },
      prompt: p => <>Your robot must tell <b>{luxName(+p.lo)}</b> from <b>{luxName(+p.hi)}</b>. With the LDR on top, pick a fixed resistor that gives at least <b>85 %</b> of the biggest possible change in analogRead.</>,
      controls: () => [{ key: 'R', label: 'Fixed resistor', options: opts(FIXED, fmtOhm) }],
      start: () => ({ R: 100 }),
      scene: (p, v) => <LdrScene lux={+p.hi} R={+v.R} top />,
      grade: (p, v) => { const sw = swing(+p.lo, +p.hi, +v.R), best = bestSwing(+p.lo, +p.hi); const ro: [string, string, boolean?][] = [['Change', `${sw} counts`, true], ['Best possible', `${best} counts`]]; return sw >= 0.85 * best ? { ok: true, title: 'Great range', msg: `${fmtOhm(+v.R)}: ${sensor(+p.lo, +v.R).adc} → ${sensor(+p.hi, +v.R).adc}.`, readouts: ro } : { ok: false, title: 'Squashed', msg: `${fmtOhm(+v.R)} only changes ${sw} counts. ${sensor(+p.lo, +v.R).adc > 600 ? 'Both readings are high: try a smaller resistor.' : 'Both readings are low: try a bigger resistor.'}`, readouts: ro }; },
      hints: () => ['If the fixed resistor is much bigger or much smaller than the LDR, the reading barely moves.', 'Aim for a fixed resistor between the LDR\'s two resistances.', 'Use R ≈ √(R_dark × R_bright), with the LDR resistances shown in the experiment.'],
      worked: p => { const ok = FIXED.filter(R => swing(+p.lo, +p.hi, R) >= 0.85 * bestSwing(+p.lo, +p.hi)); return `Here the LDR is ${fmtOhm(ldrOhms(+p.lo))} and ${fmtOhm(ldrOhms(+p.hi))}; √ of their product ≈ ${fmtOhm(Math.sqrt(ldrOhms(+p.lo) * ldrOhms(+p.hi)))}. Good choices: ${ok.map(fmtOhm).join(', ')}.`; } },
    { kind: 'numeric', title: 'New situation', unit: 'counts', placeholder: 'e.g. 1000', q: 'An ESP32 ADC reads 0 to 4095 for 0 to 3.3 V. Ideally, what does it read for 1.65 V?',
      grade: n => (n >= 2000 && n <= 2100) ? { ok: true, title: 'Correct', msg: '1.65 V is half of 3.3 V, so about 2048. (A real ESP32 ADC is noticeably non-linear near its ends; calibrate it.)' }
        : near(n, 512, 0.03) ? { ok: false, title: 'That\'s a 10-bit ADC', msg: 'The Uno reads 0–1023; this one reads 0–4095.' }
        : near(n, 1351, 0.03) ? { ok: false, title: 'Wrong reference', msg: 'The ESP32\'s full scale here is 3.3 V, not 5 V.' }
        : { ok: false, title: 'Not quite', msg: 'reading = V / V_full-scale × 4095.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does more light raise the reading when the LDR is on top?', nudge: 'Close. Link the light to the LDR\'s resistance, and that to the voltage share.',
      mention: [/light|bright|lux/i, /resist|share|volt|divider/i], model: 'More light lowers the LDR\'s resistance, so the fixed resistor below gets a bigger share of the 5 V, and A0 reads a higher voltage.' },
  ],
  sources: [{ label: 'GL55-series photoresistor datasheet: ~8–20 kΩ at 10 lx, γ ≈ 0.7 (e.g. GL5528)' }, { label: 'Arduino reference: analogRead() (10-bit, 0–1023 for 0–5 V on the Uno)', href: 'https://docs.arduino.cc/language-reference/en/functions/analog-io/analogRead/' }, { label: 'Espressif ESP32 ADC documentation (12-bit, non-linear near the ends; use calibration)', href: 'https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/peripherals/adc_oneshot.html' }],
  limitations: ['LDR follows a single power law; real parts vary widely and lag in the dark.', 'The ADC is ideal: no noise, no reference error.', 'A0 draws no current (the real input is about 100 MΩ).'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'LDR on top: the reading rises with light', holds: () => LUX.every((l, i) => i === 0 || sensor(l, 10000).adc > sensor(LUX[i - 1], 10000).adc) },
    { claim: 'LDR on the bottom: the reading falls with light', holds: () => LUX.every((l, i) => i === 0 || sensor(l, 10000, false).adc < sensor(LUX[i - 1], 10000, false).adc) },
    { claim: 'A0 voltage matches 5·R/(R_LDR + R) within 1 %', holds: () => near(sensor(100, 10000).v, 5 * 10000 / (ldrOhms(100) + 10000), 0.01) },
    { claim: 'The best fixed resistor is within a factor of 2.5 of √(R_dark·R_bright)', holds: () => { const best = FIXED.reduce((a, R) => swing(10, 1000, R) > swing(10, 1000, a) ? R : a, FIXED[0]); const g = Math.sqrt(ldrOhms(10) * ldrOhms(1000)); return best / g < 2.5 && g / best < 2.5; } },
  ],
};
