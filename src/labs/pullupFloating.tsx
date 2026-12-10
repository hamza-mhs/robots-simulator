// Stage 6: an unconnected input floats; a pull-up (or pull-down) resistor gives it a known level.
import { MCU_FIDELITY } from '../content/fidelity';
import { runHeadless } from '../sandbox/headless';
import { P, near, pick, rng } from './circuit';
import { Dot, Gnd, Resistor, Scene, Switch, Wire } from './Sch';
import type { LabDef } from './types';

type Mode = 'INPUT' | 'INPUT_PULLUP';
type Ext = 'none' | 'up' | 'down';
const code = (mode: Mode) => `void setup() { pinMode(2, ${mode}); Serial.begin(9600); }\nvoid loop() { Serial.println(digitalRead(2)); delay(20); }\n`;
/** Button between D2 and `to`; optional 10 kΩ external pull-up/down. */
export function wiring(to: 'gnd' | '5v', ext: Ext) {
  const parts = [P('uno', [], {}, 'uno'), P('button', ['d:20', 'd:24'], {}, 'btn'), P('wire', ['a:20', 'uno:D2'], {}, 'wd2'), P('wire', ['a:24', to === 'gnd' ? 'uno:GND2' : 'uno:5V'], {}, 'wb')];
  if (ext === 'up') parts.push(P('resistor', ['b:20', 'uno:5V'], { ohms: 10000 }, 'rp'));
  if (ext === 'down') parts.push(P('resistor', ['b:20', 'uno:GND3'], { ohms: 10000 }, 'rp'));
  return parts;
}
const memo = new Map<string, number[]>();
/** The last 12 digitalRead() values printed by the sketch, from the headless runtime. */
export function readings(mode: Mode, ext: Ext, held: boolean, to: 'gnd' | '5v' = 'gnd'): number[] {
  const k = [mode, ext, held, to].join(':');
  if (memo.has(k)) return memo.get(k)!;
  const r = runHeadless({ parts: wiring(to, ext), code: code(mode), seconds: 0.5, events: held ? [{ t: 0, press: 'btn' }] : [] });
  const out = r.serial.slice(-12).map(Number);
  memo.set(k, out);
  return out;
}
const verdict = (xs: number[]) => xs.every(x => x === 1) ? 'steady 1 (HIGH)' : xs.every(x => x === 0) ? 'steady 0 (LOW)' : 'random 0s and 1s';
const works = (mode: Mode, ext: Ext, to: 'gnd' | '5v') => { const a = readings(mode, ext, false, to), b = readings(mode, ext, true, to); const s = (x: number[]) => x.every(v => v === x[0]); return s(a) && s(b) && a[0] !== b[0]; };

function PinScene({ ext, held, to = 'gnd', mode }: { ext: Ext; held: boolean; to?: 'gnd' | '5v'; mode: Mode }) {
  return (
    <Scene label={`Uno pin D2 (${mode}) with a button to ${to === 'gnd' ? 'ground' : '5 V'}${ext === 'none' ? '' : `, and a 10 kΩ pull-${ext === 'up' ? 'up' : 'down'}`}. Button ${held ? 'held' : 'released'}.`} h={200}>
      <rect x={20} y={60} width={90} height={80} rx={8} className="k-part" />
      <text className="k-lbl" x={65} y={92} textAnchor="middle">Uno</text>
      <text className="k-lbl" x={65} y={110} textAnchor="middle">D2</text>
      <text className="k-pm" x={65} y={126} textAnchor="middle">{mode === 'INPUT_PULLUP' ? 'internal pull-up on' : 'plain input'}</text>
      <Wire d="M110 100 H200" /><Dot at={[200, 100]} />
      <Wire d="M200 100 V120" />
      <Switch a={[200, 120]} b={[200, 168]} closed={held} label={held ? 'held' : 'released'} />
      {to === 'gnd' ? <Gnd at={[200, 168]} /> : <><Wire d="M200 168 V180" /><text className="k-v" x={200} y={194} textAnchor="middle">5 V</text></>}
      {ext !== 'none' && <><Wire d="M200 100 H280 V92" /><Resistor a={[280, 92]} b={[280, 40]} label="10 kΩ" />
        {ext === 'up' ? <text className="k-v" x={280} y={30} textAnchor="middle">5 V</text> : <Gnd at={[280, 40]} />}</>}
    </Scene>
  );
}

