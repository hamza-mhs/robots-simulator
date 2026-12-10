import { stripOf } from '../engine/board';
import { joined } from '../engine/solver';
import type { CheckCtx, Lesson } from './types';
import { P, ofKind } from './types';

const uno = () => P('uno', [], {}, 'uno');
const running = (c: CheckCtx) => !!c.mcu?.loaded && !c.mcu.error;
const sv = (c: CheckCtx, id: string) => c.st.servo[id];
const servos = (c: CheckCtx) => ofKind(c, 'servo');

export const servoFirst: Lesson = {
  id: 's4-servo-first', title: 'Your first servo', minutes: 15, kind: 'build',
  code: `#include <Servo.h>

Servo myServo;           // one object per servo

void setup() {
  myServo.attach(9);     // signal wire on pin 9
  myServo.write(90);     // go to 90° (a 1.47 ms pulse)
}

void loop() {
}
`,
  summary: 'Three wires, one library call, and a closed-loop position controller does the rest.',
  setup: () => [uno(), P('servo', ['a:10', 'a:11', 'a:12'], { model: 'SG90' }, 'sv')],
  body: [
    'A servo has three wires: **brown = GND**, **red = V+**, **orange = signal**. On the board they plug into columns 10, 11 and 12.',
    { list: ['Column 10 (brown) → Uno **GND**', 'Column 11 (red) → Uno **5V** (fine for ONE small servo with no load)', 'Column 12 (orange) → **D9**', 'Upload.'], ordered: true },
    'The `Servo` library generates a 50 Hz pulse train on the pin. `write(angle)` sets the pulse width (0° ≈ 0.54 ms, 180° ≈ 2.4 ms). The servo\'s own controller compares that with its internal potentiometer and drives its motor until they match.',
    { why: 'You only command the target. Holding position against a push, slowing near the target and correcting overshoot all happen inside the servo, in its own feedback loop. That\'s why one pin can position a joint, and also why a servo fights back and draws current when something stops it reaching the target.', title: 'Why "closed loop" matters' },
  ],
  tasks: [
    { text: 'Wire brown→GND, red→5V, orange→D9 and upload: the horn goes to 90°.', check: c => running(c) && !!sv(c, 'sv')?.signal && Math.abs((sv(c, 'sv')?.angle ?? 0) - 90) < 2 },
    { text: 'Change the code so it goes to 30°.', check: c => !!sv(c, 'sv')?.signal && Math.abs((sv(c, 'sv')?.angle ?? 0) - 30) < 2 },
    { text: 'Write a sweep in loop(): 0° → 180° and back, 1° every 15 ms.', hint: 'for (int a = 0; a <= 180; a++) { myServo.write(a); delay(15); } then the reverse loop.', check: c => { const s = sv(c, 'sv'); return !!s?.signal && s.min < 3 && s.max > 177 && c.st.t - s.lastMove < 0.2; } },
  ],
  after: ['The sweep takes about 2.7 s per direction because you told it to (181 steps × 15 ms). The SG90 itself could do 180° in about 0.3 s. Commanding small steps is how you control speed and smoothness. A hexapod gait does exactly this for 18 servos at once.'],
};

