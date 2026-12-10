import { stripOf } from '../../engine/board';
import { blinkPeriod } from '../../engine/mcu';
import { dipPins } from '../../engine/parts';
import { joined } from '../../engine/solver';
import type { CheckCtx, Lesson } from '../types';
import { P, seen } from '../types';
import { lastNumber, ledOnPin, out, pack, prop, rpm, running, serialHas, sv, uno, unoGndToRail, wiredTo } from './common';

const ledAt = (pin: number, col: number, color: string, id: string) => [
  P('wire', [`uno:D${pin}`, `a:${col}`]), P('resistor', [`b:${col}`, `b:${col + 3}`], { ohms: 220 }),
  P('led', [`c:${col + 3}`, `c:${col + 4}`], { color }, id), P('wire', [`a:${col + 4}`, `tn:${col + 4}`], { color: '#2b2b2b' }),
];
const closed = (c: CheckCtx, id: string) => +(prop(c, id, 'closed') ?? 0) === 1;
const isLit = (c: CheckCtx, id: string) => (c.res?.parts[id]?.i ?? 0) > 0.003;

export const mediumProjects: Lesson[] = [
  {
    id: 'p-crossing', kind: 'project', level: 2, title: 'Pedestrian crossing (state machine)', minutes: 35,
    summary: 'A traffic light that responds to a button and beeps while it\'s safe to cross, with no delay() anywhere.',
    parts: ['Arduino Uno', '3 × LED + 220 Ω', 'push button', 'active buzzer + 100 Ω'],
    learn: ['state machines with enum + switch', 'millis() timing', 'latching a request', 'non-blocking code'],
    setup: () => [uno(), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }), ...ledAt(12, 5, 'red', 'red'), ...ledAt(11, 11, 'yellow', 'yel'), ...ledAt(10, 17, 'green', 'grn'), P('button', ['h:12', 'h:16'], {}, 'btn')],
    code: `// Pedestrian crossing: a non-blocking state machine
enum State { GO, SLOW, WALK };
State state = GO;
unsigned long since = 0;      // when we entered the current state
bool request = false;         // someone pressed the button

void setLights(int r, int y, int g) {
  digitalWrite(12, r);
  digitalWrite(11, y);
  digitalWrite(10, g);
}

void setup() {
  pinMode(12, OUTPUT); pinMode(11, OUTPUT); pinMode(10, OUTPUT);
  pinMode(8, OUTPUT);
  pinMode(2, INPUT_PULLUP);
  setLights(LOW, LOW, HIGH);
}

void loop() {
  unsigned long now = millis();
  if (digitalRead(2) == LOW) request = true;   // remember the press

  switch (state) {
    case GO:     // cars have green for at least 3 s
      if (request && now - since > 3000) { state = SLOW; since = now; setLights(LOW, HIGH, LOW); }
      break;
    case SLOW:   // yellow for 1 s
      if (now - since > 1000) { state = WALK; since = now; setLights(HIGH, LOW, LOW); }
      break;
    case WALK:   // cars red, pedestrians cross, buzzer beeps
      digitalWrite(8, (now % 400) < 200 ? HIGH : LOW);
      if (now - since > 4000) {
        state = GO; since = now; request = false;
        digitalWrite(8, LOW);
        setLights(LOW, LOW, HIGH);
      }
      break;
  }
}
`,
    body: [
      'The three lights are already wired (D12 red, D11 yellow, D10 green). This time there\'s no `delay()`: the program is a **state machine**. It always knows which state it\'s in and checks, thousands of times a second, whether it\'s time to move on.',
      { why: 'With delay(), a button press during a 3-second wait is simply missed. In a state machine, loop() never blocks, so the button is read constantly and the request is remembered (latched) in a variable until it\'s served.', title: 'Why not delay()?' },
    ],
    steps: [
      { title: 'Understand the states', body: [{ table: [['State', 'Cars', 'Leaves when'], ['GO', 'green', 'a request exists AND green has lasted ≥ 3 s'], ['SLOW', 'yellow', '1 s has passed'], ['WALK', 'red + beeping', '4 s has passed → back to GO']] }, 'Every transition records `since = now`, so each state measures its own elapsed time.'] },
      { title: 'Wire the button and the buzzer', body: ['Button: column 12 (bottom half) → **D2**, column 16 (bottom half) → an Uno GND pin. Buzzer: **D8 → 100 Ω → buzzer + leg**, − leg to the top − rail.'], check: c => wiredTo(c, '12B', 2) && c.parts.some(p => p.kind === 'buzzer' && joined(c.parts, stripOf(p.pins[0]), 'uno:D8', ['wire', 'resistor'])) },
      { title: 'Upload: cars get green', body: ['The code is in the editor. Upload it.'], check: c => running(c) && ledOnPin(c, 10) },
      { title: 'Press the button', body: ['Press and release. After the minimum green time: yellow, then red with beeping.'], check: c => out(c, 12) === 255 && (c.mcu?.pinLog[8]?.length ?? 0) >= 4 },
      { title: 'Back to green', body: ['After 4 s of WALK, the lights return to green and the request is cleared.'], check: c => out(c, 10) === 255 && (c.mcu?.pinLog[12]?.length ?? 0) >= 3 },
    ],
    after: ['This exact structure, `switch(state)` + `millis()` + flags, scales to robots: IDLE / WALK / TURN / AVOID / CHARGING. Adding a state is a new `case`, not a rewrite.'],
  },
  {
    id: 'p-parking', kind: 'project', level: 2, title: 'Parking sensor', minutes: 35,
    summary: 'An HC-SR04 ultrasonic sensor, a bar of LEDs, and a beep that speeds up as you get closer.',
    parts: ['Arduino Uno', 'HC-SR04', '3 × LED + 220 Ω', 'active buzzer + 100 Ω'],
    learn: ['ultrasonic ranging & pulseIn()', 'speed of sound maths', 'functions that return values', 'mapping distance to timing'],
    setup: () => [uno(), P('wire', ['uno:5V', 'tp:2']), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }),
      P('sonar', ['a:5', 'a:6', 'a:7', 'a:8'], { cm: 120 }, 'son'),
      ...ledAt(4, 13, 'green', 'g'), ...ledAt(5, 19, 'yellow', 'y'), ...ledAt(6, 25, 'red', 'r'),
      P('wire', ['uno:D8', 'f:10']), P('resistor', ['g:10', 'g:13'], { ohms: 100 }), P('buzzer', ['h:13', 'h:15'], {}, 'bz'), P('wire', ['i:15', 'uno:GND2'], { color: '#2b2b2b' })],
    code: `// Parking sensor
const int TRIG = 9, ECHO = 10, BUZZ = 8;

void setup() {
  Serial.begin(9600);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZ, OUTPUT);
  pinMode(4, OUTPUT); pinMode(5, OUTPUT); pinMode(6, OUTPUT);
}

float readCm() {
  digitalWrite(TRIG, LOW);  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10);   // 10 µs trigger pulse
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);              // echo time, max 30 ms
  if (us == 0) return 999;                           // nothing in range
  return us * 0.0343 / 2;                            // sound: 343 m/s, there and back
}

void loop() {
  float cm = readCm();
  Serial.println(cm);
  digitalWrite(4, cm > 50);
  digitalWrite(5, cm <= 50 && cm > 20);
  digitalWrite(6, cm <= 20);
  if (cm < 100) {
    int gap = map(cm, 0, 100, 50, 600);   // closer → shorter silence
    digitalWrite(BUZZ, HIGH); delay(40);
    digitalWrite(BUZZ, LOW);  delay(gap);
  } else {
    delay(100);
  }
}
`,
    body: [
      'The HC-SR04 sends a 40 kHz chirp and times the echo. Sound travels 343 m/s = **0.0343 cm/µs**. The echo travels there **and back**, so divide by 2.',
      { eq: 'distance (cm) = echo time (µs) × 0.0343 / 2   (≈ µs / 58)' },
      'The LEDs and the buzzer are already wired. You wire the sensor.',
    ],
    steps: [
      { title: 'Wire the sensor', body: ['HC-SR04 at columns 5–8: **VCC** (5) → + rail, **TRIG** (6) → **D9**, **ECHO** (7) → **D10**, **GND** (8) → − rail.', { warn: 'ECHO outputs 5 V. Fine for an Uno. On an ESP32 (3.3 V) put a 1 k / 2 k divider on ECHO first.' }], check: c => (c.res?.parts['son']?.v ?? 0) > 4.5 && wiredTo(c, '6T', 9) && wiredTo(c, '7T', 10) },
      { title: 'Upload and read the distance', body: ['Upload. The serial monitor prints the distance. Select the sensor and move the "object" slider. The reading should match within a few cm.'], check: c => { const v = lastNumber(c); const cm = +(prop(c, 'son', 'cm') ?? 0); return running(c) && v !== null && cm < 400 && Math.abs(v - cm) < 2; } },
      { title: 'Safe distance: green', body: ['Set the object to about 60–90 cm: green only, with a slow beep.'], check: c => { const cm = +(prop(c, 'son', 'cm') ?? 0); return cm > 55 && cm < 95 && isLit(c, 'g') && !isLit(c, 'r'); } },
      { title: 'Too close: red and fast beeps', body: ['Set it to 10–20 cm. Red lights and the beeps speed up (gap ≈ 100 ms).'], check: c => { const cm = +(prop(c, 'son', 'cm') ?? 0); const p = c.mcu ? blinkPeriod(c.mcu, 8) : null; return cm <= 20 && isLit(c, 'r') && p !== null && p < 250; } },
      { title: 'Why the code is "blocking" and why that\'s OK here', body: ['`pulseIn()` waits up to 30 ms, and the beep uses `delay()`. For a single-purpose gadget that\'s fine. In a robot that also has to steer, you\'d read the sensor every 60 ms in a state machine instead (see the rover project).', { why: 'With nothing in range, pulseIn() waits the full timeout. Without the 30 000 µs argument the default is 1 second, and the whole program would freeze for a second every loop.', title: 'Always give pulseIn a timeout' }] },
    ],
  },
  {
    id: 'p-thermostat', kind: 'project', level: 2, title: 'Thermostat fan with hysteresis', minutes: 40,
    summary: 'An NTC thermistor, the β-equation, a MOSFET-switched motor and the on/off gap that stops relay chatter.',
    parts: ['Arduino Uno', 'NTC 10 kΩ', '10 kΩ', 'IRLZ44N', '1N4007', 'DC motor', '6 V pack'],
    learn: ['thermistor maths (log)', 'MOSFET low-side switch', 'flyback diode', 'hysteresis', 'two supplies, one ground'],
    setup: () => [uno(), pack(6, 0.2), unoGndToRail(), P('wire', ['uno:5V', 'bp:2']), P('wire', ['uno:GND2', 'bn:2'], { color: '#2b2b2b' }),
      P('motor', ['tp:19', 'b:22'], {}, 'fan'), P('nmos', ['a:21', 'a:22', 'a:23'], {}, 'fet'), P('resistor', ['c:21', 'tn:21'], { ohms: 10000 }), P('wire', ['e:23', 'tn:23'], { color: '#2b2b2b' }),
      P('ntc', ['f:6', 'f:9'], { temp: 25 }, 'ntc')],
    code: `// Thermostat with hysteresis
const float ON_AT = 30.0;    // fan on above this
const float OFF_AT = 27.0;   // ...and off only below this
bool fanOn = false;

float readTempC() {
  int raw = analogRead(A0);
  float r = 10000.0 * raw / (1023.0 - raw);              // NTC resistance
  float tK = 1.0 / (1.0 / 298.15 + log(r / 10000.0) / 3950.0);  // beta equation
  return tK - 273.15;
}

void setup() {
  Serial.begin(9600);
  pinMode(9, OUTPUT);
}

void loop() {
  float t = readTempC();
  if (!fanOn && t > ON_AT) fanOn = true;
  if (fanOn && t < OFF_AT) fanOn = false;
  digitalWrite(9, fanOn ? HIGH : LOW);
  Serial.print(t);
  Serial.println(fanOn ? " C  fan ON" : " C  fan off");
  delay(250);
}
`,
    body: [
      'Two power domains: the **Uno\'s 5 V** feeds the sensor (bottom rails); a **6 V pack** feeds the motor (top rails). Grounds are already joined. The MOSFET, motor and gate pull-down are placed; the thermistor sits at columns 6–9 on the bottom half.',
      { why: 'A plain "on above 30 °C, off below 30 °C" flips on and off every second when the temperature hovers around 30: noise alone makes it cross. Two thresholds (on at 30, off at 27) give a dead band, so the fan runs in decisive chunks. Every thermostat, battery charger and Schmitt-trigger input does this.', title: 'Hysteresis' },
    ],
    steps: [
      { title: 'Build the sensor divider', body: ['**10 kΩ** from the bottom + rail to column 6 (bottom). The NTC already runs from column 6 to column 9: wire column 9 to the bottom − rail. Jumper column 6 → **A0**. Upload: the temperature prints (~25 °C).', { eq: '1/T = 1/T₀ + ln(R/R₀)/β     (T in kelvin, R₀ = 10 kΩ at T₀ = 298.15 K, β = 3950)' }], check: c => { const v = lastNumber(c); return running(c) && !!c.mcu?.isDriven(14) && v !== null && Math.abs(v - +(prop(c, 'ntc', 'temp') ?? 25)) < 1.5; } },
      { title: 'Protect and connect the MOSFET', body: ['Add the **1N4007 flyback diode** across the motor: anode at column 22 (drain), band on the + rail. Then wire **D9 → gate** (column 21).'], check: c => c.parts.some(p => p.kind === 'diode' && stripOf(p.pins[0]) === '22T' && stripOf(p.pins[1]) === 'tp') && wiredTo(c, '21T', 9) },
      { title: 'Heat it up', body: ['Select the thermistor and set **35 °C**. The fan starts.'], check: c => +(prop(c, 'ntc', 'temp') ?? 0) >= 31 && rpm(c, 'fan') > 100 },
      { title: 'Cool slightly: still on', body: ['Set **28 °C**: below 30 but above 27. The fan KEEPS running. That\'s the hysteresis.'], check: c => { const t = +(prop(c, 'ntc', 'temp') ?? 0); return t > 27.2 && t < 29.8 && rpm(c, 'fan') > 100; } },
      { title: 'Cool down: off', body: ['Set **25 °C**. Now it switches off.'], check: c => +(prop(c, 'ntc', 'temp') ?? 99) < 26.8 && out(c, 9) === 0 && rpm(c, 'fan') < 40 },
    ],
  },
  {
    id: 'p-tracker', kind: 'project', level: 2, title: 'Light-seeking servo (solar tracker)', minutes: 35,
    summary: 'Two light sensors and a servo that turns toward whichever side is brighter: a feedback loop.',
    parts: ['Arduino Uno', '2 × LDR', '2 × 10 kΩ', 'SG90 servo', '6 V pack'],
    learn: ['comparing two sensors', 'dead bands', 'incremental control', 'closed-loop behaviour'],
    setup: () => [uno(), pack(6, 0.15), unoGndToRail(), P('wire', ['uno:5V', 'bp:2']), P('wire', ['uno:GND2', 'bn:2'], { color: '#2b2b2b' }),
      P('ldr', ['bp:5', 'f:5'], { lux: 300 }, 'ldrL'), P('resistor', ['g:5', 'bn:5'], { ohms: 10000 }),
      P('ldr', ['bp:11', 'f:11'], { lux: 300 }, 'ldrR'), P('resistor', ['g:11', 'bn:11'], { ohms: 10000 }),
      P('servo', ['a:20', 'a:21', 'a:22'], { model: 'SG90' }, 'sv'), P('wire', ['b:20', 'tn:20'], { color: '#2b2b2b' }), P('wire', ['b:21', 'tp:21'])],
    code: `// Light tracker: turn toward the brighter side
#include <Servo.h>
Servo s;
int angle = 90;
const int DEADBAND = 40;   // ignore small differences

void setup() {
  Serial.begin(9600);
  s.attach(9);
  s.write(angle);
}

void loop() {
  int left = analogRead(A0);
  int right = analogRead(A1);
  int diff = left - right;
  if (diff > DEADBAND) angle += 2;        // brighter on the left → turn left
  if (diff < -DEADBAND) angle -= 2;
  angle = constrain(angle, 0, 180);
  s.write(angle);
  Serial.println(diff);
  delay(20);
}
`,
    body: [
      'Two LDR dividers (left on columns 5, right on columns 11, bottom half) feed A0 and A1. The servo runs from the 6 V pack with a common ground.',
      { why: 'The code doesn\'t calculate where the light is. It just nudges 2° toward the brighter side, over and over, until the two readings match. That\'s a closed loop: the result changes the measurement. It\'s also how a servo works internally, and how a balancing robot stays up.', title: 'Feedback, not maths' },
    ],
    steps: [
      { title: 'Wire the sensors and the servo signal', body: ['Column 5 (bottom, between LDR and resistor) → **A0**. Column 11 → **A1**. Servo signal (column 22) → **D9**. Upload.'], check: c => running(c) && wiredTo(c, '5B', 'uno:A0') && wiredTo(c, '11B', 'uno:A1') && !!sv(c, 'sv')?.signal },
      { title: 'Light from the left', body: ['Set the LEFT LDR to 5000 lux and the RIGHT to 5 lux. The servo turns all the way left.'], check: c => +(prop(c, 'ldrL', 'lux') ?? 0) > +(prop(c, 'ldrR', 'lux') ?? 0) * 10 && (sv(c, 'sv')?.angle ?? 0) > 165 },
      { title: 'Light from the right', body: ['Swap them. It swings back to the right.'], check: c => +(prop(c, 'ldrR', 'lux') ?? 0) > +(prop(c, 'ldrL', 'lux') ?? 0) * 10 && (sv(c, 'sv')?.angle ?? 180) < 15 },
      { title: 'Equal light: why it stops', body: ['Set both to the same value. The difference falls inside the ±40 **dead band**, so the servo holds still instead of jittering back and forth. Try `DEADBAND = 0` and see the twitching.'] },
    ],
  },
  {
    id: 'p-motor-ctrl', kind: 'project', level: 2, title: 'Motor speed & direction controller', minutes: 35,
    summary: 'A knob sets speed, a button reverses: PWM into an H-bridge driver.',
    parts: ['Arduino Uno', 'TB6612 (1 channel)', 'DC motor', '10 kΩ pot', 'push button', '6 V pack'],
    learn: ['PWM speed control', 'H-bridge direction', 'toggle with edge detection', 'separate motor power'],
    setup: () => [uno(), pack(6, 0.3), unoGndToRail(), P('wire', ['uno:5V', 'bp:2']), P('wire', ['uno:GND2', 'bn:2'], { color: '#2b2b2b' }),
      P('hbridge', ['e:10', 'e:11', 'e:12', 'e:13', 'e:14', 'e:15'], { model: 'TB6612' }, 'drv'), P('wire', ['tp:12', 'b:12']), P('wire', ['tn:13', 'b:13'], { color: '#2b2b2b' }), P('motor', ['a:14', 'a:15'], {}, 'm'),
      P('pot', ['f:20', 'f:21', 'f:22'], { ohms: 10000, pos: 0.3 }, 'pot'), P('wire', ['i:20', 'bp:20']), P('wire', ['i:22', 'bn:22'], { color: '#2b2b2b' }),
      P('button', ['h:26', 'h:28'], {}, 'btn'), P('wire', ['j:28', 'bn:28'], { color: '#2b2b2b' })],
    code: `// Speed from a pot, direction toggled by a button
bool forward = true;
int last = HIGH;

void setup() {
  pinMode(5, OUTPUT);           // IN1 (PWM)
  pinMode(6, OUTPUT);           // IN2 (PWM)
  pinMode(2, INPUT_PULLUP);
}

void loop() {
  int speed = map(analogRead(A0), 0, 1023, 0, 255);
  int b = digitalRead(2);
  if (b == LOW && last == HIGH) { forward = !forward; delay(30); }   // toggle on press
  last = b;

  if (forward) { analogWrite(5, speed); digitalWrite(6, LOW); }
  else         { digitalWrite(5, LOW); analogWrite(6, speed); }
}
`,
    body: ['Motor, driver, pot and button are placed and powered. You make the four signal connections and run the code.'],
    steps: [
      { title: 'Signal wiring', body: ['Pot wiper (column 21, bottom) → **A0**. Button (column 26, bottom) → **D2**. Driver **IN1** (column 10) → **D5**, **IN2** (column 11) → **D6**. Upload.'], check: c => running(c) && wiredTo(c, '21B', 'uno:A0') && wiredTo(c, '26B', 2) && wiredTo(c, '10T', 5) && wiredTo(c, '11T', 6) },
      { title: 'Low speed', body: ['With the knob at ~30% the motor turns slowly forward.', { why: 'PWM switches the full 6 V on and off ~490 times a second. The motor\'s inertia smooths it into a slower average speed, and the driver\'s transistors stay cool because they\'re either fully on or fully off.', title: 'Why PWM instead of lowering the voltage' }], check: c => { const r = rpm(c, 'm'); return r > 15 && r < 175; } },
      { title: 'Full speed', body: ['Turn the knob all the way up.'], check: c => rpm(c, 'm') > 175 },
      { title: 'Reverse', body: ['Press the button: the motor reverses at the same speed.'], check: c => rpm(c, 'm') < -100 },
    ],
  },
  {
    id: 'p-full-adder', kind: 'project', level: 2, title: 'Full adder from three logic chips (no code)', minutes: 45,
    summary: 'Add three bits in pure hardware: XOR, AND and OR chips wired into the circuit at the heart of every CPU.',
    parts: ['74HC86 (XOR)', '74HC08 (AND)', '74HC32 (OR)', '3 × switch + 10 kΩ', '2 × LED + 330 Ω'],
    learn: ['full-adder logic', 'multi-chip wiring', 'fan-out', 'reading binary outputs'],
    setup: () => [P('battery', ['bp:1', 'bn:1'], { volts: 5, rint: 0.1 }, 'bat'), P('wire', ['bp:30', 'tp:30']), P('wire', ['bn:29', 'tn:29'], { color: '#2b2b2b' }),
      P('ic', dipPins(1), { chip: '74HC86' }, 'ux'), P('wire', ['a:1', 'tp:3']), P('wire', ['j:7', 'bn:7'], { color: '#2b2b2b' }),
      P('ic', dipPins(9), { chip: '74HC08' }, 'ua'), P('wire', ['a:9', 'tp:9']), P('wire', ['j:15', 'bn:15'], { color: '#2b2b2b' }),
      P('ic', dipPins(17), { chip: '74HC32' }, 'uo'), P('wire', ['a:17', 'tp:17']), P('wire', ['j:23', 'bn:23'], { color: '#2b2b2b' }),
      P('switch', ['tp:25', 'b:25'], { closed: 0 }, 'swA'), P('resistor', ['a:25', 'tn:24'], { ohms: 10000 }),
      P('switch', ['tp:27', 'b:27'], { closed: 0 }, 'swB'), P('resistor', ['a:27', 'tn:26'], { ohms: 10000 }),
      P('switch', ['tp:29', 'b:29'], { closed: 0 }, 'swC'), P('resistor', ['a:29', 'tn:28'], { ohms: 10000 }),
      P('resistor', ['j:24', 'j:26'], { ohms: 330 }), P('led', ['i:26', 'i:27'], { color: 'yellow' }, 'ledS'), P('wire', ['h:27', 'bn:27'], { color: '#2b2b2b' }),
      P('resistor', ['e:24', 'e:26'], { ohms: 330 }), P('led', ['d:26', 'd:28'], { color: 'red' }, 'ledC'), P('wire', ['c:28', 'tn:27'], { color: '#2b2b2b' })],
    body: [
      'Three chips are powered: **XOR at column 1**, **AND at column 9**, **OR at column 17**. Switches **A, B, Cin** are at columns 25, 27, 29 (top half). The **Sum** LED\'s resistor starts at column 24 (bottom), the **Carry** LED\'s at column 24 (top).',
      { table: [['Signal', 'Gate', 'Chip pins'], ['X1 = A ⊕ B', 'XOR gate 1', 'pins 1, 2 → 3 (cols 1, 2 → 3)'], ['S = X1 ⊕ Cin', 'XOR gate 2', 'pins 4, 5 → 6 (cols 4, 5 → 6)'], ['A1 = A · B', 'AND gate 1', 'pins 1, 2 → 3 (cols 9, 10 → 11)'], ['A2 = X1 · Cin', 'AND gate 2', 'pins 4, 5 → 6 (cols 12, 13 → 14)'], ['Cout = A1 + A2', 'OR gate 1', 'pins 1, 2 → 3 (cols 17, 18 → 19)']] },
    ],
    steps: [
      { title: 'Feed A and B into the first XOR and AND', body: ['A (column 25 top) → column 1 and column 9. B (column 27 top) → column 2 and column 10. All bottom half.'], check: c => joined(c.parts, '25T', '1B', ['wire']) && joined(c.parts, '25T', '9B', ['wire']) && joined(c.parts, '27T', '2B', ['wire']) && joined(c.parts, '27T', '10B', ['wire']) },
      { title: 'Build the Sum', body: ['X1 (column 3) → XOR pin 4 (column 4). Cin (column 29 top) → XOR pin 5 (column 5). XOR pin 6 (column 6) → Sum resistor (column 24 bottom). Then try switch combinations: Sum lights when an ODD number of switches are on.'], check: c => { const a = closed(c, 'swA'), b = closed(c, 'swB'), ci = closed(c, 'swC'); const sum = (+a + +b + +ci) % 2 === 1; return seen(c, 'sum', isLit(c, 'ledS') === sum && joined(c.parts, '6B', '24B', ['wire']) ? `${+a}${+b}${+ci}` : null).size >= 4; } },
      { title: 'Build the Carry', body: ['X1 (column 3) → AND pin 4 (column 12). Cin → AND pin 5 (column 13). AND pin 3 (column 11) → OR pin 1 (column 17). AND pin 6 (column 14) → OR pin 2 (column 18). OR pin 3 (column 19) → Carry resistor (column 24 **top**).'], check: c => joined(c.parts, '19B', '24T', ['wire']) && joined(c.parts, '11B', '17B', ['wire']) && joined(c.parts, '14B', '18B', ['wire']) },
      { title: 'Prove all the cases', body: ['Carry lights when TWO OR MORE switches are on. Show at least 5 different combinations, including 1+1+1 = 11₂ (both LEDs on).'], check: c => { const a = closed(c, 'swA'), b = closed(c, 'swB'), ci = closed(c, 'swC'); const n = +a + +b + +ci; const ok = isLit(c, 'ledS') === (n % 2 === 1) && isLit(c, 'ledC') === (n >= 2); const s = seen(c, 'fa', ok ? `${+a}${+b}${+ci}` : null); return s.size >= 5 && s.has('111'); } },
    ],
    after: ['Chain this circuit 8 times (each Cout into the next Cin) and you add two bytes. Your Uno\'s ATmega328P does exactly that in hardware, in one clock cycle (62.5 ns), every time your code says `a + b`.'],
  },
  {
    id: 'p-tripwire', kind: 'project', level: 2, title: 'Laser tripwire alarm with memory', minutes: 30,
    summary: 'Break a light beam and the alarm latches on until someone presses reset.',
    parts: ['Arduino Uno', 'LDR + 10 kΩ', 'red LED + 220 Ω', 'buzzer + 100 Ω', 'push button'],
    learn: ['thresholds', 'latching state in software', 'reset logic', 'combining inputs'],
    setup: () => [uno(), P('wire', ['uno:5V', 'tp:2']), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }),
      P('ldr', ['tp:5', 'a:5'], { lux: 2000 }, 'ldr'), P('resistor', ['c:5', 'tn:5'], { ohms: 10000 }),
      ...ledAt(12, 12, 'red', 'alarmLed'),
      P('wire', ['uno:D8', 'f:10']), P('resistor', ['g:10', 'g:13'], { ohms: 100 }), P('buzzer', ['h:13', 'h:15'], {}, 'bz'), P('wire', ['i:15', 'uno:GND2'], { color: '#2b2b2b' }),
      P('button', ['h:20', 'h:24'], {}, 'reset'), P('wire', ['j:24', 'uno:GND3'], { color: '#2b2b2b' })],
    code: `// Tripwire alarm: once triggered, stays on until reset
const int THRESHOLD = 400;   // below this = beam broken
bool alarm = false;

void setup() {
  Serial.begin(9600);
  pinMode(8, OUTPUT);
  pinMode(12, OUTPUT);
  pinMode(2, INPUT_PULLUP);
}

void loop() {
  int light = analogRead(A0);
  if (light < THRESHOLD && !alarm) {
    alarm = true;
    Serial.println("INTRUDER!");
  }
  if (digitalRead(2) == LOW) alarm = false;   // reset button
  digitalWrite(12, alarm ? HIGH : LOW);
  digitalWrite(8, alarm && (millis() % 300) < 150 ? HIGH : LOW);
  delay(10);
}
`,
    body: [
      'A laser points at the LDR. Anyone walking through blocks it, the reading drops, and the alarm **latches**: the `alarm` variable stays true even after the beam is restored. Only the reset button clears it.',
      { why: 'Without the latch, the alarm would sound only while the beam is blocked, maybe 0.3 s for someone walking past. Latching turns a brief event into a lasting state. It\'s the software version of the NAND latch from the Digital logic stage.', title: 'Why latch' },
    ],
    steps: [
      { title: 'Connect the sensor and the reset button', body: ['Column 5 (between LDR and 10 kΩ) → **A0**. Reset button column 20 (bottom) → **D2**. Upload. With the beam on (2000 lux), all quiet.'], check: c => running(c) && wiredTo(c, '5T', 'uno:A0') && wiredTo(c, '20B', 2) && out(c, 12) === 0 },
      { title: 'Break the beam', body: ['Set the LDR to **under 1 lux**. Alarm: red LED and beeping.'], check: c => out(c, 12) === 255 && serialHas(c, /INTRUDER/) },
      { title: 'Restore the beam: still alarming', body: ['Set it back to **2000 lux**. The alarm stays on. That\'s the latch.'], check: c => +(prop(c, 'ldr', 'lux') ?? 0) > 500 && out(c, 12) === 255 },
      { title: 'Reset', body: ['Press the reset button: silence. (Press it while the beam is still broken and it re-triggers immediately. Think about why.)'], check: c => +(prop(c, 'ldr', 'lux') ?? 0) > 500 && out(c, 12) === 0 && !c.pressed.size },
    ],
  },
];
