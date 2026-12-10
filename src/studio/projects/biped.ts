import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { hcsr04, horn, servo, SERVO } from '../../models/components';
import { box, circleHole, cyl, group, label, mat, pins } from '../../models/kit';
import { capacitor, carrier, screwMesh, servoTabScrews } from '../../models/mount';
import { mergeGeometries } from '../../models/merge';
import { arduinoNano, buzzer } from '../../models/parts2';
import { FILAMENT, PETG, boxG, exXZ, rotRectHole } from '../../models/printed';
import { actions } from './actions';
import type { ProjectDef, RunHooks } from '../types';
import { L } from './util';

const sg = SERVO.SG90;
const SHELL = PETG(0xf2c94c), LEG = PETG(FILAMENT.leg);
function aaPack() {
  const g = group('aa', box(62, 15, 58, mat(0x161618, { rough: 0.6 }), [0, 7.5, 0], 1.5));
  for (let i = 0; i < 4; i++) { const c = cyl(7, 50, mat(0x2b9348, { rough: 0.4 }), [-21 + i * 14, 9, 0], 20); c.rotation.x = Math.PI / 2; g.add(c); }
  const l = label('4 × AA NiMH 4.8 V', 40, 8, { fg: '#fff', size: 3.5 }); l.position.set(0, 16.1, 0); g.add(l);
  return pins(g, { '+': [-28, 14, -30], '-': [-22, 14, -30] });
}

