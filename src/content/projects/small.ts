import { dipPins } from '../../engine/parts';
import { joined } from '../../engine/solver';
import type { Lesson } from '../types';
import { P, seen } from '../types';
import { ledOnPin, lastNumber, out, pulses, running, serialHas, sv, uno, wiredTo } from './common';
import { stripOf } from '../../engine/board';

const TEST3 = `// Wiring test: all three LEDs on
void setup() {
  pinMode(12, OUTPUT);   // red
  pinMode(11, OUTPUT);   // yellow
  pinMode(10, OUTPUT);   // green
  digitalWrite(12, HIGH);
  digitalWrite(11, HIGH);
  digitalWrite(10, HIGH);
}

void loop() {
}
`;
const TRAFFIC = `// Traffic light
void setup() {
  pinMode(12, OUTPUT);   // red
  pinMode(11, OUTPUT);   // yellow
  pinMode(10, OUTPUT);   // green
}

// one function so every state sets ALL three lights: no state can forget one
void light(int r, int y, int g, int ms) {
  digitalWrite(12, r);
  digitalWrite(11, y);
  digitalWrite(10, g);
  delay(ms);
}

void loop() {
  light(LOW, LOW, HIGH, 3000);   // green: go
  light(LOW, HIGH, LOW, 1000);   // yellow: prepare to stop
  light(HIGH, LOW, LOW, 3000);   // red: stop
}
`;

const ledSteps = (pin: number, color: string, col: number) => ({
  title: `Wire the ${color} LED to pin D${pin}`,
  body: [
    `Jumper from **D${pin}** to column ${col} (row a). A **220 Ω** resistor from column ${col} to column ${col + 3}. LED anode in column ${col + 3}, cathode in column ${col + 4}. Wire from column ${col + 4} to the **top − rail**.`,
  ],
  check: (c: Parameters<NonNullable<Lesson['tasks']>[number]['check']>[0]) => ledOnPin(c, pin),
  hint: 'The wiring-test sketch must be uploaded for the LED to light.',
});

