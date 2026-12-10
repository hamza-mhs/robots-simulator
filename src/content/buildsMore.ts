// Phase 4 builds: the new chip models (555 timer, op-amp, comparator, 7805, binary counter) and classic
// transistor circuits, plus more logic gates on a breadboard. Every build is walked end to end in
// tests/builds-more.test.ts, so its steps can be completed and its checks pass for a correct circuit.
import { stripOf } from '../engine/board';
import { dipPins } from '../engine/parts';
import type { CheckCtx, Lesson } from './types';
import { P, meterVolts, ofKind, probesOn, seen } from './types';

const bat = (volts: number, rint = 0.2) => P('battery', ['bp:1', 'bn:1'], { volts, rint }, 'bat');
const bridges = () => [P('wire', ['bp:30', 'tp:30']), P('wire', ['bn:29', 'tn:29'], { color: '#2b2b2b' })];
const RAILS = new Set(['tp', 'tn', 'bp', 'bn']);
const NEG = new Set(['tn', 'bn']);
const S = (h: string) => stripOf(h);
const lit = (c: CheckCtx, id: string) => (c.res?.parts[id]?.i ?? 0) > 0.003;
const anyLit = (c: CheckCtx) => ofKind(c, 'led').some(l => lit(c, l.id));
const closed = (c: CheckCtx, id: string) => +(c.parts.find(p => p.id === id)?.props.closed ?? 0) === 1;
const powered = (c: CheckCtx, id: string, v = 4) => (c.res?.parts[id]?.v ?? 0) > v;
const mode = (c: CheckCtx, id: string) => String(c.res?.parts[id]?.mode ?? '');
/** a wire joining strip a to strip b (either way round) */
const wire = (c: CheckCtx, a: string, b: string) => c.parts.some(p => p.kind === 'wire' && [S(p.pins[0]), S(p.pins[1])].sort().join() === [a, b].sort().join());
const wireToNeg = (c: CheckCtx, a: string) => c.parts.some(p => p.kind === 'wire' && ((S(p.pins[0]) === a && NEG.has(S(p.pins[1]))) || (S(p.pins[1]) === a && NEG.has(S(p.pins[0])))));
/** a part of `kind` spanning strips a and b; `b` may be 'neg' for either − rail */
const between = (c: CheckCtx, kind: string, a: string, b: string, ok: (p: CheckCtx['parts'][number]) => boolean = () => true) =>
  c.parts.some(p => p.kind === kind && ok(p) && p.pins.length === 2 && ((S(p.pins[0]) === a && (b === 'neg' ? NEG.has(S(p.pins[1])) : S(p.pins[1]) === b)) || (S(p.pins[1]) === a && (b === 'neg' ? NEG.has(S(p.pins[0])) : S(p.pins[0]) === b))));
const ohms = (min: number, max = Infinity) => (p: CheckCtx['parts'][number]) => +p.props.ohms >= min && +p.props.ohms <= max;
void RAILS;

// NE555 across the gap at column 10: GND 10B, TRIG 11B, OUT 12B, RESET 13B, CTRL 13T, THRES 12T, DISCH 11T, VCC 10T
const ne555 = (col = 10, id = 'u') => P('ic', dipPins(col, 8), { chip: 'NE555' }, id);
// LM358 / LM393 at column 10: OUT A 10B, IN− A 11B, IN+ A 12B, GND 13B, IN+ B 13T, IN− B 12T, OUT B 11T, VCC 10T
const dual = (chip: 'LM358' | 'LM393') => P('ic', dipPins(10, 8), { chip }, 'u');
const PIN555 = { table: [['Pin', 'Name', 'What it does'], ['1', 'GND', '0 V'], ['2', 'TRIGGER', 'Below ⅓ VCC: output goes HIGH'], ['3', 'OUTPUT', 'HIGH ≈ VCC − 1.7 V, or LOW'], ['4', 'RESET', 'Tie to +. LOW forces the output LOW'], ['5', 'CONTROL', '⅔ VCC from an internal divider (leave open)'], ['6', 'THRESHOLD', 'Above ⅔ VCC: output goes LOW'], ['7', 'DISCHARGE', 'Shorted to GND while the output is LOW'], ['8', 'VCC', '4.5–16 V']] };

