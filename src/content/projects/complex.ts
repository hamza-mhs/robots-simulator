import type { CheckCtx, Lesson } from '../types';
import { P, seen } from '../types';
import { lastLine, pack, prop, rpm, running, serialHas, sv, uno, unoGndToRail, wiredTo } from './common';

const servoOn = (id: string, cols: [number, number, number], model = 'MG90S') => [
  P('servo', [`a:${cols[0]}`, `a:${cols[1]}`, `a:${cols[2]}`], { model }, id),
  P('wire', [`b:${cols[0]}`, `tn:${cols[0]}`], { color: '#2b2b2b' }), P('wire', [`b:${cols[1]}`, `tp:${cols[1]}`]),
];
const phys = (c: CheckCtx) => c.w?.physics as undefined | { t: number; x: number; y: number; best: number; fallen: boolean; servo: string; frameMass: number; gait: string; walking: boolean; height: number; peakFemur: number };

const IK_ARM = `// 2-joint arm: pots choose a target point, inverse kinematics finds the angles
#include <Servo.h>
Servo shoulder, elbow;
const float L1 = 10.0;   // upper arm, cm
const float L2 = 9.0;    // forearm, cm

void setup() {
  Serial.begin(9600);
  shoulder.attach(9);
  elbow.attach(10);
}

void loop() {
  float x = map(analogRead(A0), 0, 1023, 2, 18);   // target x, cm
  float y = map(analogRead(A1), 0, 1023, 0, 15);   // target y, cm

  // law of cosines: the elbow angle that makes the reach right
  float c2 = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  if (c2 < -1 || c2 > 1) {
    Serial.println("out of reach");
    delay(50);
    return;
  }
  float t2 = -acos(c2);                                         // elbow-up solution
  float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));

  int a1 = constrain(degrees(t1), 0, 180);         // shoulder: 0° = forward, 90° = up
  int a2 = constrain(180 + degrees(t2), 0, 180);   // elbow: 180° = straight
  shoulder.write(a1);
  elbow.write(a2);
  Serial.print("x="); Serial.print(x); Serial.print(" y="); Serial.print(y);
  Serial.print("  shoulder="); Serial.print(a1); Serial.print(" elbow="); Serial.println(a2);
  delay(30);
}
`;

function armExpected(c: CheckCtx): [number, number] | null {
  const a0 = c.mcu?.reads[14], a1 = c.mcu?.reads[15];
  if (a0 === undefined || a1 === undefined) return null;
  const x = Math.trunc((a0 * 16) / 1023 + 2), y = Math.trunc((a1 * 15) / 1023);
  const L1 = 10, L2 = 9;
  const c2 = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  if (c2 < -1 || c2 > 1) return null;
  const t2 = -Math.acos(c2), t1 = Math.atan2(y, x) - Math.atan2(L2 * Math.sin(t2), L1 + L2 * Math.cos(t2));
  const cl = (v: number) => Math.max(0, Math.min(180, Math.trunc(v)));
  return [cl((t1 * 180) / Math.PI), cl(180 + (t2 * 180) / Math.PI)];
}

const LEG = `// One hexapod leg: a walking foot trajectory + 3-joint inverse kinematics
#include <Servo.h>
Servo coxa, femur, tibia;
const float COXA = 3.0, FEMUR = 5.0, TIBIA = 7.5;   // link lengths, cm
const float HEIGHT = 6.0;    // body height above the ground
const float REACH = 8.0;     // foot distance out from the coxa joint
const float STRIDE = 4.0;    // step length
const float LIFT = 2.5;      // step height
const int PERIOD = 1200;     // ms per step cycle

// foot target relative to the coxa joint (cm): x outwards, y forwards, z up
void setLeg(float x, float y, float z) {
  float yaw = atan2(y, x);                       // coxa: swing the leg around
  float r = sqrt(x * x + y * y) - COXA;          // remaining horizontal reach
  float c2 = (r * r + z * z - FEMUR * FEMUR - TIBIA * TIBIA) / (2 * FEMUR * TIBIA);
  c2 = constrain(c2, -1, 1);
  float t2 = -acos(c2);                          // knee
  float t1 = atan2(z, r) - atan2(TIBIA * sin(t2), FEMUR + TIBIA * cos(t2));   // hip lift
  coxa.write(90 + degrees(yaw));
  femur.write(90 + degrees(t1));
  tibia.write(180 + degrees(t2));
}

void setup() {
  coxa.attach(9);
  femur.attach(10);
  tibia.attach(11);
}

void loop() {
  float p = (millis() % PERIOD) / (PERIOD * 1.0);   // phase 0..1
  float y, z;
  if (p < 0.5) {                     // stance: foot on the ground, pushing back
    y = STRIDE / 2 - STRIDE * (p / 0.5);
    z = -HEIGHT;
  } else {                           // swing: lift and bring it forward
    float u = (p - 0.5) / 0.5;
    y = -STRIDE / 2 + STRIDE * u;
    z = -HEIGHT + LIFT * sin(PI * u);
  }
  setLeg(REACH, y, z);
  delay(20);                         // 50 Hz, matches the servo update rate
}
`;

