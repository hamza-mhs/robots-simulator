import { stripOf } from '../engine/board';
import { blinkPeriod } from '../engine/mcu';
import type { CheckCtx, Lesson } from './types';
import { P, anyLit, litLeds, meterVolts, ofKind } from './types';

const uno = () => P('uno', [], {}, 'uno');
const near = (x: number | null, target: number, tol: number) => x !== null && Math.abs(x - target) <= tol;
const running = (c: CheckCtx) => !!c.mcu?.loaded && !c.mcu.error;
/** Is any LED fed (through anything) from this Uno pin's net? Rough: LED lit and pin is an output. */
const pinDrivesLed = (c: CheckCtx, pin: number) => running(c) && c.mcu!.pins.mode[pin] === 'out' && (c.mcu!.pinLog[pin]?.length ?? 0) > 1;

const BLINK = `// Blink an LED on pin 13
void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);   // pin → 5 V
  delay(500);
  digitalWrite(13, LOW);    // pin → 0 V
  delay(500);
}
`;

export const unoFirst: Lesson = {
  id: 's3-uno-first', title: 'First upload: blink a real LED', minutes: 15, kind: 'build', code: BLINK,
  summary: 'Wire an Uno pin to the breadboard, upload a sketch, and watch code move electrons.',
  setup: () => [uno()],
  body: [
    'The Uno sits under the breadboard. Its header pins are holes you can wire to, exactly like the breadboard. Hover a pin to see its name.',
    { h: 'Build it' },
    { list: [
      'Jumper wire from **D13** (top header) to a breadboard column, e.g. **a5**.',
      '**220 Ω** resistor from that column across to another, e.g. **b5 → b9**.',
      'LED: **anode c9**, **cathode c10**.',
      'Wire from **a10** back to any **GND** pin on the Uno.',
      'Press **Upload** in the code panel.',
    ], ordered: true },
    { why: 'An output pin set HIGH is a 5 V source with ~25 Ω of internal resistance. The 220 Ω resistor sets the current: (5 − 2) / (220 + 25) ≈ 12 mA, well under the pin\'s 20 mA recommendation. The return wire to GND closes the loop. Without it there is no circuit, however correct the code is.', title: 'What the pin really is' },
    { warn: 'Every circuit attached to the Uno must return to the Uno\'s GND (or to a ground joined to it).' },
  ],
  tasks: [
    { text: 'Wire D13 → 220 Ω → LED → GND, upload, and see it blink.', hint: 'The status chip on the code panel should say "running".', check: c => pinDrivesLed(c, 13) && anyLit(c) },
    { text: 'Make it blink twice as fast (a full on+off cycle every 500 ms).', hint: 'Change both delay(500) to delay(250), then Upload again.', check: c => !!c.mcu && near(blinkPeriod(c.mcu, 13), 500, 40) && anyLit(c) },
    { text: 'Move the LED to pin 8: rewire, update every 13 in the code, upload.', check: c => !!c.mcu && blinkPeriod(c.mcu, 8) !== null && c.parts.some(p => p.kind === 'wire' && p.pins.includes('uno:D8')) && anyLit(c) },
  ],
  after: ['You just did the full embedded loop: hardware (a current-limited LED), firmware (pin set as OUTPUT, toggled with delays), and the link between them (which pin number in code matches which wire on the board). Most "my code doesn\'t work" bugs are really a mismatch in that third part.'],
};

