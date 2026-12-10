import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { arduinoUno, hcsr04, horn, oled, SERVO } from '../../models/components';
import { fasten, screwMesh, servoTower, sonarUpright } from '../../models/mount';
import { C, box, mat, pins } from '../../models/kit';
import { FILAMENT, PETG } from '../../models/printed';
import type { ProjectDef, RunHooks } from '../types';
import { L, block, rayDist, rectOf, screenTexture } from './util';

const sg = SERVO.SG90;

/** Mini breadboard used here only as a power strip: + and − rails. */
function railBoard() {
  const g = new THREE.Group();
  g.add(box(47, 8.5, 35, mat(0xf3f3ef, { rough: 0.7 }), [0, 4.25, 0], 1));
  g.add(box(44, 0.3, 1.2, mat(C.red), [0, 8.6, -13]), box(44, 0.3, 1.2, mat(0x2c6bd1), [0, 8.6, -8]));
  const geos = new THREE.Group();
  for (let i = 0; i < 15; i++) for (const z of [-11, -10, 5, 7.5, 10]) geos.add(box(1, 0.3, 1, mat(0x333333), [(i - 7) * 2.54, 8.6, z]));
  g.add(geos);
  pins(g, Object.fromEntries([0, 1, 2, 3].flatMap(k => [['P' + k, [-12 + k * 6, 8.6, -11]], ['N' + k, [-12 + k * 6, 8.6, -9.5]]])));
  return g;
}

