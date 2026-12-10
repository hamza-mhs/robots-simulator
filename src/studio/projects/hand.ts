import * as THREE from 'three';
import { Asm } from '../../models/assembly';
import { esp32, horn, servo } from '../../models/components';
import { resistor } from '../../models/detail';
import { box, cyl, group, mat, pins } from '../../models/kit';
import { barrelJack, flexSensor, fsr, perfboard } from '../../models/parts2';
import { PETG } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { L } from './util';

const FINGERS = [
  { id: 'thumb', name: 'thumb', z: 44, len: [30, 24], base: 30, adc: 'VP', pin: 'D13' },
  { id: 'index', name: 'index', z: 27, len: [40, 25, 20], base: 80, adc: 'VN', pin: 'D14' },
  { id: 'middle', name: 'middle', z: 9, len: [44, 27, 21], base: 82, adc: 'D34', pin: 'D27' },
  { id: 'ring', name: 'ring', z: -9, len: [41, 25, 20], base: 80, adc: 'D35', pin: 'D26' },
  { id: 'pinky', name: 'pinky', z: -26, len: [33, 20, 17], base: 75, adc: 'D32', pin: 'D25' },
] as const;
const GESTURES: [string, number[]][] = [['open hand', [0, 0, 0, 0, 0]], ['fist', [1, 1, 1, 1, 1]], ['peace sign', [1, 0, 0, 1, 1]], ['pointing', [1, 0, 1, 1, 1]], ['rock on', [0, 0, 1, 1, 0]], ['thumbs up', [0, 1, 1, 1, 1]]];
const SKIN = PETG(0xe8e4dc);

function powerbank() { const g = group('pb', box(90, 22, 60, mat(0x1c1c20, { rough: 0.4 }), [0, 11, 0], 4)); return pins(g, { '5V': [-45, 11, -10], GND: [-45, 11, 10] }); }