export const pinOverload: Lesson = {
  id: 's3-pin-overload', title: 'Fault lab: killing a pin (on purpose)', minutes: 8, kind: 'fault', code: BLINK,
  summary: 'An LED straight on a pin, no resistor. Upload it and watch what the datasheet warned about.',
  setup: () => [uno(), P('wire', ['uno:D13', 'a:9']), P('led', ['c:9', 'c:10'], { color: 'red' }, 'led1'), P('wire', ['a:10', 'uno:GND2'])],
  body: [
    'This circuit appears on many beginner websites. Without a resistor, the only things limiting current are the pin\'s ~25 Ω output resistance and the LED\'s own resistance.',
    { eq: 'I ≈ (5 − 1.9) / (25 + 10) ≈ 90 mA', note: 'ATmega328P absolute maximum per pin: 40 mA.' },
    'Upload and watch the event log. Then fix the circuit, select the Uno and press **Replace board**.',
    { why: 'Sometimes this circuit "works" for days on a real board: the pin is slowly degrading, the LED is dimming, and the chip runs hot. The datasheet\'s absolute maximum is where damage starts, not a line you\'re allowed to touch.', title: 'Why it sometimes "works"' },
  ],
  tasks: [
    { text: 'Upload the sketch as-is. Watch pin D13 die.', check: c => !!c.st.damage['uno:D13'] },
    { text: 'Fix it properly: add a resistor in series with the LED, replace the board, and get it blinking at ≤ 20 mA.', check: c => !c.st.damage['uno:D13'] && ofKind(c, 'resistor').length > 0 && pinDrivesLed(c, 13) && litLeds(c, 0.004, 0.02).length > 0 },
  ],
};

const BUTTON = `// LED follows the button.  Button: pin 2 → GND
void setup() {
  Serial.begin(9600);
  pinMode(2, INPUT_PULLUP);   // internal ~35 kΩ pull-up to 5 V
  pinMode(13, OUTPUT);
}

void loop() {
  int s = digitalRead(2);     // pressed = LOW
  Serial.println(s);
  digitalWrite(13, s == LOW ? HIGH : LOW);
  delay(50);
}
`;
const serialTail = (c: CheckCtx, n = 12) => (c.mcu?.serial ?? []).slice(-n);

export const buttonBuild: Lesson = {
  id: 's3-button-build', title: 'Buttons: pull-ups and floating inputs', minutes: 18, kind: 'build', code: BUTTON,
  summary: 'Read a button properly, then break it on purpose and watch an input float.',
  setup: () => [uno(),
    P('wire', ['uno:D13', 'a:5']), P('resistor', ['b:5', 'b:9'], { ohms: 220 }), P('led', ['c:9', 'c:10'], { color: 'green' }), P('wire', ['a:10', 'uno:GND1']),
    P('button', ['d:20', 'd:24'], {}, 'btn')],
  body: [
    'The LED is already wired to D13. Wire the button: one leg (column 20) to **D2**, the other leg (column 24) to **GND**. The code turns on the internal pull-up, so the pin sits at 5 V (reads 1) until the button pulls it to GND (reads 0).',
    { h: 'Then break it' },
    'Change `INPUT_PULLUP` to `INPUT` and upload. Nothing now holds the pin at a voltage when the button is released. Watch the serial monitor.',
    { why: 'A CMOS input is a tiny capacitor with almost infinite resistance. Unconnected, its voltage drifts with static, nearby wires and mains hum, so it reads random 0s and 1s. In a robot that means phantom button presses and limit switches that "trigger" by themselves.', title: 'Why floating inputs read garbage' },
    'Finally, fix it in hardware: keep `INPUT` but add a **10 kΩ resistor from D2 to the Uno\'s 5V pin** (an external pull-up). It does exactly what INPUT_PULLUP did internally.',
  ],
  tasks: [
    { text: 'Wire the button between D2 and GND, upload, and press it: the LED lights while held.', hint: 'Click and hold the red button cap on the board.', check: c => running(c) && c.pressed.has('btn') && anyLit(c) && c.mcu!.reads[2] === 0 },
    { text: 'Change INPUT_PULLUP to INPUT and upload. With the button released, the serial monitor shows random 0s and 1s.', check: c => running(c) && c.mcu!.pins.mode[2] === 'in' && !c.pressed.size && (() => { const t = serialTail(c); return t.length >= 10 && t.includes('0') && t.includes('1'); })() },
    { text: 'Keep INPUT, add a 10 kΩ pull-up from D2 to 5V. Released now reads a steady 1.', check: c => running(c) && c.mcu!.pins.mode[2] === 'in' && !c.pressed.size && ofKind(c, 'resistor').some(r => +r.props.ohms >= 4700 && +r.props.ohms <= 47000) && (() => { const t = serialTail(c); return t.length >= 10 && t.every(x => x === '1'); })() },
  ],
};