export const radar: ProjectDef = {
  id: 'radar', name: 'Ultrasonic "radar" scanner', tagline: 'A servo sweeps a distance sensor back and forth and draws what it finds on a little screen, like a radar display.',
  category: 'Sensing & tracking', level: 'Beginner', time: 'An afternoon', brain: 'Arduino Uno', sensors: ['Ultrasonic distance', 'OLED screen'],
  honest: 'It\'s called a radar, but it\'s really a sonar: it uses sound, not radio. Sound is slow, spreads in a wide cone (~15°) and bounces badly off soft or angled surfaces, so the map is rough. Real radar uses radio waves and needs very different hardware.',
  howItWorks: [
    'A servo turns the ultrasonic sensor one degree at a time, from left to right and back.',
    'At each angle the sensor clicks and times the echo. Time ÷ 58 = distance in cm.',
    'The Arduino turns (angle, distance) into an x/y dot on the screen. That\'s the "radar" picture.',
    'Old dots fade, so you see what\'s there now.',
  ],
  sequence: [['Uno', 'Servo', 'angle a'], ['Uno', 'Sonar', 'TRIG'], ['Sonar', 'Uno', 'ECHO → cm'], ['Uno', 'Uno', '(angle, cm) → x, y'], ['Uno', 'OLED', 'I²C: draw line + dot'], ['Uno', 'Uno', 'a += 1, repeat']],
  build: () => {
    const A = new Asm();
    const base = box(170, 4, 110, PETG(FILAMENT.body), [0, 2, 0], 3); A.add(A.root, 'base', base, 0, [0, -30, 0], 'base');
    const un = arduinoUno(); un.position.set(-35, 4 + 5, 10); A.add(A.root, 'uno', un, 1, [0, 60, 0], 'uno');
    fasten(A, A.root, un, 1, { h: 5, size: 'M3', nylon: true, under: 4, ex: [0, 60, 0], name: 'uno' });
    // pan servo in its tower; the sonar bracket bolts to the horn
    const tw = servoTower(A, A.root, 'SG90', [55 - (sg.L / 2 - sg.off), 4, -15], 2, 'servo', { baseT: 4 });
    const pan = new THREE.Group(); pan.position.set(55 - (sg.L / 2 - sg.off), tw.tipY, -15); A.root.add(pan);
    A.add(pan, 'horn', horn(14), 3, [0, 40, 0], 'horn');
    const mount = new THREE.Group(); mount.add(box(18, 2.4, 18, PETG(FILAMENT.leg), [0, 3, 0], 1), box(3, 34, 48, PETG(FILAMENT.leg), [4, 18.8, 0], 1));
    A.add(pan, 'mount', mount, 3, [0, 60, 0], 'mount');
    for (const [k, x] of [[0, -5], [1, 5]] as const) { const s = screwMesh(6, 'M2'); s.position.set(x, 4.2, 0); A.add(pan, 'm2screw', s, 3, [0, 70, 0], 'mount.screw' + k); }
    const so = hcsr04(); orient(so, [0, 0, 1], [1, 0, 0]); A.add(pan, 'hcsr04', so, 4, [50, 30, 0], 'sonar');
    sonarUpright(A, pan, so, 5.5, 23, 4, 'sonar');
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x8fd6ff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
    beam.rotation.z = Math.PI / 2; const beamG = new THREE.Group(); beamG.add(beam);
    // OLED stand: foot screwed to the base, the display on spacers on the upright, facing the viewer (+z)
    const stand = new THREE.Group(); stand.add(box(36, 3, 30, PETG(FILAMENT.leg), [0, 1.5, 0], 1), box(36, 32, 3, PETG(FILAMENT.leg), [0, 17, -12], 1));
    stand.position.set(25, 4, 42); A.add(A.root, 'oledStand', stand, 5, [0, 30, 40], 'oledStand');
    const ol = oled(); orient(ol, [1, 0, 0], [0, 0, 1]); ol.position.set(25, 4 + 21, 42 - 12 + 1.5 + 3); A.add(A.root, 'oled', ol, 5, [0, 50, 60], 'oled');
    fasten(A, A.root, ol, 5, { h: 3, size: 'M2', nylon: true, under: 3, ex: [0, 50, 60], name: 'oled' });
    const rb = railBoard(); rb.position.set(-5, 4, -36); A.add(A.root, 'breadboard', rb, 6, [0, 40, 20], 'rail');
    const screen = screenTexture(ol.userData.screen as THREE.Mesh, 256, 128);
    // a room to scan
    const props = new THREE.Group();
    const obs = [block(110, 70, 110, 430, -260), block(90, 70, 220, 620, 170), block(260, 70, 30, 230, 440), block(50, 70, 50, 300, 30), block(30, 70, 1100, 950, 0)];
    obs.forEach(o => props.add(o));
    props.add(beamG);
    const rects = obs.map(rectOf);
    const dots: { a: number; d: number; age: number }[] = [];
    let ang = 15, dir = 1;
    const origin = new THREE.Vector3();
    const run: RunHooks = {
      rest: () => { pan.rotation.y = 0; },
      controls: [{ id: 'speed', label: 'Sweep speed', kind: 'slider', min: 0.3, max: 2, step: 0.1, value: 1 }],
      frame: ({ dt, params }) => {
        ang += dir * 60 * params.speed * dt;
        if (ang > 165) { ang = 165; dir = -1; } if (ang < 15) { ang = 15; dir = 1; }
        const yawR = (ang - 90) * Math.PI / 180;
        pan.rotation.y = yawR;
        pan.getWorldPosition(origin);
        const headR = -yawR; // world heading: +x forward, servo turns left toward −z
        const d = Math.min(4000, rayDist(origin.x, origin.z, headR, rects)) / 10;
        beamG.position.copy(origin); beamG.rotation.y = yawR; const len = Math.min(d * 10, 700) - 8; beam.scale.set(len * 0.13, len, len * 0.13); beam.position.set(len / 2 + 14, 27, 0);
        dots.push({ a: ang, d, age: 0 }); for (const x of dots) x.age += dt; while (dots.length && dots[0].age > 3.2) dots.shift();
        const { g, cv, tex } = screen; const W = cv.width, H = cv.height;
        g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        g.strokeStyle = '#1e6b3a'; g.lineWidth = 1.5;
        for (const r of [0.33, 0.66, 1]) { g.beginPath(); g.arc(W / 2, H - 4, (H - 10) * r, Math.PI, 0); g.stroke(); }
        const px = (a: number, dd: number) => { const rr = Math.min(1, dd / 200) * (H - 10), t = (180 - a) * Math.PI / 180; return [W / 2 + Math.cos(t) * rr, H - 4 - Math.sin(t) * rr]; };
        for (const x of dots) { if (x.d >= 200) continue; const [X, Y] = px(x.a, x.d); g.fillStyle = `rgba(120,255,160,${1 - x.age / 3.2})`; g.fillRect(X - 2, Y - 2, 4, 4); }
        const [ex, ey] = px(ang, 200); g.strokeStyle = '#7dffa8'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2, H - 4); g.lineTo(ex, ey); g.stroke();
        g.fillStyle = '#7dffa8'; g.font = '16px monospace'; g.fillText(`${Math.round(ang)}°  ${d < 200 ? Math.round(d) + 'cm' : '--'}`, 6, 18);
        tex.needsUpdate = true;
        return { status: `Angle ${Math.round(ang)}° · ${d < 400 ? Math.round(d) + ' cm to the nearest object' : 'nothing within 4 m'}`, load: 0.6 };
      },
    };
    return { asm: A, camera: [-200, 300, 260], target: [120, 20, 0], props, run };
  },
  parts: {
    uno: { logic: 5, pinMaxmA: 20, name: 'Arduino Uno', cat: 'brain', what: 'A small computer that runs your program in a loop.', why: 'Moves the servo, times the echo and draws the picture.', without: 'Nothing happens.', amps: 0.05, rail: 'usb' },
    sg90: { vin: [4.8, 6], peakAmps: 0.5, name: 'SG90 servo', cat: 'motor', what: 'A tiny motor that turns to an angle you choose.', why: 'Points the sensor at each angle from 15° to 165°.', without: 'The sensor only looks one way.', specs: [['Range', '0–180°'], ['Power', '5 V']], amps: 0.01, runAmps: 0.15, rail: 'usb' },
    hcsr04: { logic: 5, outs: ['ECHO'], vin: [4.5, 5.5], name: 'HC-SR04 ultrasonic sensor', cat: 'sensor', what: 'One "speaker" clicks at 40 kHz (too high to hear), the other listens for the echo.', why: 'Echo time tells how far away the thing is.', without: 'No distances, nothing to draw.', specs: [['Range', '2–400 cm'], ['Beam', '~15° wide cone']], amps: 0.015, rail: 'usb' },
    oled: { logic: 5, tol5: true, name: '0.96" OLED screen', cat: 'screen', what: 'A tiny 128 × 64 pixel screen. Each pixel makes its own light.', why: 'Shows the radar picture right on the device.', without: 'You\'d need a computer to see the map.', specs: [['Bus', 'I²C, address 0x3C'], ['Pixels', '128 × 64']], amps: 0.02, rail: 'usb' },
    breadboard: { name: 'Mini breadboard (power rails)', cat: 'hardware', what: 'Strips of metal under rows of holes.', why: 'One 5 V row and one ground row that everything plugs into.', without: 'You can\'t fit three wires on one Arduino 5 V pin.' },
    base: { name: 'Base plate', cat: 'printed', what: 'Printed plate.', why: 'Holds everything in place.', without: 'Parts slide around.', printed: { material: 'PLA', infill: '20%', time: '1 h 20 m' } },
    tower: { name: 'Servo tower', cat: 'printed', what: 'Printed block.', why: 'Lifts the sensor above the table so it sees the room, not the desk.', without: 'Echoes from the table.', printed: { material: 'PLA', infill: '20%', time: '35 m' } },
    mount: { name: 'Sensor bracket', cat: 'printed', what: 'Printed L-bracket.', why: 'Holds the sensor upright on the servo horn.', without: 'The sensor can\'t turn.', printed: { material: 'PLA', infill: '30%', time: '20 m' } },
    oledStand: { name: 'Screen stand', cat: 'printed', what: 'Printed angled stand.', why: 'Tilts the screen toward you.', without: 'Hard to read.', printed: { material: 'PLA', infill: '20%', time: '25 m' } },
    horn: { name: 'Servo horn', cat: 'hardware', what: 'Plastic arm on the shaft.', why: 'Bracket screws onto it.', without: 'Sensor doesn\'t turn.' },
  },
  nameOf: () => null,
  rails: [{ id: 'usb', name: 'USB 5 V', volts: 5, capA: 0.5, from: '', kind: 'usb', peakA: 0.9 }],
  wires: [
    { id: 'p5', from: 'uno.5V', to: 'rail.P0', color: 'red', carries: '5 V to the + rail', why: 'One wire from the Uno feeds a whole row on the breadboard.', volts: 5, amps: 0.2 },
    { id: 'pg', from: 'uno.GND', to: 'rail.N0', color: 'black', carries: 'Ground to the − rail', why: 'Shared ground row.', volts: 0 },
    { id: 'sv', from: 'servo.plug', to: 'uno.D9', color: 'orange', carries: 'Servo signal (its red/brown go to the rails)', why: 'Pin 9 sends the angle as a pulse.', volts: 5 },
    { id: 'sp', from: 'servo.plug', to: 'rail.P1', color: 'red', carries: 'Servo + 5 V', why: 'Power from the rail.', volts: 5, amps: 0.15 },
    { id: 'sgn', from: 'servo.plug', to: 'rail.N1', color: 'brown', carries: 'Servo ground', why: 'Return path.', volts: 0 },
    { id: 'so-v', from: 'sonar.VCC', to: 'rail.P2', color: 'red', carries: '5 V for the sensor', why: 'The HC-SR04 needs 5 V.', volts: 5 },
    { id: 'so-g', from: 'sonar.GND', to: 'rail.N2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'so-t', from: 'sonar.TRIG', to: 'uno.D10', color: 'green', carries: 'Trigger: "click now"', why: 'A 10 µs pulse starts one measurement.', avoid: 'Leave slack in the sensor wires: they twist as the servo turns.', volts: 5 },
    { id: 'so-e', from: 'sonar.ECHO', to: 'uno.D11', color: 'white', carries: 'Echo pulse', why: 'Its length is the sound\'s round trip.', volts: 5 },
    { id: 'o-v', from: 'oled.VCC', to: 'rail.P3', color: 'red', carries: '5 V for the screen', why: 'This OLED module accepts 3.3–5 V.', volts: 5 },
    { id: 'o-g', from: 'oled.GND', to: 'rail.N3', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'o-c', from: 'oled.SCL', to: 'uno.SCL', color: 'yellow', carries: 'I²C clock', why: 'The screen listens on the I²C bus at address 0x3C.', volts: 5 },
    { id: 'o-d', from: 'oled.SDA', to: 'uno.SDA', color: 'blue', carries: 'I²C data', why: 'Pixels are sent over this wire.', volts: 5 },
  ],
  steps: [
    { title: 'Base and brain', say: 'The Uno sits on four short posts on a printed base.', why: 'The posts keep its solder joints off the plate.', add: ['base', 'uno', 'nylonSpacer'] },
    { title: 'Power rails', say: 'A mini breadboard becomes a power strip: Uno 5 V to the red row, GND to the blue row.', why: 'Three parts need 5 V, but the Uno has one 5 V pin. Rails share it.', add: ['rail'], wires: ['p5', 'pg'] },
    { title: 'Servo tower', say: 'A printed tower holds the servo up high.', why: 'High up, the sensor sees across the room instead of the desk.', careful: 'Centre the servo (90°) before fitting the horn, so 90° points straight ahead.', add: ['servo.tower', 'servo'], wires: ['sv', 'sp', 'sgn'], code: [[6, 6], [9, 9]] },
    { title: 'Sensor on the horn', say: 'A bracket on the horn holds the HC-SR04 facing forward.', why: 'Now the sensor turns with the servo.', add: ['horn', 'mount'] },
    { title: 'Wire the sensor', say: 'Power from the rails, TRIG to pin 10, ECHO to pin 11.', why: 'TRIG starts a click; ECHO reports how long the echo took.', careful: 'Leave slack: these wires twist as the head turns.', add: ['sonar'], wires: ['so-v', 'so-g', 'so-t', 'so-e'], code: [[12, 16]] },
    { title: 'The screen', say: 'The OLED goes on an angled stand and joins the I²C bus (SDA, SCL).', why: 'I²C needs just two signal wires, whatever the screen size.', add: ['oledStand', 'oled'], wires: ['o-v', 'o-g', 'o-c', 'o-d'], code: [[2, 5], [10, 10]] },
    { title: 'Upload and scan', say: 'Plug in USB. The head sweeps and dots appear where things are.', why: 'Angle + distance → a dot. Many dots → a picture.', power: true, code: [[18, 34]] },
  ],
  code: {
    file: 'radar.ino', lines: [
      L('#include <Servo.h>', 'Servo pulses.'),
      L('#include <Adafruit_SSD1306.h>', 'Draws on the OLED.'),
      L('Adafruit_SSD1306 oled(128, 64, &Wire);', 'A 128 × 64 screen on the I²C bus.'),
      L('const int CX = 64, CY = 63, R = 60;', 'Centre and radius of the radar half-circle, in pixels.'),
      L('const int MAXCM = 200;', 'Anything further than 2 m is drawn at the edge.'),
      L('Servo head;'),
      L(''),
      L('void setup() {'),
      L('  head.attach(9);', 'Servo on pin 9.'),
      L('  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);', 'Start the screen at I²C address 0x3C.'),
      L('  pinMode(10, OUTPUT); pinMode(11, INPUT);', 'TRIG out, ECHO in.'),
      L('}'),
      L('long cm() {'),
      L('  digitalWrite(10, HIGH); delayMicroseconds(10); digitalWrite(10, LOW);', 'Click!'),
      L('  long us = pulseIn(11, HIGH, 30000);', 'Wait for the echo (give up after 30 ms ≈ 5 m).'),
      L('  return us ? us / 58 : 999;', 'No echo = nothing there.'),
      L('}'),
      L('void scanTo(int a) {', 'Point at angle a, measure, draw.'),
      L('  head.write(a); delay(15);', 'Small steps, so the servo is already there by now.'),
      L('  long d = cm();'),
      L('  float t = radians(180 - a);', 'Turn the angle into a direction on screen.'),
      L('  oled.drawLine(CX, CY, CX + cos(t) * R, CY - sin(t) * R, SSD1306_WHITE);', 'The sweeping line.'),
      L('  if (d < MAXCM) {'),
      L('    float r = d * R / MAXCM;', 'Scale: 200 cm = the edge of the circle.'),
      L('    oled.fillCircle(CX + cos(t) * r, CY - sin(t) * r, 2, SSD1306_WHITE);', 'A dot where the echo came from.'),
      L('  }'),
      L('  oled.display();', 'Push the picture to the screen.'),
      L('}'),
      L(''),
      L('void loop() {'),
      L('  oled.clearDisplay();'),
      L('  for (int a = 15; a <= 165; a++) scanTo(a);', 'Sweep left to right…'),
      L('  for (int a = 165; a >= 15; a--) scanTo(a);', '…and back.'),
      L('}'),
    ],
  },
  breaks: [
    { title: 'Things missing from the map', see: 'A sofa or curtain doesn\'t show up.', why: 'Soft things soak up sound instead of echoing it.', fix: 'That\'s physics: try a ToF laser sensor for those.' },
    { title: 'Objects look wider than they are', see: 'A thin pole appears as an arc.', why: 'The sound spreads in a ~15° cone, so it "sees" the pole from many angles.', fix: 'Expected with sonar. Narrower sensors (laser ToF) help.' },
    { title: 'Wires break after a while', see: 'Readings stop at certain angles.', why: 'The wires twist back and forth thousands of times.', fix: 'Soft silicone wire with a loop of slack.' },
    { title: 'Servo jitters, screen flickers', see: 'Shaky head, glitchy picture.', why: 'The servo\'s current pulls the 5 V down.', fix: 'Power the servo from its own 5 V supply (shared ground).' },
  ],
};
