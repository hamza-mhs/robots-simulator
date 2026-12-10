import * as THREE from 'three';
import { mergeGeometries } from '../merge';
import { Asm, orient, type Built, type RobotDef } from '../assembly';
import { arduinoUno, batt18650x2, buck, caster, hcsr04, horn, jumper, rocker, screw, servo, standoff, tb6612, ttMotor, wheel, SERVO } from '../components';
import { C, box, cable, group, mat, mesh, pins } from '../kit';
import { capacitor, fasten, screwMesh, servoTabScrews } from '../mount';
import { FILAMENT, PETG, boxG, exXZ, rotRectHole } from '../printed';
import { circleHole } from '../kit';

// Layout (mm): x forward, y up, z right. 65 mm wheels → axle 32.5 mm above the floor.
const AXLE_Y = 32.5, AXLE_X = 38, MOTOR_Z = 31, WHEEL_Z = 57;
const PLATE_Y = AXLE_Y + 11.25; // TT gearbox top face touches the underside of the bottom plate
const DECK_GAP = 30;
const sg = SERVO.SG90;
const PAN_X = 64;

function outline() {
  const s = new THREE.Shape();
  s.moveTo(-72, -44); s.lineTo(58, -44); s.quadraticCurveTo(86, -44, 86, -18); s.lineTo(86, 18); s.quadraticCurveTo(86, 44, 58, 44); s.lineTo(-72, 44); s.quadraticCurveTo(-86, 44, -86, 30); s.lineTo(-86, -30); s.quadraticCurveTo(-86, -44, -72, -44);
  return s;
}
const POSTS: [number, number][] = [[-74, 34], [-74, -34], [62, 34], [62, -34]];
function bottomPlate() {
  const s = outline();
  POSTS.forEach(([x, z]) => s.holes.push(circleHole(x, z, 1.65)));
  for (const z of [-1, 1]) for (const x of [AXLE_X - 25, AXLE_X - 3]) s.holes.push(circleHole(x, z * (MOTOR_Z - 9.4 - 4), 1.65)); // motor mount screws
  for (const [x, z] of [[-66, 7], [-66, -7], [-52, 7], [-52, -7]]) s.holes.push(circleHole(x, z, 1.65)); // caster
  s.holes.push(rotRectHole(-6, 0, 24, 10, 0)); // wire pass-through
  s.holes.push(rotRectHole(-36, 25, 4, 14, 0), rotRectHole(-36, -25, 4, 14, 0)); // battery strap
  s.holes.push(rotRectHole(-52, 32, 13.4, 19.4, 0)); // rocker switch (snaps in from the top)
  return pins(mesh(exXZ(s, 3, 0), PETG(FILAMENT.body)), { passBot: [-6, -4, 0], passTop: [-6, 7, 0] });
}
function deckPlate() {
  const s = outline();
  POSTS.forEach(([x, z]) => s.holes.push(circleHole(x, z, 1.65)));
  s.holes.push(rotRectHole(PAN_X + (sg.L / 2 - sg.off), 0, sg.L + 0.6, sg.W + 0.6, 0)); // SG90 pocket
  for (const [x, z] of [[-41.6, -1.6], [-40.3, 46.6], [11.8, 31.5], [11.8, 3.6]]) s.holes.push(circleHole(x, z - 22, 1.6)); // Uno holes (approx.)
  s.holes.push(rotRectHole(-10, 32, 22, 8, 0), rotRectHole(-10, -32, 22, 8, 0));
  return pins(mesh(exXZ(s, 3, 0), PETG(FILAMENT.deck)), { slotLBot: [-10, -5, -32], slotLTop: [-10, 7, -32], slotRBot: [-10, -5, 32], slotRTop: [-10, 7, 32] });
}
/** L-bracket that hangs a TT motor under the plate (two M3 through the gearbox, two into the plate). */
function motorBracket() {
  // horizontal tab (screwed up into the plate) sits beside the gearbox, not over it; the upright is bolted through the gearbox
  const g = mergeGeometries([boxG(-26, 2, -3, 0, -9, 0), boxG(-26, 2, -22.5, 0, -3, 0)].map(x => x.toNonIndexed()));
  return mesh(g, PETG(FILAMENT.leg));
}
function casterRiser() { return mesh(new THREE.CylinderGeometry(11, 13, 14, 6).translate(0, -7, 0), PETG(FILAMENT.leg)); }
function sonarBracket() {
  // base disc on the horn + upright plate the HC-SR04 screws to
  return mesh(mergeGeometries([new THREE.CylinderGeometry(9, 9, 2.4, 28).translate(0, 1.2, 0).toNonIndexed(), boxG(4, 7, 0, 33, -24, 24).toNonIndexed(), boxG(-2, 7, 0, 6, -7, 7).toNonIndexed()]), PETG(FILAMENT.leg));
}
/** 170-point mini breadboard (47 × 35 × 8.5). Origin = bottom centre. */
function miniBreadboard() {
  const g = group('breadboard', box(47, 8.5, 35, mat(0xf3f3ef, { rough: 0.7 }), [0, 4.25, 0], 1));
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 17; i++) for (let r = 0; r < 10; r++) {
    const z = (r < 5 ? -1 : 1) * (2.6 + (r % 5) * 2.54) - (r < 5 ? 0 : 0);
    geos.push(new THREE.BoxGeometry(1, 0.2, 1).translate((i - 8) * 2.54, 8.55, r < 5 ? -3.5 - (4 - r) * 2.54 : 3.5 + (r - 5) * 2.54 + z * 0));
  }
  g.add(mesh(mergeGeometries(geos), mat(0x333333)), box(47, 0.3, 2.2, mat(0xdedcd6), [0, 8.55, 0]));
  g.userData.fit = true; // module pins push into its contacts
  return g;
}