export const complexProjects: Lesson[] = [
  {
    id: 'p-rover', kind: 'project', level: 3, title: 'Obstacle-avoiding rover (bench build)', minutes: 60, preview: 'robot-rover',
    summary: 'Two motor drivers, two wheels, an ultrasonic "eye" and a state machine: a complete autonomous robot on the bench.',
    parts: ['Arduino Uno', '2 × TB6612 channel', '2 × TT motor', 'HC-SR04', '6 V pack'],
    learn: ['differential drive', 'sensor-driven state machines', 'non-blocking timing', 'power architecture'],
    setup: () => [uno(), pack(6, 0.2), unoGndToRail(),
      P('hbridge', ['e:2', 'e:3', 'e:4', 'e:5', 'e:6', 'e:7'], { model: 'TB6612' }, 'drvL'), P('wire', ['tp:4', 'b:4']), P('wire', ['tn:5', 'b:5'], { color: '#2b2b2b' }), P('motor', ['a:6', 'a:7'], {}, 'mL'),
      P('hbridge', ['e:14', 'e:15', 'e:16', 'e:17', 'e:18', 'e:19'], { model: 'TB6612' }, 'drvR'), P('wire', ['tp:16', 'b:16']), P('wire', ['tn:17', 'b:17'], { color: '#2b2b2b' }), P('motor', ['a:18', 'a:19'], {}, 'mR'),
      P('sonar', ['f:24', 'f:25', 'f:26', 'f:27'], { cm: 150 }, 'son'), P('wire', ['j:24', 'uno:5V']), P('wire', ['j:27', 'uno:GND2'], { color: '#2b2b2b' })],
    code: `// Obstacle-avoiding rover
const int L1 = 5, L2 = 6;     // left driver IN1, IN2  (PWM pins)
const int R1 = 9, R2 = 10;    // right driver IN1, IN2 (PWM pins)
const int TRIG = 11, ECHO = 12;
const int SPEED = 200;

enum Mode { FORWARD, BACKUP, TURN };
Mode mode = FORWARD;
unsigned long since = 0;

void drive(int left, int right) {          // -255..255 per wheel
  if (left >= 0) { analogWrite(L1, left); digitalWrite(L2, LOW); }
  else { digitalWrite(L1, LOW); analogWrite(L2, -left); }
  if (right >= 0) { analogWrite(R1, right); digitalWrite(R2, LOW); }
  else { digitalWrite(R1, LOW); analogWrite(R2, -right); }
}

float readCm() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 25000);
  return us == 0 ? 999 : us * 0.0343 / 2;
}

void setup() {
  Serial.begin(9600);
  pinMode(L1, OUTPUT); pinMode(L2, OUTPUT); pinMode(R1, OUTPUT); pinMode(R2, OUTPUT);
  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT);
}

void loop() {
  unsigned long now = millis();
  float cm = readCm();
  switch (mode) {
    case FORWARD:
      drive(SPEED, SPEED);
      if (cm < 25) { mode = BACKUP; since = now; Serial.println("obstacle! backing up"); }
      break;
    case BACKUP:
      drive(-SPEED, -SPEED);
      if (now - since > 600) { mode = TURN; since = now; Serial.println("turning"); }
      break;
    case TURN:
      drive(SPEED, -SPEED);                       // spin in place
      if (now - since > 500 && cm > 40) { mode = FORWARD; Serial.println("clear: forward"); }
      break;
  }
  delay(60);   // HC-SR04 needs ~60 ms between pings
}
`,
    body: [
      'The motors, drivers and sensor are mounted and powered. The motors run from the 6 V pack, the sensor from the Uno\'s 5 V, and the grounds are joined. You connect six signal wires and bring the robot to life.',
      { table: [['Signal', 'From', 'To'], ['Left IN1 / IN2', 'columns 2, 3', 'D5, D6'], ['Right IN1 / IN2', 'columns 14, 15', 'D9, D10'], ['TRIG / ECHO', 'columns 25, 26 (bottom)', 'D11, D12']] },
      { why: 'Four PWM pins (5, 6, 9, 10) let each wheel go forward OR backward at any speed: the PWM goes on IN1 for forward, on IN2 for reverse. Differential drive then steers: equal = straight, opposite = spin.', title: 'Why these pins' },
    ],
    steps: [
      { title: 'Wire the motor drivers', body: ['Left driver IN1 (column 2) → **D5**, IN2 (column 3) → **D6**. Right driver IN1 (column 14) → **D9**, IN2 (column 15) → **D10**.'], check: c => wiredTo(c, '2T', 5) && wiredTo(c, '3T', 6) && wiredTo(c, '14T', 9) && wiredTo(c, '15T', 10) },
      { title: 'Wire the eye', body: ['HC-SR04 TRIG (column 25, bottom) → **D11**, ECHO (column 26) → **D12**.'], check: c => wiredTo(c, '25B', 11) && wiredTo(c, '26B', 12) },
      { title: 'Upload: open road', body: ['Upload. With nothing within 25 cm, both wheels drive forward.'], check: c => running(c) && rpm(c, 'mL') > 120 && rpm(c, 'mR') > 120 },
      { title: 'Put a wall in front', body: ['Set the sensor\'s object to **15 cm**. The rover backs up, then spins.', { why: 'Backing up first gives the robot room to turn without scraping the obstacle. The TURN state then keeps spinning until the sensor sees open space (> 40 cm) and at least 500 ms have passed. That stops it oscillating at the edge of the threshold.', title: 'Why back up, and why two exit conditions' }], check: c => { const s = seen(c, 'rv', rpm(c, 'mL') < -80 && rpm(c, 'mR') < -80 ? 'back' : rpm(c, 'mL') > 80 && rpm(c, 'mR') < -80 ? 'turn' : null); return s.has('back') && s.has('turn'); } },
      { title: 'Clear the path', body: ['Set the object back to **150 cm**. The rover finishes its turn and drives forward again.'], check: c => +(prop(c, 'son', 'cm') ?? 0) > 40 && serialHas(c, /clear: forward/) && rpm(c, 'mL') > 120 && rpm(c, 'mR') > 120 },
    ],
    after: ['On a real chassis add: a short random turn duration (so it doesn\'t get stuck in corners), a battery-voltage check (the battery-monitor project), and ramped acceleration so the motors don\'t brown out the Uno at start-up.'],
  },
  {
    id: 'p-ik-arm', kind: 'project', level: 3, title: '2-joint robot arm with inverse kinematics', minutes: 60, preview: 'robot-arm',
    summary: 'Two pots choose WHERE the hand goes; trigonometry in C works out the joint angles, live, on the Uno.',
    parts: ['Arduino Uno', '2 × MG90S', '2 × 10 kΩ pot', '6 V pack'],
    learn: ['inverse kinematics in C', 'acos / atan2', 'reachability checks', 'joint ↔ servo angle mapping'],
    setup: () => [uno(), pack(6, 0.15), unoGndToRail(), P('wire', ['uno:5V', 'bp:2']), P('wire', ['uno:GND2', 'bn:2'], { color: '#2b2b2b' }),
      ...servoOn('shoulder', [6, 7, 8]), ...servoOn('elbow', [14, 15, 16]),
      P('pot', ['f:20', 'f:21', 'f:22'], { ohms: 10000, pos: 0.6 }, 'potX'), P('wire', ['i:20', 'bp:20']), P('wire', ['i:22', 'bn:22'], { color: '#2b2b2b' }),
      P('pot', ['f:25', 'f:26', 'f:27'], { ohms: 10000, pos: 0.4 }, 'potY'), P('wire', ['i:25', 'bp:25']), P('wire', ['i:27', 'bn:27'], { color: '#2b2b2b' })],
    code: IK_ARM,
    body: [
      'With forward kinematics you choose angles and get a position. Robots need the opposite: "put the gripper **there**". The code solves that every 30 ms (Stage 7 lesson "Forward & inverse kinematics").',
      { eq: 'cos θ2 = (x² + y² − L1² − L2²) / (2·L1·L2)\nθ1 = atan2(y, x) − atan2(L2·sin θ2, L1 + L2·cos θ2)' },
      'Servos and pots are mounted and powered (servos from the 6 V pack, pots from the Uno\'s 5 V on the bottom rails).',
    ],
    steps: [
      { title: 'Wire the signals', body: ['Pot X wiper (column 21, bottom) → **A0**. Pot Y wiper (column 26, bottom) → **A1**. Shoulder signal (column 8) → **D9**. Elbow signal (column 16) → **D10**. Upload.'], check: c => running(c) && wiredTo(c, '21B', 'uno:A0') && wiredTo(c, '26B', 'uno:A1') && !!sv(c, 'shoulder')?.signal && !!sv(c, 'elbow')?.signal },
      { title: 'Check the maths', body: ['Read the serial monitor: target x, y and the two angles. The servos move to exactly those angles (the checker recomputes the IK independently).'], check: c => { const e = armExpected(c); const s = sv(c, 'shoulder'), el = sv(c, 'elbow'); return !!e && !!s && !!el && Math.abs(s.angle - e[0]) < 3 && Math.abs(el.angle - e[1]) < 3; } },
      { title: 'Reach for three different points', body: ['Move both knobs to three clearly different targets. The arm tracks each one.'], check: c => { const e = armExpected(c); const s = sv(c, 'shoulder'); const ok = !!e && !!s && Math.abs(s.angle - e[0]) < 3; return seen(c, 'pts', ok ? `${Math.round((c.mcu?.reads[14] ?? 0) / 200)}-${Math.round((c.mcu?.reads[15] ?? 0) / 200)}` : null).size >= 3; } },
      { title: 'Ask for the impossible', body: ['Turn both knobs to maximum: (18, 15) is 23 cm away, but the arm is only 19 cm long. The code refuses instead of sending nonsense angles.', { why: 'acos() of a number outside −1…1 is NaN. Without the check, NaN would reach `write()` and the servo would jump somewhere unpredictable. Every IK solver needs this guard.', title: 'Why the reach check matters' }], check: c => serialHas(c, /out of reach/, 5) },
    ],
  },
  {
    id: 'p-teach-arm', kind: 'project', level: 3, title: 'Teach-and-replay arm', minutes: 50,
    summary: 'Pose the arm with knobs, save poses with a button, then play them back smoothly: arrays, interpolation, modes.',
    parts: ['Arduino Uno', '2 × MG90S', '2 × pot', '2 × button', '6 V pack'],
    learn: ['arrays of positions', 'linear interpolation', 'record/playback modes', 'smooth motion'],
    setup: () => [uno(), pack(6, 0.15), unoGndToRail(), P('wire', ['uno:5V', 'bp:2']), P('wire', ['uno:GND2', 'bn:2'], { color: '#2b2b2b' }),
      ...servoOn('base', [6, 7, 8]), ...servoOn('arm', [14, 15, 16]),
      P('pot', ['f:5', 'f:6', 'f:7'], { ohms: 10000, pos: 0.2 }, 'p1'), P('wire', ['i:5', 'bp:5']), P('wire', ['i:7', 'bn:7'], { color: '#2b2b2b' }), P('wire', ['j:6', 'uno:A0']),
      P('pot', ['f:11', 'f:12', 'f:13'], { ohms: 10000, pos: 0.5 }, 'p2'), P('wire', ['i:11', 'bp:11']), P('wire', ['i:13', 'bn:13'], { color: '#2b2b2b' }), P('wire', ['j:12', 'uno:A1']),
      P('button', ['h:20', 'h:22'], {}, 'save'), P('wire', ['j:22', 'bn:22'], { color: '#2b2b2b' }),
      P('button', ['h:26', 'h:28'], {}, 'play'), P('wire', ['j:28', 'bn:28'], { color: '#2b2b2b' })],
    code: `// Teach & replay
#include <Servo.h>
Servo base, arm;
int poseA[8];          // saved base angles
int poseB[8];          // saved arm angles
int count = 0;
int lastSave = HIGH, lastPlay = HIGH;

void setup() {
  Serial.begin(9600);
  base.attach(9);
  arm.attach(10);
  pinMode(2, INPUT_PULLUP);   // SAVE
  pinMode(3, INPUT_PULLUP);   // PLAY
}

// glide from (a0,b0) to (a1,b1) in 'steps' small moves
void glide(int a0, int b0, int a1, int b1, int steps) {
  for (int i = 1; i <= steps; i++) {
    base.write(a0 + (a1 - a0) * i / steps);
    arm.write(b0 + (b1 - b0) * i / steps);
    delay(20);
  }
}

void loop() {
  int a = map(analogRead(A0), 0, 1023, 0, 180);
  int b = map(analogRead(A1), 0, 1023, 0, 180);
  base.write(a);                    // TEACH mode: follow the knobs
  arm.write(b);

  int s = digitalRead(2), p = digitalRead(3);
  if (s == LOW && lastSave == HIGH && count < 8) {
    poseA[count] = a; poseB[count] = b; count++;
    Serial.print("Saved pose "); Serial.println(count);
    delay(30);
  }
  if (p == LOW && lastPlay == HIGH && count > 1) {
    Serial.println("Replaying");
    for (int i = 0; i < count; i++) {
      int prev = i == 0 ? count - 1 : i - 1;
      glide(poseA[prev], poseB[prev], poseA[i], poseB[i], 25);
      delay(300);
    }
    Serial.println("Replay done");
  }
  lastSave = s; lastPlay = p;
  delay(20);
}
`,
    body: [
      'Industrial robots are often programmed exactly like this: an operator jogs the arm to a position and presses "record". Pots are wired to A0/A1; the SAVE button (column 20, bottom) and PLAY button (column 26) need their signal wires.',
      { why: '`glide()` doesn\'t jump to the next pose. It takes 25 small steps, each a fraction of the way: linear interpolation. Jumping makes servos slam at full speed and current; gliding is smoother, quieter and easier on the gears and the power supply.', title: 'Interpolation' },
    ],
    steps: [
      { title: 'Wire the servo signals and buttons', body: ['Base servo signal (column 8) → **D9**, arm servo signal (column 16) → **D10**. SAVE button column 20 (bottom) → **D2**. PLAY button column 26 (bottom) → **D3**. Upload. Turning the knobs moves the arm.'], check: c => running(c) && !!sv(c, 'base')?.signal && !!sv(c, 'arm')?.signal && wiredTo(c, '20B', 2) && wiredTo(c, '26B', 3) },
      { title: 'Teach three poses', body: ['Move the knobs to a pose, press SAVE. Repeat for three different poses.'], check: c => serialHas(c, /Saved pose 3/) },
      { title: 'Replay', body: ['Press PLAY. The arm glides through your poses and loops back to the first.'], check: c => serialHas(c, /Replay done/) },
    ],
  },
  {
    id: 'p-hex-leg', kind: 'project', level: 3, title: 'Hexapod leg on the bench', minutes: 60, preview: 'robot-hexapod',
    summary: 'One real 3-servo leg walking in the air: the exact code and power setup your hexapod needs, times six.',
    parts: ['Arduino Uno', '3 × MG90S', '6 V pack (or 2S LiPo + 5–6 V UBEC)'],
    learn: ['3-DOF leg IK', 'gait trajectories (stance/swing)', 'servo power budget', 'calibration offsets'],
    setup: () => [uno(), pack(6, 0.12), unoGndToRail(), ...servoOn('coxa', [4, 5, 6]), ...servoOn('femur', [12, 13, 14]), ...servoOn('tibia', [20, 21, 22])],
    code: LEG,
    body: [
      'This is the core of a hexapod: one leg, three servos, running a step cycle. The servos are mounted and powered from a 6 V pack with a common ground (Stage 5 showed why).',
      { table: [['Joint', 'Servo', 'Moves'], ['Coxa (hip yaw)', 'D9', 'swings the leg forward/back'], ['Femur (thigh)', 'D10', 'lifts the leg'], ['Tibia (knee)', 'D11', 'bends the knee']] },
      { why: 'In the **stance** phase (first half) the foot stays on the ground and moves backwards relative to the body: that pushes the robot forward. In the **swing** phase it lifts (a sine bump) and returns. Six legs doing this with phase offsets is a gait.', title: 'The step cycle' },
    ],
    steps: [
      { title: 'Wire the three signals', body: ['Coxa signal (column 6) → **D9**, femur (column 14) → **D10**, tibia (column 22) → **D11**. Upload.'], check: c => running(c) && ['coxa', 'femur', 'tibia'].every(id => !!sv(c, id)?.signal) },
      { title: 'Watch it walk', body: ['All three joints move in a repeating pattern. Compare with the 3D preview below: same geometry, same maths.'], check: c => { const a = sv(c, 'coxa'), b = sv(c, 'femur'), t = sv(c, 'tibia'); return !!a && !!b && !!t && a.max - a.min > 20 && b.max - b.min > 6 && t.max - t.min > 4 && c.st.t - a.lastMove < 0.3; } },
      { title: 'Check the power budget', body: ['Select the battery: the reading shows current. Three MG90S moving draw ~0.3 A each. For 18 servos, multiply by 6, add the peak when several stall at once, and size the supply for that (a 5–10 A UBEC).'], check: c => c.res?.mcu?.powered !== false && (c.res?.mcu?.supplyI ?? 1) < 0.3 },
      { title: 'Make bigger steps', body: ['Change `STRIDE` to **6.0** and upload. The coxa now sweeps further. Bigger stride means faster walking, but more torque and a less stable stance.'], check: c => { const a = sv(c, 'coxa'); return !!a && a.max - a.min > 32; } },
    ],
    after: ['Scaling to six legs: you need 18 PWM signals, more than the Uno has, so real hexapods use a **PCA9685** 16-channel driver (×2) or a servo controller board. The leg code stays the same; only `write()` changes to the driver\'s API.'],
  },
  {
    id: 'p-hex-physics', kind: 'project', level: 3, title: 'Hexapod in physics: will it stand, will it walk?', minutes: 40, widget: 'physics-hexapod',
    summary: 'Gravity, friction and torque-limited servos: tune a full 18-servo hexapod until it walks, then break it on purpose.',
    parts: ['Physics lab (Rapier engine)', '18 simulated servos'],
    learn: ['static stability', 'torque vs mass', 'gait trade-offs', 'design iteration in simulation'],
    body: [
      'Everything so far was kinematics: angles and positions. This is **dynamics**: masses fall, feet slip, and each servo can only push as hard as its stall torque. A design that looks fine in the kinematic viewer can sag or collapse here.',
      { why: 'A physical prototype costs money and days. A simulation iteration takes seconds. Professionals find the bad ideas (servos too weak, legs too long, gait too aggressive) in simulation and build only the survivors. Isaac Sim does the same at scale with photo-real sensors and thousands of robots in parallel.', title: 'Why simulate first' },
    ],
    steps: [
      { title: 'Let it stand', body: ['The default robot has MG90S servos and a 450 g frame + battery. Wait a moment: it stands at about 60 mm. Check the femur loads: under 50% is healthy.'], check: c => { const p = phys(c); return !!p && !p.fallen && p.t > 2 && p.y > 0.05; } },
      { title: 'Walk 20 cm', body: ['Press **standing** to switch to **walking** (tripod gait). Watch the yellow 10 cm markers. Keep it upright until it has gone 20 cm.'], check: c => { const p = phys(c); return !!p && p.walking && !p.fallen && p.best > 0.2; } },
      { title: 'Overload it', body: ['Raise the frame + battery mass to **1.5 kg or more**, keeping MG90S. Watch the body sag as the femur servos hit their torque limit.'], check: c => { const p = phys(c); return !!p && p.servo === 'MG90S' && p.frameMass >= 1.5 && (p.fallen || p.y < p.height * 0.88 || p.peakFemur > 1); } },
      { title: 'Fix it with stronger servos', body: ['Switch to **MG996R** at the same 1.5 kg+. It stands tall again. Note the total mass: MG996Rs are 55 g each, so the servos alone now weigh ~1 kg. Stronger servos are heavier, which is the eternal trade-off.'], check: c => { const p = phys(c); return !!p && p.servo === 'MG996R' && p.frameMass >= 1.5 && !p.fallen && p.y > p.height * 0.92 && p.t > 2; } },
      { title: 'Try the slow, strong gait', body: ['Switch to the **wave** gait while walking. Only one leg lifts at a time, so five share the weight: lower peak load, slower walk.'], check: c => { const p = phys(c); return !!p && p.gait === 'wave' && p.walking && !p.fallen; } },
    ],
    after: ['Your MG90S build plan works with a light frame (about 450–600 g of frame + battery), feet not splayed too far, and a modest body height. That\'s exactly what the torque calculator in Stage 5 predicted, now confirmed with physics.'],
  },
];

export { lastLine };
