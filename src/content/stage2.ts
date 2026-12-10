import { stripOf } from '../engine/board';
import type { Stage } from './types';
import { P, batt, anyLit, meterVolts, probesAcross, ofKind, litLeds } from './types';

export const stage2: Stage = {
  id: 's2', n: 2, title: 'Components & semiconductors', color: '#3fbf5f', depth: 'full',
  tagline: 'Diodes, capacitors, transistors, MOSFETs, sensors: what\'s inside each and when to pick which.',
  lessons: [
    {
      id: 's2-colorcode', title: 'Reading parts: colour codes and datasheets', minutes: 10, kind: 'concept', widget: 'colorcode',
      summary: 'Decode resistors in seconds, and learn which four lines of a datasheet actually matter.',
      body: [
        'Resistors are labelled with coloured bands: two **digits**, a **multiplier** (number of zeros), and a **tolerance** band (gold = ±5%, brown = ±1%). Read from the end *opposite* the gold band.',
        { eq: 'yellow violet red gold = 4 7 ×100 = 4 700 Ω = 4.7 kΩ ±5%' },
        'Mnemonic for 0–9: black, brown, red, orange, yellow, green, blue, violet, grey, white.',
        { h: 'Standard values' },
        'You can\'t buy a 500 Ω resistor in the common range. Values come in the **E12 series**: 10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82, times powers of ten. Calculate, then round to the nearest E12 value, rounding *up* when the result protects a part (LED current).',
        { h: 'Reading any datasheet' },
        { list: [
          '**Absolute maximum ratings**: exceed these and the part may die. Never design to them.',
          '**Recommended operating conditions**: where you should actually design.',
          '**Electrical characteristics**: typical and min/max values (Vf, β, Rds(on)…). Design for the worst case, not the typical.',
          '**Pinout diagram**: always check it. The same TO-92 package has different pin orders for different transistors.',
        ] },
        { warn: 'Never trust a pinout from memory or a random image. 2N2222 (metal can), PN2222 and BC547 all have different leg orders. Check the datasheet for the exact part number printed on yours, or use the meter\'s diode test to find the base.' },
      ],
      quiz: [
        { q: 'Brown, black, orange, gold is…', options: ['103 Ω', '1 kΩ', '10 kΩ', '100 kΩ'], answer: 2, why: '1, 0, ×1000 = 10 000 Ω.' },
        { q: 'You calculate 390 Ω for an LED but only have E12 values 330 and 470. Which is safer for the LED?', options: ['330 Ω', '470 Ω'], answer: 1, why: 'A larger resistor means less current. Round toward safety.' },
        { q: 'Which datasheet section should you design to?', options: ['Absolute maximum ratings', 'Recommended operating conditions'], answer: 1, why: 'Absolute max is the edge of destruction, not a target.' },
      ],
    },
    {
      id: 's2-diodes', title: 'Diodes: one-way valves', minutes: 12, kind: 'build',
      summary: 'Forward drop, reverse blocking, and reverse-polarity protection.',
      setup: () => [batt(), P('wire', ['tp:3', 'a:4']), P('diode', ['b:4', 'b:8'], {}, 'd1'), P('resistor', ['c:8', 'c:12'], { ohms: 470 }), P('led', ['d:12', 'd:13'], { color: 'red' }), P('wire', ['a:13', 'tn:13'])],
      meter: { mode: 'V2' },
      body: [
        'A silicon diode is a **PN junction**: P-type silicon (doped to have "holes") meets N-type (extra electrons). At the boundary a **depletion region** forms, an insulating zone with a built-in ~0.6–0.7 V barrier.',
        { list: [
          '**Forward bias** (anode more positive): once you overcome ~0.65 V, the barrier collapses and current flows freely.',
          '**Reverse bias**: the depletion region widens and almost nothing flows, until the reverse breakdown voltage (1000 V for a 1N4007).',
        ] },
        { h: 'Uses you\'ll meet constantly' },
        { list: [
          '**Reverse-polarity protection**: a series diode means a backwards battery does nothing instead of destroying everything. The cost is a 0.7 V loss and heat (0.7 V × I).',
          '**Flyback / freewheel**: across motors and relays, catching the voltage spike when a coil switches off (Stage 5).',
          '**Rectification**: turning AC into DC.',
        ] },
        { why: 'A Schottky diode (e.g. 1N5819) drops only ~0.3 V because it uses a metal-semiconductor junction. Use one for reverse-polarity protection on battery-powered robots: less wasted voltage and heat.', title: 'Why Schottky diodes exist' },
      ],
      tasks: [
        { text: 'Measure the diode\'s forward drop (V 2 range). Expect ~0.65–0.7 V.', check: c => probesAcross(c, c.parts.find(p => p.id === 'd1')) && Math.abs(meterVolts(c) ?? 0) > 0.6 && Math.abs(meterVolts(c) ?? 0) < 0.8 },
        { text: 'Flip the diode. The LED goes dark. Measure the diode now: almost the whole supply is across it.', check: c => { const d = c.parts.find(p => p.id === 'd1'); return !!d && stripOf(d.pins[0]) === '8T' && !anyLit(c, 0.0005, 1); } },
        { text: 'Flip it back so the circuit works again.', check: c => anyLit(c) },
      ],
    },
    {
      id: 's2-capacitors', title: 'Capacitors and RC time', minutes: 15, kind: 'build', widget: 'rc',
      summary: 'Charge storage, the time constant τ = RC, and why every chip wants a 100 nF capacitor next to it.',
      setup: () => [
        batt(),
        P('switch', ['tp:4', 'a:4'], { closed: 0 }, 'sw1'),
        P('resistor', ['b:4', 'b:8'], { ohms: 10000 }, 'rc'),
        P('cap', ['c:8', 'c:9'], { uF: 100, vmax: 16 }, 'c1'),
        P('wire', ['a:9', 'tn:9']),
        P('button', ['d:8', 'd:12'], {}, 'dis'),
        P('resistor', ['e:12', 'tn:12'], { ohms: 220 }),
      ],
      meter: { mode: 'V20' },
      body: [
        'A capacitor is two conductive plates separated by an insulator. Push current in and charge piles up on the plates; the voltage rises as it fills: **Q = C × V**. Capacity is in **farads**. Real parts are µF (10⁻⁶) to pF (10⁻¹²).',
        { h: 'The time constant' },
        'Through a resistor, a capacitor charges along an exponential curve. After one **τ = R × C** it reaches 63%; after 5τ it\'s ~99%.',
        { eq: 'τ = 10 kΩ × 100 µF = 1.0 s' },
        'Put the meter across the capacitor, close the switch and watch the scope trace. Then open the switch and hold the discharge button.',
        { why: 'A capacitor resists sudden changes in voltage. Every chip draws current in sharp spikes; the 100 nF "decoupling" cap right at its power pins supplies those spikes locally, so the long wires to the battery don\'t have to. Skip them and microcontrollers reset randomly. Big electrolytics (470–1000 µF) across servo power do the same for motor surges.', title: 'Why capacitors are everywhere' },
        { warn: 'Electrolytic capacitors are polarised and have a voltage rating. Reverse them or exceed the rating and they bulge, vent or pop. Pick a rating ≥ 1.5× the circuit voltage.' },
      ],
      tasks: [
        { text: 'Put the meter across the capacitor and close the switch. Wait until it passes 63% of 9 V (≈ 5.7 V).', check: c => { const p = c.parts.find(x => x.id === 'c1'); return probesAcross(c, p) && (meterVolts(c) ?? 0) > 5.6; } },
        { text: 'Open the switch. The capacitor holds its charge. Then hold the discharge button until it\'s below 1 V.', check: c => { const s = c.parts.find(x => x.id === 'sw1'); const r = c.res?.parts['c1']; return !!s && +s.props.closed === 0 && !!r && r.v < 1; } },
      ],
      after: ['Discharge through 220 Ω has τ = 22 ms. That\'s why it emptied almost instantly. Same capacitor, different resistor, different speed: this is how RC timers, debouncing filters and PWM smoothing filters work.'],
    },
    {
      id: 's2-bjt', title: 'Transistors (BJT): switch or amplifier', minutes: 18, kind: 'build',
      summary: 'A tiny base current controls a big collector current. Get it fully on, or it gets hot.',
      setup: () => [
        batt(5, 0.1),
        P('wire', ['tp:4', 'a:4']), P('resistor', ['b:4', 'b:8'], { ohms: 220 }, 'rl'), P('led', ['c:8', 'c:15'], { color: 'red' }, 'ledq'),
        P('npn', ['a:13', 'a:14', 'a:15'], { beta: 100 }, 'q1'),
        P('wire', ['e:13', 'tn:13']),
        P('switch', ['tp:19', 'e:19'], { closed: 1 }, 'swb'),
      ],
      body: [
        'An **NPN bipolar transistor** has three legs: **Emitter**, **Base**, **Collector**. Base-to-emitter is a diode (~0.65 V). Push a small current into the base and the transistor allows up to **β (hFE) times** that current from collector to emitter. β is ~100 for a 2N2222.',
        { h: 'Three regions' },
        { list: [
          '**Cut-off**: no base current → off, like an open switch.',
          '**Active**: Ic = β × Ib. The transistor acts as an amplifier and drops significant voltage, so it **gets hot**.',
          '**Saturated**: so much base current that the transistor is fully on (Vce ≈ 0.1–0.2 V). It acts as a switch and stays cool.',
        ] },
        { eq: 'Ib needed ≈ Iload / β × 3 (safety factor)  →  Rb = (Vin − 0.65) / Ib' },
        'The LED-side is wired. The base needs a resistor from the switch (column 19) to the base (column 14). Then try values: 1 kΩ, then 100 kΩ, and read the transistor\'s region in the inspector.',
        { warn: 'Never connect the base straight to a supply without a resistor. The base-emitter junction is a diode, and without current limiting it burns exactly like an LED would.' },
        { why: 'This is a "low-side switch": the load sits between + and the collector, and the emitter goes to ground. An Arduino pin can source only ~20 mA, but through a transistor it can switch hundreds. Low-side is used because the emitter is fixed at ground, so the 5 V pin can always drive the base fully.', title: 'Why the load goes on top' },
      ],
      tasks: [
        { text: 'Add a base resistor from column 19 to column 14 so the LED lights and the transistor is SATURATED.', hint: '1 kΩ: Ib ≈ 4 mA, which is 30× more than this 13 mA load needs.', check: c => anyLit(c) && c.res?.parts['q1']?.mode === 'saturated' },
        { text: 'Change the base resistor to 100 kΩ. The LED dims and the transistor drops into the ACTIVE region.', check: c => c.res?.parts['q1']?.mode === 'active' && (c.res?.parts['q1']?.ic ?? 0) > 0.001 },
        { text: 'Turn the base switch off: the transistor is cut off.', check: c => c.res?.parts['q1']?.mode === 'cut-off' && ofKind(c, 'resistor').length >= 2 },
      ],
    },
    {
      id: 's2-mosfet', title: 'MOSFETs: switching real loads', minutes: 18, kind: 'build',
      summary: 'Voltage-driven switches for motors and LED strips, plus the two classic MOSFET bugs.',
      setup: () => [
        batt(6, 0.3),
        P('motor', ['tp:5', 'a:8'], { ohms: 6 }, 'm1'),
        P('nmos', ['a:7', 'b:8', 'a:9'], {}, 'fet'),
        P('wire', ['e:9', 'tn:9']),
        P('switch', ['tp:12', 'c:12'], { closed: 0 }, 'swg'),
        P('wire', ['d:12', 'd:7']),
      ],
      body: [
        'A **MOSFET** (N-channel here) has **Gate**, **Drain**, **Source**. The gate is insulated: it draws essentially **no steady current**. The *voltage* between gate and source (Vgs) opens a channel from drain to source.',
        { list: [
          '**Rds(on)**: on-resistance when fully on. IRLZ44N: ~0.025 Ω, so a 2 A motor wastes only 0.1 W.',
          '**Logic-level**: the "L" in IRL means fully on at Vgs = 5 V. Many common MOSFETs (IRF540, IRFZ44N) need 10 V and are only *half* on from an Arduino. That\'s the #1 MOSFET mistake.',
          '**Vgs(th)**: the threshold where it *starts* turning on, not where it\'s fully on.',
        ] },
        { h: 'Bug 1: the floating gate' },
        'The gate is a small capacitor. Disconnect the drive and it **holds its charge**, so the MOSFET stays on, or drifts half-on and overheats. Fix: a **10 kΩ pull-down** from gate to source.',
        { h: 'Bug 2: no flyback diode' },
        'A motor is a coil (inductor). Coils resist changes in current. Switch it off suddenly and it forces the current on by generating a large voltage spike across the MOSFET. Fix: a diode across the motor, **cathode (band) toward +**, so the coil\'s current has a path to circulate and die out.',
        { warn: 'Get the flyback diode backwards and it shorts the supply the moment the MOSFET turns on.' },
      ],
      tasks: [
        { text: 'First, protect it: add a 1N4007 across the motor, band (cathode) on the + rail, anode in column 8.', check: c => ofKind(c, 'diode').some(d => !c.st.damage[d.id] && stripOf(d.pins[1]) === 'tp' && stripOf(d.pins[0]) === '8T') },
        { text: 'Turn the motor on with the gate switch.', check: c => (c.res?.parts['m1']?.rpm ?? 0) > 120 },
        { text: 'Switch it off. Does it stop? Add a 10 kΩ pull-down (gate column 7 → − rail) so it really turns off.', check: c => { const s = c.parts.find(x => x.id === 'swg'); return !!s && +s.props.closed === 0 && ofKind(c, 'resistor').some(r => r.pins.some(h => stripOf(h) === '7T') && r.pins.some(h => stripOf(h) === 'tn')) && (c.res?.parts['fet']?.mode === 'off'); } },
      ],
      after: ['BJT or MOSFET? For switching anything above ~200 mA, use a logic-level MOSFET: no base current, tiny losses, cooler. BJTs are still fine for small loads (LEDs, buzzers, relay coils) and are cheap and robust.'],
    },
    {
      id: 's2-zener', title: 'Zener diodes and simple regulation', minutes: 10, kind: 'build',
      summary: 'Using breakdown on purpose to clamp a voltage. And why real projects use regulators instead.',
      setup: () => [batt(), P('wire', ['tp:3', 'a:5']), P('resistor', ['b:5', 'b:9'], { ohms: 470 }), P('zener', ['c:10', 'c:9'], { vz: 5.1 }, 'z1'), P('wire', ['a:10', 'tn:10'])],
      meter: { mode: 'V20' },
      body: [
        'A Zener is a diode designed to break down at a precise **reverse** voltage without damage. Put it in **backwards** (band toward +) with a series resistor and it clamps the voltage across it to Vz.',
        { eq: 'Iz = (9 − 5.1) / 470 ≈ 8.3 mA' },
        'Measure it, then load the output with a 1 kΩ resistor in parallel and see it hold, until you load it more than the resistor can supply.',
        { why: 'Zeners are great for clamping signals (protecting an input pin) and voltage references. For powering anything, use a linear regulator (AMS1117, LM7805) or, for efficiency, a buck converter. A Zener wastes current constantly and can\'t supply much.', title: 'Why not power things with it?' },
      ],
      tasks: [
        { text: 'Measure the Zener voltage (4.9–5.3 V).', check: c => probesAcross(c, c.parts.find(p => p.id === 'z1')) && Math.abs(meterVolts(c) ?? 0) > 4.9 && Math.abs(meterVolts(c) ?? 0) < 5.3 },
        { text: 'Add a 1 kΩ load across the Zener. Does it still read ~5 V?', check: c => ofKind(c, 'resistor').some(r => r.pins.map(stripOf).sort().join() === ['10T', '9T'].sort().join()) && Math.abs(meterVolts(c) ?? 0) > 4.5 },
      ],
    },
    {
      id: 's2-ldr', title: 'Sensors: turning the world into a voltage', minutes: 10, kind: 'build',
      summary: 'Most analog sensors are a resistance that changes. A divider turns that into something a microcontroller can read.',
      setup: () => [batt(5, 0.1), P('wire', ['tp:5', 'a:5']), P('ldr', ['b:5', 'b:9'], { lux: 300 }, 'ldr1'), P('resistor', ['c:9', 'c:13'], { ohms: 10000 }), P('wire', ['a:13', 'tn:13'])],
      meter: { mode: 'V20' },
      body: [
        'A **photoresistor (LDR)** drops from ~1 MΩ in the dark to ~1 kΩ in bright light. Paired with a fixed 10 kΩ resistor it forms a divider whose output voltage (column 9) rises with light.',
        'Select the LDR and drag the light slider. Watch the voltage.',
        { why: 'Choose the fixed resistor near the sensor\'s resistance at the light level you care about most. That\'s where the divider is most sensitive. The same trick works for thermistors (temperature), flex sensors and force-sensitive resistors.', title: 'Picking the fixed resistor' },
        'In Stage 4 this voltage goes into an Arduino analog pin (0–5 V → 0–1023).',
      ],
      tasks: [
        { text: 'Measure column 9 vs ground in the dark (light < 1 lux). Under 1 V?', check: c => { const l = c.parts.find(p => p.id === 'ldr1'); const v = meterVolts(c); return !!l && +l.props.lux < 1 && v !== null && v < 1 && !!c.meter.red && stripOf(c.meter.red) === '9T'; } },
        { text: 'Now in bright light (> 1000 lux). Over 3.5 V?', check: c => { const l = c.parts.find(p => p.id === 'ldr1'); const v = meterVolts(c); return !!l && +l.props.lux > 1000 && v !== null && v > 3.5; } },
      ],
    },
    {
      id: 's2-buzzer-driver', title: 'Mini project: light-activated alarm', minutes: 15, kind: 'build',
      summary: 'Combine a sensor divider and a transistor: no code, just analog thinking.',
      setup: () => [batt(5, 0.1)],
      body: [
        'Build a circuit where a buzzer **and** an LED turn on when it gets bright. Ingredients: LDR + resistor divider into the base of an NPN (through a resistor), with the LED+resistor and the buzzer in parallel on the collector side.',
        { why: 'The transistor\'s base needs ~0.65 V to turn on. The divider\'s output crosses that threshold as the light changes, which makes a crude comparator. In Stage 4 a microcontroller does this precisely, with a threshold set in code.', title: 'How the threshold works' },
        { list: ['Hint: LDR from + to the divider midpoint, 10 kΩ from the midpoint to ground.', 'Midpoint → 4.7 kΩ → base. Emitter → ground.', 'Collector loads: LED + 220 Ω to +, buzzer to +.'] },
      ],
      tasks: [
        { text: 'Bright (> 1000 lux): the LED is lit and the buzzer draws current.', check: c => litLeds(c).length > 0 && ofKind(c, 'buzzer').some(b => (c.res?.parts[b.id]?.i ?? 0) > 0.005) && ofKind(c, 'ldr').some(l => +l.props.lux > 1000) && ofKind(c, 'npn').length > 0 },
        { text: 'Dark (< 1 lux): both off.', check: c => ofKind(c, 'ldr').some(l => +l.props.lux < 1) && !anyLit(c, 0.001, 1) && ofKind(c, 'npn').length > 0 },
      ],
    },
  ],
};
