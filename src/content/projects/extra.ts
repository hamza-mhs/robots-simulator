import type { Lesson } from '../types';
import { P, seen } from '../types';
import { lastNumber, ledOnPin, out, prop, running, serialHas, sv, uno, wiredTo } from './common';

const ledAt = (pin: number, col: number, color: string, id: string) => [
  P('wire', [`uno:D${pin}`, `a:${col}`]), P('resistor', [`b:${col}`, `b:${col + 3}`], { ohms: 220 }),
  P('led', [`c:${col + 3}`, `c:${col + 4}`], { color }, id), P('wire', [`a:${col + 4}`, `tn:${col + 4}`], { color: '#2b2b2b' }),
];

export const extraSmall: Lesson[] = [
  {
    id: 'p-dice', kind: 'project', level: 1, title: 'Electronic dice', minutes: 20,
    summary: 'Press to roll: a rolling animation, a random 1–6 shown in binary, and where randomness comes from.',
    parts: ['Arduino Uno', '3 × LED + 220 Ω', 'push button'],
    learn: ['random() and randomSeed()', 'functions', 'binary display', 'entropy from a floating pin'],
    setup: () => [uno(), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }), ...ledAt(2, 4, 'red', 'b0'), ...ledAt(3, 11, 'red', 'b1'), ...ledAt(4, 18, 'red', 'b2'), P('button', ['h:12', 'h:16'], {}, 'btn'), P('wire', ['j:16', 'uno:GND2'], { color: '#2b2b2b' })],
    code: `// Electronic dice: roll shown in binary on 3 LEDs
const int leds[] = {2, 3, 4};    // bit 0, bit 1, bit 2
int last = HIGH;

void setup() {
  Serial.begin(9600);
  for (int i = 0; i < 3; i++) pinMode(leds[i], OUTPUT);
  pinMode(7, INPUT_PULLUP);
  randomSeed(analogRead(A0));    // A0 is unconnected: its noise seeds the generator
}

void show(int n) {
  for (int i = 0; i < 3; i++) digitalWrite(leds[i], bitRead(n, i));
}

void loop() {
  int b = digitalRead(7);
  if (b == LOW && last == HIGH) {
    for (int k = 0; k < 10; k++) {   // rolling animation
      show(random(1, 7));
      delay(60);
    }
    int roll = random(1, 7);         // 1..6 (the upper bound is excluded)
    show(roll);
    Serial.print("You rolled ");
    Serial.println(roll);
  }
  last = b;
}
`,
    body: [
      'Three LEDs on D2–D4 show the number in binary (1 = 001 … 6 = 110). The button is placed: you connect its signal side.',
      { why: '`random()` is a pseudo-random sequence: the same seed always gives the same "random" numbers after reset. Reading an unconnected analog pin, which is noisy (Stage 4), gives a different seed each power-up. Here a floating input is useful: it\'s the one place where noise is exactly what you want.', title: 'Where does randomness come from?' },
    ],
    steps: [
      { title: 'Wire the button and upload', body: ['Button column 12 (bottom half) → **D7**. Upload.'], check: c => running(c) && wiredTo(c, '12B', 7) },
      { title: 'Roll', body: ['Press the button. The LEDs flicker, then settle, and the serial monitor tells you the number.'], check: c => serialHas(c, /^You rolled [1-6]$/) },
      { title: 'Is it fair?', body: ['Roll at least six more times. You should see several different numbers, and never 0 or 7.'], check: c => { const n = lastNumber(c); const s = seen(c, 'roll', n !== null && serialHas(c, /You rolled/, 1) ? String(n) : null); return s.size >= 3 && [...s].every(v => +v >= 1 && +v <= 6); } },
    ],
  },
  {
    id: 'p-servo-gauge', kind: 'project', level: 1, title: 'Servo-dial thermometer', minutes: 25,
    summary: 'A thermistor reads the temperature; a servo needle points to it on a dial. Analog in, mechanical out.',
    parts: ['Arduino Uno', 'NTC 10 kΩ + 10 kΩ', 'SG90 servo'],
    learn: ['sensor → actuator mapping', 'the β-equation', 'reversing a scale', 'float maths'],
    setup: () => [uno(), P('wire', ['uno:5V', 'tp:2']), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }),
      P('resistor', ['tp:5', 'a:5'], { ohms: 10000 }), P('ntc', ['b:5', 'b:8'], { temp: 25 }, 'ntc'), P('wire', ['a:8', 'tn:8'], { color: '#2b2b2b' }),
      P('servo', ['a:20', 'a:21', 'a:22'], { model: 'SG90' }, 'sv'), P('wire', ['b:20', 'tn:20'], { color: '#2b2b2b' }), P('wire', ['b:21', 'tp:21'])],
    code: `// Servo needle thermometer: 0 °C at the right (180°), 50 °C at the left (0°)
#include <Servo.h>
Servo needle;

float readTempC() {
  int raw = analogRead(A0);
  float r = 10000.0 * raw / (1023.0 - raw);
  float tK = 1.0 / (1.0 / 298.15 + log(r / 10000.0) / 3950.0);
  return tK - 273.15;
}

void setup() {
  Serial.begin(9600);
  needle.attach(9);
}

void loop() {
  float t = readTempC();
  int angle = map(t, 0, 50, 180, 0);      // reversed scale
  angle = constrain(angle, 0, 180);
  needle.write(angle);
  Serial.println(t);
  delay(100);
}
`,
    body: ['The thermistor divider (10 kΩ on top, NTC below) and the servo are placed. You connect the sensor to A0 and the servo signal to D9.'],
    steps: [
      { title: 'Connect sensor and needle', body: ['Column 5 (between the resistor and the NTC) → **A0**. Servo signal (column 22) → **D9**. Upload: at 25 °C the needle points straight up (90°).'], check: c => running(c) && wiredTo(c, '5T', 'uno:A0') && Math.abs((sv(c, 'sv')?.angle ?? 0) - 90) < 5 },
      { title: 'Cold morning', body: ['Set the thermistor to **5 °C**. The needle swings right, toward 162°.'], check: c => +(prop(c, 'ntc', 'temp') ?? 99) <= 8 && (sv(c, 'sv')?.angle ?? 0) > 145 },
      { title: 'Hot afternoon', body: ['Set **45 °C**. Needle swings left, toward 18°.', { why: '`map(t, 0, 50, 180, 0)` swaps the output range so higher temperatures give smaller angles, which is just how the dial is printed. The same trick inverted the night-light brightness.', title: 'Reversed scales' }], check: c => +(prop(c, 'ntc', 'temp') ?? 0) >= 42 && (sv(c, 'sv')?.angle ?? 180) < 35 },
    ],
  },
];