const ANALOG = `// Pot on A0 sets LED brightness on PWM pin 9
void setup() {
  Serial.begin(9600);
  pinMode(9, OUTPUT);
}

void loop() {
  int raw = analogRead(A0);              // 0..1023
  int level = map(raw, 0, 1023, 0, 255); // 0..255
  analogWrite(9, level);
  Serial.println(raw);
  delay(50);
}
`;
export const analogBuild: Lesson = {
  id: 's3-analog-build', title: 'Analog in, PWM out: a dimmer', minutes: 18, kind: 'build', code: ANALOG,
  summary: 'A potentiometer into the ADC, a PWM LED out, and a meter showing what "average voltage" means.',
  setup: () => [uno(),
    P('pot', ['a:4', 'a:5', 'a:6'], { ohms: 10000, pos: 0.5 }, 'pot'),
    P('wire', ['uno:D9', 'f:14']), P('resistor', ['g:14', 'g:18'], { ohms: 220 }), P('led', ['h:18', 'h:19'], { color: 'yellow' }, 'ledp'), P('wire', ['j:19', 'uno:GND1'])],
  meter: { mode: 'V20' },
  body: [
    'The pot is a divider (Stage 1). Wire its outer legs (columns 4 and 6) to **5V** and **GND**, and its wiper (column 5) to **A0**. The LED circuit on D9 is already built.',
    'Upload, then select the pot and turn it. The serial monitor shows the raw ADC value. The LED follows.',
    { h: 'What the meter sees' },
    'PWM switches between 0 V and 5 V about 490 times a second. A DT9205A on DC volts can\'t follow that and shows the **average**: duty × 5 V. Put the probes on D9 and GND and compare with the `level` value.',
    { why: 'An LED driven by PWM is fully on (≈12 mA) or fully off. Your eye averages the flicker into brightness. That\'s why the inspector shows a lower average current, but the pin still has to survive the full 12 mA during each pulse.', title: 'Average vs peak' },
  ],
  tasks: [
    { text: 'Wire the pot to 5V / GND / A0, upload, and confirm the reading tracks the knob.', hint: 'Select the pot and drag its slider; raw should be about knob% × 1023.', check: c => { const pot = c.parts.find(p => p.id === 'pot'); const r = c.mcu?.reads[14]; return running(c) && !!pot && r !== undefined && c.mcu!.isDriven(14) && (Math.abs(r - +pot.props.pos * 1023) < 25 || Math.abs(r - (1 - +pot.props.pos) * 1023) < 25); } },
    { text: 'Set the LED to roughly quarter brightness (PWM level 50–80).', check: c => running(c) && (c.mcu!.pins.out[9] ?? 0) >= 50 && (c.mcu!.pins.out[9] ?? 0) <= 80 },
    { text: 'Measure D9 to GND on DC 20 V. It reads ≈ level / 255 × 5 V.', check: c => { const v = meterVolts(c); const lv = c.mcu?.pins.out[9] ?? 0; return !!c.meter.red && stripOf(c.meter.red) === 'uno:D9' && v !== null && lv > 10 && lv < 245 && Math.abs(v - (lv / 255) * 5) < 0.35; } },
  ],
};