const SW3 = `#include <Servo.h>

Servo s[3];

void setup() {
  s[0].attach(9);
  s[1].attach(10);
  s[2].attach(11);
}

void loop() {
  for (int a = 0; a <= 180; a += 10) {
    for (int i = 0; i < 3; i++) s[i].write(a);
    delay(20);
  }
  for (int a = 180; a >= 0; a -= 10) {
    for (int i = 0; i < 3; i++) s[i].write(a);
    delay(20);
  }
}
`;
export const servoPower: Lesson = {
  id: 's4-servo-power', title: 'Fault lab: three servos reset the Uno', minutes: 12, kind: 'fault', code: SW3,
  summary: 'The hexapod power problem in miniature. One servo worked; three take the whole board down.',
  setup: () => {
    const p = [uno(), P('wire', ['uno:5V', 'tp:2'], { color: '#e2483d' }, 'w5v'), P('wire', ['uno:GND1', 'tn:3'], { color: '#2b2b2b' }, 'wgnd'),
      P('battery', ['bp:1', 'bn:1'], { volts: 6, rint: 0.4 }, 'pack')];
    [6, 13, 20].forEach((c, k) => p.push(
      P('servo', [`a:${c}`, `a:${c + 1}`, `a:${c + 2}`], { model: 'MG90S' }, 's' + k),
      P('wire', [`b:${c}`, `tn:${c}`], { color: '#2b2b2b' }), P('wire', [`b:${c + 1}`, `tp:${c + 1}`]),
      P('wire', [`b:${c + 2}`, `uno:D${[9, 10, 11][k]}`], { color: '#ef8a1f' })));
    return p;
  },
  body: [
    'Three MG90S servos are wired to the top rails, and the rails are fed from the Uno\'s **5V** pin. A 4×AA pack (6 V) sits unused on the bottom rails. Upload and watch the event log.',
    { why: 'Each MG90S draws roughly 0.3 A while moving and up to ~0.7 A at stall. Three moving together is ~1 A. The Uno\'s 5 V comes from USB through a 500 mA polyfuse (and its regulator can\'t supply that from the barrel jack either). The fuse trips, the ATmega loses power and resets, the servos twitch, and it repeats. On a real robot this looks like "random resets whenever it moves".', title: 'What\'s really happening' },
    { h: 'Fix' },
    { list: [
      'Feed the servo rail from the **battery pack**, not the Uno: remove the 5V→rail wire and bridge the bottom + rail to the top + rail.',
      'Keep **one common ground**: the Uno GND, the pack − and the servo browns must all connect. Bridge the bottom − rail to the top − rail too.',
    ] },
  ],
  tasks: [
    { text: 'Upload as-is and watch the USB polyfuse trip.', check: c => c.st.log.some(e => e.text.startsWith('USB polyfuse')) },
    { text: 'Power the servos from the pack with a common ground, so all three sweep without resetting the Uno.', check: c => {
      if (!running(c) || !c.res?.mcu?.powered || (c.res.mcu.supplyI ?? 1) > 0.2) return false;
      return servos(c).length === 3 && servos(c).every(s => { const x = sv(c, s.id); return !!x?.signal && c.st.t - x.lastMove < 0.3 && !joined(c.parts, stripOf(s.pins[1]), 'uno:5V', ['wire']); });
    } },
  ],
  after: [
    'This is the hexapod\'s power architecture in miniature: **battery → servo power (via a 5–6 V UBEC/buck for a LiPo) → servo red wires; controller powered separately; every ground joined**. With 18 servos, size the supply for the worst case (all moving, some near stall). That\'s why a 5–10 A UBEC is standard.',
  ],
};

export const servoStall: Lesson = {
  id: 's4-servo-stall', title: 'Torque in practice: stalling a servo', minutes: 12, kind: 'build',
  code: `#include <Servo.h>
Servo arm;

void setup() { arm.attach(9); }

void loop() {
  arm.write(90);  delay(1500);
  arm.write(0);   delay(1500);
}
`,
  summary: 'Hang more weight on the horn until it can\'t lift, see what stall does to current and heat, then pick the right servo.',
  setup: () => [uno(), P('battery', ['tp:1', 'tn:1'], { volts: 6, rint: 0.15 }, 'pack'), P('wire', ['uno:GND1', 'tn:4'], { color: '#2b2b2b' }),
    P('servo', ['a:12', 'a:13', 'a:14'], { model: 'SG90', load: 0.5 }, 'sv'),
    P('wire', ['b:12', 'tn:12'], { color: '#2b2b2b' }), P('wire', ['b:13', 'tp:13']), P('wire', ['b:14', 'uno:D9'], { color: '#ef8a1f' })],
  body: [
    'This servo runs on its own 6 V pack with a common ground. That\'s the correct wiring from the last lesson. Select it: the **Load on horn** slider is the torque the load applies (mass × lever length, in kg·cm).',
    { list: ['Upload. With 0.5 kg·cm it swings 0°↔90°.', 'Raise the load until it can\'t lift: watch current jump to stall current. Don\'t leave it there for long.', 'Switch the model to MG996R and give it 5 kg·cm.'] },
    { why: 'Stall means the motor is energised but not turning, so there\'s no back-EMF (Stage 5, DC motors) and current is limited only by coil resistance. All of it becomes heat. Servos survive brief stalls, not sustained ones. In a robot, a leg pushing into the ground at the wrong angle, or a joint at its mechanical limit, is a stall.', title: 'Why stall is the dangerous state' },
  ],
  tasks: [
    { text: 'Upload: at 0.5 kg·cm the servo swings between 0° and 90°.', check: c => { const s = sv(c, 'sv'); return running(c) && !!s?.signal && s.max > 88 && s.min < 2 && !s.stalled; } },
    { text: 'Raise the load until the servo stalls.', check: c => !!sv(c, 'sv')?.stalled || !!c.st.damage['sv'] },
    { text: 'Switch to MG996R, set the load to 5 kg·cm or more, and make it swing again (Replace the servo if you cooked it).', check: c => { const p = c.parts.find(x => x.id === 'sv'); const s = sv(c, 'sv'); return !!p && p.props.model === 'MG996R' && +p.props.load >= 5 && !c.st.damage['sv'] && !!s && !s.stalled && c.st.t - s.lastMove < 0.3; } },
  ],
  after: ['Connect this to the Stage 5 torque calculator: a hexapod femur servo carries (robot mass ÷ legs on the ground) × horizontal reach. Keep that under ~50% of the servo\'s rated torque and it never gets near stall, even when the robot stumbles.'],
};