export const biped: ProjectDef = {
  id: 'biped', name: 'Two-legged walking robot', tagline: 'A small, cheerful biped: four servos make it rock side to side and shuffle forward. Its "eyes" stop it before walls, and it beeps.',
  category: 'Walking robots', level: 'Beginner', time: 'A weekend', brain: 'Arduino Nano', sensors: ['Ultrasonic "eyes"', 'Buzzer'],
  honest: 'Real small bipeds walk by rocking and shuffling (they\'re never really balanced on one foot). It\'s slow, cute and falls over on thick carpet.',
  howItWorks: [
    'Each leg has two servos: a hip that swings the leg forward and back, and an ankle that tilts the foot.',
    'To step: tilt both ankles so the weight rocks onto one foot, swing the other leg forward, then rock the other way.',
    'Each servo follows a smooth sine wave; the ankle wave is a quarter-cycle ahead of the hip wave. That timing is the whole trick.',
    'The ultrasonic "eyes" check for walls; if something is close it stops, beeps and turns.',
  ],
  sequence: [['Nano', 'Eyes', 'ping'], ['Eyes', 'Nano', 'distance'], ['Nano', 'Nano', 't → 4 sine-wave angles'], ['Nano', 'Servos', '4 servo pulses'], ['Nano', 'Buzzer', 'beep if a wall is near']],
  build: () => {
    const A = new Asm();
    const body = new THREE.Group(); A.root.add(body);
    const tg = (geos: THREE.BufferGeometry[], m: THREE.Material) => new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g))), m);
    // heights (mm): ankle shaft 22, leg housing 7–47, hip horn 47–48.8, body floor 55.55–58.55, body walls to 95.55, head 95.55–135.55
    const YA = 22, HT = 48.8, YS = HT + 3.5 + sg.spline, F0 = YS + 0.05, F1 = F0 + 3, BT = F0 + 40, HD = BT + 40, HX = 4;
    // ── body: printed box, open top; the two hip servos hang shaft-down in windows in its floor
    const floorS = new THREE.Shape(); floorS.moveTo(-31, -29); floorS.lineTo(31, -29); floorS.lineTo(31, 29); floorS.lineTo(-31, 29); floorS.closePath();
    for (const sz of [-1, 1]) floorS.holes.push(rotRectHole(HX - (sg.L / 2 - sg.off), sz * 16, sg.L + 1, sg.W + 1, 0));
    A.add(body, 'bodyBox', tg([exXZ(floorS, 3, F0, 0), boxG(-31, 31, F1, BT, -29, -26), boxG(-31, 31, F1, BT, 26, 29), boxG(-31, -28, F1, BT, -26, 26), boxG(28, 31, F1, BT, -26, 26)], SHELL), 1, [0, -30, 0], 'body');
    const hips: THREE.Group[] = [], ankles: THREE.Group[] = [];
    for (const [side, id] of [[-1, 'L'], [1, 'R']] as const) {
      const hs = servo('SG90'); hs.rotation.set(Math.PI, Math.PI, 0, 'YXZ'); hs.position.set(HX, YS, side * 16); A.add(body, 'sg90', hs, 2, [0, 40, side * 20], 'hip' + id);
      servoTabScrews(A, hs, 'SG90', 2, 'hip' + id);
      const hip = new THREE.Group(); hip.position.set(HX, HT, side * 16); body.add(hip); hips.push(hip);
      const hh = horn(14); hh.rotation.x = Math.PI; A.add(hip, 'horn', hh, 3, [0, -20, 0], 'hipHorn' + id);
      // leg: hollow printed housing bolted to the hip horn; the ankle servo hangs in its front wall, shaft forward
      const ly = (wy: number) => wy - HT;
      const fw = new THREE.Shape(); fw.moveTo(-12, ly(7)); fw.lineTo(12, ly(7)); fw.lineTo(12, ly(44)); fw.lineTo(-12, ly(44)); fw.closePath();
      fw.holes.push(rotRectHole(0, ly(YA) + (sg.L / 2 - sg.off), sg.W + 1, sg.L + 1, 0));
      const fwg = new THREE.ExtrudeGeometry(fw, { depth: 3, bevelEnabled: false }); fwg.rotateY(Math.PI / 2); fwg.translate(10, 0, 0);
      A.add(hip, 'leg', tg([boxG(-13, 13, ly(44), ly(47), -12, 12), boxG(-13, 13, ly(7), ly(10), -12, 12), boxG(-13, -10, ly(10), ly(44), -12, 12), boxG(-10, 10, ly(10), ly(44), -12, -9), boxG(-10, 10, ly(10), ly(44), 9, 12), fwg], LEG), 3, [0, -40, side * 10], 'leg' + id);
      [-5, 5].forEach((x, k) => { const s = screwMesh(6, 'M2'); s.rotation.x = Math.PI; s.position.set(x, -1.8, 0); A.add(hip, 'm2screw', s, 3, [0, -30, 0], `leg${id}.screw${k}`); });
      const as = servo('SG90'); orient(as, [0, 1, 0], [1, 0, 0]); as.position.set(13.05, ly(YA), 0); A.add(hip, 'sg90', as, 4, [30, 0, 0], 'ankle' + id);
      servoTabScrews(A, as, 'SG90', 4, 'ankle' + id, true, [18, 0, 0]);
      const ank = new THREE.Group(); ank.position.set(13.05 + 3.5 + sg.spline, ly(YA), 0); hip.add(ank); ankles.push(ank);
      const ah = horn(14); orient(ah, [0, -1, 0], [1, 0, 0]); A.add(ank, 'horn', ah, 5, [20, 0, 0], 'ankleHorn' + id);
      // foot: an L-bracket on the ankle horn standing on the sole plate
      A.add(ank, 'foot', tg([boxG(1.8, 4.8, -YA + 4, 8, -12, 12), boxG(-HX - 13.05 - 6.7 - 35, -HX - 13.05 - 6.7 + 35, -YA, -YA + 4, side * 6 - 17, side * 6 + 17)], LEG), 5, [0, -30, 0], 'foot' + id);
      [-6, 6].forEach((y, k) => { const s = screwMesh(6, 'M2'); s.rotation.z = -Math.PI / 2; s.position.set(4.8, y * 0.5, 0); A.add(ank, 'm2screw', s, 5, [20, 0, 0], `foot${id}.screw${k}`); });
    }
    // ── battery: 4 × AA pack velcroed to the back of the body
    const bat = aaPack(); bat.rotation.set(0, 0, Math.PI / 2); bat.position.set(-31, F0 + 4 + 31, 0); A.add(body, 'aaPack', bat, 6, [-40, 0, 0], 'batt');
    // ── head: closed printed box on the body; Nano on a perfboard inside, sonar "eyes" through the front wall
    const frontS = new THREE.Shape(); frontS.moveTo(-26, BT + 3); frontS.lineTo(26, BT + 3); frontS.lineTo(26, HD - 3); frontS.lineTo(-26, HD - 3); frontS.closePath();
    const EYEY = BT + 21.5;
    for (const z of [-13, 13]) frontS.holes.push(circleHole(-z, EYEY, 8.4));
    const frg = new THREE.ExtrudeGeometry(frontS, { depth: 3, bevelEnabled: false }); frg.rotateY(Math.PI / 2); frg.translate(28, 0, 0);
    A.add(body, 'head', tg([boxG(-31, 31, BT, BT + 3, -29, 29), boxG(-31, 31, HD - 3, HD, -29, 29), boxG(-31, 31, BT + 3, HD - 3, -29, -26), boxG(-31, 31, BT + 3, HD - 3, 26, 29), boxG(-31, -28, BT + 3, HD - 3, -26, 26), frg], SHELL), 8, [0, 40, 0], 'headShell');
    const eyes = hcsr04(); orient(eyes, [0, 0, 1], [1, 0, 0]); eyes.position.set(26.4, EYEY, 0); A.add(body, 'hcsr04', eyes, 8, [40, 0, 0], 'eyes');
    [[-20.5, -8], [20.5, -8], [-20.5, 8], [20.5, 8]].forEach(([dz, dy], k) => { const s = screwMesh(6, 'M2'); s.rotation.z = -Math.PI / 2; s.position.set(31, EYEY + dy, dz); A.add(body, 'm2screw', s, 8, [50, 0, 0], 'eyes.screw' + k); });
    const nano = arduinoNano(); nano.position.set(-4, 0, 0); A.add(body, 'arduinoNano', nano, 7, [0, 60, 0], 'nano');
    const cr = carrier(A, body, nano, BT + 3, 7, { size: [50.8, 40.64], offset: [0, -6], stand: 3, under: 3, ex: [0, 40, 0], name: 'nano' });
    const bz = buzzer(); A.add(cr.group, 'buzzer', cr.place(bz, 12, 13), 9, [0, 30, 0], 'bz');
    A.add(cr.group, 'cap', cr.place(capacitor(470, 10), -14, 13), 7, [0, 25, 0], 'nano.cap');
    let x = 0, ph = 0, turn = 0, h = 0;
    const acts = actions([{ id: 'turnL', label: 'Turn left', dur: 3 }, { id: 'kick', label: 'Kick', dur: 2.2 }, { id: 'dance', label: 'Wiggle dance', dur: 4 }, { id: 'tiptoe', label: 'Tiptoe', dur: 2.5 }]);
    const run: RunHooks = {
      controls: [{ id: 'walk', label: 'Walk', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Speed', kind: 'slider', min: 0.4, max: 1.6, step: 0.1, value: 1 }, ...acts.controls],
      rest: () => { acts.reset(); hips.forEach(g => (g.rotation.y = 0)); ankles.forEach(g => (g.rotation.x = 0)); body.rotation.set(0, 0, 0); A.root.position.set(0, 0, 0); A.root.rotation.y = 0; x = h = 0; },
      frame: ({ dt, params }) => {
        const a = acts.tick(dt, params);
        if (a && a.id !== 'turnL') {
          hips.forEach(g => (g.rotation.y = 0)); ankles.forEach(g => (g.rotation.x = 0)); body.rotation.set(0, 0, 0);
          if (a.id === 'kick') { ankles.forEach(g => (g.rotation.x = -0.3 * a.env)); body.rotation.x = 0.15 * a.env; hips[1].rotation.y = (a.k > 0.45 && a.k < 0.7 ? -0.8 : 0.35) * a.env; }
          if (a.id === 'dance') { const w = Math.sin(a.t * 9); ankles.forEach(g => (g.rotation.x = 0.25 * w * a.env)); hips[0].rotation.y = 0.3 * Math.sin(a.t * 4.5) * a.env; hips[1].rotation.y = -0.3 * Math.sin(a.t * 4.5) * a.env; body.rotation.x = -0.1 * w * a.env; }
          if (a.id === 'tiptoe') { ankles[0].rotation.x = 0.3 * a.env; ankles[1].rotation.x = -0.3 * a.env; }
          A.root.position.set(Math.cos(h) * x, 0, -Math.sin(h) * x); A.root.rotation.y = h;
          return { status: ({ kick: 'Kick! Rock onto the left foot, swing the right leg', dance: 'Wiggle dance: ankles rock, hips twist in opposite directions', tiptoe: 'Tiptoe: both ankles tilt the feet onto their edges' } as Record<string, string>)[a.id], load: 0.9 };
        }
        if (a?.id === 'turnL' && turn <= 0) turn = 2.8;
        const on = params.walk > 0 || turn > 0;
        if (on) ph += dt * 2.6 * params.speed;
        const amp = on ? 1 : 0, s = Math.sin(ph), c = Math.cos(ph);
        const wall = Math.abs(Math.cos(h)) * x > 650;
        if (wall && turn <= 0) turn = 2.2;
        if (turn > 0) { turn -= dt; h += dt * 1.4; }
        hips[0].rotation.y = 0.35 * s * amp * (turn > 0 ? 0.3 : 1); hips[1].rotation.y = 0.35 * s * amp * (turn > 0 ? -0.3 : 1);
        ankles[0].rotation.x = 0.28 * c * amp; ankles[1].rotation.x = 0.28 * c * amp;
        body.rotation.x = -0.12 * c * amp;
        if (on && turn <= 0) x += dt * 32 * params.speed;
        A.root.position.set(Math.cos(h) * x, 0, -Math.sin(h) * x); A.root.rotation.y = h;
        if (x > 800) x = 0;
        return { status: !on ? 'Standing' : turn > 0 ? 'Wall ahead! Beep, turning…' : `Walking · rock ${Math.round(16 * c)}°, swing ${Math.round(20 * s)}°`, load: on ? 1 : 0.3 };
      },
    };
    return { asm: A, camera: [260, 220, 300], target: [0, 90, 0], run };
  },
  parts: {
    arduinoNano: { name: 'Arduino Nano', cat: 'brain', what: 'A small Arduino.', why: 'Plenty for 4 servos and a sensor.', without: 'No walking.', amps: 0.025, rail: 'batt', logic: 5, pinMaxmA: 20, vin: [4.5, 5.5] },
    sg90: { name: 'SG90 servo', cat: 'motor', qty: 4, what: 'Tiny motor that goes to an angle.', why: 'Two hips and two ankles.', without: 'That leg won\'t move.', amps: 0.01, runAmps: 0.15, peakAmps: 0.6, rail: 'batt', vin: [4.8, 6] },
    hcsr04: { name: 'HC-SR04 "eyes"', cat: 'sensor', what: 'Ultrasonic distance sensor.', why: 'Looks like eyes, and stops it walking into walls.', without: 'Bonk.', amps: 0.015, rail: 'batt', logic: 5, outs: ['ECHO'] },
    buzzer: { name: 'Passive buzzer', cat: 'screen', what: 'A little speaker for beeps and tunes.', why: 'Robots should make robot noises.', without: 'Silent.', amps: 0.02, rail: 'batt' },
    aaPack: { name: '4 × AA NiMH pack (4.8 V)', cat: 'power', what: 'Four rechargeable AA cells.', why: '4.8 V suits the servos and the Nano\'s 5 V pin directly: no regulator needed.', without: 'No power.', spot: 'Low in the body: low weight = steadier walking.', specs: [['Voltage', '4.8 V (5.6 full)'], ['Capacity', '2000 mAh']] },
    bodyBox: { name: 'Body', cat: 'printed', shell: true, what: 'Printed box; both hip servos hang shaft-down in windows in its floor.', why: 'Holds the hips; the battery is velcroed to its back.', without: 'No body.', printed: { material: 'PLA', infill: '15%', time: '2 h' } },
    head: { name: 'Head', cat: 'printed', shell: true, what: 'Closed printed box with two eye holes; the Nano sits inside on a perfboard.', why: 'Holds the sensor eyes and the brain.', without: 'Headless.', printed: { material: 'PLA', infill: '15%', time: '1 h 40 m' } },
    leg: { name: 'Leg', cat: 'printed', qty: 2, what: 'Hollow printed leg bolted to the hip horn; the ankle servo hangs in its front wall.', why: 'Links hip to ankle.', without: 'No leg.', printed: { material: 'PLA', infill: '30%', time: '40 m each' } },
    foot: { name: 'Foot', cat: 'printed', qty: 2, what: 'Sole plate with an upright that bolts to the ankle horn.', why: 'Wide feet = stable rocking.', without: 'Falls over.', printed: { material: 'PLA', infill: '30%', time: '30 m each' } },
    horn: { name: 'Servo horn', cat: 'hardware', qty: 4, what: 'Arm on the shaft.', why: 'Leg and foot bolt to them.', without: 'Nothing turns.' },
  },
  nameOf: inst => ({ hipL: 'Left hip servo', hipR: 'Right hip servo', ankleL: 'Left ankle servo', ankleR: 'Right ankle servo', legL: 'Left leg', legR: 'Right leg', footL: 'Left foot', footR: 'Right foot' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'batt', name: '4 × AA NiMH', volts: 4.8, capA: 3, from: '', kind: 'battery', mAh: 2000 }],
  wires: [
    { id: 'b+', from: 'batt.+', to: 'nano.5V', color: 'red', carries: '4.8 V straight to the 5 V pin', why: 'NiMH 4.8 V is close enough to 5 V for the Nano; VIN would need 7 V+.', avoid: 'Never use 4 alkaline AAs here: 6.4 V fresh is too much for the 5 V pin.', volts: 4.8, amps: 0.3 },
    { id: 'b-', from: 'batt.-', to: 'nano.GND', color: 'black', carries: 'Ground', why: 'Return.', volts: 0 },
    ...(['hipL', 'hipR', 'ankleL', 'ankleR'] as const).map((s, i) => ({ id: 's' + i, from: `${s}.plug`, to: `nano.D${i + 2}`, color: 'orange' as const, carries: `${s.replace('L', ' left').replace('R', ' right')} servo (power from the battery rail)`, why: `Pin ${i + 2} makes its pulses.`, volts: 5 })),
    { id: 'ev', from: 'eyes.VCC', to: 'nano.5V', color: 'red', carries: '5 V for the eyes', why: 'Same rail.', volts: 4.8 },
    { id: 'eg', from: 'eyes.GND', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'et', from: 'eyes.TRIG', to: 'nano.D8', color: 'green', carries: 'Trigger', why: 'Ping.', volts: 5 },
    { id: 'ee', from: 'eyes.ECHO', to: 'nano.D9', color: 'white', carries: 'Echo', why: '5 V into a 5 V Nano: no divider needed.', volts: 5 },
    { id: 'bz', from: 'bz.+', to: 'nano.D13', color: 'yellow', carries: 'Buzzer tone', why: 'tone() makes the beeps.', volts: 5, amps: 0.015 },
    { id: 'bzg', from: 'bz.-', to: 'nano.GND2', color: 'black', carries: 'Ground', why: 'Return.', volts: 0 },
  ],
  steps: [
    { chapter: 'Hips', title: 'Body and hip servos', say: 'Two SG90s drop into the bottom of the body, shafts pointing down.', why: 'Hips turn the legs forward and back.', careful: 'Centre the servos before fitting anything to them.', add: ['body', 'hipL', 'hipR'] },
    { chapter: 'Legs', title: 'Horns and legs', say: 'A horn on each hip, a leg on each horn.', why: 'Legs hang straight down at 90°.', add: ['hipHornL', 'hipHornR', 'legL', 'legR'] },
    { chapter: 'Legs', title: 'Ankle servos', say: 'An ankle servo slides into the bottom of each leg, shaft pointing forward.', why: 'Forward-pointing shaft = tilting the foot left and right.', add: ['ankleL', 'ankleR'] },
    { chapter: 'Legs', title: 'Feet', say: 'Horns on the ankles, then the feet.', why: 'Wide feet make the rocking stable.', add: ['ankleHornL', 'ankleHornR', 'footL', 'footR'] },
    { chapter: 'Brain', title: 'Battery and Nano', say: 'The AA pack velcroes to the back; the head box sits on the body and the Nano plugs into a perfboard inside it (470 µF across the supply). 4.8 V into the 5 V pin.', why: 'No regulator needed with NiMH cells; the cap rides out servo current spikes.', careful: 'NiMH only, not alkaline.', add: ['batt', 'headShell', 'nano'], wires: ['b+', 'b-'] },
    { chapter: 'Brain', title: 'Plug in the servos', say: 'Hips on pins 2 and 3, ankles on 4 and 5.', why: 'Must match the code.', wires: ['s0', 's1', 's2', 's3'], code: [[3, 3], [11, 11]] },
    { chapter: 'Head', title: 'Eyes', say: 'The HC-SR04 screws behind the eye holes: TRIG pin 8, ECHO pin 9.', why: 'Stops it before walls.', add: ['eyes'], wires: ['ev', 'eg', 'et', 'ee'], code: [[13, 16]] },
    { chapter: 'Head', title: 'Buzzer', say: 'A tiny buzzer on pin 13.', why: 'Happy beeps and "whoa" beeps.', add: ['bz'], wires: ['bz', 'bzg'] },
    { chapter: 'Walk', title: 'Trim and walk', say: 'Upload, set TRIM so it stands straight, then let it walk.', why: 'Each servo is a few degrees off: trims fix it.', power: true, code: [[4, 7], [22, 29]] },
  ],
  code: {
    file: 'biped.ino', lines: [
      L('#include <Servo.h>'),
      L('Servo s[4];', 'Hip L, hip R, ankle L, ankle R.'),
      L('const int PIN[4] = {2, 3, 4, 5};'),
      L('int TRIM[4] = {0, 0, 0, 0};', 'Small corrections so it stands straight.'),
      L('float AMP[4] = {20, 20, 16, 16};', 'How far each joint swings (degrees).'),
      L('float PHASE[4] = {0, 0, 90, 90};', 'Ankles a quarter-cycle ahead of hips: rock first, then step.'),
      L('const float T = 1.2;', 'Seconds per step cycle.'),
      L(''),
      L('void pose(float t) {', 'Every joint follows a sine wave.'),
      L('  for (int i = 0; i < 4; i++)'),
      L('    s[i].write(90 + TRIM[i] + AMP[i] * sin(2 * PI * t / T + radians(PHASE[i])));'),
      L('}'),
      L('long cm() {'),
      L('  digitalWrite(8, HIGH); delayMicroseconds(10); digitalWrite(8, LOW);'),
      L('  return pulseIn(9, HIGH, 25000) / 58;'),
      L('}'),
      L('void setup() {'),
      L('  for (int i = 0; i < 4; i++) { s[i].attach(PIN[i]); s[i].write(90 + TRIM[i]); }', 'Stand up straight.'),
      L('  pinMode(8, OUTPUT); pinMode(9, INPUT);'),
      L('  tone(13, 880, 120); delay(150); tone(13, 1320, 120);', 'Hello beep.'),
      L('}'),
      L('void loop() {'),
      L('  long d = cm();'),
      L('  if (d > 0 && d < 15) {', 'Wall closer than 15 cm?'),
      L('    tone(13, 300, 200);', 'Whoa beep.'),
      L('    AMP[1] = -20; for (long t0 = millis(); millis() - t0 < 2400;) pose((millis() - t0) / 1000.0); AMP[1] = 20;', 'Right hip swings the other way = turn on the spot.'),
      L('  }'),
      L('  pose(millis() / 1000.0);', 'Walk.'),
      L('}'),
    ],
  },
  breaks: [
    { title: 'Falls sideways', see: 'Tips over on the rock.', why: 'Ankle amplitude too big, or feet too narrow.', fix: 'Lower AMP for the ankles (12–14°).' },
    { title: 'Walks in a circle', see: 'Curves to one side.', why: 'Hips not trimmed equally.', fix: 'Adjust TRIM[0] and TRIM[1].' },
    { title: 'Nano resets', see: 'Twitches and restarts.', why: 'Tired batteries sag when all four servos move.', fix: 'Charge the NiMH cells; add a 470 µF capacitor on the 5 V rail.' },
  ],
};