export const pullupFloating: LabDef = {
  id: 'pullup-floating', version: 1, title: 'Buttons, pull-ups and floating inputs', minutes: 12, stage: 6, stageLink: 's3',
  objective: 'Predict what an unconnected input reads, and wire a button so the pin always reads a definite level.',
  prerequisites: ['digitalRead()', 'Series resistors'],
  concepts: ['pull-up', 'pull-down', 'floating-input', 'pin-mode'],
  misconceptions: ['unconnected-reads-zero', 'button-alone-is-enough'],
  equipmentFree: 'All in the simulator: the sketch really runs, in the isolated runtime. With a kit: Uno, a push button and a 10 kΩ resistor.',
  accessibility: 'Readings are printed as numbers and summarised in words (steady 1 / steady 0 / random).',
  fidelity: { ...MCU_FIDELITY, limits: [...MCU_FIDELITY.limits, 'A floating input reads a seeded random 0/1 (real pins pick up mains hum and static)', 'Internal pull-up modelled as 35 kΩ (the ATmega328P datasheet gives 20–50 kΩ)'] },
  steps: [
    { kind: 'predict', title: 'Predict', vals: {}, correct: 'random',
      q: 'pinMode(2, INPUT). The button is released and nothing else connects to the pin. digitalRead(2) returns…',
      options: [{ k: 'one', label: 'Always 1' }, { k: 'zero', label: 'Always 0', note: 'nothing connected = nothing' }, { k: 'random', label: 'Random 0s and 1s' }],
      scene: () => <PinScene ext="none" held={false} mode="INPUT" /> },
    { kind: 'experiment', title: 'Test it', task: 'The sketch prints digitalRead(2) every 20 ms. Try the pin mode, an external resistor and the button.',
      start: { mode: 'INPUT', ext: 'none', held: false },
      controls: [
        { key: 'mode', label: 'pinMode', options: [{ v: 'INPUT', label: 'INPUT' }, { v: 'INPUT_PULLUP', label: 'INPUT_PULLUP' }] },
        { key: 'ext', label: 'Extra resistor', options: [{ v: 'none', label: 'None' }, { v: 'up', label: '10 kΩ to 5 V' }] },
        { key: 'held', label: 'Button', options: [{ v: false, label: 'Released' }, { v: true, label: 'Held' }] },
      ],
      scene: v => <PinScene ext={v.ext as Ext} held={!!v.held} mode={v.mode as Mode} />,
      measure: v => { const r = readings(v.mode as Mode, v.ext as Ext, !!v.held); return { readouts: [['Serial monitor', r.join(' '), true], ['Reads', verdict(r)]], warn: verdict(r).startsWith('random') ? 'Floating: the pin isn\'t connected to anything that sets its voltage.' : undefined }; },
      mustSee: [{ label: 'INPUT, no resistor, released', when: v => v.mode === 'INPUT' && v.ext === 'none' && !v.held }, { label: 'INPUT_PULLUP, released', when: v => v.mode === 'INPUT_PULLUP' && !v.held }, { label: 'INPUT_PULLUP, held', when: v => v.mode === 'INPUT_PULLUP' && !!v.held }],
      result: () => 'Plain INPUT with nothing on it reads noise. With a pull-up (internal or a 10 kΩ to 5 V) a released button reads a steady 1, and holding it pulls the pin to 0.' },
    { kind: 'explain', title: 'Why', plain: 'A microcontroller input draws almost no current: it just looks at a voltage. Leave it unconnected and that voltage is set by static, nearby wires and mains hum, so it drifts and reads random values. A pull-up resistor gently holds the pin at 5 V. Pressing the button connects the pin straight to ground, which easily wins over the resistor, so the pin reads 0. The Uno has a pull-up built in: INPUT_PULLUP turns it on.',
      misconception: { ifPredicted: 'zero', text: '"Nothing connected" doesn\'t mean 0 V. It means nothing decides the voltage, and an input with almost infinite resistance follows whatever it picks up.' },
      maths: ['Held: current through a 10 kΩ pull-up = 5 V / 10 kΩ = 0.5 mA. Tiny, but it flows the whole time the button is held.', 'Pull-up values are a balance: too big (≥ 100 kΩ) and noise can still win; too small (≤ 1 kΩ) and it wastes current.', 'The ATmega328P\'s internal pull-up is 20–50 kΩ.'] },
    { kind: 'challenge', title: 'Wire it right',
      make: s => ({ to: pick(rng(s), ['gnd', '5v']) }),
      prompt: p => <>This button connects D2 to <b>{p.to === 'gnd' ? 'ground' : '5 V'}</b> when pressed. Choose the pin mode and resistor so the pin reads a <b>steady value when released</b> and the <b>opposite steady value when held</b>.</>,
      controls: () => [
        { key: 'mode', label: 'pinMode', options: [{ v: 'INPUT', label: 'INPUT' }, { v: 'INPUT_PULLUP', label: 'INPUT_PULLUP' }] },
        { key: 'ext', label: 'Extra resistor', options: [{ v: 'none', label: 'None' }, { v: 'up', label: '10 kΩ to 5 V' }, { v: 'down', label: '10 kΩ to GND' }] },
      ],
      start: () => ({ mode: 'INPUT', ext: 'none' }),
      scene: (p, v) => <PinScene ext={v.ext as Ext} held={false} to={p.to as 'gnd' | '5v'} mode={v.mode as Mode} />,
      grade: (p, v) => {
        const to = p.to as 'gnd' | '5v', a = readings(v.mode as Mode, v.ext as Ext, false, to), b = readings(v.mode as Mode, v.ext as Ext, true, to);
        const ro: [string, string, boolean?][] = [['Released', verdict(a), true], ['Held', verdict(b), true]];
        return works(v.mode as Mode, v.ext as Ext, to) ? { ok: true, title: 'Reliable', msg: 'Steady when released, the opposite when held.', readouts: ro }
          : { ok: false, title: 'Not reliable', msg: verdict(a).startsWith('random') ? 'Released, the pin floats. Something has to hold it at the opposite level to the button.' : 'Pressing the button doesn\'t change the reading: the resistor pulls the same way the button does.', readouts: ro };
      },
      hints: p => ['When the button is released, what decides the pin\'s voltage?', 'The resistor must pull the pin the opposite way to the button.', p.to === 'gnd' ? 'Button to ground → pull the pin up: INPUT_PULLUP, or INPUT with 10 kΩ to 5 V.' : 'Button to 5 V → pull the pin down: INPUT with 10 kΩ to GND.'],
      worked: p => p.to === 'gnd' ? 'Button to ground: INPUT_PULLUP with no extra resistor (or INPUT with 10 kΩ to 5 V). Released reads 1, held reads 0.' : 'Button to 5 V: INPUT with 10 kΩ to GND. Released reads 0, held reads 1.' },
    { kind: 'numeric', title: 'New situation', unit: 'mA', placeholder: 'e.g. 1', q: 'A 10 kΩ pull-up goes to 5 V, and the button (to ground) is held down. How much current flows through the resistor?',
      grade: n => near(n, 0.5, 0.04) ? { ok: true, title: 'Correct', msg: '5 V / 10 kΩ = 0.5 mA, flowing for as long as the button is held.' }
        : near(n, 500, 0.04) ? { ok: false, title: 'Check the units', msg: '500 µA is right, but the box is in mA: 500 µA = 0.5 mA.' }
        : near(n, 50, 0.04) ? { ok: false, title: 'Check the arithmetic', msg: '10 kΩ = 10 000 Ω: 5 / 10 000 = 0.0005 A.' }
        : { ok: false, title: 'Not quite', msg: 'The resistor has 5 V across it while the button is held. Use I = V / R.' } },
    { kind: 'own', title: 'Explain it', q: 'In one sentence: why does an unconnected input read random values?', nudge: 'Close. Say what (doesn\'t) decide the pin\'s voltage.',
      mention: [/float|nothing|unconnected|not connected|no connection|open/i, /random|noise|drift|pick|static|hum|undefined|volt/i],
      model: 'Nothing sets the pin\'s voltage, and the input draws almost no current, so it drifts with whatever noise it picks up and reads random values.' },
  ],
  sources: [{ label: 'ATmega328P datasheet, §14.2 (ports as general digital I/O) and the 20–50 kΩ pull-up in the DC characteristics', href: 'https://ww1.microchip.com/downloads/en/DeviceDoc/Atmel-7810-Automotive-Microcontrollers-ATmega328P_Datasheet.pdf' }, { label: 'Arduino reference: digital pins and INPUT_PULLUP', href: 'https://docs.arduino.cc/learn/microcontrollers/digital-pins/' }],
  limitations: ['Floating noise is a seeded random choice per read, not a model of capacitive pickup.', 'Switch bounce is not modelled here.', 'Thresholds: HIGH above 3.0 V, LOW below 1.5 V, random in between.'],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
  observations: [
    { claim: 'INPUT, nothing connected, released: reads both 0s and 1s', holds: () => { const r = readings('INPUT', 'none', false); return r.length >= 10 && r.includes(0) && r.includes(1); } },
    { claim: 'INPUT_PULLUP: released reads steady 1, held reads steady 0', holds: () => readings('INPUT_PULLUP', 'none', false).every(x => x === 1) && readings('INPUT_PULLUP', 'none', true).every(x => x === 0) },
    { claim: 'INPUT with a 10 kΩ external pull-up behaves the same', holds: () => readings('INPUT', 'up', false).every(x => x === 1) && readings('INPUT', 'up', true).every(x => x === 0) },
    { claim: 'Button to 5 V needs a pull-down: INPUT + 10 kΩ to GND reads 0 released and 1 held', holds: () => works('INPUT', 'down', '5v') && !works('INPUT', 'none', '5v') },
  ],
};