export const hand: ProjectDef = {
  id: 'robot-hand', name: 'Robot hand + flex-sensor glove', tagline: 'Bend your fingers inside the glove and the robot hand copies each one. Five servos pull five tendons; a force sensor stops it squeezing too hard.',
  category: 'Robot arms', level: 'Intermediate', time: '2 weekends', brain: '2 × ESP32 (wireless)', sensors: ['5 flex sensors', 'Fingertip force sensor'],
  honest: 'Real tendon hands need careful tensioning of every fishing line, and the fingers spring back open with elastic bands on the back. The simulator moves the joints perfectly; yours will need tuning, and flex sensors drift a little over time (recalibrate open/closed).',
  howItWorks: [
    'Each glove finger has a flex sensor: a strip whose resistance goes up when it bends.',
    'With a fixed resistor it makes a voltage divider: straight ≈ 1.6 V, fully bent ≈ 2.4 V. The glove\'s ESP32 reads all five.',
    'It sends five numbers by radio (ESP-NOW), 50 times a second.',
    'The hand\'s ESP32 turns each number into a servo angle. Each servo winds a fishing-line tendon that curls one finger; elastic on the back pulls it straight again.',
    'A force sensor on the index fingertip: if it presses too hard, the hand stops closing. That\'s how it can hold an egg.',
  ],
  sequence: [['Flex sensors', 'Glove ESP32', '5 analog voltages'], ['Glove ESP32', 'Glove ESP32', 'calibrate → 0…180° each'], ['Glove ESP32', 'Hand ESP32', 'ESP-NOW radio: 5 angles'], ['Force sensor', 'Hand ESP32', 'fingertip pressure'], ['Hand ESP32', 'Servos', '5 servo pulses (capped if gripping hard)'], ['Servos', 'Tendons', 'wind / unwind fishing line']],
  build: () => {
    const A = new Asm();
    // ── robot hand on a stand
    A.add(A.root, 'stand', box(240, 10, 130, PETG(0x2b2d33), [-60, 5, 0], 4), 1, [0, -30, 0], 'stand');
    A.add(A.root, 'forearm', box(190, 46, 74, SKIN, [-95, 40, 0], 8), 1, [0, -30, 0], 'forearm');
    const servos: THREE.Group[] = [];
    FINGERS.forEach((f, i) => {
      const s = servo('MG90S'); s.position.set(-170 + i * 30, 63 + 4.6, f.z * 0.6); s.rotation.y = Math.PI / 2; A.add(A.root, 'mg90s', s, 2, [0, 50, 0], 'servo.' + f.id); servos.push(s);
      const h = horn(14); h.position.set(-170 + i * 30, 63 + 4.6 + 3.5 + 3.4, f.z * 0.6); A.add(A.root, 'horn', h, 3, [0, 30, 0], 'horn.' + f.id);
    });
    const palm = new THREE.Group(); palm.position.set(0, 40, 0); A.root.add(palm);
    A.add(palm, 'palm', box(80, 26, 82, SKIN, [40, 0, 0], 9), 4, [40, 0, 0], 'palm');
    const joints: THREE.Group[][] = [];
    FINGERS.forEach(f => {
      const chain: THREE.Group[] = []; let parent: THREE.Object3D = palm;
      const isThumb = f.id === 'thumb';
      f.len.forEach((len, k) => {
        const j = new THREE.Group();
        if (k === 0) { j.position.set(f.base, 0, f.z); if (isThumb) { j.position.set(f.base, -2, f.z); j.rotation.y = -0.9; } }
        else j.position.set(f.len[k - 1], 0, 0);
        parent.add(j); chain.push(j); parent = j;
        A.add(j, 'phalanx', box(len - 2, 18 - k * 2, 18 - k * 1.5, SKIN, [len / 2, 0, 0], 6), 5, [30 + k * 10, 0, 0], `${f.id}.${k}`);
        A.add(j, 'knuckle', cyl(5, 20 - k * 2, mat(0xc9ced4, { metal: 0.8, rough: 0.3 }), [0, 0, 0], 16).rotateX(Math.PI / 2), 5, [30, 0, 0]);
      });
      joints.push(chain);
      A.add(A.root, 'tendon', cyl(0.5, 200, mat(0xf2f2f2, { rough: 0.3 }), [-60, 50, f.z * 0.8], 6).rotateZ(Math.PI / 2), 6, [0, 20, 0], 'tendon.' + f.id);
    });
    const tip = fsr(); tip.rotation.z = Math.PI / 2; tip.position.set(20, -10, 0); A.add(joints[1][2], 'fsr', tip, 7, [0, -20, 0], 'fsr');
    const he = esp32(); he.position.set(-130, 63 + 8.5, -34); he.rotation.y = 0; A.add(A.root, 'esp32', he, 8, [0, 60, 0], 'handEsp');
    const rf = resistor(10000, [-60, 63, -36]); A.add(A.root, 'res10k', rf, 8, [0, 30, 0], 'rFsr');
    const jk = barrelJack(); jk.position.set(-175, 10, 50); A.add(A.root, 'barrelJack', jk, 8, [0, 30, 0], 'jack');
    // ── glove
    const glove = new THREE.Group(); glove.position.set(-40, 0, 260); A.root.add(glove);
    const fabric = mat(0x202024, { rough: 0.95 });
    A.add(glove, 'glove', box(90, 18, 90, fabric, [0, 9, 0], 10), 9, [0, -20, 0], 'gloveBody');
    const gfingers: THREE.Group[] = [];
    FINGERS.forEach(f => {
      const g = new THREE.Group(); g.position.set(f.id === 'thumb' ? 20 : 45, 12, f.z * 1.05); if (f.id === 'thumb') g.rotation.y = -0.9; glove.add(g); gfingers.push(g);
      const L0 = f.len.reduce((a, b) => a + b, 0);
      A.add(g, 'gloveFinger', box(L0, 14, 17, fabric, [L0 / 2, 0, 0], 7), 9, [20, 0, 0]);
      const fl = flexSensor(Math.min(56, L0 - 6)); fl.position.set(4, 7.2, 0); A.add(g, 'flexSensor', fl, 10, [0, 30, 0], 'flex.' + f.id);
    });
    const pb = perfboard(60, 50); pb.position.set(-20, 18, -10); A.add(glove, 'perfboard', pb, 11, [0, 30, 0], 'gloveBoard');
    FINGERS.forEach((f, i) => { const r = resistor(47000, [-35, 19.6, -28 + i * 9]); A.add(glove, 'res47k', r, 11, [0, 30, 0], 'r.' + f.id); });
    const ge = esp32(); ge.rotation.y = Math.PI / 2; ge.position.set(-5, 19.6 + 8.5, 0); A.add(glove, 'esp32', ge, 11, [0, 60, 0], 'gloveEsp');
    const pw = powerbank(); pw.position.set(-110, 0, 0); A.add(glove, 'powerbank', pw, 12, [-40, 0, 0], 'bank');
    let g = 0, gT = 0;
    const cur = [0, 0, 0, 0, 0];
    const run: RunHooks = {
      controls: [{ id: 'auto', label: 'Cycle gestures', kind: 'toggle', value: 1 }, { id: 'egg', label: 'Holding an egg (grip limit)', kind: 'toggle', value: 0 }],
      rest: () => { joints.forEach(c => c.forEach(j => (j.rotation.z = 0))); gfingers.forEach(x => (x.rotation.z = 0)); },
      frame: ({ dt, params }) => {
        gT += dt; if (params.auto && gT > 2.2) { gT = 0; g = (g + 1) % GESTURES.length; }
        const [name, target] = GESTURES[g];
        let force = 0;
        target.forEach((t, i) => {
          gfingers[i].rotation.z = -t * 1.1;
          let want = t;
          if (params.egg && i > 0) want = Math.min(want, 0.45);
          cur[i] += (want - cur[i]) * Math.min(1, dt * 4);
          joints[i].forEach((j, k) => (j.rotation.z = -cur[i] * (i === 0 ? 0.7 : [0.9, 1.1, 0.8][k])));
          if (i === 1) force = params.egg ? Math.min(1, cur[i] / 0.45) * 0.6 : cur[i] * 0.2;
        });
        return { status: params.egg ? `Gripping gently · fingertip force ${Math.round(force * 100)}% (limit 60%)` : `Copying the glove: ${name}`, load: 0.4 + cur.reduce((a, b) => a + b, 0) / 5 };
      },
    };
    return { asm: A, camera: [260, 380, 560], target: [-40, 30, 120], run };
  },
  parts: {
    mg90s: { name: 'MG90S servo', cat: 'motor', qty: 5, what: 'Small metal-gear servo.', why: 'One per finger. Metal gears survive the tendon pull.', without: 'That finger is stuck.', amps: 0.01, runAmps: 0.25, peakAmps: 0.7, rail: 'v6', vin: [4.8, 6] },
    horn: { name: 'Pulley horn', cat: 'hardware', qty: 5, what: 'Horn with a spool.', why: 'Winds the fishing line.', without: 'No pull.' },
    forearm: { name: 'Forearm', cat: 'printed', what: 'Printed housing.', why: 'Five servos in a row, tendons running forward.', without: 'Nowhere for the servos.', printed: { material: 'PLA', infill: '20%', time: '6 h' } },
    palm: { name: 'Palm', cat: 'printed', what: 'Printed palm with tendon channels.', why: 'Guides each tendon to its finger.', without: 'Tendons tangle.', printed: { material: 'PLA', infill: '25%', time: '3 h' } },
    phalanx: { name: 'Finger segments', cat: 'printed', qty: 14, what: 'Printed finger bones.', why: 'Three per finger (two for the thumb), hinged on pins.', without: 'No fingers.', printed: { material: 'PLA', infill: '30%', time: '2 h total' } },
    knuckle: { name: 'Hinge pins', cat: 'hardware', qty: 14, what: '3 mm steel pins.', why: 'Each joint pivots on one.', without: 'Floppy fingers.' },
    tendon: { name: 'Tendons (braided fishing line)', cat: 'hardware', qty: 5, what: '0.3 mm braided line.', why: 'Strong and doesn\'t stretch.', without: 'Fingers don\'t curl.' },
    fsr: { name: 'FSR force sensor', cat: 'sensor', what: 'A pad whose resistance drops when pressed.', why: 'Stops the hand squeezing harder than it should.', without: 'It crushes the egg.', spot: 'Index fingertip, where you\'d feel it.', amps: 0.0003, rail: '3v3h', logic: 3.3 },
    res10k: { name: '10 kΩ resistor', cat: 'power', what: 'Fixed resistor.', why: 'With the FSR it makes a voltage divider for the ADC.', without: 'No readable voltage.' },
    esp32: { name: 'ESP32 DevKit', cat: 'brain', qty: 2, what: 'Small computer with Wi-Fi.', why: 'One reads the glove, one drives the hand; they talk with ESP-NOW (no router needed).', without: 'Nothing talks.', amps: 0.09, rail: 'v6', logic: 3.3, pinMaxmA: 20, vin: [5, 12] },
    barrelJack: { name: '6 V 3 A input', cat: 'power', what: 'Power socket.', why: 'Five servos at once.', without: 'No power.' },
    stand: { name: 'Stand', cat: 'printed', what: 'Base.', why: 'Holds the arm up.', without: 'Falls over.', printed: { material: 'PLA', infill: '15%', time: '2 h' } },
    glove: { name: 'Glove', cat: 'hardware', what: 'A thin work glove.', why: 'Sensors are sewn to the back of each finger.', without: 'No controller.' },
    gloveFinger: { name: 'Glove finger', cat: 'hardware', qty: 5, what: 'Glove fabric.', why: 'Holds the flex sensor along the finger.', without: '—' },
    flexSensor: { name: 'Flex sensor 2.2"', cat: 'sensor', qty: 5, what: 'Strip whose resistance rises as it bends (~25 kΩ straight, ~60 kΩ bent).', why: 'Measures how much each finger bends.', without: 'That finger isn\'t copied.', spot: 'Along the back of each finger, connector end at the knuckle.', amps: 0.00005, rail: 'bank', logic: 3.3 },
    res47k: { name: '47 kΩ resistor', cat: 'power', qty: 5, what: 'Fixed resistor.', why: 'Same size as the flex sensor\'s middle value: the divider voltage swings the most.', without: 'No readable voltage.' },
    perfboard: { name: 'Glove board', cat: 'hardware', what: 'Small perfboard.', why: 'Holds the resistors.', without: 'Loose parts.' },
    powerbank: { name: 'USB power bank', cat: 'power', what: 'Phone power bank.', why: 'The glove needs very little: hours of use.', without: 'No glove power.' },
  },
  nameOf: inst => { const m = inst.match(/^(servo|horn|flex|tendon|r)\.(\w+)$/) ?? inst.match(/^(\w+)\.(\d)$/); if (!m) return ({ handEsp: 'Hand ESP32', gloveEsp: 'Glove ESP32', rFsr: 'Force sensor resistor' } as Record<string, string>)[inst] ?? null; if (/^\d$/.test(m[2])) return `${m[1]} segment ${+m[2] + 1}`; return `${m[2]} ${({ servo: 'servo', horn: 'pulley', flex: 'flex sensor', tendon: 'tendon', r: '47 kΩ resistor' } as Record<string, string>)[m[1]]}`; },
  rails: [
    { id: 'v6', name: 'Hand: 6 V 3 A adapter', volts: 6, capA: 3, peakA: 4, from: '', kind: 'supply' },
    { id: '3v3h', name: 'Hand ESP32 3.3 V', volts: 3.3, capA: 0.6, from: 'v6', kind: 'linear', dropout: 1.1 },
    { id: 'bank', name: 'Glove: USB power bank', volts: 5, capA: 1, from: '', kind: 'battery', mAh: 5000 },
  ],
  wires: ((): WireDef[] => {
    const W: WireDef[] = [
      { id: 'hv', from: 'jack.+', to: 'handEsp.VIN', color: 'red', carries: '6 V into the hand ESP32', why: 'VIN takes up to ~12 V; its regulator makes 3.3 V.', volts: 6, amps: 0.09 },
      { id: 'hg', from: 'jack.-', to: 'handEsp.GND', color: 'black', carries: 'Ground', why: 'Shared ground with the servos.', volts: 0 },
      { id: 'fs1', from: 'fsr.1', to: 'handEsp.3V3', color: 'red', carries: 'FSR to 3.3 V', why: 'Top of the divider.', volts: 3.3 },
      { id: 'fs2', from: 'fsr.2', to: 'handEsp.D33', color: 'white', carries: 'Fingertip force (analog)', why: 'More press = lower resistance = higher voltage.', volts: 1.5 },
      { id: 'fr1', from: 'rFsr.1', to: 'handEsp.D33', color: 'white', carries: '10 kΩ from the ADC pin…', why: 'Bottom of the divider.', volts: 1.5 },
      { id: 'fr2', from: 'rFsr.2', to: 'handEsp.GND2', color: 'black', carries: '…to ground', why: 'Divider to 0 V.', volts: 0 },
      { id: 'bv', from: 'bank.5V', to: 'gloveEsp.VIN', color: 'red', carries: '5 V from the power bank', why: 'USB power.', volts: 5, amps: 0.09 },
      { id: 'bg', from: 'bank.GND', to: 'gloveEsp.GND', color: 'black', carries: 'Ground', why: 'Return.', volts: 0 },
    ];
    for (const f of FINGERS) W.push(
      { id: 'sv.' + f.id, from: `servo.${f.id}.plug`, to: `handEsp.${f.pin}`, color: 'orange', carries: `${f.name} servo signal (red/brown to the 6 V supply)`, why: 'Any ESP32 pin can make servo pulses.', volts: 3.3 },
      { id: 'sp.' + f.id, from: `servo.${f.id}.plug`, to: 'jack.+', color: 'red', carries: `${f.name} servo power`, why: 'Straight from the 6 V adapter.', volts: 6, amps: 0.25 },
      { id: 'f1.' + f.id, from: `flex.${f.id}.1`, to: 'gloveEsp.3V3', color: 'red', carries: `${f.name} flex sensor to 3.3 V`, why: 'Top of its divider.', volts: 3.3 },
      { id: 'f2.' + f.id, from: `flex.${f.id}.2`, to: `gloveEsp.${f.adc}`, color: 'white', carries: `${f.name} bend (analog)`, why: 'ADC1 pins only: ADC2 stops working when the radio is on.', volts: 1.8 },
      { id: 'r1.' + f.id, from: `r.${f.id}.1`, to: `gloveEsp.${f.adc}`, color: 'white', carries: '47 kΩ from the ADC pin…', why: 'Bottom of the divider.', volts: 1.8 },
      { id: 'r2.' + f.id, from: `r.${f.id}.2`, to: 'gloveEsp.GND2', color: 'black', carries: '…to ground', why: 'Divider to 0 V.', volts: 0 },
    );
    return W;
  })(),
  steps: [
    { chapter: 'Hand', title: 'Stand and forearm', say: 'The printed forearm on its stand.', why: 'It holds the five servos.', add: ['stand', 'forearm'] },
    { chapter: 'Hand', title: 'Five finger servos', say: 'Five MG90S in a row inside the forearm.', why: 'One servo per finger.', careful: 'Centre them all first.', add: ['servo.*'] },
    { chapter: 'Hand', title: 'Pulley horns', say: 'A spool horn on each servo.', why: 'The tendon winds around it.', add: ['horn'] },
    { chapter: 'Hand', title: 'Palm', say: 'The palm bolts to the end of the forearm.', why: 'Its channels guide each tendon.', add: ['palm'] },
    { chapter: 'Hand', title: 'Fingers', say: 'Finger segments joined with 3 mm pins. Elastic along the back of each finger.', why: 'Tendon pulls a finger closed; elastic opens it again.', add: ['phalanx', 'knuckle'] },
    { chapter: 'Hand', title: 'Tendons', say: 'Braided line from each fingertip, through the palm, to its servo spool.', why: 'Tension so the finger just starts to move when the servo turns.', careful: 'Tie at the fingertip, tension at the spool, then a drop of glue.', add: ['tendon'] },
    { chapter: 'Hand', title: 'Fingertip force sensor', say: 'An FSR on the index fingertip, with a 10 kΩ resistor to make a divider.', why: 'Measures grip so it can hold soft things.', add: ['fsr', 'rFsr'] },
    { chapter: 'Hand', title: 'Hand ESP32 and power', say: '6 V adapter to VIN and to every servo; signals on GPIO 13, 14, 27, 26, 25; FSR on GPIO33.', why: 'Servo power from the adapter, not the ESP32.', add: ['handEsp', 'jack'], wires: ['hv', 'hg', 'fs1', 'fs2', 'fr1', 'fr2', ...FINGERS.flatMap(f => ['sv.' + f.id, 'sp.' + f.id])], code: [[22, 27]] },
    { chapter: 'Glove', title: 'Glove and flex sensors', say: 'A flex sensor stitched along the back of each glove finger.', why: 'They bend when your fingers bend.', add: ['gloveBody', 'gloveFinger', 'flex.*'] },
    { chapter: 'Glove', title: 'Dividers and glove ESP32', say: 'Each flex sensor: one leg to 3.3 V, the other to an ADC pin and a 47 kΩ resistor to ground.', why: 'Voltage divider: bend → resistance up → voltage changes.', careful: 'Use ADC1 pins (VP, VN, 34, 35, 32): ADC2 doesn\'t work while the radio is on.', add: ['gloveBoard', 'res47k', 'gloveEsp'], wires: FINGERS.flatMap(f => ['f1.' + f.id, 'f2.' + f.id, 'r1.' + f.id, 'r2.' + f.id]), code: [[2, 15]] },
    { chapter: 'Glove', title: 'Power bank', say: 'A small USB power bank on the forearm strap.', why: 'The glove needs very little power.', add: ['bank'], wires: ['bv', 'bg'] },
    { chapter: 'Use it', title: 'Calibrate and wave', say: 'Hold your hand open, then make a fist: the glove learns your min and max. Then the hand copies you.', why: 'Every flex sensor and every hand is a bit different.', power: true, code: [[7, 9], [30, 34]] },
  ],
  code: {
    file: 'glove.ino + hand.ino', lines: [
      L('// ─── glove.ino ───'),
      L('#include <WiFi.h>'),
      L('#include <esp_now.h>', 'ESP-NOW: ESP32-to-ESP32 radio, no router.'),
      L('const int PIN[5] = {36, 39, 34, 35, 32};', 'VP, VN, 34, 35, 32: all on ADC1.'),
      L('uint8_t HAND[] = {0x24, 0x6F, 0x28, 0xAA, 0xBB, 0xCC};', 'The hand ESP32\'s MAC address (print it once with WiFi.macAddress()).'),
      L('int lo[5], hi[5];', 'Open-hand and fist readings for each finger.'),
      L('void calibrate() {', 'Open for 2 s, then fist for 2 s.'),
      L('  delay(2000); for (int i = 0; i < 5; i++) lo[i] = analogRead(PIN[i]);'),
      L('  delay(2000); for (int i = 0; i < 5; i++) hi[i] = analogRead(PIN[i]); }'),
      L('void setup() { WiFi.mode(WIFI_STA); esp_now_init();'),
      L('  esp_now_peer_info_t p = {}; memcpy(p.peer_addr, HAND, 6); esp_now_add_peer(&p);'),
      L('  calibrate(); }'),
      L('void loop() { uint8_t a[5];'),
      L('  for (int i = 0; i < 5; i++) a[i] = constrain(map(analogRead(PIN[i]), lo[i], hi[i], 0, 180), 0, 180);', 'Bend → 0…180°.'),
      L('  esp_now_send(HAND, a, 5); delay(20); }', '50 times a second.'),
      L(''),
      L('// ─── hand.ino ───'),
      L('#include <WiFi.h>'),
      L('#include <esp_now.h>'),
      L('#include <ESP32Servo.h>'),
      L('Servo s[5];'),
      L('const int SPIN[5] = {13, 14, 27, 26, 25};', 'Thumb … pinky.'),
      L('volatile uint8_t want[5];'),
      L('void onData(const esp_now_recv_info_t* info, const uint8_t* d, int len) {', 'Called by the radio when a packet arrives.'),
      L('  if (len == 5) memcpy((void*)want, d, 5); }'),
      L('void setup() { WiFi.mode(WIFI_STA); esp_now_init(); esp_now_register_recv_cb(onData);'),
      L('  for (int i = 0; i < 5; i++) s[i].attach(SPIN[i]); }'),
      L('int angle[5];'),
      L('void loop() {'),
      L('  int force = analogRead(33);', 'Fingertip pressure: 0 = nothing, 4095 = hard.'),
      L('  for (int i = 0; i < 5; i++) {'),
      L('    int target = want[i];'),
      L('    if (force > 2500 && i > 0 && target > angle[i]) target = angle[i];', 'Pressing hard already? Don\'t close any further.'),
      L('    angle[i] += constrain(target - angle[i], -6, 6); s[i].write(angle[i]); }', 'Max 6° per step: smooth, and kind to the gears.'),
      L('  delay(20); }'),
    ],
  },
  checks: () => [
    { level: 'ok', title: 'Flex divider range', detail: 'With a 47 kΩ resistor the voltage swings about 0.9 V between straight and bent: about 1100 ADC steps on the ESP32. Plenty of resolution.', math: 'V = 3.3 × 47k ÷ (47k + R): R=25k → 2.15 V, R=60k → 1.45 V' },
    { level: 'ok', title: 'FSR divider', detail: 'Light touch ≈ 0.3 V, firm press ≈ 2.5 V with 10 kΩ.', math: 'V = 3.3 × 10k ÷ (10k + R_fsr); R_fsr ≈ 100k → 3k' },
  ],
  breaks: [
    { title: 'A finger won\'t open fully', see: 'Stays half-curled.', why: 'Elastic too weak, or tendon too tight.', fix: 'Stronger elastic; re-tension with the servo at 0°.' },
    { title: 'Hand twitches randomly', see: 'Fingers jitter.', why: 'Noisy flex readings.', fix: 'Average 4 readings; only send changes bigger than 3°.' },
    { title: 'Glove reads nothing on some fingers', see: 'Stuck at 0.', why: 'Using ADC2 pins while Wi-Fi/ESP-NOW is on.', fix: 'Only ADC1 pins: 36, 39, 34, 35, 32, 33.' },
    { title: 'Servos stall and get hot', see: 'Humming servos, warm forearm.', why: 'Commanding a fist while holding something.', fix: 'The force-sensor limit, and detach servos when idle.' },
  ],
};