export const moreComponentBuilds: Lesson[] = [
  {
    id: 's2-555-blinker', title: '555 blinker: build a clock', minutes: 20, kind: 'build',
    summary: 'The most-made chip ever: two resistors and a capacitor turn it into a clock that blinks an LED on its own.',
    setup: () => [bat(9), ...bridges(), ne555(), P('wire', ['a:10', 'tp:10']), P('wire', ['j:10', 'bn:10'], { color: '#2b2b2b' }), P('wire', ['j:13', 'bp:13']),
      P('resistor', ['b:10', 'b:11'], { ohms: 1000 }, 'r1'), P('resistor', ['c:11', 'c:12'], { ohms: 47000 }, 'r2')],
    body: [
      'The NE555 is already powered (pin 8 to +, pin 1 to −) with RESET tied to +, and two resistors are in place: **R1 = 1 kΩ** from + to pin 7, **R2 = 47 kΩ** from pin 7 to pin 6.',
      'Inside, two comparators watch one capacitor. When it falls below **⅓ VCC** the output switches HIGH and the discharge pin lets go, so the capacitor charges through R1 + R2. When it climbs past **⅔ VCC** the output switches LOW and pin 7 drains it through R2. It never settles, so it blinks.',
      PIN555,
      { eq: 'f = 1.44 / ((R1 + 2·R2) · C)', note: 'High for 0.693·(R1 + R2)·C, low for 0.693·R2·C. With 1 kΩ, 47 kΩ and 10 µF: about 1.5 blinks a second.' },
      { why: 'A capacitor charging through a resistor follows the same curve every time, so the time to go from ⅓ to ⅔ of the supply depends only on R and C. The supply voltage cancels out, which is why a 555 keeps time even as a battery runs down.', title: 'Why a capacitor makes a clock' },
      { warn: 'Never leave RESET (pin 4) floating: it can read as LOW and hold the output off. Tie it to +.' },
    ],
    tasks: [
      { text: 'Tie the two inputs together: pin 6 THRESHOLD (column 12, top) to pin 2 TRIGGER (column 11, bottom).', hint: 'Wire d:12 → g:11.', check: c => wire(c, '12T', '11B') },
      { text: 'Add the timing capacitor: 10 µF from TRIGGER (column 11, bottom) to the − rail, with the stripe (−) on the rail.', hint: 'Capacitor + leg in h:11, − leg in the bottom − rail.', check: c => c.parts.some(p => p.kind === 'cap' && +p.props.uF >= 1 && S(p.pins[0]) === '11B' && NEG.has(S(p.pins[1]))) },
      { text: 'Show the output: pin 3 (column 12, bottom) → 470 Ω → LED → − rail. It blinks about 1.5 times a second.', hint: 'Resistor i:12 → i:18, LED h:18 → h:19, wire j:19 → − rail.', check: c => { if (!ofKind(c, 'led').length || !powered(c, 'u')) return false; return seen(c, 'b555', anyLit(c) ? 'on' : 'off').size === 2; } },
      { text: 'Speed it up: change R2 (between columns 11 and 12, top) to 10 kΩ. f = 1.44 / ((1 k + 20 k) × 10 µF) ≈ 7 blinks a second.', hint: 'Select the 47 kΩ resistor and pick 10 kΩ.', check: c => { const r = c.parts.find(p => p.id === 'r2'); if (!r || +r.props.ohms > 10000) return false; return seen(c, 'b555f', anyLit(c) ? 'on' : 'off').size === 2; } },
    ],
    quiz: [
      { q: 'You double the capacitor. The blink rate…', options: ['doubles', 'halves', 'stays the same', 'stops'], answer: 1, why: 'f = 1.44 / ((R1 + 2R2)·C): twice the C, half the frequency.' },
      { q: 'Why does the 555 keep the same rate as the battery runs down?', options: ['It has a crystal', 'Its thresholds are fractions of the supply, so the supply cancels out', 'The LED regulates it', 'It doesn\'t'], answer: 1, why: 'Charging to ⅔ of whatever the supply is takes the same time constant regardless of the supply.' },
    ],
  },
  {
    id: 's2-555-oneshot', title: '555 one-shot: press once, on for a second', minutes: 15, kind: 'build',
    summary: 'The same chip as a timer: a button press starts a pulse whose length is set by one resistor and one capacitor.',
    setup: () => [bat(9), ...bridges(), ne555(), P('wire', ['a:10', 'tp:10']), P('wire', ['j:10', 'bn:10'], { color: '#2b2b2b' }), P('wire', ['j:13', 'bp:13']),
      P('wire', ['b:11', 'b:12']), P('resistor', ['c:10', 'c:11'], { ohms: 100000 }, 'rt'),
      P('resistor', ['h:11', 'bp:11'], { ohms: 10000 }), P('button', ['i:11', 'bn:12'], {}, 'go')],
    body: [
      'Here pins 6 and 7 are joined and fed from + through **100 kΩ**. TRIGGER (pin 2) is held HIGH by a 10 kΩ pull-up, and the button pulls it LOW.',
      'A press drops TRIGGER below ⅓ VCC: the output goes HIGH and the discharge pin lets go, so the capacitor starts charging. When it passes ⅔ VCC the output drops and pin 7 empties the capacitor, ready for the next press.',
      { eq: 't = 1.1 · R · C', note: '1.1 × 100 kΩ × 10 µF = 1.1 s, however long you hold the button (as long as you let go before the time is up).' },
      PIN555,
      { why: 'Charging from 0 to ⅔ of the supply takes ln(3) ≈ 1.1 time constants. That number comes straight out of the exponential charging curve.', title: 'Why 1.1?' },
    ],
    tasks: [
      { text: 'Add the timing capacitor: 10 µF from THRESHOLD (column 12, top) to the − rail, stripe on the rail.', hint: 'Capacitor + leg in d:12, − leg in the top − rail.', check: c => c.parts.some(p => p.kind === 'cap' && +p.props.uF >= 1 && S(p.pins[0]) === '12T' && NEG.has(S(p.pins[1]))) },
      { text: 'Output: pin 3 (column 12, bottom) → 470 Ω → LED → − rail. It stays dark: nothing has started the timer.', hint: 'Resistor j:12 → j:18, LED i:18 → i:19, wire j:19 → − rail.', check: c => ofKind(c, 'led').length > 0 && powered(c, 'u') && c.parts.some(p => p.kind === 'resistor' && p.pins.some(h => S(h) === '12B')) && !anyLit(c) },
      { text: 'Press and release the button. The LED stays on for about 1.1 s, then switches itself off.', check: c => { const on = anyLit(c); seen(c, 'os', on ? 'on' : 'off'); if (c.pressed.has('go')) seen(c, 'osp', 'y'); return seen(c, 'osp', null).size > 0 && seen(c, 'os', null).has('on') && !on && !c.pressed.has('go'); } },
    ],
    quiz: [{ q: 'You want a 5-second timer with the same 10 µF capacitor. R should be about…', options: ['45 kΩ', '220 kΩ', '450 kΩ', '4.5 MΩ'], answer: 2, why: 't = 1.1·R·C → R = 5 / (1.1 × 10 µF) ≈ 455 kΩ.' }],
  },
  {
    id: 's2-comparator-alarm', title: 'Dark alarm with a comparator (LM393)', minutes: 20, kind: 'build',
    summary: 'A light sensor, a threshold knob and a comparator: the LED switches on when it gets dark, with no code at all.',
    setup: () => [bat(9), ...bridges(), dual('LM393'), P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bn:13'], { color: '#2b2b2b' }),
      P('ldr', ['bp:12', 'j:12'], { lux: 300 }, 'ldr'), P('resistor', ['i:12', 'bn:14'], { ohms: 10000 }),
      P('pot', ['a:20', 'a:21', 'a:22'], { ohms: 10000, pos: 0.5 }, 'knob'), P('wire', ['b:20', 'tp:20']), P('wire', ['b:22', 'tn:22'], { color: '#2b2b2b' })],
    body: [
      'A **comparator** answers one question, many times a second: is IN+ higher than IN−? It has no software and no clock.',
      'IN+ (pin 3) comes from a light sensor over a 10 kΩ resistor: bright light makes the sensor\'s resistance small, so IN+ sits high; darkness makes it large, so IN+ drops. IN− (pin 2) will come from the knob: that sets the threshold.',
      { table: [['Pin', 'LM393'], ['1', 'OUT A (open collector)'], ['2', 'IN− A'], ['3', 'IN+ A'], ['4', 'GND'], ['5–7', 'comparator B'], ['8', 'VCC (2–36 V)']] },
      'The LM393\'s output can only **pull down** (open collector). It switches to ground when IN+ < IN−, and lets go otherwise. So the LED hangs from + and the comparator switches its bottom end.',
      { why: 'Near the threshold, noise makes IN+ wobble across IN−, and a plain comparator switches on and off many times a second. A large resistor from OUT back to IN+ shifts the threshold a little after every switch (hysteresis), so it takes a real change to switch back.', title: 'Why add hysteresis?' },
    ],
    tasks: [
      { text: 'Set the threshold: wire the knob\'s middle leg (column 21, top) to IN− (pin 2, column 11, bottom).', hint: 'Wire c:21 → h:11.', check: c => wire(c, '21T', '11B') },
      { text: 'Alarm light: + rail → 1 kΩ → LED → OUT (pin 1, column 10, bottom), LED cathode on column 10.', hint: 'Resistor bp:7 → j:7, LED i:7 → i:10 (long leg on column 7).', check: c => c.parts.some(p => p.kind === 'led' && S(p.pins[1]) === '10B') && powered(c, 'u', 3) },
      { text: 'Make it dark: select the light sensor and slide its light down. The LED comes on. Bring the light back: it goes off.', hint: 'Below about 10 lux the sensor\'s resistance passes 10 kΩ and IN+ drops under the threshold.', check: c => { if (!ofKind(c, 'led').length) return false; return seen(c, 'dark', anyLit(c) ? 'on' : 'off').size === 2; } },
      { text: 'Add hysteresis: 100 kΩ from OUT (column 10) to IN+ (column 12).', hint: 'Resistor g:10 → g:12, 100 kΩ.', check: c => between(c, 'resistor', '10B', '12B', ohms(47000)) },
    ],
    quiz: [{ q: 'Why does the LED connect between + and OUT instead of OUT and −?', options: ['Style', 'The LM393 output can only sink current (open collector)', 'To save power', 'LEDs only work upside down'], answer: 1, why: 'An open-collector output is a transistor to ground: it can pull down but never push up.' }],
  },
  {
    id: 's2-opamp-amplifier', title: 'Op-amp amplifier: make a small voltage bigger', minutes: 20, kind: 'build',
    summary: 'An LM358 and two resistors multiply a voltage by exactly the ratio you choose, until it runs into its supply.',
    setup: () => [bat(9), ...bridges(), dual('LM358'), P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bn:13'], { color: '#2b2b2b' }),
      P('pot', ['a:20', 'a:21', 'a:22'], { ohms: 10000, pos: 0.11 }, 'knob'), P('wire', ['b:20', 'tp:20']), P('wire', ['b:22', 'tn:22'], { color: '#2b2b2b' }), P('wire', ['c:21', 'h:12'])],
    body: [
      'An **op-amp** has enormous gain: an LM358 multiplies the difference between its inputs by about 100 000. On its own that\'s useless (it slams into a rail), so we feed part of the output back to IN−. It then adjusts its output until IN− equals IN+.',
      'The knob feeds about **1 V** into IN+ (pin 3). With Rf from OUT to IN− and Rg from IN− to ground, IN− sees Vout × Rg / (Rf + Rg). The op-amp makes that equal to Vin:',
      { eq: 'Vout = Vin × (1 + Rf / Rg)', note: 'Equal resistors: gain 2. Rf = 47 kΩ, Rg = 10 kΩ: gain 5.7.' },
      { table: [['Pin', 'LM358'], ['1', 'OUT A'], ['2', 'IN− A'], ['3', 'IN+ A'], ['4', 'GND'], ['5–7', 'op-amp B'], ['8', 'VCC (3–32 V)']] },
      { why: 'The LM358\'s output stage can get to within a few millivolts of 0 V but only to about 1.5 V below its supply. Ask it for more and the top of the signal is cut flat (clipping). Rail-to-rail op-amps exist for when that matters.', title: 'Why 7.5 V and not 9 V?' },
    ],
    tasks: [
      { text: 'Gain resistors: 10 kΩ from OUT (column 10) to IN− (column 11), and 10 kΩ from IN− to the − rail.', hint: 'Resistor g:10 → g:11, and resistor i:11 → bottom − rail.', check: c => between(c, 'resistor', '10B', '11B') && between(c, 'resistor', '11B', 'neg') },
      { text: 'Measure it: black probe on −, red probe on OUT (column 10). With about 1 V in, it reads about 2 V: gain = 1 + 10 k / 10 k = 2.', hint: 'Meter on DC V 20, probes on j:10 and the − rail.', check: c => { const v = meterVolts(c), vin = c.res?.nodeV['12B'] ?? 0; return v !== null && (probesOn(c, '10B', 'bn') || probesOn(c, '10B', 'tn')) && vin > 0.3 && vin < 3 && Math.abs(v - 2 * vin) < 0.04 * 2 * vin; } },
      { text: 'Make it clip: change the resistor from OUT to IN− to 47 kΩ (gain 5.7) and turn the knob up. Past about 1.3 V in, the output stops rising at 7.5 V.', check: c => between(c, 'resistor', '10B', '11B', ohms(47000)) && mode(c, 'u').includes('A: clipped high') },
    ],
    quiz: [{ q: 'Rf = 90 kΩ, Rg = 10 kΩ, Vin = 0.5 V, supply 9 V. Vout?', options: ['0.5 V', '4.5 V', '5 V', '7.5 V (clipped)'], answer: 2, why: 'Gain 1 + 90/10 = 10, so 5 V: inside the 0–7.5 V the LM358 can reach.' }],
  },
  {
    id: 's2-opamp-buffer', title: 'Op-amp buffer: beat the loading trap', minutes: 15, kind: 'build',
    summary: 'A divider sags the moment you load it. One op-amp wired as a follower holds the voltage steady.',
    setup: () => [bat(9), ...bridges(), dual('LM358'), P('wire', ['a:10', 'tp:10']), P('wire', ['j:13', 'bn:13'], { color: '#2b2b2b' }),
      P('resistor', ['tp:20', 'a:20'], { ohms: 10000 }), P('resistor', ['b:20', 'tn:21'], { ohms: 10000 }),
      P('resistor', ['c:20', 'c:24'], { ohms: 1000 }, 'load'), P('wire', ['d:24', 'tn:24'], { color: '#2b2b2b' })],
    body: [
      'Two 10 kΩ resistors split 9 V into 4.5 V. But a divider is a weak source: hang a 1 kΩ load on it and the lower half becomes 10 kΩ ∥ 1 kΩ ≈ 0.9 kΩ, so the middle drops to about 0.75 V.',
      'An op-amp with its output wired straight back to IN− (a **voltage follower**) copies IN+ to its output. Its input draws almost nothing, so the divider doesn\'t notice it, and its output can supply milliamps.',
      { eq: 'Vout = Vin (gain 1)', note: 'The LM358 can source about 20 mA, plenty for this 4.5 mA load.' },
    ],
    tasks: [
      { text: 'See the problem: meter on the divider\'s middle (column 20, top) and −. With the 1 kΩ load on it, it reads about 0.75 V instead of 4.5 V.', hint: 'Red probe d:20, black probe on the − rail.', check: c => { const v = meterVolts(c); return v !== null && (probesOn(c, '20T', 'tn') || probesOn(c, '20T', 'bn')) && v > 0.55 && v < 1.0; } },
      { text: 'Build the buffer: wire column 20 (top) → IN+ (pin 3, column 12, bottom), and OUT (pin 1, column 10) → IN− (pin 2, column 11).', hint: 'Wire e:20 → j:12, and g:10 → g:11.', check: c => wire(c, '20T', '12B') && wire(c, '10B', '11B') },
      { text: 'Move the load to the output: delete the 1 kΩ and put a new one from OUT (column 10) to column 24. Measure OUT: 4.5 V, load and all.', hint: 'Delete the 1 kΩ at c:20–c:24, then add a 1 kΩ from i:10 to the bottom − rail.', check: c => { const v = meterVolts(c); const loaded = c.parts.some(p => p.kind === 'resistor' && +p.props.ohms <= 1000 && p.pins.some(h => S(h) === '10B')); const off20 = !c.parts.some(p => p.kind === 'resistor' && +p.props.ohms <= 1000 && p.pins.some(h => S(h) === '20T')); return loaded && off20 && v !== null && Math.abs(v - 4.5) < 0.12; } },
    ],
  },
  {
    id: 's2-regulator', title: '5 V regulator: steady power from 9 V (7805)', minutes: 15, kind: 'build',
    summary: 'Three legs turn a sagging 9 V battery into a solid 5 V, and turn the difference into heat.',
    setup: () => [P('battery', ['tp:1', 'tn:1'], { volts: 9, rint: 0.3 }, 'bat'), P('vreg', ['c:15', 'c:16', 'c:17'], { vout: 5, dropout: 2 }, 'reg')],
    body: [
      'A **linear regulator** is a transistor that continuously adjusts itself so its output stays at exactly 5 V. The input can be anywhere from about 7 V up to 25 V.',
      { table: [['Leg (printed side facing you)', 'Function'], ['Left', 'IN (7–25 V)'], ['Middle', 'GND (and the metal tab)'], ['Right', 'OUT (5 V)']] },
      { eq: 'P(heat) = (Vin − 5 V) × I', note: '9 V in, 50 mA out: 0.2 W, barely warm. 20 V in, 200 mA: 3 W, too hot to touch without a heatsink, and it will shut itself down.' },
      { why: 'Its pass transistor needs about 2 V across it to keep control (the dropout voltage). Below 7 V in, the output just follows the input, 2 V lower.', title: 'Why it needs 7 V for a 5 V output' },
    ],
    tasks: [
      { text: 'Feed it: IN (column 15) → + rail, GND (column 16) → − rail.', hint: 'Wire a:15 → top + rail, a:16 → top − rail.', check: c => mode(c, 'reg') === 'regulating' },
      { text: 'Measure OUT: red probe in column 17, black on −. 5.00 V.', check: c => { const v = meterVolts(c); return v !== null && probesOn(c, '17T', 'tn') && Math.abs(v - 5) < 0.05; } },
      { text: 'Load it: 100 Ω from OUT (column 17) to −. It stays at 5.00 V, while 50 mA × 4 V = 0.2 W turns into heat inside the regulator.', hint: 'Resistor b:17 → − rail, 100 Ω. Look at the regulator\'s power reading.', check: c => between(c, 'resistor', '17T', 'neg', ohms(50, 200)) && Math.abs((c.res?.parts.reg?.v ?? 0) - 5) < 0.05 },
      { text: 'Starve it: select the battery and switch it to 4×AA (6 V). The output sags below 5 V: that\'s dropout.', check: c => mode(c, 'reg').startsWith('dropout') },
    ],
    quiz: [{ q: '12 V in, 0.5 A out of a 7805. How much heat?', options: ['0.5 W', '2.5 W', '3.5 W', '6 W'], answer: 2, why: '(12 − 5) × 0.5 = 3.5 W: needs a heatsink, or a switching regulator.' }],
  },
  {
    id: 's2-transistor-blinker', title: 'Two-transistor blinker (astable multivibrator)', minutes: 25, kind: 'build',
    summary: 'No chip at all: two transistors and two capacitors take turns switching each other off.',
    setup: () => [P('battery', ['tp:1', 'tn:1'], { volts: 6, rint: 0.2 }, 'bat'),
      P('npn', ['c:10', 'c:11', 'c:12'], {}, 'q1'), P('npn', ['c:20', 'c:21', 'c:22'], {}, 'q2'),
      P('wire', ['a:10', 'tn:10'], { color: '#2b2b2b' }), P('wire', ['a:20', 'tn:20'], { color: '#2b2b2b' }),
      P('resistor', ['tp:15', 'a:15'], { ohms: 330 }), P('led', ['b:15', 'b:12'], { color: 'red' }, 'l1'),
      P('resistor', ['tp:25', 'a:25'], { ohms: 330 }), P('led', ['b:25', 'b:22'], { color: 'green' }, 'l2'),
      P('resistor', ['tp:11', 'a:11'], { ohms: 33000 }), P('resistor', ['tp:21', 'a:21'], { ohms: 39000 })],
    body: [
      'Each transistor switches its own LED and gets base current through its own resistor, so right now both LEDs are on. Two capacitors will couple each transistor\'s collector to the other one\'s base.',
      'When Q1 switches on, its collector drops from about 6 V to 0.1 V. The capacitor passes that drop straight to Q2\'s base, dragging it far below 0 V, so Q2 switches off. Q2 stays off while its base resistor charges the capacitor back up. Then Q2 switches on and does the same to Q1. It never settles, so the LEDs take turns.',
      { eq: 't ≈ 0.693 × R(base) × C', note: 'Each half: 33 kΩ × 22 µF ≈ 0.5 s, and 39 kΩ × 47 µF ≈ 1.3 s.' },
      { why: 'If everything were perfectly identical it could sit with both transistors half on. Real parts are never identical, so one side wins first and it starts by itself. That is why the two halves here differ slightly.', title: 'Why does it start?' },
      { warn: 'At switch-over each base is pulled about as far below 0 V as the supply voltage. Small transistors are rated for about 6 V of reverse base voltage, so keep this circuit at 6 V or less.' },
    ],
    tasks: [
      { text: 'Add C1: 47 µF from Q1\'s collector (column 12) to Q2\'s base (column 21), + leg on column 12.', hint: 'Capacitor d:12 → d:21.', check: c => c.parts.some(p => p.kind === 'cap' && +p.props.uF >= 10 && S(p.pins[0]) === '12T' && S(p.pins[1]) === '21T') },
      { text: 'Add C2: 22 µF from Q2\'s collector (column 22) to Q1\'s base (column 11), + leg on column 22. The LEDs start taking turns.', hint: 'Capacitor d:22 → d:11.', check: c => { if (!c.parts.some(p => p.kind === 'cap' && S(p.pins[0]) === '22T' && S(p.pins[1]) === '11T')) return false; const a = lit(c, 'l1'), b = lit(c, 'l2'); if (a !== b) seen(c, 'alt', a ? 'A' : 'B'); return seen(c, 'alt', null).size === 2; } },
    ],
    quiz: [{ q: 'You swap C2 for 47 µF. What changes?', options: ['Nothing', 'The red LED\'s on-time gets longer', 'The green LED\'s on-time gets longer', 'It stops'], answer: 1, why: 'C2 and Q1\'s base resistor set how long Q1 stays off… and while Q1 is off, its LED (red) is off: the green LED\'s phase lengthens. Try it and time it.' }],
  },
  {
    id: 's2-darlington-touch', title: 'Touch switch: two transistors in a Darlington', minutes: 15, kind: 'build',
    summary: 'Your skin lets through a few microamps. One transistor can barely use that; two in a row can.',
    setup: () => [bat(9), ...bridges(),
      // left: one transistor
      P('npn', ['c:3', 'c:4', 'c:5'], {}, 'q1'), P('wire', ['a:3', 'tn:3'], { color: '#2b2b2b' }), P('resistor', ['tp:7', 'a:7'], { ohms: 470 }), P('led', ['b:7', 'b:5'], { color: 'yellow' }, 'l1'),
      P('resistor', ['tp:2', 'a:2'], { ohms: 1e6 }, 'skin1'), P('button', ['b:2', 'b:4'], {}, 'touch1'),
      // right: a Darlington pair waiting for its two links
      P('npn', ['h:15', 'h:16', 'h:17'], {}, 'q2'), P('npn', ['h:20', 'h:21', 'h:22'], {}, 'q3'), P('wire', ['j:20', 'bn:20'], { color: '#2b2b2b' }),
      P('resistor', ['bp:25', 'j:25'], { ohms: 470 }), P('led', ['i:25', 'i:22'], { color: 'yellow' }, 'l2'),
      P('resistor', ['bp:13', 'j:13'], { ohms: 1e6 }, 'skin2'), P('button', ['i:13', 'i:16'], {}, 'touch2')],
    body: [
      'The 1 MΩ resistors stand in for a fingertip across two contacts: holding a button is touching the pad. About 8 µA gets through.',
      'A transistor multiplies base current by its gain β, about 100 here. 100 × 8 µA is under 1 mA: a faint glow. Feed the first transistor\'s emitter into a second one\'s base and the gains multiply: 100 × 100 × 8 µA would be 80 mA, far more than the LED needs, so the pair switches fully on.',
      { eq: 'β(total) ≈ β1 × β2', note: 'The price: about 1.4 V between base and emitter (two junctions) and about 0.8 V left across the pair when it is on.' },
    ],
    tasks: [
      { text: 'Touch the single-transistor pad (hold the left button): the LED barely glows.', check: c => { if (c.pressed.has('touch1')) { const i = c.res?.parts.l1?.i ?? 0; if (i > 2e-4 && i < 2.5e-3) seen(c, 'dim', 'y'); } return seen(c, 'dim', null).size > 0; } },
      { text: 'Finish the Darlington: Q2\'s emitter (column 15) → Q3\'s base (column 21), and Q2\'s collector (column 17) → Q3\'s collector (column 22).', hint: 'Wire g:15 → g:21, and g:17 → g:22.', check: c => wire(c, '15B', '21B') && wire(c, '17B', '22B') },
      { text: 'Touch the right pad: the LED lights fully.', check: c => c.pressed.has('touch2') && (c.res?.parts.l2?.i ?? 0) > 0.01 },
    ],
  },
];