const MILLIS = `// Two LEDs at two different rates.
// Pin 13: on 500 ms / off 500 ms.  Pin 12: on 150 / off 150.
// delay() can't do both. Finish the millis() version below.
unsigned long last13 = 0;
unsigned long last12 = 0;
bool on13 = false;
bool on12 = false;

void setup() {
  pinMode(13, OUTPUT);
  pinMode(12, OUTPUT);
}

void loop() {
  unsigned long now = millis();
  if (now - last13 >= 500) {
    last13 = now;
    on13 = !on13;
    digitalWrite(13, on13);
  }
  // TODO: the same pattern for pin 12 every 150 ms
}
`;
export const millisBuild: Lesson = {
  id: 's3-millis-build', title: 'Multitasking with millis()', minutes: 15, kind: 'build', code: MILLIS,
  summary: 'Two independent timers in one loop(): the pattern behind every robot program.',
  setup: () => [uno(),
    P('wire', ['uno:D13', 'a:5']), P('resistor', ['b:5', 'b:9'], { ohms: 220 }), P('led', ['c:9', 'c:10'], { color: 'red' }), P('wire', ['a:10', 'uno:GND1']),
    P('wire', ['uno:D12', 'a:15']), P('resistor', ['b:15', 'b:19'], { ohms: 220 }), P('led', ['c:19', 'c:20'], { color: 'blue' }), P('wire', ['a:20', 'uno:GND2'])],
  body: [
    'Both LEDs are wired. The sketch already blinks pin 13 without `delay()`. Add the same block for pin 12 with its own timestamp and its own state.',
    { why: 'Each `if (now − last ≥ interval)` block is an independent task that takes microseconds and returns. loop() spins thousands of times per second, checking each one. Add a sensor read, a servo update and a serial parser the same way and none of them blocks the others. That\'s cooperative multitasking without an operating system.', title: 'Why this scales' },
  ],
  tasks: [
    { text: 'Upload the starter: pin 13 blinks with a 1000 ms period.', check: c => !!c.mcu && near(blinkPeriod(c.mcu, 13), 1000, 40) },
    { text: 'Add pin 12 at 150 ms on / 150 ms off, while 13 keeps its rhythm.', check: c => !!c.mcu && near(blinkPeriod(c.mcu, 13), 1000, 40) && near(blinkPeriod(c.mcu, 12), 300, 25) },
  ],
};

const GND_CODE = `// Pin 8 switches a transistor that drives a 9 V LED circuit
void setup() {
  pinMode(8, OUTPUT);
}

void loop() {
  digitalWrite(8, HIGH);
  delay(400);
  digitalWrite(8, LOW);
  delay(400);
}
`;
export const commonGround: Lesson = {
  id: 's3-common-ground', title: 'Fault lab: two supplies, no common ground', minutes: 10, kind: 'fault', code: GND_CODE,
  summary: 'The code is right, the transistor is right, the LED never lights.',
  setup: () => [uno(), P('battery', ['tp:1', 'tn:1'], { volts: 9, rint: 1.5 }, 'bat'),
    P('wire', ['tp:4', 'a:4']), P('resistor', ['b:4', 'b:8'], { ohms: 470 }), P('led', ['c:8', 'c:15'], { color: 'red' }, 'ledg'),
    P('npn', ['a:13', 'a:14', 'a:15'], {}, 'q'), P('wire', ['e:13', 'tn:13']),
    P('wire', ['uno:D8', 'f:20']), P('resistor', ['g:20', 'e:14'], { ohms: 1000 })],
  body: [
    'A real robot pattern: the Uno (on USB) switches a load powered by its own 9 V battery through an NPN transistor. Upload it. Measure the base-emitter voltage while the pin is HIGH.',
    { why: '"Pin 8 is HIGH" means pin 8 is 5 V above the **Uno\'s** GND. The transistor\'s emitter is on the **battery\'s** −. If those two grounds aren\'t joined, there is no loop for base current to flow around: from the transistor\'s point of view, the pin\'s voltage is undefined. Joining the grounds gives both circuits the same 0 V reference. This is the #1 bug when adding motor or servo power to a robot.', title: 'Voltage needs a reference' },
  ],
  tasks: [{ text: 'Make the 9 V LED blink under the Uno\'s control.', hint: 'One wire: any Uno GND pin to the − rail.', check: c => running(c) && c.res?.parts['q']?.mode === 'saturated' && anyLit(c) }],
  after: ['Separate supplies, ONE ground. You\'ll do exactly this for servos in Stage 5: battery → buck converter → servo +, and battery − joined to the controller\'s GND.'],
};
