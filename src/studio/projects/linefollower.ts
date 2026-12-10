import { screwMesh } from '../../models/mount';
import * as THREE from 'three';
import { irArray } from '../../models/components';
import { roverDef } from '../../models/robots/rover';
import { FILAMENT, PETG } from '../../models/printed';
import { box } from '../../models/kit';
import type { ProjectDef } from '../types';
import { CAR_DRIVE_WIRES, CAR_PARTS, CAR_POWER_WIRES, carRun } from './car';
import { L, hideDecor } from './util';

const A = 600, B = 360; // track ellipse radii (mm)

export const lineFollower: ProjectDef = {
  id: 'line-follower', name: 'Line-following racer', tagline: 'Five light sensors look down at the floor and keep the car on a black line, steering smoothly with a PD controller.',
  category: 'Wheeled robots', level: 'Beginner', time: '1 weekend', brain: 'Arduino Uno', sensors: ['5 × infrared line sensors'],
  howItWorks: [
    'Under the front, five little infrared sensors shine light at the floor. White floor reflects it, black tape swallows it.',
    'The Arduino works out where the line is: left of centre, right of centre, or right under the middle.',
    'That "error" sets the steering: line to the left → slow the left wheel so the car turns left.',
    'Steering in proportion to the error (and how fast it changes) gives a smooth ride instead of zig-zags.',
  ],
  sequence: [['Uno', 'IR sensors', 'read 5 analog values'], ['Uno', 'Uno', 'error = where the line is'], ['Uno', 'Uno', 'turn = KP·error + KD·change'], ['Uno', 'Motor driver', 'left = base + turn, right = base − turn'], ['Motor driver', 'Motors', 'battery power'], ['Uno', 'Uno', '5 ms later, again']],
  build: () => {
    const b = roverDef.build();
    hideDecor(b.asm, ['jumpers', 'wiring', 'sg90', 'horn', 'sonarMount', 'hcsr04']);
    const car = b.asm.root.userData.car as THREE.Group;
    delete b.asm.root.userData.pan;
    // printed bracket: a riser screwed up into the plate's nose, and a foot the sensor bar screws under (sensors 9 mm above the floor)
    const PY = 43.75, irY = 12.6;
    const mount = new THREE.Group(); mount.add(box(8, PY - irY - 1.6, 24, PETG(FILAMENT.leg), [83, (PY + irY + 1.6) / 2, 0], 0.8), box(15, 3, 84, PETG(FILAMENT.leg), [87.5, irY + 1.6 + 1.5, 0], 0.8));
    b.asm.add(car, 'irMount', mount, 9, [40, -20, 0], 'irMount');
    for (const z of [-7, 7]) { const s = screwMesh(8, 'M3'); s.position.set(83, PY + 3, z); b.asm.add(car, 'm3screw', s, 9, [40, 10, 0], 'irMount.screw' + (z < 0 ? 0 : 1)); }
    const ir = irArray(); ir.rotation.y = Math.PI / 2; ir.position.set(92, irY, 0);
    b.asm.add(car, 'irarray', ir, 9, [80, -30, 0], 'irarray');
    for (const z of [-34, 34]) { const s = screwMesh(6, 'M3'); s.rotation.x = Math.PI; s.position.set(92, irY, z); b.asm.add(car, 'm3screw', s, 9, [80, -45, 0], 'irarray.screw' + (z < 0 ? 0 : 1)); }
    const props = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1200), new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.3; floor.receiveShadow = true; props.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.97, 1.03, 128), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    ring.rotation.x = -Math.PI / 2; ring.scale.set(A, B, 1); ring.position.y = 0.6; props.add(ring);
    const run = carRun(b.asm.root, [], (x, z) => (1 - Math.hypot(x / A, z / B)) * 140, [0, -B, 0]);
    return { asm: b.asm, camera: [500, 520, 700], target: [0, 40, 0], props, run };
  },
  parts: {
    ...Object.fromEntries(Object.entries(CAR_PARTS).filter(([k]) => !['sg90', 'hcsr04', 'sonarMount', 'horn'].includes(k))),
    irarray: { logic: 5, name: '5-channel IR line sensor', cat: 'sensor', what: 'Five pairs of tiny infrared lights and light sensors pointing at the floor.', why: 'Black tape reflects less light than white floor, so each sensor can tell if it\'s over the line.', without: 'The car is blind to the track.', spot: 'At the very front, 8–10 mm above the floor: too high and the readings blur together.', specs: [['Output', '5 analog/digital signals'], ['Height', '8–10 mm above the floor']], amps: 0.06, rail: 'logic' },
    irMount: { name: 'Sensor mount', cat: 'printed', what: 'Printed bracket.', why: 'Holds the sensor bar at the right height in front of the wheels.', without: 'The sensor can\'t see the line soon enough.', printed: { material: 'PETG', infill: '40%', time: '25 m' } },
  },
  nameOf: inst => ({ motorL: 'Left motor', motorR: 'Right motor', wheelL: 'Left wheel', wheelR: 'Right wheel' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'batt', name: 'Battery (2 × 18650)', volts: 7.4, capA: 5, from: '', kind: 'battery', cells: 2, mAh: 2500 }, { id: 'logic', name: 'Uno 5 V (on-board regulator)', volts: 5, capA: 0.5, from: 'batt', kind: 'linear', dropout: 1.1, vinMax: 20 }],
  wires: [...CAR_POWER_WIRES.filter(w => !['sw-buck', 'g-buck'].includes(w.id)), ...CAR_DRIVE_WIRES,
    { id: 'ir-v', from: 'uno.5V', to: 'irarray.VCC', color: 'red', carries: '5 V for the sensors', why: 'The IR lights need power to shine.', volts: 5, amps: 0.06 },
    { id: 'ir-g', from: 'uno.GND2', to: 'irarray.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    ...[1, 2, 3, 4, 5].map(k => ({ id: 'ir' + k, from: `irarray.S${k}`, to: `uno.A${k - 1}`, color: (['white', 'green', 'yellow', 'blue', 'purple'] as const)[k - 1], carries: `Sensor ${k} reading (${['far left', 'left', 'middle', 'right', 'far right'][k - 1]})`, why: 'Analog pins read how much light came back: 0 (dark) to 1023 (bright).', volts: 5 })),
  ],
  steps: [
    { title: 'Chassis, motors, wheels', say: 'Same base as the robot car: a plate, two geared motors, two wheels and a caster.', why: 'A light, two-wheel base turns quickly, which is what you want for following a line.', add: ['plate', 'ttmotor', 'bracket', 'm3x30', 'wheel', 'riser', 'caster'] },
    { title: 'Battery and switch', say: 'Battery + through the switch.', why: 'One switch cuts everything.', add: ['batt', 'rocker'], wires: ['b-sw'] },
    { title: 'Deck and Arduino', say: 'The Arduino sits on the deck and takes battery power into VIN.', why: 'It makes its own 5 V for the sensors.', add: ['standoff30', 'deck', 'm3x6', 'nylonSpacer', 'uno'], wires: ['sw-vin', 'g-uno'] },
    { title: 'Motor driver', say: 'The TB6612 on the breadboard: motor power, logic power, ground, wake-up pin.', why: 'The Arduino gives orders; the driver delivers the current.', add: ['breadboard', 'tb6612'], wires: ['sw-vm', 'g-tb', 'vcc-tb', 'stby'] },
    { title: 'Speed, direction and motor wires', say: 'Speed + two direction wires per motor, then the motor leads.', why: 'Steering = giving the two wheels different speeds.', wires: ['pwma', 'ain1', 'ain2', 'pwmb', 'bin1', 'bin2', 'mla', 'mlb', 'mra', 'mrb'], code: [[7, 10]] },
    { title: 'The sensor bar', say: 'The 5-sensor bar goes on a printed mount at the front, just above the floor.', why: 'In front of the wheels, it sees a curve coming before the wheels get there.', careful: '8–10 mm above the floor. Higher and the sensors blur together.', add: ['irMount', 'irarray'], wires: ['ir-v', 'ir-g', 'ir1', 'ir2', 'ir3', 'ir4', 'ir5'], code: [[12, 19]] },
    { title: 'Upload and race', say: 'Put it on the line and switch on. It reads the sensors 200 times a second and steers.', why: 'Small, frequent corrections make a smooth ride.', power: true, code: [[26, 33]] },
  ],
  code: {
    file: 'line_follower.ino', lines: [
      L('const int STBY = 2, PWMA = 5, AIN1 = 7, AIN2 = 4, PWMB = 6, BIN1 = 8, BIN2 = 12;', 'Same motor pins as the robot car.'),
      L('const int SENSOR[5] = {A0, A1, A2, A3, A4};', 'Five sensors, left to right.'),
      L('const int BASE = 140;', 'Cruising speed (0–255).'),
      L('const float KP = 40, KD = 120;', 'Steering strength (P) and damping (D). Tune these!'),
      L('float lastError = 0;'),
      L(''),
      L('void motor(int pwm, int a, int b, int s) {', 'Same helper as the car: sign = direction, size = speed.'),
      L('  s = constrain(s, -180, 180);', 'Max 70% duty: 8.4 V × 0.7 ≈ 5.9 V, inside the motors\' 6 V rating.'),
      L('  digitalWrite(a, s > 0); digitalWrite(b, s < 0); analogWrite(pwm, abs(s));'),
      L('}'),
      L(''),
      L('float lineError() {', 'Where is the line? −2 (far left) … 0 (centre) … +2 (far right).'),
      L('  float sum = 0, weight = 0;'),
      L('  for (int i = 0; i < 5; i++) {'),
      L('    int dark = 1023 - analogRead(SENSOR[i]);', 'Black = little light back = big "dark" number.'),
      L('    sum += dark * (i - 2); weight += dark;', 'Weighted average of sensor positions.'),
      L('  }'),
      L('  return weight > 200 ? sum / weight : lastError;', 'Lost the line? Keep turning the way we were.'),
      L('}'),
      L(''),
      L('void setup() {'),
      L('  for (int p : {STBY, PWMA, AIN1, AIN2, PWMB, BIN1, BIN2}) pinMode(p, OUTPUT);'),
      L('  digitalWrite(STBY, HIGH);', 'Wake the motor driver.'),
      L('}'),
      L(''),
      L('void loop() {'),
      L('  float e = lineError();'),
      L('  float turn = KP * e + KD * (e - lastError);', 'P: steer by how far off we are. D: calm down if we\'re already correcting fast.'),
      L('  lastError = e;'),
      L('  motor(PWMA, AIN1, AIN2, BASE + turn);', 'Line on the right (e > 0) → left wheel faster → turn right.'),
      L('  motor(PWMB, BIN1, BIN2, BASE - turn);'),
      L('  delay(5);', '200 corrections per second.'),
      L('}'),
    ],
  },
  breaks: [
    { title: 'Sensor too high', see: 'Wobbles and loses the line on curves.', why: 'Each sensor sees a big blurry patch, so they all read about the same.', fix: 'Lower the bar to 8–10 mm.' },
    { title: 'KP too big', see: 'Fast zig-zag even on straights.', why: 'It over-steers on every tiny error.', fix: 'Lower KP or raise KD.' },
    { title: 'Bright sunlight', see: 'Random swerves.', why: 'Sunlight contains infrared too, which swamps the sensors.', fix: 'Shield the sensors, or run indoors.' },
    { title: 'Too fast for the curve', see: 'It flies off on tight bends.', why: 'The line leaves the sensor bar before it can turn.', fix: 'Lower BASE, or put the sensor bar further forward.' },
  ],
};