// ── logic on a breadboard ──
const bat5 = () => P('battery', ['bp:1', 'bn:1'], { volts: 5, rint: 0.1 }, 'bat');
const sw = (col: number, id: string) => [P('switch', [`bp:${col}`, `h:${col}`], { closed: 0 }, id), P('resistor', [`g:${col}`, `bn:${col}`], { ohms: 10000 })];

export const moreLogicBuilds: Lesson[] = [
  {
    id: 'sL-not', title: 'NOT gate: the inverter (74HC04)', minutes: 10, kind: 'build',
    summary: 'The simplest gate: whatever goes in, the opposite comes out.',
    setup: () => [bat5(), ...bridges(), P('ic', dipPins(10), { chip: '74HC04' }, 'u'), ...sw(4, 'swA'), P('wire', ['j:4', 'j:10'])],
    body: [
      'The 74HC04 holds six inverters. Inverter 1 takes its input on pin 1 and gives its output on pin 2. Power is the same as every 74HC chip: pin 14 to +, pin 7 to −.',
      { table: [['A (pin 1)', 'Y (pin 2)'], ['0', '1'], ['1', '0']] },
      { why: 'Inside, it is one P-channel and one N-channel transistor stacked between + and −. A HIGH input turns the bottom one on and the top one off, pulling the output LOW; a LOW input does the opposite. Every other CMOS gate is built from this pair.', title: 'What\'s inside' },
    ],
    tasks: [
      { text: 'Power the chip: pin 14 (column 10, top) → + rail, pin 7 (column 16, bottom) → − rail.', hint: 'Wire a:10 → top + rail, j:16 → bottom − rail.', check: c => powered(c, 'u') },
      { text: 'Output: pin 2 (column 11, bottom) → 330 Ω → LED → − rail. With the switch OFF, the LED is ON.', hint: 'Resistor j:11 → j:22, LED i:22 → i:23, wire j:23 → − rail.', check: c => powered(c, 'u') && !closed(c, 'swA') && anyLit(c) },
      { text: 'Flip the switch ON: the LED goes out.', check: c => powered(c, 'u') && closed(c, 'swA') && ofKind(c, 'led').length > 0 && !anyLit(c) },
    ],
  },
  {
    id: 'sL-or', title: 'OR gate: either will do (74HC32)', minutes: 10, kind: 'build',
    summary: 'Same pins as the AND chip, different rule: the output is 1 when A or B (or both) is 1.',
    setup: () => [bat5(), ...bridges(), P('ic', dipPins(10), { chip: '74HC32' }, 'u'), ...sw(4, 'swA'), ...sw(7, 'swB'), P('wire', ['j:4', 'j:10']), P('wire', ['j:7', 'j:11'])],
    body: [
      'The 74HC32 has exactly the same pinout as the 74HC08: gate 1 is pins 1 and 2 → 3, power on 14 and 7. Only the rule inside differs.',
      { table: [['A', 'B', 'Y'], ['0', '0', '0'], ['0', '1', '1'], ['1', '0', '1'], ['1', '1', '1']] },
    ],
    tasks: [
      { text: 'Power the chip: pin 14 (column 10, top) → + rail, pin 7 (column 16, bottom) → − rail.', hint: 'Wire a:10 → top + rail, j:16 → bottom − rail.', check: c => powered(c, 'u') },
      { text: 'Output: pin 3 (column 12) → 330 Ω → LED → − rail. Turn ONE switch on: the LED lights.', hint: 'Wire j:12 → j:22, resistor i:22 → i:25, LED h:25 → h:26, wire j:26 → − rail.', check: c => powered(c, 'u') && closed(c, 'swA') !== closed(c, 'swB') && anyLit(c) },
      { text: 'Try all four combinations. Only both-off leaves the LED dark.', check: c => { if (!powered(c, 'u') || !ofKind(c, 'led').length) return false; const a = closed(c, 'swA') ? 1 : 0, b = closed(c, 'swB') ? 1 : 0; const s = seen(c, 'or', `${a}${b}${anyLit(c) ? 1 : 0}`); return ['000', '011', '101', '111'].every(k => s.has(k)) && ![...s].some(k => (k[2] === '1') !== (k[0] === '1' || k[1] === '1')); } },
    ],
  },
  {
    id: 'sL-majority', title: 'Majority vote: three switches, two chips', minutes: 25, kind: 'build',
    summary: 'The LED lights when at least two of three switches agree: three ANDs and two ORs, wired by you.',
    setup: () => [bat5(), ...bridges(),
      P('ic', dipPins(3), { chip: '74HC08' }, 'and'), P('ic', dipPins(19), { chip: '74HC32' }, 'or'),
      P('wire', ['a:3', 'tp:3']), P('wire', ['j:9', 'bn:9'], { color: '#2b2b2b' }), P('wire', ['a:19', 'tp:19']), P('wire', ['j:25', 'bn:25'], { color: '#2b2b2b' }),
      ...sw(12, 'swA'), ...sw(14, 'swB'), ...sw(16, 'swC'),
      P('wire', ['j:12', 'j:3']), P('wire', ['i:14', 'j:4']), P('wire', ['j:14', 'j:6']), P('wire', ['i:16', 'j:7']),
      P('wire', ['i:5', 'i:19']), P('wire', ['i:8', 'i:20']),
      P('resistor', ['j:24', 'j:28'], { ohms: 330 }), P('led', ['i:28', 'i:27'], { color: 'green' }, 'vote'), P('wire', ['h:27', 'bn:27'], { color: '#2b2b2b' })],
    body: [
      'Majority of A, B, C = (A·B) + (B·C) + (A·C): any pair that agrees wins. The board already has A·B (AND gate 1) and B·C (AND gate 2) feeding OR gate 1.',
      { table: [['Chip', 'Gate', 'Inputs → output', 'Job'], ['74HC08', '1', 'pins 1, 2 → 3', 'A·B (done)'], ['74HC08', '2', 'pins 4, 5 → 6', 'B·C (done)'], ['74HC08', '3', 'pins 9, 10 → 8', 'A·C (yours)'], ['74HC32', '1', 'pins 1, 2 → 3', 'A·B + B·C (done)'], ['74HC32', '2', 'pins 4, 5 → 6', '… + A·C → LED (yours)']] },
      { why: 'Spacecraft and aircraft run three computers and vote. One faulty computer is outvoted by the two that agree: this circuit is that voter in miniature.', title: 'Where majority logic is used' },
    ],
    tasks: [
      { text: 'Third AND gate (A·C): wire switch A (column 12, bottom) to pin 9 (column 8, top), and switch C (column 16) to pin 10 (column 7, top).', hint: 'Wire i:12 → a:8, and j:16 → a:7.', check: c => wire(c, '12B', '8T') && wire(c, '16B', '7T') },
      { text: 'Combine: OR gate 1\'s output (pin 3, column 21) → pin 4 (column 22), and the A·C output (pin 8, column 9, top) → pin 5 (column 23).', hint: 'Wire j:21 → j:22, and a:9 → j:23.', check: c => wire(c, '21B', '22B') && wire(c, '9T', '23B') },
      { text: 'Test the vote: try every combination. The LED lights whenever two or three switches are on, never with just one.', check: c => { if (!powered(c, 'and') || !powered(c, 'or')) return false; const v = ['swA', 'swB', 'swC'].map(id => (closed(c, id) ? 1 : 0)); const s = seen(c, 'maj', v.join('') + (lit(c, 'vote') ? 1 : 0)); const good = (k: string) => (k[3] === '1') === ((+k[0] + +k[1] + +k[2]) >= 2); return s.size >= 8 && [...s].every(good) && new Set([...s].map(k => k.slice(0, 3))).size === 8; } },
    ],
  },
  {
    id: 'sL-counter', title: 'A clock and a counter: 555 + 74HC393', minutes: 25, kind: 'build',
    summary: 'A 555 ticks, a counter counts the ticks, four LEDs show the count in binary: 0 to 15 and round again.',
    setup: () => [P('battery', ['tp:1', 'tn:1'], { volts: 5, rint: 0.1 }, 'bat'), P('wire', ['tp:30', 'bp:30']), P('wire', ['tn:2', 'bn:2'], { color: '#2b2b2b' }),
      P('ic', dipPins(3, 8), { chip: 'NE555' }, 'clk'), P('wire', ['a:3', 'tp:3']), P('wire', ['j:3', 'bn:3'], { color: '#2b2b2b' }), P('wire', ['j:6', 'bp:6']),
      P('resistor', ['b:3', 'b:4'], { ohms: 1000 }), P('resistor', ['c:4', 'c:5'], { ohms: 47000 }), P('wire', ['d:5', 'g:4']), P('cap', ['h:4', 'bn:4'], { uF: 10, vmax: 16 }),
      P('ic', dipPins(12), { chip: '74HC393' }, 'u'), P('wire', ['a:12', 'tp:12']), P('wire', ['j:18', 'bn:18'], { color: '#2b2b2b' }),
      P('wire', ['j:14', 'a:22'], { color: '#3b82f6' }), P('led', ['b:22', 'b:23'], { color: 'red' }, 'q0'), P('resistor', ['c:23', 'tn:23'], { ohms: 330 }),
      P('wire', ['j:15', 'a:24'], { color: '#3b82f6' }), P('led', ['b:24', 'b:25'], { color: 'red' }, 'q1'), P('resistor', ['c:25', 'tn:25'], { ohms: 330 }),
      P('wire', ['j:16', 'a:26'], { color: '#3b82f6' }), P('led', ['b:26', 'b:27'], { color: 'red' }, 'q2'), P('resistor', ['c:27', 'tn:27'], { ohms: 330 }),
      P('wire', ['j:17', 'a:28'], { color: '#3b82f6' }), P('led', ['b:28', 'b:29'], { color: 'red' }, 'q3'), P('resistor', ['c:29', 'tn:29'], { ohms: 330 })],
    body: [
      'On the left, a 555 is already wired as a 1.5 Hz clock (the circuit from the 555 blinker lesson). On the right, a 74HC393 holds two 4-bit counters; counter A\'s outputs Q0–Q3 (pins 3–6) light four LEDs, Q0 on the left.',
      'The counter adds one each time its clock input falls from HIGH to LOW. Bit Q0 flips on every tick, Q1 every second tick, Q2 every fourth, Q3 every eighth: that is binary counting.',
      { table: [['Pin', '74HC393 (counter A)'], ['1', 'CLK A (counts on the falling edge)'], ['2', 'MR A: HIGH clears the count to 0'], ['3–6', 'Q0–Q3'], ['7', 'GND'], ['14', 'VCC']] },
      { why: 'A CMOS input left unconnected floats somewhere between 0 and 1, so it can read either way, and nearby wires can tip it. A reset input that floats can hold the counter at zero, or clear it at random. Always tie unused control inputs.', title: 'Why tie MR to −?' },
    ],
    tasks: [
      { text: 'Clock the counter: wire the 555\'s OUT (pin 3, column 5, bottom) to the counter\'s CLK A (pin 1, column 12, bottom).', hint: 'Wire i:5 → j:12.', check: c => wire(c, '5B', '12B') },
      { text: 'Release the reset: tie MR A (pin 2, column 13, bottom) to the − rail.', hint: 'Wire j:13 → bottom − rail.', check: c => wireToNeg(c, '13B') },
      { text: 'Watch it count: the four LEDs step through 0 to 15 in binary.', check: c => { const m = mode(c, 'u'); if (!m.startsWith('A =')) return false; return seen(c, 'cnt', m.split(',')[0]).size >= 5; } },
    ],
  },
];