function build(): Built {
  const A = new Asm();
  const car = new THREE.Group();
  A.root.add(car);

  A.add(car, 'plate', (() => { const m = bottomPlate(); m.position.y = PLATE_Y; return m; })(), 1, [0, 0, 0]);

  // drive: motor + bracket + wheel per side
  const wheels: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const mt = ttMotor(); mt.position.set(AXLE_X, AXLE_Y, side * MOTOR_Z); mt.rotation.y = Math.PI;
    A.add(car, 'ttmotor', mt, 2, [0, -45, side * 40], side < 0 ? 'motorL' : 'motorR');
    const br = motorBracket(); br.position.set(AXLE_X, PLATE_Y, side * (MOTOR_Z - 9.4)); if (side < 0) { br.rotation.y = Math.PI; br.position.x = AXLE_X - 24; }
    A.add(car, 'bracket', br, 2, [0, -25, side * 22], side < 0 ? 'bracketL' : 'bracketR');
    for (const x of [AXLE_X - 25, AXLE_X - 3]) { const s = screw(30); s.rotation.x = side * Math.PI / 2; s.position.set(x, AXLE_Y + 5, side * (MOTOR_Z + 9.4 + 0.5)); A.add(car, 'm3x30', s, 2, [0, -45, side * 70]); }
    const w = wheel(); w.position.set(AXLE_X, AXLE_Y, side * WHEEL_Z); A.add(car, 'wheel', w, 3, [0, 0, side * 80], side < 0 ? 'wheelL' : 'wheelR'); wheels.push(w);
  }
  // caster at the back on a riser
  const cr = casterRiser(); cr.position.set(-59, PLATE_Y, 0); A.add(car, 'riser', cr, 3, [0, -30, 0], 'riser');
  const cs = caster(PLATE_Y - 14); cs.position.set(-59, PLATE_Y - 14, 0); A.add(car, 'caster', cs, 3, [0, -60, 0], 'caster');

  // power on the bottom plate
  const top = PLATE_Y + 3;
  const bt = batt18650x2(); bt.position.set(-36, top, 0); A.add(car, 'batt', bt, 4, [0, 55, 0], 'batt');
  // battery holder: two M3 countersunk screws through its floor into the plate
  for (const x of [-60, -12]) { const s = screwMesh(5, 'M3'); s.position.set(x, top + 3, 0); A.add(car, 'm3screw', s, 4, [0, 70, 0], 'batt.screw' + (x < -30 ? 0 : 1)); }
  const bk = buck(); bk.position.set(22, top + 1, -26); A.add(car, 'buck', bk, 4, [0, 60, -10], 'buck');
  A.add(car, 'foamTape', box(22, 1, 17, mat(0x3a3a3a, { rough: 0.95 }), [22, top + 0.5, -26]), 4, [0, 50, -10], 'buck.tape');
  const sw = rocker(); sw.position.set(-52, top, 32); sw.rotation.y = Math.PI / 2; A.add(car, 'rocker', sw, 4, [0, 60, 10], 'rocker');
  A.add(car, 'wiring', cable([[-74, top + 10, 18], [-82, top + 14, 30], [-66, top + 8, 36], [-56, top + 6, 32]], [C.red, C.black], 0.8), 4, [0, 40, 0]);

  // standoffs + deck
  POSTS.forEach(([x, z], k) => { const s = standoff(DECK_GAP); s.position.set(x, top, z); A.add(car, 'standoff30', s, 5, [0, 30, 0], 'post' + k); });
  POSTS.forEach(([x, z], k) => { const s = screwMesh(6, 'M3'); s.rotation.x = Math.PI; s.position.set(x, PLATE_Y, z); A.add(car, 'm3screw', s, 5, [0, -40, 0], 'post' + k + '.screwB'); });
  const deckY = top + DECK_GAP;
  const dk = deckPlate(); dk.position.y = deckY; A.add(car, 'deck', dk, 5, [0, 80, 0], 'deck');
  POSTS.forEach(([x, z], k) => { const s = screwMesh(6, 'M3'); s.position.set(x, deckY + 3, z); A.add(car, 'm3x6', s, 5, [0, 100, 0], 'deck.screw' + k); });

  // electronics on the deck
  const dTop = deckY + 3;
  const un = arduinoUno(); un.position.set(-24, dTop + 6, 0); un.rotation.y = Math.PI / 2; A.add(car, 'uno', un, 6, [0, 110, 0], 'uno');
  fasten(A, car, un, 6, { h: 6, size: 'M3', nylon: true, under: 3, ex: [0, 110, 0], name: 'uno' });
  const bb = miniBreadboard(); bb.position.set(33, dTop, 0); bb.rotation.y = Math.PI / 2; A.add(car, 'breadboard', bb, 6, [20, 100, 0], 'breadboard');
  const tb = tb6612(); tb.position.set(33, dTop + 8.5 + 8.5 - 1, 0); tb.rotation.y = Math.PI / 2; A.add(car, 'tb6612', tb, 6, [20, 150, 0], 'tb6612');
  // 470 µF across the 5 V rail on the breadboard: the servo's start-up surge would otherwise reset the sonar readings
  const c5 = capacitor(470, 10); c5.position.set(33 + 14, dTop + 8.5, 12.5); A.add(car, 'cap', c5, 6, [20, 130, 0], 'breadboard.cap');

  // pan servo + sonar
  const psY = dTop + sg.tabT / 2 + sg.tabY; // tabs rest on the deck, case down through the pocket
  const ps = servo('SG90'); ps.position.set(PAN_X, psY, 0); ps.rotation.y = 0; A.add(car, 'sg90', ps, 7, [0, 60, 0], 'sg90');
  servoTabScrews(A, ps, 'SG90', 7, 'sg90');
  const panY = psY + 3.5 + sg.spline;
  const pan = new THREE.Group(); pan.position.set(PAN_X, panY, 0); car.add(pan);
  A.add(pan, 'horn', horn(14), 7, [0, 70, 0], 'horn');
  const sb = sonarBracket(); sb.position.y = 1.8; A.add(pan, 'sonarMount', sb, 7, [0, 90, 0], 'sonarMount');
  const so = hcsr04(); orient(so, [0, 0, 1], [1, 0, 0]); so.position.set(9.5, 1.8 + 21, 0); A.add(pan, 'hcsr04', so, 7, [50, 90, 0], 'hcsr04');
  fasten(A, pan, so, 7, { h: 2.5, size: 'M2', nylon: true, under: 3, ex: [50, 90, 0], name: 'hcsr04' });

  // wiring on the deck (Dupont jumpers)
  const wires = new THREE.Group();
  const unoPin = (n: number): [number, number, number] => [-24 + 24.1 - 1, dTop + 5 + 10, (n - 7) * 2.54 + 8];
  [[5, 0xef8a1f], [6, 0xef8a1f], [7, C.yellow], [4, C.yellow], [8, 0x3fa34d], [12, 0x3fa34d], [2, 0x8a4fd0]].forEach(([n, c], k) => wires.add(jumper(unoPin(n), [33 - 12 + k * 2.54, dTop + 9, -6], c, 16)));
  wires.add(jumper([-24 - 18, dTop + 15, -18], [PAN_X + 10, panY + 12, 4], 0x2c6bd1, 26), jumper([-24 - 15, dTop + 15, -18], [PAN_X + 10, panY + 12, 6.5], 0x3fa34d, 28));
  wires.add(cable([[AXLE_X + 20, AXLE_Y + 12, MOTOR_Z], [AXLE_X + 26, PLATE_Y + 8, 20], [40, dTop + 6, 14]], [C.red, C.black], 0.6));
  wires.add(cable([[AXLE_X + 20, AXLE_Y + 12, -MOTOR_Z], [AXLE_X + 26, PLATE_Y + 8, -20], [40, dTop + 6, -14]], [C.red, C.black], 0.6));
  A.add(car, 'jumpers', wires, 8, [0, 60, 0]);

  A.root.userData.pan = pan; A.root.userData.wheels = wheels; A.root.userData.car = car;
  let t = 0;
  return {
    asm: A, camera: [300, 230, 330], target: [0, 45, 0],
    animate: (dt, on) => {
      if (!on) return;
      t += dt;
      pan.rotation.y = Math.sin(t * 1.6) * 0.7;
      wheels.forEach(w => { w.rotation.z -= dt * 42 / 32.5; });
    },
  };
}