export const driverBuild: Lesson = {
  id: 's4-driver-build', title: 'Driving a DC motor: direction and speed', minutes: 18, kind: 'build',
  code: `// Motor driver: IN1 = pin 6 (PWM), IN2 = pin 7
void setup() {
  pinMode(6, OUTPUT);
  pinMode(7, OUTPUT);
}

void loop() {
  digitalWrite(6, HIGH);   // IN1 high
  digitalWrite(7, LOW);    // IN2 low  → forward
  delay(2000);
  digitalWrite(6, LOW);
  digitalWrite(7, LOW);    // both low → coast
  delay(1000);
}
`,
  summary: 'Use an H-bridge chip to reverse a motor and control its speed with PWM, then see why the L298N feels weak.',
  setup: () => [uno(), P('battery', ['tp:1', 'tn:1'], { volts: 6, rint: 0.3 }, 'pack'), P('wire', ['uno:GND1', 'tn:4'], { color: '#2b2b2b' }),
    P('hbridge', ['e:10', 'e:11', 'e:12', 'e:13', 'e:14', 'e:15'], { model: 'TB6612' }, 'drv'),
    P('wire', ['tp:12', 'b:12']), P('wire', ['tn:13', 'b:13'], { color: '#2b2b2b' }),
    P('motor', ['a:14', 'a:15'], {}, 'm')],
  body: [
    'The driver module (purple) has motor power (**VM**) from the 6 V pack and its **GND** on the − rail, which is also joined to the Uno\'s GND. The motor is on **O1/O2**. Wire **IN1 → D6** and **IN2 → D7** (use rows a/b of columns 10 and 11).',
    { table: [['IN1', 'IN2', 'Motor'], ['H', 'L', 'forward'], ['L', 'H', 'reverse'], ['L', 'L', 'coast (free-wheel)'], ['H', 'H', 'brake']] },
    'For speed, PWM one input while the other stays LOW: `analogWrite(6, 128)` gives roughly half power.',
    { why: 'The Uno pin only supplies a logic signal (microamps into the driver). The driver\'s transistors switch the motor current from VM. That separation is why one pin can control an amp of motor current, and why VM, logic and the Uno must share a ground.', title: 'Why a driver chip' },
  ],
  tasks: [
    { text: 'Wire IN1→D6 and IN2→D7, upload: the motor runs forward, then coasts.', check: c => running(c) && (c.res?.parts['m']?.rpm ?? 0) > 150 },
    { text: 'Change the code so it runs in reverse.', check: c => (c.res?.parts['m']?.rpm ?? 0) < -150 },
    { text: 'Slow it down with PWM: forward at less than 70% of full speed (analogWrite on pin 6).', check: c => { const d = c.mcu?.pins.out[6] ?? 0; const rpm = c.res?.parts['m']?.rpm ?? 0; return d > 0 && d < 255 && rpm > 20 && rpm < 135; } },
    { text: 'Run it at full speed forward, then switch the chip to L298N. Compare the speed.', check: c => { const p = c.parts.find(x => x.id === 'drv'); const rpm = c.res?.parts['m']?.rpm ?? 0; return p?.props.model === 'L298N' && (c.mcu?.pins.out[6] ?? 0) === 255 && rpm > 60 && rpm < 150; } },
  ],
  after: ['Same battery, same code: the L298N lost about 2 V inside its bipolar transistors, so the motor saw ~4 V and ran about a third slower. That lost voltage is heat in the chip. For a battery-powered rover, a MOSFET driver (TB6612, DRV8833) gives you that speed and runtime back.'],
};
