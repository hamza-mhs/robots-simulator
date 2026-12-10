// LED-resistor lab content (spec 03 lesson contract). Text and parameters are data; behaviour is the
// registered model in ./ledResistorModel.ts. Values in {braces} are filled in by the UI.
import type { Challenge } from './ledResistorModel';
import { LED_COLORS } from '../engine/parts';
import { I_MAX, RD, fmtOhm, knee, validChoices } from './ledResistorModel';

export const LESSON = {
  id: 'led-resistor',
  version: 1,
  title: 'Pick the right resistor for an LED',
  objective: 'Choose a resistor that limits an LED\'s current, and explain why it works.',
  minutes: 10,
  prerequisites: ['A closed loop', 'Volts, amps and ohms', 'Which LED leg is which'],
  concepts: ['ohms-law', 'series-circuit', 'led-forward-voltage', 'current-limiting'],
  misconceptions: ['bigger-resistor-more-current', 'led-needs-no-resistor', 'reverse-led-conducts', 'resistor-gets-full-supply'],
  boards: ['none (simulated)', 'Arduino Uno (5 V)', 'ESP32 (3.3 V)'],
  equipmentFree: 'Everything runs in the simulator. With a kit: a 5 V supply, a green LED, 330 Ω and 680 Ω resistors and a multimeter reproduce the experiment.',
  start: { V: 5, R: 330, color: 'green' as const },
  compareR: 680,
  steps: ['Predict', 'Test', 'Why', 'Challenge', 'Fault', 'Transfer', 'Explain'] as const,
  prediction: {
    q: 'This green LED runs from 5 V through a 330 Ω resistor. Swap in a 680 Ω resistor (about double). The current will…',
    options: [
      { k: 'up', label: 'Go up', note: 'More resistance, more current' },
      { k: 'down', label: 'Go down', note: 'More resistance, less current' },
      { k: 'same', label: 'Stay the same', note: 'The LED decides the current' },
    ],
    correct: 'down',
  },
  experiment: {
    task: 'Try both resistors: 330 Ω and 680 Ω. Then explore any other value.',
  },
  explain: {
    plain: 'The LED holds its own voltage roughly fixed (about 2 V for green). The resistor gets whatever is left: 5 − 2 = 3 V. Current is that voltage divided by the resistance, so doubling the resistance roughly halves the current.',
    maths: [
      'Ohm\'s law for the resistor: I = V_R / R.',
      'Around the loop: V_R = V_supply − V_LED, so I ≈ (V_supply − V_f) / R.',
      'With the starting values: (5 − 2) / 330 ≈ 9.09 mA.',
      `The simulator shows 8.82 mA because its LED also has about ${RD} Ω of internal resistance: I = (5 − 2) / (330 + ${RD}). Real LEDs vary more than that from part to part, so the simple formula is the one to use when picking a resistor.`,
      'Power in the resistor: P = I²R. At 9 mA and 330 Ω that\'s about 27 mW, far below a ¼ W (250 mW) resistor\'s rating.',
    ],
  },
  fault: {
    q: 'Someone put the LED in backwards. When the power comes on, the LED will…',
    options: [
      { k: 'dim', label: 'Glow, but dimmer' },
      { k: 'none', label: 'Stay dark: almost no current flows' },
      { k: 'burn', label: 'Burn out straight away' },
    ],
    correct: 'none',
    after: 'An LED is a diode: it only conducts from anode (long leg) to cathode (flat side). In this model reverse current is zero; a real 5 mm LED leaks a few microamps. Real LEDs are only rated for about 5 V in reverse, so a backwards LED on a higher-voltage supply can still be damaged.',
  },
  transfer: {
    q: 'An ESP32 pin gives 3.3 V. You want a red LED (about 1.8 V here) at about 5 mA.',
    topologyQ: 'First, where does the resistor go?',
    topologies: [
      { k: 'series-before', label: 'Between the pin and the LED' },
      { k: 'series-after', label: 'Between the LED and ground' },
      { k: 'parallel', label: 'Across the LED (side by side)' },
    ],
    valueQ: 'Now the value. What resistance gives about 5 mA (4–6 mA)?',
    feedback: {
      ok: 'Right. Either side of the LED works: it\'s one loop, so the same current flows through both parts.',
      topology: 'That wiring doesn\'t limit the LED\'s current: side by side, the LED sits straight across the 3.3 V pin. The resistor has to be in the same loop as the LED (in series).',
      'not-a-number': 'Type a resistance in ohms, for example 470.',
      'units-kilo': 'That looks like kilo-ohms. The box takes ohms: 0.3 kΩ is 300 Ω.',
      'forgot-vf': 'You divided the whole 3.3 V by the current. The LED keeps about 1.8 V for itself, so the resistor only gets 3.3 − 1.8 = 1.5 V.',
      'too-much': 'Too much current: that resistor is too small. Check the voltage left for the resistor, then divide by 0.005 A.',
      'too-little': 'Too little current: that resistor is too big. Check the voltage left for the resistor, then divide by 0.005 A.',
    } as Record<string, string>,
  },
  explanation: {
    q: 'In one sentence: why does a bigger resistor make the LED dimmer?',
    model: 'The resistor gets the supply voltage the LED doesn\'t use, and current = that voltage ÷ resistance, so more resistance lets less current through.',
  },
  sources: [
    { label: 'Kingbright WP7113SGD (5 mm green LED) datasheet: V_F 2.2 V typ / 2.5 V max at 20 mA; V_R max 5 V; I_F max 25 mA', href: 'https://elcodis.com/parts/776842/WP7113SGD_p2.html' },
    { label: 'Model check: tests/led-lab.test.ts compares this lab\'s numbers with I = (V − V_f)/(R + 10 Ω) across all E12 values from 100 Ω to 10 kΩ (≤ 0.1 %)', href: '' },
  ],
  limitations: [
    'The LED is a straight-line model: no current below its knee voltage (green 2.0 V, red 1.8 V), then 10 Ω. Real LEDs curve, and their voltage changes with temperature and between parts.',
    'The supply is ideal (10 mΩ internal resistance). A real Arduino pin\'s voltage sags a little under load.',
    'Reverse leakage and reverse breakdown are not modelled.',
    'Resistor tolerance (±5 % for E12) is ignored.',
  ],
  review: { reviewer: 'Not yet reviewed by a subject expert', date: '2026-11-13' },
};

/** Three hints, from "where to look" to "one worked sub-step" (spec 03 practice design). */
export function challengeHints(c: Challenge): string[] {
  const vf = knee(c.color), vr = c.V - vf, rmin = vr / I_MAX;
  return [
    `Look at the resistor: the ${LED_COLORS[c.color].label.toLowerCase()} LED keeps its voltage roughly fixed, so the resistor sets the current.`,
    `The resistor gets what the LED doesn't use: ${c.V} − ${vf.toFixed(1)} = ${vr.toFixed(1)} V. Current = that voltage ÷ R.`,
    `For at most 10 mA: R ≥ ${vr.toFixed(1)} V ÷ 0.010 A = ${Math.round(rmin)} Ω. Pick the next standard value up.`,
  ];
}
export function workedAnswer(c: Challenge): string {
  const ok = validChoices(c);
  return `Any of ${ok.slice(0, 4).map(fmtOhm).join(', ')}${ok.length > 4 ? ' … ' + fmtOhm(ok[ok.length - 1]) : ''} keeps it between 2 and 10 mA. The smallest, ${fmtOhm(ok[0])}, is the brightest that stays safe.`;
}
