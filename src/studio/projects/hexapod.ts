import type * as THREE from 'three';
import { hexapodDef, LEGS } from '../../models/robots/hexapod';
import type { ActuatorDef, ProjectDef, WireDef, CodeLine } from '../types';
import { HEX_PARTS, hexRun } from './hexShared';

const LEG_NAME: Record<string, string> = { RF: 'right-front', RM: 'right-middle', RR: 'right-rear', LR: 'left-rear', LM: 'left-middle', LF: 'left-front' };
const JOINT_NAME: Record<string, string> = { coxa: 'hip', femur: 'thigh', tibia: 'knee' };
export function hexNameOf(inst: string): string | null {
  const m = inst.match(/^(servo|horn)\.(\w\w)\.(\w+)$/);
  if (m) return `${LEG_NAME[m[2]]} ${JOINT_NAME[m[3]]} ${m[1] === 'servo' ? 'servo' : 'horn'}`;
  const n = inst.match(/^(bracket|femurBar|tibia|foot)\.(\w\w)$/);
  if (n) return `${LEG_NAME[n[2]]} ${({ bracket: 'hip bracket', femurBar: 'thigh bar', tibia: 'lower leg', foot: 'foot' } as Record<string, string>)[n[1]]}`;
  const sc = inst.match(/^(screw|hornScrew)\.(\w\w)\.(\w+)/);
  if (sc) return `${LEG_NAME[sc[2]]} ${JOINT_NAME[sc[3]]} ${sc[1] === 'screw' ? 'servo screw' : 'horn screw'}`;
  if (inst === 'pcaA') return 'Servo board A (right legs)';
  if (inst === 'pcaB') return 'Servo board B (left legs)';
  return null;
}

// which channel each servo plugs into (must match BOARD/CH in the code)
const legRoute = (L: string, leg: number, j: string): string[] => {
  const body = [`plateTop.gap${leg}`, `plateTop.under${leg}`, `plateTop.slot${leg}`];
  const hip = [`bracket.${L}.clipLow`, `bracket.${L}.clipHigh`, ...body];
  return j === 'coxa' ? [] : j === 'femur' ? hip : [`tibia.${L}.clipTail`, `tibia.${L}.clipBack`, `tibia.${L}.clip`, `femurBar.${L}.clip`, ...hip];
};
export const servoWires: WireDef[] = LEGS.flatMap((L, leg) => ['coxa', 'femur', 'tibia'].map((j, k) => ({
  id: `sv-${L}-${j}`, from: `servo.${L}.${j}.plug`, via: legRoute(L, leg, j), to: `${leg < 3 ? 'pcaA' : 'pcaB'}.CH${[0, 4, 8][leg % 3] + k}`, color: 'orange' as const,
  carries: `Signal + 6 V + ground for the ${LEG_NAME[L]} ${JOINT_NAME[j]}`, why: `The code sends this joint's angle on channel ${[0, 4, 8][leg % 3] + k} of board ${leg < 3 ? 'A' : 'B'}.`,
  avoid: 'Brown wire goes to the GND row (the edge). Plugged backwards, the servo just goes limp.', amps: 0.15, volts: 6,
})));

/** The 18 servos, tied to their 3D part, wire, board channel and the firmware's CH / LEG_YAW tables. */
export const HEX_FW_CH = 'const uint8_t CH[6][3] = {{0,1,2},{4,5,6},{8,9,10},{0,1,2},{4,5,6},{8,9,10}};';
export const HEX_FW_YAW = 'const float LEG_YAW[6] = {45, 90, 135, -135, -90, -45};';
export const hexActuators: ActuatorDef[] = LEGS.flatMap((L, leg) => (['coxa', 'femur', 'tibia'] as const).map((j, k) => ({
  id: `${L}.${j}`, label: `${LEG_NAME[L]} ${JOINT_NAME[j]}`, kind: 'servo' as const, part: `servo.${L}.${j}`,
  control: [`${leg < 3 ? 'pcaA' : 'pcaB'}.CH${[0, 4, 8][leg % 3] + k}`], code: [HEX_FW_CH, HEX_FW_YAW, 'constrain(us, 600, 2400)'],
  min: -81, max: 81, rest: 0, unit: '°' as const, limitSource: 'firmware: pulses clamped to 600–2400 µs (±81° on an MG90S)',
})));

