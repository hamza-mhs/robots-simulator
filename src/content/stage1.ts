import { stripOf } from '../engine/board';
import type { Lesson, Stage } from './types';
import { P, batt, anyLit, litLeds, meterVolts, probesAcross, probesOn, meterAmps, ofKind, loggedDamage } from './types';

// Reference LED circuit used by several lessons:
//  + rail ─ wire ─ a5 │ 470Ω b5→b9 │ LED c9(A)→c10(K) │ a10 ─ wire ─ − rail
const ledCircuit = (ohms = 470) => [
  batt(),
  P('wire', ['tp:3', 'a:5'], { color: '#e2483d' }, 'w1'),
  P('resistor', ['b:5', 'b:9'], { ohms }, 'r1'),
  P('led', ['c:9', 'c:10'], { color: 'red' }, 'led1'),
  P('wire', ['a:10', 'tn:10'], { color: '#2b2b2b' }, 'w2'),
];

const L: Lesson[] = [
  {
    id: 's1-electricity', title: 'What electricity actually is', minutes: 10, kind: 'concept', widget: 'ohm',
    summary: 'Charge, voltage, current and resistance, and the one equation that ties them together.',
    body: [
      'Everything in this course rests on four quantities. Learn what each one **physically is**, not only its formula, and most circuits stop being mysterious.',
      { h: 'Charge and current' },
      'Metals contain electrons that are free to drift. **Current (I)** is how much charge passes a point per second, measured in **amperes (A)**. 1 A is about 6.2 × 10¹⁸ electrons per second. The electrons themselves crawl along at under a millimetre per second; what moves at near light speed is the *push*, like water in an already-full hose.',
      { h: 'Voltage' },
      '**Voltage (V)** is the energy difference per unit of charge between two points: the "pressure" that pushes current. It is always measured *between two points*. "The voltage at this pin" really means "between this pin and ground", where ground is a reference point we agree to call 0 V.',
      { h: 'Resistance' },
      '**Resistance (R)**, in ohms (Ω), is how strongly something opposes current. Electrons bump into the metal lattice and give up energy as heat. Copper wire: almost none. A resistor: a precise amount.',
      { eq: 'V = I × R', note: 'Ohm\'s law. Rearranged: I = V / R and R = V / I.' },
      { h: 'Power' },
      '**Power (P)**, in watts (W), is energy per second. In a resistor it all becomes heat.',
      { eq: 'P = V × I = I² × R = V² / R' },
      { why: 'The water analogy (pressure = voltage, flow = current, pipe narrowness = resistance) is excellent for series and parallel circuits. It breaks for capacitors, inductors and anything at high frequency. Use it, but know where it stops working.', title: 'Where the water analogy breaks' },
      { h: 'Current needs a closed loop' },
      'Current only flows around a **complete loop**: out of the source\'s + terminal, through the load, and back into −. Break the loop anywhere and current stops everywhere in it. "Open circuit" means a break; "short circuit" means a path with almost no resistance.',
      { why: 'Conventional current is drawn flowing from + to −. Electrons actually move from − to +. Benjamin Franklin guessed the direction before electrons were known, and the convention stuck. Every datasheet and schematic uses conventional current, so this course does too.', title: 'Which way does current really flow?' },
      'Play with the calculator: hold V fixed and halve R. Current doubles and power doubles. Hold R fixed and double V: current doubles but power **quadruples** (V²). That squared term is why small voltage increases can cook parts.',
    ],
    quiz: [
      { q: 'A 9 V battery is connected across a 1 kΩ resistor. What is the current?', options: ['9 A', '9 mA', '0.9 mA', '111 mA'], answer: 1, why: 'I = V/R = 9 / 1000 = 0.009 A = 9 mA.' },
      { q: 'You double the voltage across a resistor. What happens to the power it dissipates?', options: ['Doubles', 'Stays the same', 'Quadruples', 'Halves'], answer: 2, why: 'P = V²/R. Double V and V² becomes 4×.' },
      { q: '"The voltage at node X is 3 V" really means…', options: ['3 V flows into X', 'X is 3 V above ground', 'X stores 3 V', 'X uses 3 W'], answer: 1, why: 'Voltage is always between two points. A single-node voltage is implicitly measured against ground (0 V).' },
    ],
  },
  {
    id: 's1-breadboard', title: 'The breadboard: what\'s connected to what', minutes: 8, kind: 'build',
    summary: 'Hidden metal clips decide every connection. Learn the pattern and half of all beginner bugs disappear.',
    setup: () => [],
    body: [
      'A breadboard is a plastic grid with **spring metal clips** underneath. Push a leg into a hole and it touches the clip under that hole. Two legs touching the same clip are electrically connected.',
      { h: 'The pattern' },
      { list: [
        'Each **column** of five holes **a–e** is one clip. Each column\'s **f–j** is a separate clip.',
        'The **centre gap** separates the two halves. Chips straddle it so each leg gets its own clip.',
        'The **rails** (red +, blue −) run the whole length of the board. The top rail pair and the bottom rail pair are **separate**.',
      ] },
      'Hover over any hole on the board. Everything that lights up with it is connected to it.',
      { why: 'Holes in the same column a–e are connected, but holes in the same row (a1, a2, a3…) are not. Beginners often expect rows to connect. Two legs in one column means the part is shorted out.', title: 'The #1 mistake' },
      { h: 'Your task' },
      'Select **Battery** in the toolbox. Click a hole in the top **+** rail for its red lead, then a hole in the top **−** rail for its black lead. Then bridge the top rails to the bottom rails with two jumper wires so both rails carry power.',
    ],
    tasks: [
      { text: 'Place a battery: + lead in the top + rail, − lead in the top − rail.', hint: 'Toolbox → Battery, click the top row with the red line, then the row with the blue line.', check: c => ofKind(c, 'battery').some(b => stripOf(b.pins[0]) === 'tp' && stripOf(b.pins[1]) === 'tn') },
      { text: 'Bridge the + rails: a wire from the top + rail to the bottom + rail.', check: c => ofKind(c, 'wire').some(w => [stripOf(w.pins[0]), stripOf(w.pins[1])].sort().join() === 'bp,tp') },
      { text: 'Bridge the − rails the same way.', check: c => ofKind(c, 'wire').some(w => [stripOf(w.pins[0]), stripOf(w.pins[1])].sort().join() === 'bn,tn') },
      { text: 'Prove it: put the meter on 20 V, red probe in the bottom + rail, black in the bottom − rail. It should read ~9 V.', hint: 'In the meter panel, press "Place red", click a hole; then "Place black".', check: c => probesOn(c, 'bp', 'bn') && (meterVolts(c) ?? 0) > 8 },
    ],
    after: ['The rails are now a distribution bus: any part can reach power by plugging into a rail. On real boards some long rails are also split in the middle; check yours with a meter before trusting it.'],
  },
  {
    id: 's1-first-led', title: 'Your first circuit: LED + resistor', minutes: 12, kind: 'build',
    summary: 'Why an LED without a resistor dies, and how to calculate the one that saves it.',
    setup: () => [batt()],
    body: [
      'An **LED** (light-emitting diode) only lets current flow one way, from **anode (+, long leg)** to **cathode (−, flat side, short leg)**. Unlike a resistor it is **not ohmic**: below ~1.8 V (red) almost nothing flows, and just above it the current shoots up steeply.',
      { why: 'Connect an LED straight to 9 V and the only thing limiting current is the battery\'s internal resistance: hundreds of mA, far above the LED\'s 20 mA rating, and it dies. The resistor sets the current.', title: 'Why the resistor is not optional' },
      { h: 'Sizing the resistor' },
      'The LED takes its forward voltage **Vf** (~2.0 V for red). The resistor takes the rest. Pick a target current of ~15 mA.',
      { eq: 'R = (Vsupply − Vf) / I = (9 − 2.0) / 0.015 ≈ 470 Ω' },
      'Round to a standard value: 470 Ω gives ~15 mA. 330 Ω gives ~21 mA (brighter, at the limit). 1 kΩ gives ~7 mA (dimmer, but it lasts forever).',
      { h: 'Build it' },
      { list: [
        'Wire: top **+** rail → **a5**.',
        'Resistor (470 Ω): **b5 → b9**.',
        'LED: anode **c9**, cathode **c10**. Click the anode hole first; the first click is the long leg.',
        'Wire: **a10** → top **−** rail.',
      ], ordered: true },
      'Then try it wrong on purpose: replace the resistor with a wire and watch what happens. Damage is free here.',
    ],
    tasks: [
      { text: 'Light an LED at a safe 5–20 mA.', hint: 'Follow the four build steps. If it stays dark, read the Diagnostics panel.', check: c => anyLit(c) },
      { text: 'Experiment: change the resistor (select it) and get the LED between 8 and 12 mA.', hint: '680 Ω → about 10 mA.', check: c => litLeds(c, 0.008, 0.012).length > 0 },
    ],
    after: [
      'The loop: 9 V − 7.05 V (resistor) − 1.95 V (LED) = 0. **Kirchhoff\'s voltage law (KVL)**: the voltage drops around any closed loop always add up to the source voltage. You\'ll measure this next.',
    ],
  },
  {
    id: 's1-meter', title: 'The multimeter: measuring V, I and the loop law', minutes: 15, kind: 'build',
    summary: 'Measure voltage in parallel and current in series, and learn why doing it the other way blows the meter\'s fuse.',
    setup: ledCircuit,
    meter: { mode: 'V20' },
    body: [
      'The virtual **DT9205A** works like the real one: a rotary dial, a **COM** jack (black lead), a **VΩ** jack and a **mA** jack (red lead). The *jack* decides what the meter is electrically. The dial only decides what it displays.',
      { h: 'Voltage: measure ACROSS (in parallel)' },
      'In V mode the meter has ~10 MΩ input resistance, so it barely disturbs the circuit. Touch the two probes to the two ends of whatever you\'re measuring.',
      { h: 'Current: measure IN SERIES (break the loop)' },
      'Current is a flow, so the meter has to be *part of the loop*. In the mA jack the meter is a ~1 Ω shunt, nearly a wire. You must **remove a wire** and let the meter bridge the gap so all the current goes through it.',
      { warn: 'If the red lead is in the mA jack and you put the probes across a battery, you have shorted the battery through 1 Ω. On a real DT9205A that blows the internal 200 mA fuse; on the 20 A jack it can melt the probes. This is the most common way multimeters get "broken".' },
      { h: 'The display' },
      'A 3½-digit meter shows up to 1999. Over range it shows a lone **1** at the left: switch to a higher range. Use the **lowest range that doesn\'t overflow** for the best resolution.',
    ],
    tasks: [
      { text: 'Measure the voltage across the resistor (V 20 range). Expect ~7 V.', hint: 'Red probe in column 5, black in column 9 (any hole a–e).', check: c => probesAcross(c, c.parts.find(p => p.id === 'r1')) && Math.abs(meterVolts(c) ?? 0) > 6 },
      { text: 'Measure across the LED. Expect ~1.9–2.0 V. Do the two readings add to ~9 V?', check: c => probesAcross(c, c.parts.find(p => p.id === 'led1')) && Math.abs(meterVolts(c) ?? 0) > 1.6 && Math.abs(meterVolts(c) ?? 0) < 2.3 },
      { text: 'Now measure the current: delete the + rail wire, move red to the mA jack, set 200m, and bridge the gap with the probes.', hint: 'Select the wire from the + rail and press Delete. Red probe on the + rail, black probe in column 5.', check: c => { const a = meterAmps(c); return a !== null && Math.abs(a) > 0.008 && anyLit(c); } },
    ],
    after: [
      'You just verified both of Kirchhoff\'s laws. **KVL**: 7.05 + 1.95 = 9 V around the loop. **KCL**: the current is the same everywhere in a single loop, so it doesn\'t matter which wire you break to measure it.',
      { why: 'An ideal voltmeter has infinite resistance (it takes no current). An ideal ammeter has zero resistance (it drops no voltage). Real meters approximate this, which is why the jack matters so much.', title: 'Why the two modes are opposites' },
    ],
  },
  {
    id: 's1-series-parallel', title: 'Series and parallel', minutes: 12, kind: 'build',
    summary: 'Same current in series, same voltage in parallel. And why LEDs need one resistor each.',
    setup: () => [batt()],
    body: [
      { h: 'Series: one path' },
      'Components in a row share **the same current**. Their resistances add: **R = R1 + R2**. The voltage splits between them in proportion to their resistance.',
      { h: 'Parallel: several paths' },
      'Components across the same two nodes share **the same voltage**. Currents add. Total resistance drops: **1/R = 1/R1 + 1/R2**. Two equal resistors in parallel give half the resistance.',
      { why: 'Two LEDs in parallel sharing ONE resistor seems to work, but no two LEDs have exactly the same Vf. The one with the lower Vf takes most of the current, heats up, its Vf drops further, and it takes even more. That runaway is called current hogging. One resistor per LED (or per series string) prevents it.', title: 'Why one resistor per LED' },
      { h: 'Your task' },
      'Build two separate LED branches, each with its own resistor, both fed from the rails. Then, separately, build a chain where one current flows through **two resistors in series**.',
    ],
    tasks: [
      { text: 'Light two LEDs at the same time (each 4–20 mA), each with its own resistor.', check: c => litLeds(c).length >= 2 },
      { text: 'Make one current pass through two resistors in series (two resistors sharing a column, carrying the same current).', hint: 'For example 220 Ω from b5→b9 and 220 Ω from c9→c13, then the LED onward.', check: c => {
        const rs = ofKind(c, 'resistor').filter(r => Math.abs(c.res?.parts[r.id]?.i ?? 0) > 0.001);
        return rs.some(a => rs.some(b => a !== b && Math.abs((c.res!.parts[a.id].i) - (c.res!.parts[b.id].i)) < 1e-4 && a.pins.some(h => b.pins.some(k => stripOf(h) === stripOf(k)))));
      } },
    ],
  },
  {
    id: 's1-divider', title: 'Voltage dividers and potentiometers', minutes: 15, kind: 'build',
    summary: 'The most reused circuit in electronics, and the one way it lets you down.',
    setup: () => [
      batt(),
      P('pot', ['a:10', 'a:11', 'a:12'], { ohms: 10000, pos: 0.5 }, 'pot1'),
      P('wire', ['tp:10', 'b:10'], { color: '#e2483d' }, 'wp'),
      P('wire', ['b:12', 'tn:12'], { color: '#2b2b2b' }, 'wn'),
    ],
    meter: { mode: 'V20' },
    body: [
      'Two resistors in series across a supply split the voltage in proportion:',
      { eq: 'Vout = Vin × R2 / (R1 + R2)' },
      'A **potentiometer** is a resistor track with a sliding **wiper**: a divider where you choose the ratio by turning a knob. Volume knobs, joystick axes and servo position sensors are all potentiometers.',
      { h: 'Your task' },
      'Measure the wiper (middle leg, column 11) against the − rail. Turn the knob (select the pot and use its slider) and watch Vout move.',
      { why: 'A divider is a *signal* source, not a *power* source. Connect a load and it sits in parallel with R2, lowering the bottom half and dragging Vout down. That\'s why you can\'t make a 5 V supply from 9 V with two resistors. You need a regulator (Stage 5).', title: 'The loading trap' },
    ],
    tasks: [
      { text: 'Measure the wiper voltage against ground. Set it between 2.0 and 3.0 V.', hint: 'Red probe column 11, black probe in the − rail.', check: c => { const p = c.parts.find(x => x.kind === 'pot'); const v = meterVolts(c); return !!p && v !== null && probesOn(c, stripOf(p.pins[1]), 'tn') && v > 2 && v < 3; } },
      { text: 'Now set it between 6.0 and 7.0 V.', check: c => { const v = meterVolts(c); return v !== null && v > 6 && v < 7 && !!c.meter.red && stripOf(c.meter.red) === '11T'; } },
      { text: 'Load it: add a 1 kΩ resistor from the wiper column to the − rail and watch the reading collapse.', check: c => ofKind(c, 'resistor').some(r => r.pins.some(h => stripOf(h) === '11T') && r.pins.some(h => stripOf(h) === 'tn') && Math.abs(c.res?.parts[r.id]?.i ?? 0) > 0.0005) },
    ],
    after: ['With a 1 kΩ load in parallel with ~3 kΩ of track, the bottom half became ~750 Ω and the output dropped by more than half. Rule of thumb: a divider is accurate only when the load is at least 10× larger than the divider resistors.'],
  },
  {
    id: 's1-switches', title: 'Switches, buttons and control', minutes: 10, kind: 'build',
    summary: 'Opening and closing the loop, the basis of every input.',
    setup: () => [batt(), P('wire', ['tp:3', 'a:5'], {}, 'w1'), P('resistor', ['b:5', 'b:9'], { ohms: 470 }, 'r1'), P('led', ['c:9', 'c:10'], { color: 'green' }, 'led1')],
    body: [
      'A switch is just a controllable gap in the loop. **Slide/toggle switches** stay where you put them. **Push buttons** are "momentary": closed only while held.',
      'The circuit on the board is missing its return path. Put a **push button** between column 10 and the − rail (via a wire) so the LED only lights while you hold it. Click and hold the button on the board to press it.',
      { why: 'On a microcontroller you don\'t switch the LED directly: the button pulls an input pin to 0 V or 5 V and code decides what to do. An input left unconnected "floats" and reads random values. That\'s what pull-up and pull-down resistors fix (Stage 4).', title: 'Where this goes next' },
      { list: [
        'A 4-leg tactile button: legs on the same side of the body are usually always connected. The switch is between the pairs. Here it\'s simplified to 2 legs.',
        'Mechanical contacts **bounce**: they open and close dozens of times in the first few milliseconds. LEDs hide it; microcontrollers don\'t.',
      ] },
    ],
    tasks: [
      { text: 'Add a push button so the LED lights only while it\'s held. Then hold it.', hint: 'Button d10→d14, wire e14 → − rail. Click and hold the button.', check: c => anyLit(c) && c.pressed.size > 0 && ofKind(c, 'button').some(b => c.pressed.has(b.id)) },
      { text: 'Replace the button with a slide switch and turn it on.', check: c => anyLit(c) && ofKind(c, 'switch').some(s => +s.props.closed === 1 && Math.abs(c.res?.parts[s.id]?.i ?? 0) > 0.004) },
    ],
  },
  {
    id: 's1-power-heat', title: 'Power, heat and resistor ratings', minutes: 10, kind: 'build',
    summary: 'Every part has a power limit. P = I²R tells you when you\'ve crossed it.',
    setup: () => [batt(), P('wire', ['tp:5', 'a:5'], {}, 'w1'), P('resistor', ['b:5', 'b:9'], { ohms: 22, watts: 0.25 }, 'rbad'), P('wire', ['a:9', 'tn:9'], {}, 'w2')],
    body: [
      'A common through-hole resistor is rated **¼ W (0.25 W)**. Above that it overheats. Well above it, it browns, smokes and can go open-circuit.',
      { eq: 'P = V² / R = 9² / 22 ≈ 3.7 W', note: '15× the rating. (The battery\'s internal resistance knocks it down a little.)' },
      'The board starts with exactly this mistake. Watch it fail, then fix it.',
      { why: 'Heat is energy that has to leave the part through its surface area. Bigger body = more area = higher rating. That\'s why 1 W and 5 W resistors are physically larger, and why power transistors bolt to heatsinks.', title: 'Why size equals wattage' },
      { list: ['Design rule: keep a part at ≤ 50% of its power rating in steady use.', 'Watch for this in robots: motor drivers, regulators and current-sense resistors all get hot.'] },
    ],
    tasks: [
      { text: 'Let the 22 Ω resistor burn (just watch).', check: c => loggedDamage(c, 'Resistor burnt') },
      { text: 'Replace it with a value that carries over 50 mW but stays under its 0.25 W rating.', hint: 'Select it, press Replace, pick a value: 470 Ω → 0.17 W.', check: c => ofKind(c, 'resistor').some(r => !c.st.damage[r.id] && (c.res?.parts[r.id]?.p ?? 0) > 0.05 && (c.res?.parts[r.id]?.p ?? 0) < +r.props.watts) },
    ],
  },
  {
    id: 's1-shorts-fuses', title: 'Short circuits, fuses and batteries', minutes: 12, kind: 'build',
    summary: 'What a short really does, why batteries sag, and the part that sacrifices itself to save the rest.',
    setup: () => [
      P('battery', ['a:2', 'tn:1'], { volts: 9, rint: 1.5 }, 'bat'),
      P('fuse', ['c:2', 'tp:4'], { amps: 0.5 }, 'fuse1'),
      P('wire', ['tp:6', 'a:6'], {}, 'w1'), P('resistor', ['b:6', 'b:10'], { ohms: 470 }, 'r1'), P('led', ['c:10', 'c:11'], { color: 'yellow' }, 'led1'), P('wire', ['a:11', 'tn:11'], {}, 'w2'),
    ],
    body: [
      'A **short circuit** is a near-zero-resistance path from + to −. Ohm\'s law says I = V / R, so as R → 0, current is limited only by the battery\'s own **internal resistance**. A 9 V alkaline might deliver ~5 A this way. A LiPo can deliver **over 100 A**, enough to melt wires and start fires.',
      { h: 'Internal resistance and sag' },
      'Every battery behaves like an ideal voltage source with a small resistor inside. Draw current and some voltage is lost inside it: **Vterminal = Vemf − I × Rint**. That\'s why a robot\'s voltage dips when motors start, and why a microcontroller on the same battery can reset (a "brown-out").',
      { h: 'Fuses' },
      'This board has a **0.5 A fuse** between the battery and the + rail. Short the rails with a wire and watch it sacrifice itself.',
      { why: 'A fuse protects the WIRING and the battery, not your components. It must sit as close to the battery + as possible. A short between the battery and the fuse is unprotected.', title: 'Where the fuse goes' },
    ],
    tasks: [
      { text: 'Short the rails: wire from the + rail straight to the − rail.', check: c => loggedDamage(c, 'Fuse blew') },
      { text: 'Fix the fault (delete the shorting wire), then Replace the fuse. The LED should come back.', check: c => anyLit(c) && ofKind(c, 'fuse').every(f => !c.st.damage[f.id]) && loggedDamage(c, 'Fuse blew') },
    ],
  },
  {
    id: 's1-ohms-continuity', title: 'Measuring resistance, diodes and continuity', minutes: 12, kind: 'build',
    summary: 'The meter becomes the power source. That\'s why you only do this with the circuit off.',
    setup: () => [
      P('resistor', ['b:5', 'b:9'], { ohms: 220, hidden: 1 }, 'rx1'),
      P('resistor', ['b:12', 'b:16'], { ohms: 4700, hidden: 1 }, 'rx2'),
      P('resistor', ['b:19', 'b:23'], { ohms: 100000, hidden: 1 }, 'rx3'),
      P('diode', ['h:6', 'h:10'], {}, 'd1'),
    ],
    meter: { mode: 'O2k' },
    body: [
      'In Ω mode the meter **pushes its own small test current** through the part and divides the voltage it sees by that current. Two consequences:',
      { list: [
        '**Power off first.** If the circuit has its own voltage, the meter\'s maths is wrong and you\'ll read nonsense, sometimes a negative value.',
        '**Measure parts out of circuit** where possible. In-circuit you measure the part in parallel with everything else connected to it.',
      ] },
      'Three resistors with hidden values are on the board. Measure each. Start on a range, and if you see a lone **1**, go up a range.',
      { h: 'Diode test' },
      'In diode mode the meter pushes ~1 mA and displays the **forward voltage**: ~0.5–0.7 V for silicon diodes, ~1.8–3 V for LEDs (often making them glow faintly). Reversed, it shows **1** (no conduction). This is how you find a diode\'s cathode, check a transistor\'s junctions, or find which LED leg is which.',
      { why: 'A real meter beeps in continuity mode below ~30–50 Ω. It\'s the fastest way to find broken wires, cold solder joints and accidental shorts on a PCB, which you\'ll do a lot in Stage 8.', title: 'Continuity: your most-used test' },
    ],
    tasks: [
      { text: 'Measure the left resistor (columns 5–9).', check: c => probesAcross(c, c.parts.find(p => p.id === 'rx1')) && c.meter.mode.startsWith('O') && c.res?.meter.text !== '1' },
      { text: 'Measure the middle resistor (12–16). You\'ll need a higher range.', check: c => probesAcross(c, c.parts.find(p => p.id === 'rx2')) && ['O20k', 'O200k'].includes(c.meter.mode) && c.res?.meter.text !== '1' },
      { text: 'Measure the right resistor (19–23).', check: c => probesAcross(c, c.parts.find(p => p.id === 'rx3')) && ['O200k', 'O2M'].includes(c.meter.mode) && c.res?.meter.text !== '1' },
      { text: 'Diode mode: find the orientation where the diode reads ~0.65 V.', hint: 'Red probe on the anode (column 6), black on the cathode band (column 10).', check: c => c.meter.mode === 'diode' && probesAcross(c, c.parts.find(p => p.id === 'd1')) && parseFloat(c.res?.meter.text ?? '9') < 0.8 },
    ],
  },
  // ───────── fault lab ─────────
  {
    id: 's1-fault-gap', title: 'Fault lab 1: the column trap', minutes: 5, kind: 'fault',
    summary: 'Built "correctly", but the LED is dark. Find out why.',
    setup: () => [batt(), P('wire', ['tp:3', 'a:5']), P('resistor', ['b:5', 'd:5'], { ohms: 470 }, 'r1'), P('led', ['c:9', 'c:10'], { color: 'red' }), P('wire', ['a:10', 'tn:10'])],
    body: ['This LED circuit has every part it needs, but nothing lights. Use the meter (and hover over the holes) to find the fault. Diagnostics will tell you if you get stuck, but try the meter first.', { why: 'Real debugging method: measure voltage at each node along the loop, starting from +. The fault is where the voltage changes when it shouldn\'t (or doesn\'t change when it should).', title: 'Method' }],
    tasks: [{ text: 'Make the LED light at a safe current.', check: c => anyLit(c) }],
    after: ['Both resistor legs were in column 5, on the same clip. The resistor was bypassed and column 9 was never connected. Always span components across different columns.'],
  },
  {
    id: 's1-fault-reverse', title: 'Fault lab 2: dark and cold', minutes: 5, kind: 'fault',
    summary: 'No current at all, and nothing is damaged.',
    setup: () => [batt(), P('wire', ['tp:3', 'a:5']), P('resistor', ['b:5', 'b:9'], { ohms: 470 }), P('led', ['c:10', 'c:9'], { color: 'blue' }, 'ledr'), P('wire', ['a:10', 'tn:10'])],
    body: ['Measure the voltage across the LED. You\'ll find almost the full 9 V across it, but backwards. What does that tell you?', 'To fix it, select the part and press **Flip** (the same as pulling it out and turning it round).'],
    tasks: [{ text: 'Make the LED light.', check: c => anyLit(c) }],
    after: ['A reversed diode blocks current, so the entire supply appears across it with no current flowing. "Full voltage across a part with no current through it" is the signature of an open circuit at that part.'],
  },
  {
    id: 's1-fault-rails', title: 'Fault lab 3: the dead half', minutes: 5, kind: 'fault',
    summary: 'Power is on, the circuit looks perfect, and it does nothing.',
    setup: () => [batt(), P('wire', ['bp:4', 'j:6']), P('resistor', ['i:6', 'i:10'], { ohms: 470 }), P('led', ['h:10', 'h:11'], { color: 'green' }), P('wire', ['j:11', 'bn:11'])],
    body: ['Measure from the bottom + rail to the bottom − rail.'],
    tasks: [{ text: 'Make the LED light.', check: c => anyLit(c) }],
    after: ['The top and bottom rails aren\'t connected. Bridge them once at the start of every build so you never have to think about it.'],
  },
  {
    id: 's1-fault-burnt', title: 'Fault lab 4: it worked for a second', minutes: 6, kind: 'fault',
    summary: 'Someone wired this LED straight to the battery. It flashed and died.',
    setup: () => [batt(), P('wire', ['tp:3', 'a:9']), P('led', ['c:9', 'c:10'], { color: 'red' }, 'ledb'), P('wire', ['a:10', 'tn:10'])],
    damage: { ledb: 'burnt' },
    body: ['Two things are wrong: a part has been destroyed, and the design that destroyed it is still there. Replacing the part without fixing the design just burns another one. Fix the cause first, then replace.'],
    tasks: [{ text: 'Get a working LED at a safe current.', check: c => anyLit(c) }],
  },
  {
    id: 's1-fault-gapcross', title: 'Fault lab 5: across the canyon', minutes: 5, kind: 'fault',
    summary: 'The resistor and LED look like they share a column. Do they?',
    setup: () => [batt(), P('wire', ['tp:3', 'a:5']), P('resistor', ['b:5', 'e:9'], { ohms: 470 }), P('led', ['f:9', 'f:10'], { color: 'yellow' }), P('wire', ['j:10', 'bn:10']), P('wire', ['tn:28', 'bn:28'])],
    body: ['Hover the holes in column 9 above and below the centre gap.'],
    tasks: [{ text: 'Make the LED light.', check: c => anyLit(c) }],
    after: ['The centre gap separates e from f. That\'s deliberate: it lets chips straddle the gap without shorting opposite pins.'],
  },
];

export const stage1: Stage = {
  id: 's1', n: 1, title: 'Electricity & the breadboard', color: '#f2c230', depth: 'full',
  tagline: 'Voltage, current, resistance, power. Build, measure, break and fix real circuits.',
  lessons: L,
};