const FIRMWARE = `// CircuitLab 2WD obstacle-avoiding rover
// Uno + TB6612FNG + 2× TT motors + HC-SR04 on an SG90 pan servo
#include <Servo.h>

// TB6612FNG (Servo.h uses Timer1, so PWM pins 9/10 are not available for the motors)
const int PWMA = 5, AIN1 = 7, AIN2 = 4;   // left motor
const int PWMB = 6, BIN1 = 8, BIN2 = 12;  // right motor
const int STBY = 2;
const int PAN = 10;                        // SG90 signal
const int TRIG = A0, ECHO = A1;            // HC-SR04 (5 V part, Uno is 5 V: no divider needed)
const int VBAT = A2;                       // battery through a 10k/10k divider

const int CRUISE = 150, TURN = 140;        // PWM 0-255. TT motors are 3-6 V parts on a 7.4 V pack: keep below ~180
const int STOP_CM = 22, CLEAR_CM = 40;
Servo pan;

void motor(int pwm, int in1, int in2, int speed) {           // speed -255..255
  digitalWrite(in1, speed > 0); digitalWrite(in2, speed < 0);
  analogWrite(pwm, constrain(abs(speed), 0, 255));
}
void drive(int left, int right) { motor(PWMA, AIN1, AIN2, left); motor(PWMB, BIN1, BIN2, right); }
void brake() { digitalWrite(AIN1, HIGH); digitalWrite(AIN2, HIGH); digitalWrite(BIN1, HIGH); digitalWrite(BIN2, HIGH); analogWrite(PWMA, 255); analogWrite(PWMB, 255); }

long readCm() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 25000);    // 25 ms timeout ≈ 4 m
  return us == 0 ? 400 : us / 58;
}
long lookAt(int deg) { pan.write(deg); delay(220); readCm(); return readCm(); }  // settle, discard first echo
float batteryV() { return analogRead(VBAT) * (5.0 / 1023.0) * 2.0; }

void setup() {
  Serial.begin(115200);
  int outs[] = {PWMA, AIN1, AIN2, PWMB, BIN1, BIN2, STBY, TRIG};
  for (int p : outs) pinMode(p, OUTPUT);
  pinMode(ECHO, INPUT);
  digitalWrite(STBY, HIGH);
  pan.attach(PAN);
  pan.write(90);
  delay(500);
}

void loop() {
  if (batteryV() < 6.4) { brake(); Serial.println("Battery low"); delay(1000); return; }  // 3.2 V per cell
  long ahead = lookAt(90);
  if (ahead > STOP_CM) {
    // proportional cruise: slow down as obstacles get closer
    int v = map(constrain(ahead, STOP_CM, 100), STOP_CM, 100, 90, CRUISE);
    drive(v, v);
    return;
  }
  brake(); delay(120); drive(0, 0);
  long left = lookAt(160), right = lookAt(20);
  pan.write(90);
  Serial.print("blocked "); Serial.print(ahead); Serial.print(" cm, L "); Serial.print(left); Serial.print(" R "); Serial.println(right);
  if (left < STOP_CM && right < STOP_CM) { drive(-TURN, -TURN); delay(450); drive(TURN, -TURN); delay(600); }  // dead end: back up, spin
  else if (left > right) { drive(-TURN, TURN); delay(320); }   // spin left
  else { drive(TURN, -TURN); delay(320); }                      // spin right
  drive(0, 0);
}
`;