export const extraMedium: Lesson[] = [
  {
    id: 'p-combo-lock', kind: 'project', level: 2, title: 'Combination lock with servo latch', minutes: 35,
    summary: 'Enter a 3-button code; the right sequence swings a servo latch open, a wrong press resets.',
    parts: ['Arduino Uno', '3 × push button', 'SG90 servo', 'green + red LED'],
    learn: ['arrays for sequences', 'index tracking', 'per-button edge detection', 'success/failure feedback'],
    setup: () => [uno(), P('wire', ['uno:5V', 'tp:2']), P('wire', ['uno:GND1', 'tn:2'], { color: '#2b2b2b' }), P('wire', ['uno:GND2', 'bn:2'], { color: '#2b2b2b' }),
      ...ledAt(12, 4, 'green', 'ok'), ...ledAt(13, 10, 'red', 'bad'),
      P('button', ['h:8', 'h:10'], {}, 'b1'), P('wire', ['j:10', 'bn:10'], { color: '#2b2b2b' }),
      P('button', ['h:14', 'h:16'], {}, 'b2'), P('wire', ['j:16', 'bn:16'], { color: '#2b2b2b' }),
      P('button', ['h:20', 'h:22'], {}, 'b3'), P('wire', ['j:22', 'bn:22'], { color: '#2b2b2b' }),
      P('servo', ['a:24', 'a:25', 'a:26'], { model: 'SG90' }, 'sv'), P('wire', ['b:24', 'tn:24'], { color: '#2b2b2b' }), P('wire', ['b:25', 'tp:25'])],
    code: `// Combination lock: press 3, 1, 2 to open
#include <Servo.h>
Servo lock;
const int buttons[] = {2, 3, 4};    // button 1, 2, 3
const int secret[] = {3, 1, 2};     // the code
int entered = 0;                    // how many correct presses so far
int lastState[3] = {HIGH, HIGH, HIGH};

void setup() {
  Serial.begin(9600);
  for (int i = 0; i < 3; i++) pinMode(buttons[i], INPUT_PULLUP);
  pinMode(12, OUTPUT);   // green
  pinMode(13, OUTPUT);   // red
  lock.attach(9);
  lock.write(0);         // locked
}

void loop() {
  for (int i = 0; i < 3; i++) {
    int s = digitalRead(buttons[i]);
    if (s == LOW && lastState[i] == HIGH) {     // a new press on button i+1
      int pressedNum = i + 1;
      Serial.print("Pressed ");
      Serial.println(pressedNum);
      if (pressedNum == secret[entered]) {
        entered++;
        if (entered == 3) {
          Serial.println("Unlocked!");
          lock.write(90); digitalWrite(12, HIGH);
          delay(3000);
          lock.write(0);  digitalWrite(12, LOW);
          Serial.println("Locked");
          entered = 0;
        }
      } else {
        Serial.println("Wrong code");
        entered = 0;
        digitalWrite(13, HIGH); delay(500); digitalWrite(13, LOW);
      }
      delay(30);   // debounce
    }
    lastState[i] = s;
  }
}
`,
    body: [
      'Three buttons (columns 8, 14, 20, bottom half, other side to GND), two LEDs and a servo latch are placed. The code stores the secret in an array and counts how far into it you\'ve got.',
      { why: 'Each button needs its own "last state", which is why `lastState` is an array indexed like `buttons`. One shared variable would make a press on button 2 look like a release of button 1.', title: 'Why one lastState per button' },
    ],
    steps: [
      { title: 'Wire the buttons and the latch', body: ['Button 1 (column 8) → **D2**, button 2 (column 14) → **D3**, button 3 (column 20) → **D4**. Servo signal (column 26) → **D9**. Upload: the latch closes (0°).'], check: c => running(c) && wiredTo(c, '8B', 2) && wiredTo(c, '14B', 3) && wiredTo(c, '20B', 4) && !!sv(c, 'sv')?.signal },
      { title: 'Try a wrong code', body: ['Press button 1 first. The red LED flashes and the entry resets.'], check: c => serialHas(c, /Wrong code/) },
      { title: 'Open it', body: ['Press **3, then 1, then 2**. The latch swings to 90° and green lights for 3 s.'], check: c => serialHas(c, /Unlocked!/) && (sv(c, 'sv')?.angle ?? 0) > 80 && out(c, 12) === 255 },
      { title: 'Auto re-lock', body: ['Wait: after 3 s it locks itself again.', { warn: 'A real lock also needs: a lockout after several wrong tries, a code that isn\'t visible in the source, and a mechanical design where the servo isn\'t what holds the door. A servo can be back-driven.' }], check: c => serialHas(c, /^Locked$/) && (sv(c, 'sv')?.angle ?? 90) < 10 && ledOnPin(c, 12) === false },
    ],
  },
];