export const hexBaseWires: WireDef[] = [
  { id: 'bat-sw', awg: 18, from: 'lipo.+', to: 'rocker.1', color: 'red', carries: 'Battery + (7.4 V)', why: 'The switch sits on the + side so OFF really means everything is off.', avoid: 'Never let + touch −: a LiPo short can melt wires.', amps: 3, volts: 7.4 },
  { id: 'sw-ubec', awg: 18, from: 'rocker.2', to: 'ubec.IN+', color: 'red', carries: '7.4 V into the servo regulator', why: 'The UBEC turns 7.4 V into the 6 V the servos want.', amps: 2.8, volts: 7.4 },
  { id: 'sw-buck', from: 'rocker.2', to: 'buck.IN+', color: 'red', carries: '7.4 V into the logic regulator', why: 'A second, separate regulator just for the brain.', amps: 0.1, volts: 7.4 },
  { id: 'bat-ubec-g', awg: 18, from: 'lipo.-', to: 'ubec.IN-', color: 'black', carries: 'Ground (return path)', why: 'Current flows in a loop. This is the way back to the battery.', volts: 0 },
  { id: 'bat-buck-g', from: 'lipo.-', to: 'buck.IN-', color: 'black', carries: 'Ground', why: 'Same: every regulator needs its way back.', volts: 0 },
  { id: 'ubec-a', awg: 20, from: 'ubec.OUT+', to: 'pcaA.T+', color: 'red', carries: '6 V servo power for the right legs', why: 'The servos\' energy comes straight from the UBEC, never through the ESP32.', avoid: 'Don\'t feed servos from the ESP32 or from 5 V logic: 18 servos can pull several amps.', amps: 1.4, volts: 6 },
  { id: 'ubec-a-g', awg: 20, from: 'ubec.OUT-', to: 'pcaA.T-', color: 'black', carries: 'Ground for board A', why: 'Return path for the servo current.', volts: 0 },
  { id: 'ubec-b', awg: 20, from: 'ubec.OUT+', to: 'pcaB.T+', color: 'red', carries: '6 V servo power for the left legs', why: 'Board B gets its own lead so one board doesn\'t carry all 18 servos\' current.', amps: 1.4, volts: 6 },
  { id: 'ubec-b-g', awg: 20, from: 'ubec.OUT-', to: 'pcaB.T-', color: 'black', carries: 'Ground for board B', why: 'Return path.', volts: 0 },
  { id: 'buck-vin', from: 'buck.OUT+', to: 'esp32.VIN', color: 'red', carries: '5 V for the brain', why: 'VIN feeds the ESP32\'s own 3.3 V regulator.', avoid: 'Set the buck to 5.0 V with a meter BEFORE connecting. They ship at random voltages.', amps: 0.08, volts: 5 },
  { id: 'buck-gnd', from: 'buck.OUT-', to: 'esp32.GND', color: 'black', carries: 'Ground for the brain', why: 'Shared ground: every board must agree on what "0 V" is.', volts: 0 },
  { id: 'esp-vcc-a', from: 'esp32.3V3', to: 'pcaA.VCC', color: 'orange', carries: '3.3 V logic for board A\'s chip', why: 'VCC powers the chip, not the servos. 3.3 V keeps the data lines at a voltage the ESP32 likes.', avoid: 'VCC is not V+! Never put 6 V on VCC.', amps: 0.006, volts: 3.3 },
  { id: 'esp-gnd-a', from: 'esp32.GND2', to: 'pcaA.GND', color: 'black', carries: 'Ground', why: 'Signals only make sense if both boards share ground.', volts: 0 },
  { id: 'sda-a', from: 'esp32.D21', to: 'pcaA.SDA', color: 'blue', carries: 'I²C data (SDA)', why: 'Two wires carry commands to many devices. This one carries the bits.', avoid: 'Swap SDA and SCL and nothing answers.', volts: 3.3 },
  { id: 'scl-a', from: 'esp32.D22', to: 'pcaA.SCL', color: 'yellow', carries: 'I²C clock (SCL)', why: 'The clock ticks; every tick moves one bit on SDA.', volts: 3.3 },
  { id: 'a-b-vcc', from: 'pcaA.VCC_2', to: 'pcaB.VCC', color: 'orange', carries: '3.3 V logic, passed along', why: 'Each board has two identical headers so you can daisy-chain.', volts: 3.3 },
  { id: 'a-b-gnd', from: 'pcaA.GND_2', to: 'pcaB.GND', color: 'black', carries: 'Ground, passed along', why: 'Same ground for every board.', volts: 0 },
  { id: 'a-b-sda', from: 'pcaA.SDA_2', to: 'pcaB.SDA', color: 'blue', carries: 'I²C data, passed along', why: 'Both boards listen on the same two wires. Their address decides who answers.', volts: 3.3 },
  { id: 'a-b-scl', from: 'pcaA.SCL_2', to: 'pcaB.SCL', color: 'yellow', carries: 'I²C clock, passed along', why: 'Shared clock.', volts: 3.3 },
  { id: 'imu-vcc', from: 'pcaB.VCC_2', to: 'mpu.VCC', color: 'orange', carries: '3.3 V for the IMU', why: 'The IMU joins the same bus at its own address (0x68).', volts: 3.3 },
  { id: 'imu-gnd', from: 'pcaB.GND_2', to: 'mpu.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
  { id: 'imu-sda', from: 'pcaB.SDA_2', to: 'mpu.SDA', color: 'blue', carries: 'I²C data', why: 'Third device on the same two wires.', volts: 3.3 },
  { id: 'imu-scl', from: 'pcaB.SCL_2', to: 'mpu.SCL', color: 'yellow', carries: 'I²C clock', why: 'Third device on the same clock.', volts: 3.3 },
  { id: 'so-vcc', from: 'buck.OUT+', to: 'sonar.VCC', color: 'red', carries: '5 V for the sonar', why: 'The HC-SR04 is a 5 V part.', volts: 5, amps: 0.015 },
  { id: 'so-gnd', from: 'buck.OUT-', to: 'sonar.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
  { id: 'so-trig', from: 'esp32.D18', to: 'sonar.TRIG', color: 'green', carries: 'Trigger pulse (ESP32 → sonar)', why: 'A 10 µs pulse says "ping now".', volts: 3.3 },
  { id: 'so-echo', from: 'sonar.ECHO', to: 'esp32.D19', color: 'white', carries: 'Echo pulse (sonar → ESP32), through a 1k/2k divider', divider: true, why: 'The pulse length is the sound\'s round trip time.', avoid: 'ECHO is 5 V; the ESP32 pin is 3.3 V. Without the 1 kΩ + 2 kΩ divider you slowly damage the pin.', volts: 3.3 },
];

const C = (t: string, n?: string): CodeLine => ({ t, n });
export const hexCode: CodeLine[] = [
  C('#include <Wire.h>', 'Wire = the I²C library (the two-wire bus).'),
  C('#include <Adafruit_PWMServoDriver.h>', 'Library that talks to the PCA9685 servo boards.'),
  C(''),
  C('Adafruit_PWMServoDriver pwmR(0x40);', 'Board A answers at address 0x40 → right legs.'),
  C('Adafruit_PWMServoDriver pwmL(0x41);', 'Board B answers at 0x41 (its A0 pad is bridged) → left legs.'),
  C(''),
  C('const float COXA = 30, FEMUR = 50, TIBIA = 75;', 'Leg lengths in mm. Must match the printed parts or the maths is wrong.'),
  C('const float LEG_YAW[6] = {45, 90, 135, -135, -90, -45};', 'The direction each leg points out of the body.'),
  C('const uint8_t CH[6][3] = {{0,1,2},{4,5,6},{8,9,10},{0,1,2},{4,5,6},{8,9,10}};', 'Which channel each joint is plugged into. Same as the orange wires in 3D.'),
  C('int16_t OFFSET[6][3] = {0};', 'Small trims (µs) so every joint is exactly straight. Filled in when calibrating.'),
  C('const int8_t DIR[6][3] = {{1,1,1},{1,1,1},{1,1,1},{1,-1,-1},{1,-1,-1},{1,-1,-1}};', 'Left-side servos are mounted mirrored, so they turn the opposite way.'),
  C('float height = 60, stride = 35, lift = 25;', 'How high the body stands, how long each step is, how high feet lift (mm).'),
  C('bool walking = false; float phase = 0;', 'phase goes 0 → 1 once per step cycle.'),
  C(''),
  C('void writeServo(int leg, int j, float deg) {', 'Turns an angle into a pulse width.'),
  C('  float us = 1500 + OFFSET[leg][j] + DIR[leg][j] * deg * 11.1;', '1500 µs = centre. Each degree ≈ 11.1 µs more or less.'),
  C('  (leg < 3 ? pwmR : pwmL).writeMicroseconds(CH[leg][j], constrain(us, 600, 2400));', 'Right legs → board A, left legs → board B. Never past 600–2400 µs: about ±81° of servo travel.'),
  C('}'),
  C(''),
  C('void legIK(int leg, float x, float y, float z) {', 'Inverse kinematics: "put the foot HERE" → three joint angles.'),
  C('  float hip = atan2(y, x);', 'Hip angle: which way to swing the leg.'),
  C('  float r = sqrt(x*x + y*y) - COXA;', 'How far out the foot is, past the hip bracket.'),
  C('  float c = constrain((r*r + z*z - FEMUR*FEMUR - TIBIA*TIBIA) / (2*FEMUR*TIBIA), -1, 1);', 'Law of cosines: the knee angle that makes the reach. Clamped: out of reach, acos() would return NaN and the servos would get garbage.'),
  C('  float knee = -acos(c);'),
  C('  float thigh = atan2(z, r) - atan2(TIBIA*sin(knee), FEMUR + TIBIA*cos(knee));'),
  C('  writeServo(leg, 0, degrees(hip)); writeServo(leg, 1, degrees(thigh)); writeServo(leg, 2, degrees(knee) + 90);', 'Send all three. The knee\'s centre is at 90°.'),
  C('}'),
  C(''),
  C('void gaitStep() {', 'Tripod gait: legs 1-3-5 and 2-4-6 take turns.'),
  C('  for (int leg = 0; leg < 6; leg++) {'),
  C('    float ph = fmod(phase + (leg % 2) * 0.5, 1);', 'Odd legs are half a cycle behind the even ones.'),
  C('    float push = walking ? (ph < 0.5 ? 0.5 - ph * 2 : ph * 2 - 1.5) : 0;', 'First half: foot on the ground, pushing back. Second half: swinging forward.'),
  C('    float up = (walking && ph >= 0.5) ? sin(PI * (ph - 0.5) * 2) * lift : 0;', 'Lift the foot only while it swings.'),
  C('    float a = radians(LEG_YAW[leg]), s = push * stride;', 'This leg\'s direction, and how far the foot is pushed this instant.'),
  C('    legIK(leg, 80 + s * cos(a), -s * sin(a), -height + up);', 'Turn "move forward by s" into this leg\'s own frame, then ask IK.'),
  C('  }'),
  C('}'),
  C(''),
  C('float readCm() {', 'Ultrasonic distance.'),
  C('  digitalWrite(18, HIGH); delayMicroseconds(10); digitalWrite(18, LOW);', 'TRIG: "ping!"'),
  C('  return pulseIn(19, HIGH, 25000) * 0.0343 / 2;', 'ECHO time × speed of sound ÷ 2 (there and back) = cm.'),
  C('}'),
  C(''),
  C('void setup() {'),
  C('  Serial.begin(115200);', 'USB serial so you can send w / s.'),
  C('  Wire.begin(21, 22);', 'I²C on GPIO21 (SDA) and GPIO22 (SCL): the blue and yellow wires.'),
  C('  pwmR.begin(); pwmR.setPWMFreq(50);', 'Servos expect 50 pulses per second.'),
  C('  pwmL.begin(); pwmL.setPWMFreq(50);'),
  C('  pinMode(18, OUTPUT); pinMode(19, INPUT);', 'TRIG out, ECHO in.'),
  C('}'),
  C(''),
  C('void loop() {'),
  C('  if (Serial.available()) walking = Serial.read() == \'w\';', 'Send w to walk, anything else to stop.'),
  C('  if (walking && readCm() < 15) walking = false;', 'Something closer than 15 cm? Stop.'),
  C('  if (walking) phase = fmod(phase + 0.02 / 1.1, 1);', 'Advance the gait: one full cycle every 1.1 s.'),
  C('  gaitStep();', 'Recompute and send all 18 angles.'),
  C('  delay(20);', '50 times per second, matching the servo pulse rate.'),
  C('}'),
];

const OTHER = ['RM', 'RR', 'LR', 'LM', 'LF'];
const each = (pat: string) => OTHER.map(l => pat.replace('#', l));
export function hexSteps(): ProjectDef['steps'] {
  const leg = 'Leg 1: right front';
  return [
    { chapter: 'Get ready', title: 'The bottom plate', say: 'Start with the printed bottom plate. Everything hangs off it.', why: 'Six cut-outs in a circle, one per hip servo, so the legs are spaced evenly.', add: ['plateBottom'] },
    { chapter: 'Get ready', title: 'Centre every servo first', say: 'Before any horn goes on, plug each servo into a servo tester (or the finished board) and send the centre pulse: 1500 µs.', why: 'A horn only fits in ~18° steps. If the servo isn\'t centred when you fit it, that leg is crooked forever.', careful: 'Do all 18 now and stick a dot of tape on each so you know it\'s done.' },
    { chapter: 'Body', title: 'Drop in the first hip servo', say: 'Right-front servo, shaft pointing DOWN, lowered into its cut-out until the two ears rest on the plate.', why: 'The ears carry the weight, not the screws. The shaft pokes out underneath, where the leg will hang.', careful: 'Cable toward the middle of the body.', add: ['servo.RF.coxa'], from: { 'servo.RF.coxa': [0, 45, 0] } },
    { chapter: 'Body', title: 'Two screws through the ears', say: 'Two M2 × 8 self-tapping screws, one through each ear, into the plate.', why: 'Snug, not tight: plastic threads strip easily.', add: ['screw.RF.coxa.*'], spin: ['screw.RF.coxa.*'], from: { 'screw.RF.coxa.*': [0, -22, 0] } },
    { chapter: 'Body', title: 'The other five hip servos', say: 'Same again for the other five: drop in, shaft down, two screws each.', why: 'All six cables point to the middle, ready for the servo boards.', add: [...each('servo.#.coxa'), ...each('screw.#.coxa.*')], spin: each('screw.#.coxa.*'), from: Object.fromEntries(each('servo.#.coxa').map(r => [r, [0, 45, 0]])) },
    { chapter: 'Body', title: 'Six brass posts', say: 'Six 21 mm posts screw into the bottom plate between the servos.', why: '21 mm = the servo body height, so the top plate will clamp the servos still.', add: ['standoff21', 'plateScrewB.*'] },
    { chapter: 'Body', title: 'Top plate', say: 'The top plate drops over the posts and the tops of the servos.', why: 'Now the servos are held top and bottom: no wobble.', add: ['plateTop'] },
    { chapter: 'Body', title: 'Six top screws', say: 'M3 screws into each post.', why: 'Plates + posts make a stiff box.', add: ['plateScrew.*'], spin: ['plateScrew.*'] },
    { chapter: leg, title: 'Hip horn', say: 'Push a horn onto the right-front hip shaft from below, arm pointing straight out from the body.', why: 'The servo is centred, so "straight out" = 90°.', add: ['horn.RF.coxa'], from: { 'horn.RF.coxa': [0, -25, 0] } },
    { chapter: leg, title: 'Lock the horn', say: 'The tiny horn screw goes into the middle of the shaft.', why: 'Without it the horn slowly works itself off the spline.', add: ['hornScrew.RF.coxa'], spin: ['hornScrew.RF.coxa'] },
    { chapter: leg, title: 'Hip bracket', say: 'The printed hip bracket bolts onto the horn.', why: 'It turns hip rotation into a holder for the thigh servo.', add: ['bracket.RF'], from: { 'bracket.RF': [0, -30, 0] } },
    { chapter: leg, title: 'Thigh servo into the bracket', say: 'Slide the thigh servo sideways into the bracket\'s cradle, shaft pointing along the body.', why: 'Shaft sideways = this joint swings the leg up and down.', add: ['servo.RF.femur'], from: { 'servo.RF.femur': [0, 0, -35] } },
    { chapter: leg, title: 'Screw it in', say: 'Two M2 screws through its ears into the bracket.', why: 'This servo lifts the whole robot. It must not move in its cradle.', add: ['screw.RF.femur.*'], spin: ['screw.RF.femur.*'] },
    { chapter: leg, title: 'Thigh horn and screw', say: 'Horn on the thigh shaft (centred), then its screw.', why: 'The thigh bar will bolt to this.', add: ['horn.RF.femur', 'hornScrew.RF.femur'], spin: ['hornScrew.RF.femur'], from: { 'horn.RF.femur': [0, 0, 20] } },
    { chapter: leg, title: 'Thigh bar', say: 'The 50 mm thigh bar bolts to the horn.', why: '50 mm between joints: the same FEMUR number used in the code.', add: ['femurBar.RF'], from: { 'femurBar.RF': [0, 0, 25] } },
    { chapter: leg, title: 'Knee horn', say: 'A horn bolts to the far end of the thigh bar.', why: 'The knee servo\'s shaft will push into it.', add: ['horn.RF.tibia'], from: { 'horn.RF.tibia': [0, 0, 22] } },
    { chapter: leg, title: 'Knee servo', say: 'The knee servo\'s shaft pushes into the knee horn; two screws hold it in the lower-leg shell.', why: 'The knee reaches the foot in and out.', add: ['servo.RF.tibia', 'screw.RF.tibia.*'], spin: ['screw.RF.tibia.*'], from: { 'servo.RF.tibia': [0, 0, 30] } },
    { chapter: leg, title: 'Lower leg and foot', say: 'The printed lower leg wraps the knee servo; a soft TPU foot clips on the end.', why: '75 mm to the foot: the TIBIA number in the code. Rubbery feet grip smooth floors.', add: ['tibia.RF', 'foot.RF'], from: { 'tibia.RF': [0, 0, 30], 'foot.RF': [25, 0, 0] } },
    { chapter: 'Other legs', title: 'Five more legs, the same way', say: 'Repeat the leg: horn, screw, bracket, thigh servo, horn, bar, knee horn, knee servo, lower leg, foot.', why: 'Left legs are mirror images, so their servos turn the other way (the DIR table in the code handles that).', add: ['horn', 'hornScrew', 'coxa', 'servo.*.femur', 'm2screw', 'femur', 'servo.*.tibia', 'tibia', 'foot'], spin: ['hornScrew', 'm2screw'] },
    { chapter: 'Power', title: 'Battery underneath', say: 'The 2S LiPo straps under the body, as low as possible.', why: 'Low weight = harder to tip over.', add: ['lipo', 'strap'] },
    { chapter: 'Power', title: 'Switch', say: 'Battery + goes to the switch first. Use thick silicone wire (18 AWG).', why: 'Switch on the + side, so OFF really means off. Jumper wires would get hot at 3 A.', careful: 'Never let + touch −: a LiPo short melts wires.', add: ['rocker'], wires: ['bat-sw'] },
    { chapter: 'Power', title: '6 V for the servos', say: 'The UBEC turns 7.4 V into 6 V for the servos.', why: 'MG90S servos are rated up to 6 V; a full battery is 8.4 V.', add: ['ubec'], wires: ['sw-ubec', 'bat-ubec-g'] },
    { chapter: 'Power', title: '5 V for the brain', say: 'A separate little buck converter makes 5 V just for the ESP32 and sonar.', why: 'Servos are noisy. A separate supply stops the brain resetting when a leg pushes hard.', careful: 'Turn its knob to 5.0 V with a meter BEFORE connecting anything.', add: ['buck'], wires: ['sw-buck', 'bat-buck-g'] },
    { chapter: 'Electronics', title: 'Two servo boards', say: 'Board A (right legs) and board B (left legs) on nylon spacers on the top plate.', why: 'Each makes steady pulses for up to 16 servos from just two data wires.', careful: 'Bridge the A0 pad on board B so it answers at 0x41, not 0x40.', add: ['pca9685'] },
    { chapter: 'Electronics', title: 'Servo power to the boards', say: 'UBEC 6 V to each board\'s green terminal, with its own pair of wires.', why: 'Servo current goes straight from the UBEC to the servos, never through the ESP32.', add: [], wires: ['ubec-a', 'ubec-a-g', 'ubec-b', 'ubec-b-g'] },
    { chapter: 'Electronics', title: 'Deck and ESP32', say: 'Four posts, the deck, and the ESP32 on top. 5 V from the buck into VIN.', why: 'Up on the deck it\'s away from the noisy servo power wires.', add: ['standoff20', 'deck', 'esp32'], wires: ['buck-vin', 'buck-gnd'], code: [[44, 45]] },
    { chapter: 'Electronics', title: 'I²C to board A', say: '3.3 V, ground, SDA (GPIO21) and SCL (GPIO22) from the ESP32 to board A.', why: 'Two signal wires carry every servo command. Each board has its own address.', careful: 'VCC is the chip\'s 3.3 V, not servo power.', wires: ['esp-vcc-a', 'esp-gnd-a', 'sda-a', 'scl-a'], code: [[4, 4], [46, 47]] },
    { chapter: 'Electronics', title: 'Pass the bus on to board B', say: 'Board A\'s second header to board B: the same four wires.', why: 'Both boards listen on the same wires; the address decides who answers.', wires: ['a-b-vcc', 'a-b-gnd', 'a-b-sda', 'a-b-scl'], code: [[5, 5], [48, 48]] },
    { chapter: 'Electronics', title: 'Tilt sensor', say: 'The MPU-6050 joins the same bus at address 0x68.', why: 'It feels which way is down, so the robot knows if it tipped over.', add: ['mpu6050'], wires: ['imu-vcc', 'imu-gnd', 'imu-sda', 'imu-scl'] },
    { chapter: 'Electronics', title: 'Ultrasonic eyes', say: 'Head bracket and HC-SR04: 5 V, ground, TRIG to GPIO18, ECHO to GPIO19 through a 1 kΩ + 2 kΩ divider.', why: 'ECHO is a 5 V signal; the divider brings it down to 3.3 V for the ESP32.', careful: '1 kΩ from ECHO to the pin, 2 kΩ from the pin to ground.', add: ['head', 'hcsr04'], wires: ['so-vcc', 'so-gnd', 'so-trig', 'so-echo'], code: [[39, 42], [49, 49]] },
    { chapter: 'Electronics', title: 'Plug in the right legs', say: 'Nine right-leg servos into board A: channels 0–2, 4–6, 8–10.', why: 'Must match the CH table in the code, or the wrong joint moves.', careful: 'Brown wire to the GND row at the board edge.', wires: servoWires.filter(w => w.to.startsWith('pcaA')).map(w => w.id), code: [[9, 9], [15, 18]] },
    { chapter: 'Electronics', title: 'Plug in the left legs', say: 'Nine left-leg servos into board B, same channels.', why: 'Same channel layout on both boards keeps the code simple.', wires: servoWires.filter(w => w.to.startsWith('pcaB')).map(w => w.id), code: [[9, 9], [15, 18]] },
    { chapter: 'Bring it to life', title: 'Power on and stand up', say: 'Switch on and upload. It rises slowly to standing height.', why: 'Rising slowly stops 18 servos starting at once and pulling a huge current spike.', power: true, code: [[20, 27], [52, 59]] },
    { chapter: 'Bring it to life', title: 'Trim each joint', say: 'Put it on a flat table. Nudge OFFSET values until every foot touches and the body is level.', why: 'Horn splines are coarse; trims fix the last few degrees.', power: true, code: [[10, 10]] },
    { chapter: 'Bring it to life', title: 'Walk', say: 'Send "w" over USB. Two triangles of three legs take turns, and the sonar stops it near walls.', why: 'Three feet down always make a stable triangle.', power: true, code: [[29, 37], [54, 58]] },
  ];
}

export const hexapod: ProjectDef = {
  id: 'hexapod', name: '18-servo hexapod', tagline: 'Six legs, 18 servos, and a tripod walk that always keeps three feet on the ground.',
  category: 'Walking robots', level: 'Advanced', time: '2–3 weekends', brain: 'ESP32', sensors: ['Ultrasonic distance', 'IMU (tilt)'],
  howItWorks: [
    'Each leg has three joints (hip, thigh, knee). Each joint is a small servo motor that goes to whatever angle it\'s told.',
    'The ESP32 does the maths: "put this foot here" → three angles (that\'s inverse kinematics).',
    'It sends those angles over two wires (I²C) to two servo boards, which make the pulses for all 18 servos.',
    'Legs move in two groups of three, like a triangle, so the robot never falls over.',
    'The battery feeds two regulators: 6 V for the hungry servos, 5 V for the brain, so motor noise can\'t reset it.',
  ],
  sequence: [['ESP32', 'Sonar', 'TRIG: ping!'], ['Sonar', 'ESP32', 'ECHO pulse: 42 cm'], ['ESP32', 'ESP32', 'phase += 2%  →  18 joint angles (IK)'], ['ESP32', 'Servo board A', 'I²C 0x40: 9 angles'], ['ESP32', 'Servo board B', 'I²C 0x41: 9 angles'], ['Servo board A', 'Servos', '50 Hz pulses, 1–2 ms'], ['Servos', 'Battery', 'pull current via the UBEC'], ['ESP32', 'ESP32', 'wait 20 ms, repeat']],
  build: () => hexBuilt(),
  parts: HEX_PARTS, nameOf: hexNameOf, actuators: hexActuators,
  rails: [
    { id: 'batt', name: 'Battery (2S LiPo)', volts: 7.4, capA: 37, from: '', kind: 'battery', cells: 2, mAh: 1500 },
    { id: 'servo', name: 'Servo power (UBEC)', volts: 6, capA: 5, from: 'batt', kind: 'ubec', peakA: 7.5, vinMax: 25 },
    { id: 'logic', name: 'Logic 5 V (buck)', volts: 5, capA: 2, from: 'batt', kind: 'buck', vinMax: 28 },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'logic', kind: 'linear', dropout: 1.1 },
  ],
  wires: [...hexBaseWires, ...servoWires],
  steps: hexSteps(),
  code: { file: 'hexapod.ino', lines: hexCode },
  breaks: [
    { title: 'A servo plugged in backwards', see: 'That one joint goes limp.', why: 'The signal lands on the ground pin, so the servo never hears a command. Red is in the middle, so nothing burns.', fix: 'Turn the plug around: brown to the GND row.' },
    { title: 'Both boards at 0x40', see: 'The left legs copy the right legs and move the wrong way.', why: 'Both boards obey every message for 0x40.', fix: 'Bridge the A0 pad on board B.' },
    { title: 'Brain on the servo power', see: 'The robot resets when it takes a heavy step.', why: 'Servo current dips the voltage, and the ESP32 browns out.', fix: 'Power the ESP32 from the separate 5 V buck.' },
    { title: 'Weak battery or regulator', see: 'Legs shake and give way when walking.', why: 'Above its limit, the voltage drops. Less voltage means less servo strength.', fix: 'A charged battery and a 5 A+ regulator.' },
    { title: 'Horn fitted off-centre', see: 'One leg sits crooked, so the body leans.', why: 'Spline teeth only allow ~18° steps.', fix: 'Centre the servo, refit the horn, then trim OFFSET in code.' },
  ],
};

/** `extra`: masses added later by a project built on top (read every frame, so it can be filled after this call). */
export function hexBuilt(extra: { kg: number; at: THREE.Object3D }[] = []) {
  const b = hexapodDef.build();
  b.asm.parts.filter(p => p.key === 'wiring').forEach(p => { p.obj.visible = false; p.obj.userData.decor = true; });
  return { asm: b.asm, camera: b.camera, target: b.target, setExplode: b.setExplode, run: hexRun(b, extra) };
}