export const roverDef: RobotDef = {
  id: 'rover', name: '2WD obstacle rover', tagline: 'An Arduino rover with a TB6612 motor driver, a scanning ultrasonic "head" on a servo, and battery monitoring.',
  difficulty: 'Intermediate', time: '1 weekend', cost: '≈ Rs 6–8k (rough estimate, not sourced)',
  specs: [['Drive', '2 × TT gear motor (1:48), differential steering'], ['Wheels', '65 mm + rear ball caster'], ['Controller', 'Arduino Uno R3'], ['Motor driver', 'TB6612FNG (1.2 A/ch, MOSFET H-bridges)'], ['Sensor', 'HC-SR04 on SG90 pan servo (±70°)'], ['Power', '2 × 18650 (7.4 V) → motors + Uno VIN, 5 V buck for servo + sonar'], ['Top speed', '≈ 0.3 m/s at PWM 150'], ['Footprint', '≈ 175 × 150 × 110 mm'], ['Mass', '≈ 430 g with cells']],
  overview: [
    'Two plates on 30 mm standoffs. The **bottom plate** carries the drive (two TT motors on printed L-brackets, a ball caster on a riser), the battery and the power switch. The **deck** carries the Uno, a mini breadboard holding the TB6612 driver, and the pan servo with the ultrasonic sensor.',
    'The behaviour is a classic reactive loop: drive while the way ahead is clear (slowing as obstacles approach), and when blocked, look left and right and turn toward the more open side.',
    { why: 'The L298N in most kits is a bipolar H-bridge that drops ~2 V, so a 7.4 V pack gives the motors barely 5 V and the rest becomes heat. The TB6612 uses MOSFETs and drops ~0.5 V at these currents, and it\'s a fraction of the size.', title: 'Why TB6612 and not the L298N' },
    { why: 'An SG90 pulls up to ~650 mA when it starts or stalls. The Uno\'s on-board regulator, fed from 7.4 V, would overheat and brown out the board. A separate 5 V buck feeds the servo and sonar.', title: 'Why the extra 5 V buck' },
  ],
  bom: [
    { key: 'ttmotor', name: 'TT gear motor 1:48 (dual shaft)', qty: 2, spec: '3–6 V · ≈ 200 RPM @ 6 V · stall ≈ 1 A', why: 'Cheap, robust, standard mounting holes.', mass: 29, cat: 'actuator' },
    { key: 'wheel', name: '65 mm TT wheel with rubber tyre', qty: 2, spec: 'D-bore for TT shaft', why: 'Grip + the right gearing for walking pace.', mass: 25, cat: 'mechanical' },
    { key: 'caster', name: 'Ball caster ½"', qty: 1, spec: 'Pololu-style, metal ball', why: 'Third contact point with no steering drag.', mass: 8, cat: 'mechanical' },
    { key: 'sg90', name: 'SG90 micro servo', qty: 1, spec: '4.8–6 V · 1.8 kg·cm', why: 'Pans the sonar: one sensor sees three directions.', mass: 9, cat: 'actuator' },
    { key: 'horn', name: 'Servo horn (in SG90 bag)', qty: 1, spec: '', why: 'Carries the sonar bracket.', mass: 0.5, cat: 'mechanical' },
    { key: 'uno', name: 'Arduino Uno R3', qty: 1, spec: 'ATmega328P, 5 V, 16 MHz', why: '5 V logic matches the HC-SR04 and TB6612 directly.', mass: 25, cat: 'controller' },
    { key: 'tb6612', name: 'TB6612FNG dual motor driver', qty: 1, spec: '2.5–13.5 V motor · 1.2 A cont. / 3.2 A peak per ch.', why: 'Efficient MOSFET H-bridges.', mass: 2, cat: 'controller' },
    { key: 'breadboard', name: 'Mini breadboard 170 points', qty: 1, spec: '47 × 35 mm, self-adhesive', why: 'Holds the driver; easy to rewire.', mass: 10, cat: 'wiring' },
    { key: 'hcsr04', name: 'HC-SR04 ultrasonic sensor', qty: 1, spec: '2–400 cm, 5 V', why: 'Distance to obstacles.', mass: 9, cat: 'sensor' },
    { key: 'batt', name: '2 × 18650 holder + 2 protected 18650 cells', qty: 1, spec: '7.4 V nominal, 2500–3000 mAh', why: 'Enough voltage for Uno VIN and plenty of capacity.', mass: 105, cat: 'power' },
    { key: 'buck', name: 'MP1584 buck set to 5.0 V', qty: 1, spec: '3 A', why: 'Clean 5 V for servo + sonar.', mass: 3, cat: 'power' },
    { key: 'rocker', name: 'Rocker switch', qty: 1, spec: '', why: 'Main power.', mass: 3, cat: 'power' },
    { key: 'plate', name: 'Bottom plate', qty: 1, spec: 'PETG 3 mm', why: 'Drive train + battery.', mass: 38, cat: 'printed', print: { material: 'PETG', infill: '30%', supports: 'none', orient: 'flat', time: '2 h' } },
    { key: 'deck', name: 'Deck plate', qty: 1, spec: 'PETG 3 mm, SG90 pocket', why: 'Electronics + sensor head.', mass: 36, cat: 'printed', print: { material: 'PETG', infill: '30%', supports: 'none', orient: 'flat', time: '1 h 50 m' } },
    { key: 'bracket', name: 'TT motor L-bracket', qty: 2, spec: 'PETG', why: 'Hangs each motor under the plate.', mass: 4, cat: 'printed', print: { material: 'PETG', infill: '50%', supports: 'none', orient: 'on the long face', time: '15 m each' } },
    { key: 'riser', name: 'Caster riser', qty: 1, spec: 'PETG, 14 mm', why: 'Levels the chassis with the 65 mm wheels.', mass: 3, cat: 'printed', print: { material: 'PETG', infill: '40%', supports: 'none', orient: 'flat', time: '15 m' } },
    { key: 'sonarMount', name: 'Sonar bracket', qty: 1, spec: 'PETG', why: 'Holds the HC-SR04 on the servo horn.', mass: 4, cat: 'printed', print: { material: 'PETG', infill: '30%', supports: 'none', orient: 'upright plate on the bed', time: '20 m' } },
    { key: 'standoff30', name: 'M3 × 30 brass standoff', qty: 4, spec: 'F-F', why: 'Deck spacing.', mass: 2, cat: 'hardware' },
    { key: 'm3x30', name: 'M3 × 30 screw + nut', qty: 4, spec: '', why: 'Through the TT gearbox holes.', mass: 1.5, cat: 'hardware' },
    { key: 'm3x6', name: 'M3 × 6 screw', qty: 12, spec: '', why: 'Plates, brackets, caster.', mass: 0.8, cat: 'hardware' },
    { key: 'nylon', name: 'M3 × 5 nylon spacer', qty: 4, spec: '', why: 'Lifts the Uno off the deck.', mass: 0.2, cat: 'hardware' },
    { key: 'wiring', name: 'Power wiring: 22 AWG, battery to switch to driver/Uno', qty: 1, spec: '', why: '', mass: 6, cat: 'wiring' },
    { key: 'jumpers', name: 'Dupont jumpers M-M / M-F, 10 k + 10 k divider', qty: 1, spec: '', why: 'Signals, battery sense.', mass: 8, cat: 'wiring' },
  ],
  steps: [
    { title: 'Print and test-fit', add: [], body: ['Print the plates and brackets. Before assembling, run each TT motor straight from the pack for a second to check that it spins, and mark which wire makes it go forward.'] },
    { title: 'Bottom plate', add: ['plate'], body: ['The chassis. The slots by the battery are for a velcro strap.'] },
    { title: 'Motors on their brackets', add: ['ttmotor', 'bracket', 'm3x30'], tools: ['screwdriver', 'pliers'], fasteners: '4 × M3×30 + nuts, 4 × M3×6', body: ['Each motor hangs from a printed L-bracket with two M3×30 screws through the gearbox. Motor cans point to the back, both sides mirror each other.', { why: 'The gearbox face takes the screws, not the motor can: the can is thin steel and will dent.', title: 'Where the screws go' }] },
    { title: 'Wheels and caster', add: ['wheel', 'riser', 'caster'], body: ['Press the wheels onto the D-shafts. The caster sits on a 14 mm riser so the plate is level. A tilted chassis makes the sonar look at the floor.'] },
    { title: 'Power: battery, buck, switch', add: ['batt', 'buck', 'rocker', 'wiring'], body: ['Battery + → switch → TB6612 VM and Uno VIN, and to the buck. **Set the buck to 5.0 V before connecting anything to it.**', { warn: 'Use protected 18650 cells, or add a BMS. A shorted bare 18650 can deliver 20+ A.' }] },
    { title: 'Standoffs and deck', add: ['standoff30', 'deck', 'm3x6'], body: ['Thread the motor and power leads through the centre slot before you close the deck.'] },
    { title: 'Uno, breadboard and TB6612', add: ['uno', 'nylon', 'breadboard', 'tb6612'], body: ['Uno on nylon spacers (bare solder joints on metal standoffs can short). TB6612 straddles the breadboard centre gap so each pin gets its own column.'] },
    { title: 'Pan servo and sonar', add: ['sg90', 'horn', 'sonarMount', 'hcsr04'], body: ['Centre the SG90 at 90° (write(90)) **before** fitting the horn with the bracket facing straight ahead.'] },
    { title: 'Signal wiring', add: ['jumpers'], body: ['See the Wiring tab. Do the motors first and test them with a 10-line sketch, then add the sensor. Debugging one subsystem at a time is much faster than debugging all of them at once.'] },
    { title: 'Test on blocks, then on the floor', add: [], body: [{ list: ['Wheels off the ground: does drive(150,150) spin both wheels forward? If one runs backward, swap its two motor wires (or its IN pins in code).', 'Serial monitor: wave a hand in front of the sonar and check the readings.', 'Floor: start in an open room with a box as the obstacle.'], ordered: true }] },
  ],
  wiring: [
    { from: '18650 + (7.4 V)', to: 'Switch → TB6612 VM, Uno VIN, buck IN+', signal: 'battery', color: 'red' },
    { from: '18650 −', to: 'All GNDs', signal: 'ground', color: 'black' },
    { from: 'Buck OUT 5 V', to: 'SG90 V+, HC-SR04 VCC', signal: '5 V servo/sensor', color: 'orange' },
    { from: 'Uno 5V', to: 'TB6612 VCC', signal: 'logic', color: 'orange' },
    { from: 'Uno D5 / D7 / D4', to: 'TB6612 PWMA / AIN1 / AIN2', signal: 'left motor', color: 'yellow' },
    { from: 'Uno D6 / D8 / D12', to: 'TB6612 PWMB / BIN1 / BIN2', signal: 'right motor', color: 'green' },
    { from: 'Uno D2', to: 'TB6612 STBY', signal: 'enable', color: 'purple' },
    { from: 'TB6612 AO1 / AO2', to: 'Left TT motor', signal: 'motor A', color: 'red' },
    { from: 'TB6612 BO1 / BO2', to: 'Right TT motor', signal: 'motor B', color: 'red' },
    { from: 'Uno D10', to: 'SG90 signal (orange)', signal: 'servo PWM', color: 'orange' },
    { from: 'Uno A0 / A1', to: 'HC-SR04 TRIG / ECHO', signal: 'sonar', color: 'blue' },
    { from: 'Battery + → 10 k → A2 → 10 k → GND', to: 'Uno A2', signal: 'battery sense (÷2)', color: 'white', note: '8.4 V full → 4.2 V on the pin' },
  ],
  power: [
    { table: [['Load', 'Typical', 'Peak'], ['2 × TT motor', '0.3–0.5 A', '2 A (both stalled)'], ['Uno', '50 mA', '80 mA'], ['SG90 + sonar', '100 mA', '0.7 A'], ['Total', '≈ 0.6 A', '≈ 2.8 A']] },
    'Runtime ≈ 2.5 Ah × 0.8 / 0.6 A ≈ **3 h** of driving. The firmware stops at 6.4 V (3.2 V/cell) to protect the cells.',
  ],
  firmware: {
    file: 'rover.ino', code: FIRMWARE, libs: ['Servo (built into the Arduino IDE)'],
    explain: [
      { list: ['**motor()**: the sign picks the direction (IN1/IN2), the magnitude is the PWM duty.', '**brake()**: both inputs HIGH shorts the motor through the driver, so it stops faster than coasting.', '**lookAt()**: move the servo, wait for it to settle, throw away the first echo (taken mid-move) and read again.', '**loop()**: speed is proportional to clearance; when blocked it compares left and right and turns toward the open side.'] },
      { warn: 'Pins 9 and 10 can\'t do analogWrite while the Servo library is active (both use Timer1). That\'s why the motors use 5 and 6.' },
    ],
  },
  testing: [{ list: ['Rover veers: trim one side\'s PWM by 5–10% in drive(). Cheap TT motors differ.', 'Rover sees phantom obstacles: the sonar is tilted toward the floor, or a cable is in its cone.', 'Uno resets when the motors start: a brownout. Check that the 18650s are charged and the wiring is thick enough, and add 470 µF across VM.'] }],
  subsystems: [{ id: 'p-motor-ctrl', title: 'Motor speed control' }, { id: 'p-parking', title: 'Parking sensor (HC-SR04)' }, { id: 'p-rover', title: 'Rover brain on the bench' }],
  build,
};