export const smallProjects: Lesson[] = [
  {
    id: 'p-traffic', kind: 'project', level: 1, title: 'Traffic light', minutes: 25,
    summary: 'Three LEDs, three pins, one timed sequence. The classic first Arduino project, done properly.',
    parts: ['Arduino Uno', '3 × LED (red, yellow, green)', '3 × 220 Ω', 'jumper wires'],
    learn: ['digital outputs', 'current budgeting', 'functions', 'timing with delay()'],
    setup: () => [uno(), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }, 'gnd')],
    code: TEST3,
    body: [
      'You\'ll wire three LED circuits that share one ground, check the wiring with a test sketch, then write the light sequence as a function.',
      { why: 'Each LED gets its own resistor and its own pin. Total current: 3 × ~12 mA = 36 mA, well inside the Uno\'s 200 mA chip limit, and each pin stays under 20 mA.', title: 'Why one resistor per LED' },
    ],
    steps: [
      { title: 'Plan the circuit', body: ['The Uno\'s GND is already on the **top − rail**. Each LED circuit is: **pin → 220 Ω → LED anode, cathode → − rail**.', { eq: 'I = (5 V − 2 V) / (220 Ω + 25 Ω) ≈ 12 mA per LED' }, 'The test sketch is already in the editor: it turns all three pins HIGH. **Upload it now**, then wire one LED at a time. Each step checks itself when that LED lights.'] },
      ledSteps(12, 'red', 5), ledSteps(11, 'yellow', 12), ledSteps(10, 'green', 19),
      { title: 'Write the sequence', code: TRAFFIC, body: ['Load the traffic-light code and upload. `light()` sets all three LEDs every time, so no state can leave a lamp on by accident. The function takes 4 numbers: red, yellow, green, and how long to hold.', { why: 'Splitting the repeated part into a function means each state is one line. When you change the timing or add a state, there\'s one place to edit, not three.', title: 'Why a function' }], check: c => running(c) && [10, 11, 12].every(n => pulses(c.mcu, n).length >= 1) && [10, 11, 12].filter(n => out(c, n) === 255).length === 1 },
      { title: 'Make green last 5 seconds', body: ['Edit the green line to `5000`, upload, and watch one full cycle.'], check: c => pulses(c.mcu, 10).some(d => Math.abs(d - 5000) < 120) },
    ],
    after: ['A real traffic controller is the same thing plus inputs (pedestrian buttons, vehicle sensors) and a **state machine** instead of fixed delays. That\'s the medium "Pedestrian crossing" project.'],
  },
  {
    id: 'p-morse', kind: 'project', level: 1, title: 'Morse code SOS beacon', minutes: 25,
    summary: 'Light and sound together: functions, constants and precise timing.',
    parts: ['Arduino Uno', 'LED + 220 Ω', 'active buzzer + 100 Ω'],
    learn: ['functions with parameters', 'constants', 'timing ratios', 'driving two loads'],
    setup: () => [uno(), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }, 'gnd')],
    code: `// SOS in Morse code: ... --- ...
const int LED = 13;
const int BUZZ = 8;
const int UNIT = 150;   // ms: the length of one dot

void setup() {
  pinMode(LED, OUTPUT);
  pinMode(BUZZ, OUTPUT);
}

// one mark: on for 'units' dots, then a one-dot gap
void mark(int units) {
  digitalWrite(LED, HIGH);
  digitalWrite(BUZZ, HIGH);
  delay(units * UNIT);
  digitalWrite(LED, LOW);
  digitalWrite(BUZZ, LOW);
  delay(UNIT);
}

void letterS() { mark(1); mark(1); mark(1); delay(2 * UNIT); }
void letterO() { mark(3); mark(3); mark(3); delay(2 * UNIT); }

void loop() {
  letterS();
  letterO();
  letterS();
  delay(4 * UNIT);   // word gap (7 units in total)
}
`,
    body: [
      'Morse code is pure timing. A dot is 1 unit, a dash 3 units, gaps between marks 1 unit, between letters 3, between words 7. Get the ratios right and anyone can read it. **SOS = ··· ––– ···**',
      { why: 'Everything is a multiple of UNIT, so changing one number changes the whole speed and keeps the ratios correct. A "magic number" typed in ten places is how bugs start.', title: 'Why a UNIT constant' },
    ],
    steps: [
      { title: 'Wire the LED on D13', body: ['D13 → 220 Ω → LED → − rail (column 5 onward is free). Upload the sketch that\'s in the editor.'], check: c => running(c) && seen(c, 'm13', ledOnPin(c, 13) ? 'y' : null).size > 0 },
      { title: 'Read the dots and dashes', body: ['Watch a full cycle: three short, three long, three short. The checker measures the pulse lengths: dots ≈ 150 ms, dashes ≈ 450 ms.'], check: c => { const p = pulses(c.mcu, 13); return p.filter(d => Math.abs(d - 150) < 20).length >= 3 && p.filter(d => Math.abs(d - 450) < 30).length >= 3; } },
      { title: 'Add the buzzer on D8', body: ['Active buzzer **+** leg toward D8 through a **100 Ω** resistor, − leg to the − rail.', { why: 'An active buzzer draws ~30 mA at 5 V, over the 20 mA per-pin recommendation. 100 Ω in series brings it to ~14 mA: quieter, but the pin is safe. For full volume you\'d switch it with a transistor (Stage 2).', title: 'Why the 100 Ω' }], check: c => seen(c, 'bz', c.parts.some(p => p.kind === 'buzzer' && (c.res?.parts[p.id]?.i ?? 0) > 0.005) ? 'y' : null).size > 0 },
      { title: 'Speed it up', body: ['Change `UNIT` to **100** and upload. Every timing scales with it.'], check: c => pulses(c.mcu, 13).slice(-6).filter(d => Math.abs(d - 100) < 15).length >= 3 },
    ],
  },
  {
    id: 'p-nightlight', kind: 'project', level: 1, title: 'Automatic night light', minutes: 25,
    summary: 'A light sensor, the ADC, and PWM: brighter when it gets darker.',
    parts: ['Arduino Uno', 'photoresistor (LDR)', '10 kΩ', 'LED + 220 Ω'],
    learn: ['voltage dividers as sensors', 'analogRead', 'map() and inverting a range', 'PWM'],
    setup: () => [uno(), P('wire', ['uno:5V', 'tp:2']), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }), P('ldr', ['tp:6', 'a:6'], { lux: 300 }, 'ldr')],
    code: `// Step 1: read the light sensor
void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(A0);   // 0..1023
  Serial.println(raw);
  delay(200);
}
`,
    body: ['The LDR is already on the top + rail (5 V from the Uno). You\'ll finish the divider, read it, then drive an LED with the inverse of the light level.'],
    steps: [
      { title: 'Finish the divider and read it', body: ['10 kΩ from column 6 to the − rail. Jumper from column 6 to **A0**. Upload.', { why: 'The LDR on top and 10 kΩ on the bottom: more light → LDR resistance falls → the midpoint voltage rises → a bigger number. Swap them and the sensor reads "darkness" instead.', title: 'Which way round?' }], check: c => running(c) && !!c.mcu?.isDriven(14) && serialHas(c, /^\d+$/) },
      { title: 'Watch the numbers', body: ['Select the LDR and drag its light slider from dark to bright. The serial monitor follows. Note roughly what reading means "dark" for you.'], check: c => { const v = lastNumber(c); const s = seen(c, 'range', v === null ? null : v < 200 ? 'lo' : v > 800 ? 'hi' : null); return s.size >= 2; } },
      {
        title: 'Add the LED and the brightness code', body: ['D9 (a PWM pin, marked ~) → 220 Ω → LED → − rail. Load and upload the night-light code.', { why: '`map(raw, 0, 1023, 255, 0)` swaps the output range, so a low reading (dark) becomes a high brightness. `constrain()` makes sure nothing outside 0–255 ever reaches analogWrite().', title: 'Inverting with map()' }],
        code: `// Night light: the darker it is, the brighter the LED
void setup() {
  Serial.begin(9600);
  pinMode(9, OUTPUT);
}

void loop() {
  int raw = analogRead(A0);
  int level = map(raw, 0, 1023, 255, 0);   // invert: dark → bright
  level = constrain(level, 0, 255);
  analogWrite(9, level);
  Serial.println(level);
  delay(50);
}
`,
        check: c => running(c) && ledOnPin(c, 9, 0.0005),
      },
      { title: 'Test darkness', body: ['Set the LDR below **1 lux**. The LED should be near full brightness (level > 200).'], check: c => +(c.parts.find(p => p.id === 'ldr')?.props.lux ?? 999) < 1 && out(c, 9) > 200 },
      { title: 'Test daylight', body: ['Set it above **1000 lux**. The LED should be nearly off (level < 40).'], check: c => +(c.parts.find(p => p.id === 'ldr')?.props.lux ?? 0) > 1000 && out(c, 9) < 40 },
    ],
    after: ['Real night lights add **hysteresis** (switch on below one level, off above a higher one) so they don\'t flicker at dusk. The thermostat project uses exactly that trick.'],
  },
  {
    id: 'p-reaction', kind: 'project', level: 1, title: 'Reaction-timer game', minutes: 25,
    summary: 'Wait for the light, hit the button: millis(), random(), and catching cheaters.',
    parts: ['Arduino Uno', 'LED + 220 Ω', 'push button'],
    learn: ['INPUT_PULLUP', 'millis() timing', 'random()', 'early-exit logic'],
    setup: () => [uno(), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }), P('button', ['d:20', 'd:24'], {}, 'btn')],
    code: `// Reaction timer
void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT);
  pinMode(2, INPUT_PULLUP);       // button: pin 2 → GND
  Serial.println("Press the button when the LED lights!");
}

void loop() {
  digitalWrite(13, LOW);
  delay(random(1500, 4000));      // unpredictable wait

  if (digitalRead(2) == LOW) {    // already pressed: cheating!
    Serial.println("Too soon!");
    delay(1000);
    return;                       // start over
  }

  digitalWrite(13, HIGH);
  unsigned long start = millis();
  while (digitalRead(2) == HIGH) {   // wait for the press
    delay(1);
    if (millis() - start > 3000) break;
  }
  unsigned long t = millis() - start;
  digitalWrite(13, LOW);

  if (t >= 3000) Serial.println("Too slow!");
  else {
    Serial.print(t);
    Serial.println(" ms");
  }
  delay(1500);
}
`,
    body: [
      'Humans react to a visual signal in about 200–250 ms. The Uno can time it to the millisecond with `millis()`.',
      { why: 'If the LED lit after a fixed delay, you\'d learn the rhythm and press early. `random(1500, 4000)` makes the wait unpredictable, so the measurement is honest.', title: 'Why random()' },
    ],
    steps: [
      { title: 'Wire the LED and the button', body: ['LED: D13 → 220 Ω → LED → − rail. Button: column 20 → **D2**, column 24 → − rail (the Uno\'s internal pull-up does the rest). Upload.'], check: c => running(c) && serialHas(c, /Press the button/) && wiredTo(c, '20T', 2) },
      { title: 'Play', body: ['When the LED lights, press and hold the button (click the red cap). Your time prints in ms.', { why: '`delay(1)` inside the wait loop costs at most 1 ms of accuracy. In this simulator it\'s also what lets the button state update. On a real Uno a tight loop without it works too.', title: 'About delay(1)' }], check: c => serialHas(c, /^\d+ ms$/) },
      { title: 'Try to cheat', body: ['Hold the button down **before** the LED comes on. The game catches it.'], check: c => serialHas(c, /Too soon/) },
    ],
    after: ['`return` inside loop() just ends this round: loop() is called again straight away. That "bail out early" pattern keeps state machines simple.'],
  },
  {
    id: 'p-binary', kind: 'project', level: 1, title: 'Binary counter', minutes: 30,
    summary: 'Count button presses on 4 LEDs in binary: arrays, bits, edge detection and debouncing.',
    parts: ['Arduino Uno', '4 × LED + 220 Ω', 'push button'],
    learn: ['arrays', 'bitRead()', 'edge detection', 'debouncing', 'overflow (% 16)'],
    setup: () => [uno(), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }),
      ...[2, 3, 4, 5].flatMap((pin, i) => [P('wire', [`uno:D${pin}`, `a:${4 + i * 6}`]), P('resistor', [`b:${4 + i * 6}`, `b:${6 + i * 6}`], { ohms: 220 }), P('led', [`c:${6 + i * 6}`, `c:${7 + i * 6}`], { color: 'red' }, `l${i}`), P('wire', [`a:${7 + i * 6}`, `tn:${7 + i * 6}`], { color: '#2b2b2b' })]),
      P('button', ['h:12', 'h:16'], {}, 'btn')],
    code: `// Wiring test: all four bits on
void setup() {
  for (int i = 2; i <= 5; i++) {
    pinMode(i, OUTPUT);
    digitalWrite(i, HIGH);
  }
}
void loop() {
}
`,
    body: ['The four LEDs are already wired to D2 (bit 0, value 1), D3 (bit 1, value 2), D4 (bit 2, value 4) and D5 (bit 3, value 8). You\'ll add a button and the counter code.'],
    steps: [
      { title: 'Test the LEDs', body: ['Upload the wiring test: all four light.'], check: c => [2, 3, 4, 5].every(n => ledOnPin(c, n)) },
      {
        title: 'Wire the button and load the counter', body: ['Button: column 12 (bottom half) → **D7**, and column 16 (bottom half) → any Uno **GND** pin. (The bottom rails aren\'t connected to anything on this board.) Then load the counter code and upload.', { why: 'A button press is a *change*: HIGH → LOW. If you counted "while LOW", one press would count hundreds of times (loop runs thousands of times a second). Remembering `lastState` and acting only on the falling edge counts each press once. The 30 ms `delay()` skips the contact bounce.', title: 'Edge detection + debounce' }],
        code: `// 4-bit binary counter
const int leds[] = {2, 3, 4, 5};   // bit 0 .. bit 3
int count = 0;
int lastState = HIGH;

void setup() {
  for (int i = 0; i < 4; i++) pinMode(leds[i], OUTPUT);
  pinMode(7, INPUT_PULLUP);
}

void loop() {
  int s = digitalRead(7);
  if (s == LOW && lastState == HIGH) {   // falling edge = a new press
    count = (count + 1) % 16;            // 4 bits: 0..15, then wrap
    delay(30);                           // debounce
  }
  lastState = s;
  for (int i = 0; i < 4; i++) {
    digitalWrite(leds[i], bitRead(count, i));
  }
}
`,
        check: c => running(c) && wiredTo(c, '12B', 7) && seen(c, 'pat', [2, 3, 4, 5].map(n => (out(c, n) ? 1 : 0)).join('')).size >= 3,
        hint: 'Press the button a few times (click and release the red cap).',
      },
      { title: 'Count to 13', body: ['13 = 8 + 4 + 1 = **1101**. Press until D5, D4 and D2 are lit and D3 is dark.'], check: c => out(c, 2) === 255 && out(c, 3) === 0 && out(c, 4) === 255 && out(c, 5) === 255 },
      { title: 'Overflow', body: ['Press three more times: 13 → 14 → 15 → **0**. The `% 16` wraps it, just like a byte wraps at 256.'], check: c => { const s = seen(c, 'p15', [2, 3, 4, 5].every(n => out(c, n) === 255) ? 'y' : null); return s.size > 0 && [2, 3, 4, 5].every(n => out(c, n) === 0); } },
    ],
  },
  {
    id: 'p-battery', kind: 'project', level: 1, title: 'Battery voltage monitor', minutes: 25,
    summary: 'Measure a 9 V battery with a 5 V ADC: dividers for measurement, common ground, and a low-battery warning.',
    parts: ['Arduino Uno', '9 V battery', '2 × 10 kΩ', 'red LED + 220 Ω'],
    learn: ['dividers to scale voltage', 'ADC maths with floats', 'common ground', 'thresholds'],
    setup: () => [uno(), P('battery', ['bp:1', 'bn:1'], { volts: 9, rint: 1.5 }, 'bat9')],
    code: `// Battery monitor
void setup() {
  Serial.begin(9600);
  pinMode(12, OUTPUT);
}

void loop() {
  int raw = analogRead(A0);
  float v = raw * 5.0 / 1023.0;   // voltage at A0
  float vbat = v * 2.0;           // undo the 1:2 divider
  Serial.println(vbat);
  digitalWrite(12, vbat < 7.0 ? HIGH : LOW);   // low-battery warning
  delay(250);
}
`,
    body: [
      'An analog pin can only measure **0–5 V**. 9 V on A0 would damage it. Two equal resistors halve the voltage: 9 V → 4.5 V, and the code multiplies by 2 to get the real value back.',
      { warn: 'The divider draws current all the time: 9 V / 20 kΩ = 0.45 mA. For a battery-powered robot that\'s a slow drain. Use 100 kΩ resistors (and a small capacitor at A0) in a final design.' },
    ],
    steps: [
      { title: 'Build the divider', body: ['The 9 V battery is on the **bottom rails**. 10 kΩ from the bottom + rail to a column (e.g. f:10 → f:14), then 10 kΩ from that column to the bottom − rail. Jumper the midpoint column to **A0**.'], check: c => wiredTo(c, '14B', 'uno:A0') || c.parts.some(p => p.kind === 'wire' && p.pins.includes('uno:A0')) },
      { title: 'Join the grounds, upload, read', body: ['Upload. The reading is nonsense until you connect the **Uno GND to the bottom − rail**. Then it reads ~9 V.', { why: 'The ADC measures A0 *relative to the Uno\'s GND*. If the battery\'s − isn\'t connected to it, there\'s no defined voltage between them, so the reading is noise.', title: 'Common ground, again' }], check: c => running(c) && (() => { const v = lastNumber(c); return v !== null && Math.abs(v - (c.res?.parts['bat9']?.v ?? 0)) < 0.2 && v > 8; })() },
      { title: 'Add the warning LED', body: ['D12 → 220 Ω → red LED → Uno GND. With a full 9 V battery it stays dark.'], check: c => running(c) && out(c, 12) === 0 && c.parts.some(p => p.kind === 'led') },
      { title: 'Simulate a flat battery', body: ['Select the battery and switch it to **4×AA 6 V**. The reading drops to ~6 V and the warning lights.'], check: c => ledOnPin(c, 12) && (lastNumber(c) ?? 9) < 6.5 },
    ],
  },
  {
    id: 'p-staircase', kind: 'project', level: 1, title: 'Two-way staircase light (no code)', minutes: 20,
    summary: 'Either switch toggles the light: XOR, built with a real 74HC86 chip.',
    parts: ['74HC86 XOR chip', '2 × slide switch', '2 × 10 kΩ', 'LED + 330 Ω', '5 V supply'],
    learn: ['XOR in practice', 'chip power pins', 'pull-down resistors'],
    setup: () => [P('battery', ['bp:1', 'bn:1'], { volts: 5, rint: 0.1 }, 'bat'), P('wire', ['bp:30', 'tp:30']), P('wire', ['bn:29', 'tn:29'], { color: '#2b2b2b' }),
      P('ic', dipPins(12), { chip: '74HC86' }, 'u'),
      P('switch', ['bp:4', 'h:4'], { closed: 0 }, 'swA'), P('resistor', ['g:4', 'bn:4'], { ohms: 10000 }),
      P('switch', ['bp:7', 'h:7'], { closed: 0 }, 'swB'), P('resistor', ['g:7', 'bn:7'], { ohms: 10000 }),
      P('resistor', ['j:22', 'j:25'], { ohms: 330 }), P('led', ['i:25', 'i:26'], { color: 'yellow' }, 'lamp'), P('wire', ['h:26', 'bn:26'], { color: '#2b2b2b' })],
    body: ['A switch at the top and the bottom of the stairs: flipping either one must toggle the light. In a house this is done with two "changeover" switches. In logic it\'s exactly **XOR**: output 1 when the switches disagree.'],
    steps: [
      { title: 'Power the chip', body: ['74HC86 at column 12: **pin 14 = column 12 top half → + rail**, **pin 7 = column 18 bottom half → − rail**.'], check: c => (c.res?.parts['u']?.v ?? 0) > 4 },
      { title: 'Connect the switches', body: ['Switch A (column 4) → pin 1 (column 12, bottom). Switch B (column 7) → pin 2 (column 13, bottom).'], check: c => joined(c.parts, '4B', '12B', ['wire']) && joined(c.parts, '7B', '13B', ['wire']) },
      { title: 'Connect the lamp', body: ['Pin 3 (column 14, bottom) → the lamp\'s resistor at column 22.'], check: c => joined(c.parts, '14B', '22B', ['wire']) },
      { title: 'Walk up and down the stairs', body: ['Flip the switches through at least three different combinations. Each flip should toggle the lamp.'], check: c => { const a = +(c.parts.find(p => p.id === 'swA')?.props.closed ?? 0), b = +(c.parts.find(p => p.id === 'swB')?.props.closed ?? 0); const on = (c.res?.parts['lamp']?.i ?? 0) > 0.003; return seen(c, 'xor', on === (a !== b) ? `${a}${b}` : null).size >= 3; } },
    ],
  },
  {
    id: 'p-knob-servo', kind: 'project', level: 1, title: 'Knob-controlled servo', minutes: 20,
    summary: 'Turn a potentiometer, the servo follows: analog in → angle out.',
    parts: ['Arduino Uno', '10 kΩ potentiometer', 'SG90 servo'],
    learn: ['analogRead → map → Servo.write', 'servo wiring', 'update rate'],
    setup: () => [uno(), P('wire', ['uno:5V', 'tp:2']), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }),
      P('pot', ['a:5', 'a:6', 'a:7'], { ohms: 10000, pos: 0.5 }, 'pot'), P('servo', ['a:20', 'a:21', 'a:22'], { model: 'SG90' }, 'sv')],
    code: `#include <Servo.h>
Servo s;

void setup() {
  s.attach(9);
}

void loop() {
  int raw = analogRead(A0);                // 0..1023
  int angle = map(raw, 0, 1023, 0, 180);   // → 0..180°
  s.write(angle);
  delay(15);                               // servos update every 20 ms anyway
}
`,
    body: ['The pot and the servo are on the board. The Uno\'s 5 V and GND are on the top rails. This is safe for ONE small servo with no load (Stage 5 explains why).'],
    steps: [
      { title: 'Wire the pot', body: ['Pot ends: column 5 → + rail, column 7 → − rail. Wiper (column 6) → **A0**.'], check: c => joined(c.parts, '5T', 'tp', ['wire']) && joined(c.parts, '7T', 'tn', ['wire']) && joined(c.parts, '6T', 'uno:A0', ['wire']) },
      { title: 'Wire the servo and upload', body: ['Servo brown (column 20) → − rail, red (column 21) → + rail, orange (column 22) → **D9**. Upload.'], check: c => running(c) && !!sv(c, 'sv')?.signal },
      { title: 'Turn the knob end to end', body: ['Select the pot and sweep it from one end to the other. The servo follows, from about 0° to 180°.', { why: 'Each loop reads the pot, converts it, and sends a new target. The servo\'s own controller does the moving. Your code only states where.', title: 'Who does the work' }], check: c => { const s = sv(c, 'sv'); return !!s && s.min < 10 && s.max > 170; } },
    ],
  },
];

export { stripOf };
