import * as THREE from 'three';
import { esp32cam, horn, inmp441, lipo2s, max98357, servo, speaker, SERVO, ubec } from '../../models/components';
import { mosfet } from '../../models/parts2';
import { carrier, rehome, resistorFlat, screwMesh, servoTabScrews, socketMesh } from '../../models/mount';
import { box, circleHole, cyl, group, mat, pins } from '../../models/kit';
import { orient } from '../../models/assembly';
import { remote } from '../remote';
import { exXZ, FILAMENT, HEX, hexTopPlate, PETG, rotRectHole } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { hexBaseWires, hexBuilt, hexNameOf, servoWires } from './hexapod';
import { HEX_PARTS } from './hexShared';
import { L, hideDecor, screenTexture } from './util';

const yTop = HEX.plateT + HEX.plateGap + HEX.plateT, deckY = yTop + 20;
// head geometry (body frame unless noted): pan axis x, pan servo case-top height, neck-bracket screw x;
// in the tilt frame: face-plate front x, camera centre height, laser height / side offset
const NX = 71, TS = yTop + 3.35, NB_SX = 55, FACE = 25, CAMY = 11, LY = 4.5, LZ = 27.5;
/** Tilt axis height above the top plate at rest (for docs and the armour). */
export const SCOUT_TILT_Y = TS + 3.5 + SERVO.MG90S.spline + 12.2;

const CHAT: [string, string][] = [
  ['What can you see?', 'Mostly your feet. I am very short.'],
  ['Walk to the door', 'Okay! Walking forward. I will stop if something is close.'],
  ['Tell me a joke', 'Why did the robot cross the road? It was programmed to.'],
  ['How many legs do you have?', 'Six. Three on the ground at all times, so I never fall over.'],
];

const AI_WIRES_BASE: WireDef[] = [
  { id: 't-v', from: 'tft.VCC', to: 'esp32.3V3', color: 'red', carries: '3.3 V for the round screen', why: 'This GC9A01 screen runs on 3.3 V, same as the ESP32.', volts: 3.3, amps: 0.03 },
  { id: 't-g', from: 'tft.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
  { id: 't-scl', from: 'tft.SCL', to: 'esp32.D18', color: 'yellow', carries: 'SPI clock', why: 'The screen uses SPI (fast), not I²C: a face animation needs ~30 pictures a second.', volts: 3.3 },
  { id: 't-sda', from: 'tft.SDA', to: 'esp32.D23', color: 'blue', carries: 'SPI data (pixels)', why: 'Labelled SDA on the board, but it is SPI data out (MOSI).', avoid: 'Not I²C, despite the "SDA" name. Do not put it on the I²C bus.', volts: 3.3 },
  { id: 't-dc', from: 'tft.DC', to: 'esp32.D2', color: 'green', carries: 'Data / command select', why: 'Tells the screen whether the next bytes are pixels or an instruction.', volts: 3.3 },
  { id: 't-cs', from: 'tft.CS', to: 'esp32.D15', color: 'white', carries: 'Chip select', why: '"You, screen: listen now."', volts: 3.3 },
  { id: 't-rst', from: 'tft.RST', to: 'esp32.D4', color: 'grey', carries: 'Reset', why: 'Lets the code restart the screen cleanly.', volts: 3.3 },
  { id: 't-bl', from: 'tft.BL', to: 'esp32.D5', color: 'purple', carries: 'Backlight brightness', why: 'A PWM pin dims the screen to save power.', volts: 3.3 },
  { id: 'm-v', from: 'mic.VDD', to: 'esp32.3V3', color: 'red', carries: '3.3 V for the microphone', why: 'The INMP441 is a 3.3 V part.', volts: 3.3, amps: 0.0014 },
  { id: 'm-g', from: 'mic.GND', to: 'esp32.GND', color: 'black', carries: 'Ground (and L/R tied to it)', why: 'L/R to ground = "I am the left channel".', volts: 0 },
  { id: 'm-sck', from: 'mic.SCK', to: 'esp32.D32', color: 'yellow', carries: 'I²S bit clock', why: 'I²S is a bus made for sound: a clock, a left/right select and the data.', volts: 3.3 },
  { id: 'm-ws', from: 'mic.WS', to: 'esp32.D33', color: 'green', carries: 'I²S word select', why: 'Flips once per sample: left, right, left…', volts: 3.3 },
  { id: 'm-sd', from: 'mic.SD', to: 'esp32.D35', color: 'white', carries: 'Sound samples (mic → ESP32)', why: 'GPIO35 is input-only, which is all a microphone needs.', volts: 3.3 },
  { id: 'a-v', from: 'amp.VIN', to: 'buck.OUT+', color: 'red', carries: '5 V for the amplifier', why: 'Louder from 5 V, and kept off the servo supply so the voice doesn\'t crackle.', avoid: 'Not from the ESP32\'s 3.3 V pin: the amp can pull 0.6 A on loud bits.', volts: 5, amps: 0.6 },
  { id: 'a-g', from: 'amp.GND', to: 'buck.OUT-', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
  { id: 'a-bclk', from: 'amp.BCLK', to: 'esp32.D26', color: 'yellow', carries: 'I²S bit clock (to the amp)', why: 'A second I²S bus just for the speaker.', volts: 3.3 },
  { id: 'a-lrc', from: 'amp.LRC', to: 'esp32.D25', color: 'green', carries: 'I²S word select', why: 'Left/right select for the amp.', volts: 3.3 },
  { id: 'a-din', from: 'amp.DIN', to: 'esp32.D27', color: 'blue', carries: 'Sound samples (ESP32 → amp)', why: 'The amp turns these numbers into speaker movement.', volts: 3.3 },
  { id: 'b-s', from: 'talkBtn.S', to: 'esp32.D13', color: 'orange', carries: 'Push-to-talk button', why: 'Pressed = pin pulled to ground = "listen now".', volts: 3.3 },
  { id: 'b-g', from: 'talkBtn.GND', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'The button connects the pin to this.', volts: 0 },
];

// what physically makes each connection (shown on every wire)
const SOLDER18 = '18 AWG silicone wire, soldered', TRACE = 'Solder trace on the main perfboard (no loose wire)', FF20 = 'F-F jumper, 20 cm', FF10 = 'F-F jumper, 10 cm', HEADLEAD = 'F-F jumper, 20 cm, through the neck with a 5 cm slack loop';
const CONN: Record<string, string> = {
  'bat-sw': SOLDER18 + ' (XT60 plug at the battery)', 'sw-ubec': SOLDER18, 'sw-ubec2': SOLDER18, 'bat-ubec-g': SOLDER18, 'bat-ubec2-g': SOLDER18,
  'sw-buck': '22 AWG silicone wire, soldered to the buck pads', 'bat-buck-g': '22 AWG silicone wire, soldered to the buck pads',
  'ubec-a': '20 AWG, UBEC lead into the servo board\'s green screw terminal', 'ubec-a-g': '20 AWG, into the screw terminal', 'ubec-b': '20 AWG, second UBEC into board B\'s screw terminal', 'ubec-b-g': '20 AWG, into the screw terminal',
  'buck-vin': '22 AWG from the buck to a 2-pin JST-XH plug on the perfboard', 'buck-gnd': '22 AWG, same JST-XH plug',
  'esp-vcc-a': FF20 + ' (perfboard breakout pin → board A side header)', 'esp-gnd-a': FF20, 'sda-a': FF20, 'scl-a': FF20,
  'a-b-vcc': FF10 + ' (board A second header → board B)', 'a-b-gnd': FF10, 'a-b-sda': FF10, 'a-b-scl': FF10,
  'imu-vcc': FF10, 'imu-gnd': FF10, 'imu-sda': FF10, 'imu-scl': FF10,
  'so-vcc': HEADLEAD, 'so-gnd': HEADLEAD, 'so-trig': HEADLEAD, 'so-echo': HEADLEAD + ' (ECHO lands on the 1k/2k divider on the perfboard)',
  'c-v': HEADLEAD, 'c-g': HEADLEAD, 'c-tx': HEADLEAD, 'c-rx': HEADLEAD,
  'l-v': 'Laser\'s own leads + ' + HEADLEAD, 'l-d': 'Laser\'s own leads + ' + HEADLEAD, 'l-s': TRACE, 'l-g': TRACE + ' through the 220 Ω gate resistor',
  'm-v': FF10 + ' (mic board → perfboard breakout)', 'm-g': FF10, 'm-sck': FF10, 'm-ws': FF10, 'm-sd': FF10,
  'a-v': TRACE + ' (5 V rail)', 'a-g': TRACE, 'a-bclk': TRACE, 'a-lrc': TRACE, 'a-din': TRACE,
  'sp-p': 'Speaker leads (24 AWG) into the amp\'s screw terminal', 'sp-n': 'Speaker leads into the screw terminal',
  'sv-pan': 'Servo lead + 15 cm servo extension (the head turns), onto board A\'s pin row', 'sv-tilt': 'Servo lead + 15 cm servo extension, onto board A\'s pin row',
};
const connOf = (w: WireDef) => w.conn ?? CONN[w.id] ?? (w.id.startsWith('sv-') ? 'The servo\'s own lead (3-pin Dupont plug) onto the board\'s pin row' : undefined);
// every lead that goes to the moving head runs through the neck bracket's cable point, with a slack loop for pan/tilt
const NECK = ['neck.cable'];
const VIA: Record<string, string[]> = Object.fromEntries(['c-v', 'c-g', 'c-tx', 'c-rx', 'l-v', 'l-d', 'so-vcc', 'so-gnd', 'so-trig', 'so-echo', 'sv-pan', 'sv-tilt'].map(id => [id, NECK]));
const AI_WIRES: WireDef[] = [
  ...AI_WIRES_BASE.filter(w => !w.id.startsWith('t-') && !w.id.startsWith('b-')),
  { id: 'c-v', from: 'cam.5V', to: 'buck.OUT+', color: 'red', carries: '5 V for the camera board', why: 'The ESP32-S3 camera board has its own 3.3 V regulator; Wi-Fi streaming pulls ~250 mA, too much for the main ESP32\'s 3.3 V pin.', volts: 5, amps: 0.25 },
  { id: 'c-g', from: 'cam.GND', to: 'buck.OUT-', color: 'black', carries: 'Ground', why: 'Shared ground with the main ESP32, needed for the serial link.', volts: 0 },
  { id: 'c-tx', from: 'cam.U0T', to: 'esp32.RX2', color: 'green', carries: 'Camera board → main ESP32 (serial)', why: 'The camera board tells the gait brain where a target is ("turn 12°"). Both are 3.3 V, so no level shifter.', volts: 3.3 },
  { id: 'c-rx', from: 'cam.U0R', to: 'esp32.TX2', color: 'yellow', carries: 'Main ESP32 → camera board (serial)', why: 'Commands from the phone remote reach the legs through here.', volts: 3.3 },
  { id: 'l-v', from: 'laser.+', to: 'buck.OUT+', color: 'red', carries: '5 V to the laser', why: 'The MOSFET switches the − side.', volts: 5, amps: 0.03 },
  { id: 'l-d', from: 'laser.-', to: 'fet.D', color: 'black', carries: 'Laser − to the MOSFET', why: 'Low-side switch.', volts: 5, amps: 0.03 },
  { id: 'l-s', from: 'fet.S', to: 'buck.OUT-', color: 'black', carries: 'MOSFET source to ground', why: 'Current returns here.', volts: 0 },
  { id: 'sv-pan', from: 'servo.pan.plug', to: 'pcaA.CH12', color: 'orange', carries: 'Signal + 6 V + ground for the head pan servo', why: 'Board A had free channels; the code sends the pan angle on channel 12.', avoid: 'Leave a slack loop at the neck so turning the head never pulls the plug.', amps: 0.15, volts: 6 },
  { id: 'sv-tilt', from: 'servo.tilt.plug', to: 'pcaA.CH13', color: 'orange', carries: 'Signal + 6 V + ground for the head tilt servo', why: 'Channel 13 of board A: the nod angle.', avoid: 'Same slack loop as the pan lead.', amps: 0.12, volts: 6 },
  { id: 'sp-p', from: 'amp.SPK+', to: 'speaker.+', color: 'red', carries: 'Speaker +', why: 'The amp\'s screw terminal drives the speaker directly (it is a bridge output: neither side is ground).', avoid: 'Never connect either speaker wire to ground.', volts: 5 },
  { id: 'sp-n', from: 'amp.SPK-', to: 'speaker.-', color: 'black', carries: 'Speaker −', why: 'Second half of the bridge output.', volts: 5 },
  { id: 'l-g', from: 'esp32.D4', to: 'fet.G', color: 'purple', carries: 'Laser on/off (through 220 Ω; 10 kΩ pull-down to ground)', why: 'Pull-down keeps the laser off while the ESP32 boots. The code also refuses to fire unless armed and the sonar sees > 1 m clear.', volts: 3.3 },
];

export const scoutHexapod: ProjectDef = {
  id: 'scout-hexapod', name: 'Scout hexapod (camera, laser, Claude)', tagline: 'The 18-servo hexapod becomes a scout: an ESP32-S3 camera you watch on your phone, a sonar, a speaker and mic for talking to Claude, and a safety-interlocked laser pointer, all on a pan/tilt head that tracks people. Phone remote, dances and leg waves with the feet planted.',
  category: 'AI robots', level: 'Advanced', time: '4–5 weekends', brain: 'ESP32 (gait) + ESP32-S3 camera board + Claude via your phone', sensors: ['ESP32-S3 camera', 'Ultrasonic sonar', 'Microphone', 'IMU (tilt)', 'Speaker'],
  honest: 'Claude does not run on the robot. The phone page does speech-to-text, sends your words plus one camera frame to Claude (your API key stays on the phone or a laptop helper), and sends the reply back as speech. Person detection runs in the phone browser (TensorFlow.js) on the video stream, not on the ESP32. With about 0.85 kg on 20 MG90S servos, the busiest femur servo sits near 40–45% of its stall torque standing or dancing and about 85% in the tripod walk: that is the limit, so do not add weight (the armour shells push it over). The phone screen in the simulator is drawn, not a real camera render.',
  howItWorks: [
    'Two brains: the main ESP32 runs the legs (inverse kinematics + tripod gait, 50 times a second); the ESP32-S3 camera board streams video and serves the remote web page.',
    'Open the robot\'s page on your phone: live video, two joysticks, and buttons for Dance, Wave, Talk and the laser. Commands go camera board → serial → main ESP32.',
    'Body moves (dance, look) keep all six feet planted and solve every leg with IK. Wave first leans the body away from the front-right foot, so the other five carry it, then lifts that leg. Turn on "Show balance" in Run mode to see the centre of mass, the feet on the floor and the busiest servo.',
    'The camera, sonar and laser ride on a pan/tilt head (two more MG90S): it tracks a person while the legs stand still, and the body only turns when the head runs out of travel.',
    'The laser only fires when armed on the phone, for at most 2 s, only if the sonar (on the same head) sees more than 1 m clear, and never while the head is tilted up.',
    'Hold Talk: the phone listens, sends your words and a camera frame to Claude, and the reply plays from the robot\'s speaker.',
  ],
  sequence: [['You', 'Button', 'hold to talk'], ['Mic', 'ESP32', 'I²S: 16 000 samples/s for 4 s'], ['ESP32', 'Laptop', 'Wi-Fi: POST the WAV'], ['Laptop', 'AI service', 'speech → text → reply → speech'], ['AI service', 'Laptop', 'reply audio'], ['Laptop', 'ESP32', 'WAV + X-Command'], ['ESP32', 'Screen', 'SPI: mouth frames'], ['ESP32', 'Amp + speaker', 'I²S: play reply']],
  build: () => {
    const extraKg: { kg: number; at: THREE.Object3D }[] = [];
    const b = hexBuilt(extraKg);
    hideDecor(b.asm, ['head']); // the old fixed sonar bracket: the sonar moves onto the pan/tilt head
    const A = b.asm;
    const body = A.parts.find(p => p.key === 'plateBottom')!.obj.parent!;
    const P = (inst: string) => A.parts.find(p => p.inst === inst)!;
    const move = (inst: string, x: number, y: number, z: number) => { const o = P(inst).obj; o.position.set(x, y, z); rehome(A, o); return o; };
    const BODY = PETG(FILAMENT.body);
    // top plate gets two more M3 holes for the neck bracket
    { const tp = P('plateTop').obj as THREE.Mesh; tp.geometry.dispose(); tp.geometry = (hexTopPlate([[NB_SX, 9], [NB_SX, -9]]) as THREE.Mesh).geometry; }

    // ── neck: a printed bracket screwed to the front of the top plate; its nose overhangs the plate edge and the pan servo hangs from it by its tabs
    const nb = new THREE.Shape(); nb.moveTo(51, -17); nb.lineTo(83, -17); nb.lineTo(83, 24.5); nb.lineTo(51, 24.5); nb.closePath();
    nb.holes.push(rotRectHole(NX, 5.3, 13, 23.6, 0), circleHole(NB_SX, 9, 1.65), circleHole(NB_SX, -9, 1.65), circleHole(NX, -8.35, 1.1), circleHole(NX, 18.95, 1.1));
    const neck = group('neckBracket', new THREE.Mesh(exXZ(nb, 3, yTop), BODY), box(17.4, 8, 2.5, BODY, [73.3, yTop - 4, -15.75], 0.5), box(17.4, 8, 2.5, BODY, [73.3, yTop - 4, 23.25], 0.5));
    pins(neck, { cable: [NX - 13, yTop + 7, -9] });
    A.add(body, 'neckBracket', neck, 12, [40, 40, 0], 'neck');
    [9, -9].forEach((z, k) => { const sc = screwMesh(10, 'M3'); sc.position.set(NB_SX, yTop + 3, z); A.add(body, 'm3screw', sc, 12, [40, 60, 0], 'neck.screw' + k); });
    const ps = servo('MG90S'); orient(ps, [0, 0, 1], [0, 1, 0]); ps.position.set(NX, TS, 0);
    A.add(body, 'mg90s', ps, 12, [40, -30, 0], 'servo.pan'); servoTabScrews(A, ps, 'MG90S', 12, 'servo.pan', false);
    const pan = new THREE.Group(); pan.position.set(NX, TS + 3.5 + SERVO.MG90S.spline, 0); body.add(pan);
    const hP = horn(16); hP.position.y = 1.8; hP.rotation.y = Math.PI / 2; A.add(pan, 'horn', hP, 12, [40, 20, 0], 'horn.pan');
    // pan yoke: plate on the pan horn + two cheeks; the tilt servo lies on it, screwed through its tabs into the cheeks
    const yoke = group('panYoke', box(34, 2.5, 26, BODY, [3, 4.85, 0], 0.8), box(4.9, 12.2, 2.5, BODY, [16.55, 12.2, 9.25], 0.4), box(4.9, 12.2, 2.5, BODY, [-11.15, 12.2, 9.25], 0.4));
    A.add(pan, 'panYoke', yoke, 12, [40, 40, 0], 'yoke');
    const tsv = servo('MG90S'); orient(tsv, [-1, 0, 0], [0, 0, 1]); tsv.position.set(8, 12.2, 11.35);
    A.add(pan, 'mg90s', tsv, 12, [40, 60, 0], 'servo.tilt'); servoTabScrews(A, tsv, 'MG90S', 12, 'servo.tilt', false);
    const idl = cyl(2.5, 10.5, mat(0xb9bec4, { metal: 0.8, rough: 0.3 }), [0, 0, 0], 16); idl.rotation.x = Math.PI / 2; idl.position.set(8, 12.2, -16.6);
    A.add(pan, 'idlerPin', group('idler', idl), 12, [40, 60, -20], 'idler');
    const tilt = new THREE.Group(); tilt.position.set(8, 12.2, 0); pan.add(tilt);
    const hT = horn(16); hT.rotation.x = Math.PI / 2; hT.position.z = 18.25 + 1.8; A.add(tilt, 'horn', hT, 12, [40, 60, 20], 'horn.tilt');
    // head frame: two arms (one on the tilt horn, one on the idler pin) and a face plate with two slots for the camera's header pins
    const fs = new THREE.Shape(); fs.moveTo(-24.35, -25); fs.lineTo(24.35, -25); fs.lineTo(24.35, 25); fs.lineTo(-24.35, 25); fs.closePath();
    for (const dy of [-11.4, 11.4]) { const h = new THREE.Path(); h.moveTo(-11, CAMY + dy - 1.6); h.lineTo(11, CAMY + dy - 1.6); h.lineTo(11, CAMY + dy + 1.6); h.lineTo(-11, CAMY + dy + 1.6); h.closePath(); fs.holes.push(h); }
    const fg = new THREE.ExtrudeGeometry(fs, { depth: 3, bevelEnabled: false }); fg.rotateY(Math.PI / 2); fg.translate(FACE - 3, 0, 0);
    const frame = group('headFrame', new THREE.Mesh(fg, BODY), box(30, 16, 2.5, BODY, [7, 0, 23.1], 0.6), box(30, 16, 2.5, BODY, [7, 0, -23.1], 0.6));
    A.add(tilt, 'headFrame', frame, 12, [60, 60, 0], 'headFrame');
    // the sonar (and its spacers and screws) moves from the old fixed bracket onto the face, below the camera
    const so0 = P('sonar').obj.position.clone();
    A.parts.filter(p => p.inst === 'sonar' || p.inst?.startsWith('sonar.')).forEach(p => { p.obj.position.add(new THREE.Vector3(NX + 8 + FACE + 3, TS + 6.9 + 12.2 - 14, 0).sub(so0)); tilt.attach(p.obj); rehome(A, p.obj); });
    const cam = esp32cam(); orient(cam, [0, 0, 1], [1, 0, 0]); cam.position.set(FACE, CAMY, 0); A.add(tilt, 'esp32cam', cam, 13, [60, 80, 0], 'cam');
    // laser in a clip on the outside of the tilt-horn arm, parallel to the camera lens
    const clip = group('clip', box(10, 1.5, 7, BODY, [17, LY - 3.75, 27.85], 0.4), box(10, 1.5, 7, BODY, [17, LY + 3.75, 27.85], 0.4), box(10, 9, 1.4, BODY, [17, LY, 25.05], 0.4));
    A.add(tilt, 'laserClip', clip, 13, [40, 60, 30], 'laser.clip');
    const lz = new THREE.Group(); lz.add(cyl(3, 14, mat(0xc9a14a, { metal: 0.8, rough: 0.3 }), [17, LY, LZ], 16).rotateZ(Math.PI / 2), cyl(1.4, 0.4, mat(0xff2a2a, { emissive: 0x330000 }), [24.2, LY, LZ], 12).rotateZ(Math.PI / 2)); lz.userData.fit = true;
    pins(lz, { '+': [10, LY + 1, LZ], '-': [10, LY - 1, LZ] });
    A.add(tilt, 'laserModule', lz, 13, [60, 60, 30], 'laser');
    // pan + tilt servo leads plug into free channels 12 and 13 of board A
    { const pA = P('pcaA').obj; for (const ch of [12, 13]) { const bq = Math.floor(ch / 4), k = ch % 4; pA.add(box(2.5, 14, 7.6, mat(0x151515, { rough: 0.6 }), [-21 + bq * 13.5 + (k - 1.5) * 2.54, 1.6 + 0.6 + 7, 4.5 + 2.54], 0.2)); } }

    // masses the balance overlay adds: neck bracket + pan servo (fixed), yoke + tilt servo (turns), head frame + camera + sonar + laser (turns and nods), speaker + amp + mic (body)
    A.root.userData.extraKg = extraKg; // projects built on top (armour) add their own masses here
    extraKg.push({ kg: 0.022, at: ps }, { kg: 0.019, at: pan }, { kg: 0.034, at: tilt }, { kg: 0.016, at: body });
    // ── power: a second 6 V UBEC (one per servo board) under the bottom plate, mirroring the first; a 2200 mAh pack replaces the 1500
    const ub2 = ubec('UBEC 6V 5A'); ub2.position.set(0, -4.5, 33); A.add(body, 'ubec', ub2, 1, [0, -100, 20], 'ubec2');
    { const old = P('lipo'); const lp = lipo2s('2S 7.4V 2200mAh 25C'); lp.position.copy(old.obj.position); old.obj.parent!.remove(old.obj); A.parts.splice(A.parts.indexOf(old), 1); A.add(body, 'lipo', lp, old.step, old.ex.toArray() as [number, number, number], 'lipo'); }
    // ── main ESP32 perfboard (the hexapod's carrier): the IMU and divider shuffle over to make room for the amp, and the laser MOSFET joins
    const crg = P('esp32.perf').obj.parent!;
    move('mpu', 26, P('mpu').obj.position.y, -12.5); move('mpu.socket', 33, 1.6, -6);
    move('esp32.r1k', 21, 1.6, -12); move('esp32.r2k', 21, 1.6, 2);
    const amp = max98357(); amp.position.set(33, 1.6 + 8.5, 10.5); pins(amp, { 'SPK+': [-1.5, 7.6, -9], 'SPK-': [1.5, 7.6, -9] }); A.add(crg, 'max98357', amp, 13, [0, 60, 20], 'amp');
    const as = socketMesh(7); as.position.set(33, 1.6, 18.1); A.add(crg, 'socket', as, 13, [0, 40, 20], 'amp.socket');
    const fet = mosfet(); fet.rotation.x = Math.PI / 2; fet.position.set(-39, 1.6 + 2.3, -20); A.add(crg, 'mosfet', fet, 13, [0, 50, -20], 'fet');
    const rg = resistorFlat(220); rg.position.set(-38.5, 1.6, 4); A.add(crg, 'resistor', rg, 13, [0, 50, 0], 'fet.rGate');
    const rp = resistorFlat(10000); rp.position.set(-38.5, 1.6, -0.5); A.add(crg, 'resistor', rp, 13, [0, 50, 0], 'fet.rPull');

    // ── microphone on its own little perfboard at the front of the deck, far from the speaker
    const mc = inmp441(); mc.position.set(45, 0, 0); A.add(body, 'inmp441', mc, 13, [30, 60, 0], 'mic');
    carrier(A, body, mc, deckY + 2.4, 13, { size: [17.78, 17.78], stand: 3, rows: [{ n: 6, x: 0, z: 5 }], name: 'mic', ex: [30, 40, 0] });

    // ── speaker on a printed L-bracket at the back edge of the top plate, firing backwards
    A.add(body, 'speakerBracket', group('spkBr', box(7, 2.5, 24, BODY, [-58.5, yTop + 1.25, -25], 0.5), box(2.5, 26, 24, BODY, [-60.75, yTop + 13, -25], 0.5)), 13, [-40, 30, -20], 'spkBracket');
    const sp = speaker(24); sp.rotation.z = Math.PI / 2; sp.position.set(-62, yTop + 14, -25); pins(sp, { '+': [2, 0, -6], '-': [2, 0, 6] }); A.add(body, 'speaker', sp, 13, [-60, 30, -20], 'speaker');
    // ── the phone remote (a prop beside the robot): camera feed, detections, sonar distance, laser state
    const props = new THREE.Group();
    const phone = new THREE.Group(); phone.position.set(170, 0, 170); phone.rotation.y = -0.6; props.add(phone);
    phone.add(box(80, 160, 9, mat(0x1b1c1f, { rough: 0.4 }), [0, 80, 0], 8), box(40, 4, 40, mat(0x2b2d33), [0, 2, 10], 2));
    phone.children[0].rotation.x = -0.25;
    const scrM = new THREE.Mesh(new THREE.PlaneGeometry(72, 150), new THREE.MeshBasicMaterial({ color: 0x000000 })); scrM.position.set(0, 80, 4.7); scrM.rotation.x = -0.25; scrM.position.z += 0; phone.add(scrM);
    const feed = screenTexture(scrM, 288, 600);
    // laser beam: shown only while firing
    // neon laser: white-hot core, two additive red glow sleeves, a glowing dot where it lands (+ a small red light), and an aperture flare
    const ADD = (c: number, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
    const beamCyl = (r: number, m: THREE.Material) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 12, 1, true), m); c.rotation.z = Math.PI / 2; return c; };
    const glowTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,80,80,0.95)'); gr.addColorStop(0.5, 'rgba(255,20,20,0.28)'); gr.addColorStop(1, 'rgba(255,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })();
    const flare = (sz: number) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); sp.scale.set(sz, sz, 1); return sp; };
    const beam = new THREE.Group(); beam.visible = false; tilt.add(beam);
    const core = beamCyl(0.32, ADD(0xfff1f1, 1)), glow1 = beamCyl(1.1, ADD(0xff2a2a, 0.55)), glow2 = beamCyl(3.2, ADD(0xff1010, 0.13));
    const spot = flare(26), muzzle = flare(16); const spotLight = new THREE.PointLight(0xff2020, 0, 180, 1.6);
    beam.add(core, glow1, glow2, spot, muzzle, spotLight); muzzle.position.set(24.6, LY, LZ);
    beam.traverse(o => { o.userData.noPhys = true; });
    const base = b.run;
    let talkN = 0, t0 = -99, q = 0, fireN = 0, fireT = -99, panA = 0, tiltA = 0, hudLine = '';
    A.root.userData.hud = () => [hudLine];
    const PAN_MAX = 0.8, TILT_UP = 0.35, TILT_DN = -0.3; // rad: servo travel the head frame clears
    const draw = (t: number, dist: number, armed: boolean, firing: boolean, refused: boolean, chat: string, off = Math.sin(t * 0.6) * 0.5) => {
      const { g, tex } = feed; const W = 288, H = 600;
      g.fillStyle = '#0b0d10'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#e8eef5'; g.font = 'bold 18px sans-serif'; g.fillText('SCOUT · live', 14, 30);
      // camera view (stylised): floor grid moving with the walk, a detected person box that drifts
      const vx = 14, vy = 46, vw = W - 28, vh = 200;
      const gr = g.createLinearGradient(0, vy, 0, vy + vh); gr.addColorStop(0, '#30404f'); gr.addColorStop(0.5, '#4b5a63'); gr.addColorStop(1, '#6b5d4c'); g.fillStyle = gr; g.fillRect(vx, vy, vw, vh);
      g.strokeStyle = 'rgba(255,255,255,0.15)'; for (let k = 0; k < 8; k++) { const y = vy + vh * 0.55 + ((k * 14 + t * 30) % (vh * 0.45)); g.beginPath(); g.moveTo(vx, y); g.lineTo(vx + vw, y); g.stroke(); }
      const px = vx + vw / 2 + Math.max(-1, Math.min(1, off / 0.5)) * 110, pw = 46 + 30 * (1.6 / Math.max(0.4, dist));
      g.fillStyle = '#c9b48f'; g.fillRect(px - pw * 0.25, vy + 70, pw * 0.5, 110); g.beginPath(); g.arc(px, vy + 60, pw * 0.22, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#38e07b'; g.lineWidth = 2; g.strokeRect(px - pw * 0.5, vy + 40, pw, 145); g.fillStyle = '#38e07b'; g.font = '12px monospace'; g.fillText(`person 0.91  ${dist.toFixed(1)} m`, px - pw * 0.5, vy + 36);
      g.strokeStyle = '#ffffffaa'; g.beginPath(); g.moveTo(vx + vw / 2 - 10, vy + vh / 2); g.lineTo(vx + vw / 2 + 10, vy + vh / 2); g.moveTo(vx + vw / 2, vy + vh / 2 - 10); g.lineTo(vx + vw / 2, vy + vh / 2 + 10); g.stroke();
      if (firing) { g.fillStyle = '#ff3030'; g.beginPath(); g.arc(vx + vw / 2, vy + vh / 2, 4, 0, Math.PI * 2); g.fill(); }
      // HUD
      g.font = '14px sans-serif'; g.fillStyle = '#9fb3c8';
      g.fillText(`Sonar ${dist.toFixed(2)} m`, 14, 272); g.fillText(`Laser ${armed ? (firing ? 'FIRING' : 'armed') : 'safe'}${refused ? ' · blocked < 1 m' : ''}`, 14, 294);
      g.fillStyle = '#e8eef5'; g.font = '13px sans-serif'; const words = chat.split(' '); let line = '', y = 322; for (const w of words) { if (g.measureText(line + w).width > W - 28) { g.fillText(line, 14, y); y += 18; line = ''; } line += w + ' '; } g.fillText(line, 14, y);
      // joysticks and buttons
      for (const [cx, lbl] of [[72, 'MOVE'], [216, 'TURN']] as const) { g.strokeStyle = '#3b4655'; g.lineWidth = 3; g.beginPath(); g.arc(cx, 470, 46, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#5b6b80'; g.beginPath(); g.arc(cx + (lbl === 'MOVE' ? 0 : Math.sin(t) * 10), 470, 18, 0, Math.PI * 2); g.fill(); g.fillStyle = '#9fb3c8'; g.fillText(lbl, cx - 18, 536); }
      ['DANCE', 'WAVE', 'TALK', armed ? 'FIRE' : 'ARM'].forEach((l, k) => { g.fillStyle = l === 'FIRE' ? '#a12a2a' : '#2a3442'; g.fillRect(14 + k * 67, 556, 61, 30); g.fillStyle = '#e8eef5'; g.font = '12px sans-serif'; g.fillText(l, 22 + k * 67, 576); });
      tex.needsUpdate = true;
    };
    const run: RunHooks = {
      controls: [{ id: 'phone', label: 'Show the phone remote prop', kind: 'toggle', value: 0 }, { id: 'neon', label: 'Neon laser glow', kind: 'toggle', value: 1 }, { id: 'track', label: 'Head tracks the person', kind: 'toggle', value: 1 }, { id: 'scan', label: 'Head scans (when not tracking)', kind: 'toggle', value: 0 }, { id: 'talk', label: 'Ask Claude something', kind: 'button', value: 0 }, { id: 'arm', label: 'Arm the laser', kind: 'toggle', value: 0 }, { id: 'fire', label: 'Fire laser (2 s)', kind: 'button', value: 0 }, ...(base.controls ?? []).map(c => c.id === 'walk' ? { ...c, value: 0 } : c)],
      rest: () => { base.rest?.(); t0 = -99; fireT = -99; panA = tiltA = 0; pan.rotation.y = 0; tilt.rotation.z = 0; beam.visible = false; draw(0, 1.8, false, false, false, ''); },
      frame: (s0) => {
        let s = s0;
        props.visible = (s.params.phone ?? 0) > 0;
        const P = { ...s.params, fire: s.params.fire + remote.fire, talk: s.params.talk + (remote.pulses.talk ?? 0), arm: remote.connected() ? (remote.arm ? 1 : 0) : s.params.arm };
        s = { ...s, params: P };
        if (s.params.talk !== talkN) { talkN = s.params.talk; t0 = s.t; q = (q + 1) % CHAT.length; }
        if (s.params.fire !== fireN) { fireN = s.params.fire; fireT = s.t; }
        const e = s.t - t0, [ask, ans] = CHAT[q];
        const walkCmd = q === 1 && e > 5 && e < 14;
        const r = base.frame({ ...s, params: { ...s.params, walk: s.params.walk || walkCmd ? 1 : 0 } });
        const dist = 0.6 + 1.4 * (0.5 + 0.5 * Math.sin(s.t * 0.25));
        // the person walks left/right in front (bearing in rad, + = robot's left) and is ~0.3 m "taller" than the lens when close
        const bearing = Math.sin(s.t * 0.6) * 0.9, elev = Math.atan2(0.15, dist);
        const mode = s.params.track > 0 ? 1 : s.params.scan > 0 ? 2 : 0;
        let wantPan = 0, wantTilt = 0;
        const manual = remote.connected() && remote.head.manual && performance.now() - remote.head.at < 3000;
        if (manual) { wantPan = remote.head.pan * PAN_MAX; wantTilt = remote.head.tilt > 0 ? remote.head.tilt * TILT_UP : -remote.head.tilt * TILT_DN; }
        else if (mode === 1) { wantPan = bearing; wantTilt = elev; }
        else if (mode === 2) { wantPan = Math.sin(s.t * 0.7) * PAN_MAX; wantTilt = -0.12; }
        // servo speed limit (MG90S ≈ 0.1 s / 60° unloaded; we command a gentler 3 rad/s) and travel limits
        const step = 3 * s.dt;
        panA += Math.max(-step, Math.min(step, Math.max(-PAN_MAX, Math.min(PAN_MAX, wantPan)) - panA));
        tiltA += Math.max(-step, Math.min(step, Math.max(TILT_DN, Math.min(TILT_UP, wantTilt)) - tiltA));
        pan.rotation.y = panA; tilt.rotation.z = tiltA;
        const wants = s.t - fireT < 2, armed = s.params.arm > 0, tooHigh = tiltA > 0.12;
        const firing = wants && armed && dist > 1 && !tooHigh, refused = wants && armed && (dist <= 1 || tooHigh);
        beam.visible = firing && (s.params.neon ?? 1) > 0;
        if (beam.visible) {
          const L = dist * 1000, fl = 0.85 + 0.15 * Math.sin(s.t * 47) * Math.sin(s.t * 13);
          for (const c of [core, glow1, glow2]) { c.scale.set(1, L, 1); c.position.set(24.4 + L / 2, LY, LZ); }
          (glow1.material as THREE.MeshBasicMaterial).opacity = 0.5 * fl; (glow2.material as THREE.MeshBasicMaterial).opacity = 0.12 * fl;
          spot.position.set(24.4 + L, LY, LZ); spot.scale.setScalar(24 + 6 * fl); spotLight.position.copy(spot.position); spotLight.intensity = 2.5e3 * fl; muzzle.scale.setScalar(14 * fl);
        }
        let chat = '', status = '';
        if (e < 2.4) { chat = `You: "${ask}"`; status = `Listening… "${ask}"`; }
        else if (e < 5) { chat = 'Sending your words + one camera frame to Claude…'; status = 'Thinking: words and a photo go to Claude through the phone'; }
        else if (e < 9) { chat = `Claude: "${ans}"`; status = `"${ans}"`; }
        draw(s.t, dist, armed, firing, refused, chat, bearing - panA);
        hudLine = `head ${(panA * 57.3).toFixed(0)}°/${(tiltA * 57.3).toFixed(0)}° · ${dist.toFixed(2)} m · ${firing ? 'LASER' : armed ? 'armed' : 'safe'}`;
        if (wants && !armed) return { status: 'Laser is not armed: flip "Arm the laser" first', load: r.load };
        if (refused) return { status: tooHigh ? 'Laser blocked: the head is tilted up (it never fires above level, so it cannot reach eye height)' : `Laser blocked: sonar says something is ${dist.toFixed(2)} m away (needs > 1 m)`, load: r.load };
        if (firing) return { status: `Laser on (1 mW, Class 2) · target ${dist.toFixed(2)} m · auto-off in ${(2 - (s.t - fireT)).toFixed(1)} s`, load: r.load };
        if (status) return { status, load: 0.6 };
        if (t0 < 0 && mode > 0 && /^Standing/.test(r.status)) return { status: mode === 1 ? `Tracking: head pan ${(panA * 57.3).toFixed(0)}°, tilt ${(tiltA * 57.3).toFixed(0)}° · the person stays in the crosshair while the legs stand still` : mode === 2 ? `Scanning: head sweeps ±${(PAN_MAX * 57.3).toFixed(0)}°, sonar and camera look around` : r.status, load: r.load };
        return r;
      },
    };
    return { ...b, run, props };
  },
  parts: {
    ...HEX_PARTS,
    mg90s: { ...HEX_PARTS.mg90s, qty: 20 },
    wiringKit: { name: 'Wires and connectors', cat: 'hardware', qty: 1, what: '14 × F-F jumper 20 cm, 14 × F-F jumper 10 cm, 2 × 15 cm servo extension leads, 1 m 18 AWG silicone wire (red + black), 0.5 m 20 AWG, 0.5 m 22 AWG, 1 × XT60 pair, 1 × 2-pin JST-XH pair, 2 × 40-pin female header strips, 1 × 40-pin male header strip.', why: 'Every wire on the robot, by type: hover any wire to see which one it is.', without: 'Nothing connects.' },
    horn: { ...HEX_PARTS.horn, qty: 20 },
    m2screw: { ...HEX_PARTS.m2screw, qty: 40 },
    esp32cam: { logic: 3.3, name: 'ESP32-S3 camera board (OV2640/OV3660)', cat: 'sensor', what: 'A second ESP32 with a camera; it streams video (MJPEG) to your phone over Wi-Fi.', why: 'The gait brain stays busy with 18 servos at 50 Hz; a separate camera brain keeps the legs smooth while it streams.', without: 'No video, no "what do you see?".', spot: 'On the head\'s face plate above the sonar; its header pins poke through two slots and F-F jumper leads plug onto them behind the face.', amps: 0.25, rail: 'logic' },
    laserModule: { name: 'Laser pointer module (1 mW, Class 2, red)', cat: 'motor', what: 'A tiny 5 V laser diode with a lens.', why: 'The "shooter": it marks what the head is looking at.', without: 'Nothing to point with.', spot: 'In a clip on the outside of the head\'s right arm, parallel to the camera lens.', amps: 0.03, rail: 'logic' },
    laserClip: { name: 'Laser clip', cat: 'printed', what: 'U-clip glued to the head arm.', why: 'Holds the laser parallel to the camera so the dot lands on the crosshair.', without: '...', printed: { material: 'PETG', infill: '40%', time: '10 m' } },
    mosfet: { name: 'IRLZ44N MOSFET (laser switch)', cat: 'power', what: 'Logic-level switch lying flat on the main perfboard, with a 220 Ω gate resistor and a 10 kΩ pull-down beside it.', why: 'Lets the ESP32 switch the laser; the pull-down keeps it off while the ESP32 boots.', without: 'The laser could flash on during power-up.' },
    inmp441: { logic: 3.3, name: 'INMP441 microphone', cat: 'sensor', what: 'A digital microphone that sends sound as numbers.', why: 'Digital (I²S) means no noise from the servo wires gets into your voice.', without: 'It can\'t hear you.', spot: 'In a 6-pin socket on a small perfboard at the front of the deck, as far from the speaker as the body allows.', specs: [['Bus', 'I²S'], ['Power', '3.3 V']], amps: 0.0014, rail: '3v3' },
    max98357: { logic: 3.3, tol5: true, vin: [2.5, 5.5], peakAmps: 0.7, name: 'MAX98357A amplifier', cat: 'power', what: 'Turns sound numbers into a signal strong enough to move a speaker.', why: 'The ESP32 pins are far too weak to drive a speaker directly.', without: 'Silence.', spot: 'In a 7-pin socket on the main perfboard, next to the IMU.', specs: [['Bus', 'I²S'], ['Output', '~3 W into 4 Ω']], amps: 0.02, runAmps: 0.4, rail: 'logic' },
    speaker: { name: 'Small speaker (24 mm, 4–8 Ω)', cat: 'hardware', what: 'A paper cone pushed by a magnet.', why: 'Its voice.', without: 'Silence.', spot: 'On a printed L-bracket at the back edge of the top plate, firing backwards: as far from the mic as possible.' },
    speakerBracket: { name: 'Speaker bracket', cat: 'printed', what: 'Small L-bracket taped/screwed to the back of the top plate.', why: 'Holds the speaker upright at the tail.', without: 'Nowhere to put it.', printed: { material: 'PETG', infill: '30%', time: '15 m' } },
    neckBracket: { name: 'Neck bracket', cat: 'printed', what: '3 mm plate screwed to the front of the top plate with two M3 screws; its nose overhangs the plate edge and the pan servo hangs from it by its tabs. Two ribs underneath stiffen the overhang.', why: 'Carries the whole head (about 60 g) and gives the head cables a fixed tie point.', without: 'No head.', printed: { material: 'PETG', infill: '50%', time: '35 m' } },
    panYoke: { name: 'Pan yoke', cat: 'printed', what: 'Plate on the pan servo horn with two cheeks: the tilt servo lies on it, screwed through its tabs into the cheeks.', why: 'Turns the whole head left and right.', without: 'The head can only nod.', printed: { material: 'PETG', infill: '50%', time: '25 m' } },
    headFrame: { name: 'Head frame', cat: 'printed', what: 'Face plate plus two arms: one arm bolts to the tilt horn, the other turns on the idler pin.', why: 'Supported on both sides, so the tilt servo carries the weight, not just its shaft.', without: 'The head would sag on one side.', printed: { material: 'PETG', infill: '35%', time: '45 m' } },
    idlerPin: { name: 'Idler pin (M3 shoulder bolt)', cat: 'hardware', what: 'A smooth pin on the back of the tilt servo, in line with its shaft.', why: 'The second head arm turns on it.', without: 'All the head load hangs on the servo shaft.' },
  },
  nameOf: hexNameOf,
  wireLift: 6, // leads stay under the armour shell's roof
  rails: [
    { id: 'batt', name: 'Battery (2S LiPo 2200 mAh 25C)', volts: 7.4, capA: 55, from: '', kind: 'battery', cells: 2, mAh: 2200 },
    { id: 'servo', name: 'Servo power (2 × UBEC 6 V 5 A, one per servo board)', volts: 6, capA: 10, from: 'batt', kind: 'ubec', peakA: 15, vinMax: 25 },
    { id: 'logic', name: 'Logic 5 V (buck)', volts: 5, capA: 2, from: 'batt', kind: 'buck', vinMax: 28 },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'logic', kind: 'linear', dropout: 1.1 },
  ],
  wires: [...hexBaseWires.map(w => w.id === 'ubec-b' ? { ...w, from: 'ubec2.OUT+', carries: '6 V servo power for the left legs (second UBEC)', why: 'Each servo board gets its own 5 A UBEC: 20 MG90S can pull 4–8 A, more than one 5 A UBEC gives.' } : w.id === 'ubec-b-g' ? { ...w, from: 'ubec2.OUT-' } : w),
    { id: 'sw-ubec2', awg: 18, from: 'rocker.2', to: 'ubec2.IN+', color: 'red', carries: '7.4 V into the second servo regulator', why: 'Both UBECs hang off the switched battery +.', amps: 2.3, volts: 7.4 } as WireDef,
    { id: 'bat-ubec2-g', awg: 18, from: 'lipo.-', to: 'ubec2.IN-', color: 'black', carries: 'Ground', why: 'Return path for the second UBEC.', volts: 0 } as WireDef,
    ...servoWires, ...AI_WIRES].map(w => ({ ...w, ...(VIA[w.id] ? { via: VIA[w.id] } : {}), conn: connOf(w) })),
  steps: [
    { title: 'Start from the walking hexapod', say: 'Build the 18-servo hexapod body, legs, power and servo boards first (see that project).', why: 'Walking is the hard part. The AI is added on top without touching it.', add: ['plateBottom', 'servo.*.coxa', 'screw.*', 'hornScrew', 'standoff21', 'plateScrewB.*', 'plateTop', 'plateScrew.*', 'horn.*.coxa', 'horn.*.femur', 'horn.*.tibia', 'coxa', 'servo.*.femur', 'femur', 'servo.*.tibia', 'tibia', 'foot', 'lipo', 'strap', 'rocker', 'ubec', 'buck', 'pca9685'] },
    { title: 'Power and servo boards', say: 'Battery (2S 2200 mAh) → switch → two 6 V UBECs, one per servo board, and a 5 V buck for the brains. Thick silicone wire on every power path.', why: '20 MG90S servos pull about 4 A walking and 8 A or more in bursts: too much for one 5 A UBEC. Two share the load and share a ground.', careful: 'Jumper wires carry about 1 A: never use them on the battery or servo power.', add: ['ubec2'], wires: ['bat-sw', 'sw-ubec', 'sw-ubec2', 'sw-buck', 'bat-ubec-g', 'bat-ubec2-g', 'bat-buck-g', 'ubec-a', 'ubec-a-g', 'ubec-b', 'ubec-b-g'] },
    { title: 'Brain, bus and servos', say: 'ESP32 on the deck, the I²C bus to both boards and the tilt sensor, all 18 servos plugged in.', why: 'This is the plain hexapod, finished.', add: ['standoff20', 'deck', 'esp32', 'mpu6050'], wires: ['buck-vin', 'buck-gnd', 'esp-vcc-a', 'esp-gnd-a', 'sda-a', 'scl-a', 'a-b-vcc', 'a-b-gnd', 'a-b-sda', 'a-b-scl', 'imu-vcc', 'imu-gnd', 'imu-sda', 'imu-scl', ...servoWires.map(w => w.id)] },
    { title: 'Bench test on a breadboard first', say: 'Before anything goes in the robot: ESP32, one servo board, one servo, the sonar and the laser with its MOSFET on a breadboard. Male–male jumpers between breadboard holes, male–female from the breadboard to modules. Run each test sketch.', why: 'Finding a wrong pin on a breadboard takes a minute; finding it inside a finished robot takes an evening.', careful: 'A breadboard is for the bench only. On a walking robot the spring contacts shake loose, so the final circuit goes on perfboard with female headers.', power: true },
    { title: 'Neck: bracket and pan servo', say: 'Screw the neck bracket to the front of the top plate (2 × M3). The pan servo drops into its cut-out and hangs by its tabs: two M2 screws up through the tabs into the bracket. Plug its lead into channel 12 of board A.', why: 'The bracket overhangs the plate edge so the head can turn without hitting the deck.', careful: 'Centre the servo (90°) before fitting the horn, so the head looks straight ahead at mid-travel.', add: ['neck', 'servo.pan'], wires: ['sv-pan'] },
    { title: 'Head: yoke, tilt servo and frame', say: 'Pan horn, then the yoke on it. The tilt servo lies on the yoke, screwed through its tabs into the two cheeks. The head frame: one arm on the tilt horn, the other on the idler pin. Tilt lead to channel 13.', why: 'Supported on both sides, the head\'s weight sits on the yoke, not on one servo shaft.', careful: 'Leave a 5 cm slack loop of every head lead at the neck, then tie it to the bracket. The head turns ±45° and nods −17° to +20°.', add: ['horn.pan', 'yoke', 'servo.tilt', 'idler', 'horn.tilt', 'headFrame'], wires: ['sv-tilt'] },
    { title: 'Sonar on the face', say: 'The HC-SR04 screws to the bottom of the face plate on nylon spacers. 5 V, ground, TRIG to GPIO18; ECHO comes back through the 1 kΩ / 2 kΩ divider on the main board.', why: 'It turns with the camera, so the distance it reads is to whatever the camera is looking at.', careful: 'ECHO is 5 V: never straight into an ESP32 pin.', add: ['sonar'], wires: hexBaseWires.filter(w => w.id.startsWith('so-')).map(w => w.id) },
    { title: 'Camera brain', say: 'ESP32-S3 camera board on the face above the sonar; its pins come through the two slots. F-F jumper leads plug onto them behind the face: 5 V and ground from the buck, plus a 2-wire serial link to the main ESP32.', why: 'Two brains: the camera streams to your phone while the main ESP32 keeps 20 servos smooth.', add: ['cam'], wires: ['c-v', 'c-g', 'c-tx', 'c-rx'] },
    { title: 'Laser and its switch', say: 'Laser in its clip on the head\'s right arm, parallel to the lens. On the main perfboard: IRLZ44N lying flat, 220 Ω from GPIO4 to its gate, 10 kΩ from gate to ground. The MOSFET switches the laser\'s − side.', why: 'Parallel to the camera, so the red dot lands on the crosshair.', careful: 'Class 2 (≤ 1 mW) only. Fires only when armed from the phone, for at most 2 s, only if the sonar sees more than 1 m clear, and never while the head is tilted up.', add: ['laser.clip', 'laser', 'fet', 'fet.rGate', 'fet.rPull'], wires: ['l-v', 'l-d', 'l-s', 'l-g'] },
    { title: 'Ears', say: 'The INMP441 microphone plugs into a 6-pin socket on a small perfboard at the front of the deck: power plus three I²S wires.', why: 'It\'s digital, so motor noise can\'t sneak into the recording.', careful: 'Tie L/R to ground, or it sends silence.', add: ['mic'], wires: ['m-v', 'm-g', 'm-sck', 'm-ws', 'm-sd'], code: [[8, 8], [25, 26]] },
    { title: 'Voice', say: 'The MAX98357A plugs into a 7-pin socket on the main perfboard. 5 V from the buck, three I²S wires; its screw terminal drives the speaker on the tail bracket.', why: 'Speaker at the tail, mic at the front: the robot doesn\'t hear itself.', careful: 'Power the amp from 5 V, not from the ESP32\'s 3.3 V pin. Neither speaker wire goes to ground.', add: ['amp', 'amp.socket', 'spkBracket', 'speaker'], wires: ['a-v', 'a-g', 'a-bclk', 'a-lrc', 'a-din', 'sp-p', 'sp-n'], code: [[27, 28]] },
    { title: 'Wi-Fi and the helper program', say: 'Put your Wi-Fi name and your laptop\'s address in the code, start the helper program on the laptop, upload.', why: 'The ESP32 is too small to run an AI model. The laptop (and an AI service) does the thinking.', careful: 'Keep the API key on the laptop, never in the robot\'s code.', power: true, code: [[10, 12], [30, 31]] },
    { title: 'Talk to it', say: 'Hold TALK on the phone, ask a question, let go. It listens, thinks, then answers from the speaker.', why: 'Record → send → wait → play. The wait is the AI working far away.', power: true, code: [[37, 51]] },
  ],
  code: {
    file: 'talking_hexapod.ino', lines: [
      L('#include <WiFi.h>', 'Connects to your Wi-Fi.'),
      L('#include <HTTPClient.h>', 'Sends the recording to the laptop and gets the answer.'),
      L('#include <ESP_I2S.h>', 'Sound in and out (ESP32 Arduino core 3.x).'),
      L('#include <TFT_eSPI.h>', 'Draws on the round screen. Set GC9A01 + these pins in its User_Setup.h.'),
      L('#include "legs.h"', 'The walking code from the hexapod project, unchanged.'),
      L(''),
      L('TFT_eSPI tft;'),
      L('I2SClass mic, spk;', 'Two separate sound buses: one in, one out.'),
      L('const int BTN = 13;'),
      L('const char* WIFI = "your-wifi";', 'Your network name…'),
      L('const char* PASS = "your-password";', '…and password.'),
      L('const char* HELPER = "http://192.168.1.50:8000/talk";', 'Your laptop\'s address, running the helper program.'),
      L(''),
      L('void face(int mode) {', '0 idle · 1 listening · 2 thinking · 3 talking.'),
      L('  tft.fillScreen(TFT_BLACK);'),
      L('  tft.fillEllipse(80, 100, 18, 26, TFT_CYAN);', 'Left eye.'),
      L('  tft.fillEllipse(160, 100, 18, 26, TFT_CYAN);', 'Right eye.'),
      L('  if (mode == 1) tft.drawCircle(120, 120, 116, TFT_CYAN);', 'A ring = "I\'m listening".'),
      L('  if (mode == 3) tft.fillEllipse(120, 170, 26, 12, TFT_CYAN);', 'An open mouth while talking.'),
      L('}'),
      L(''),
      L('void setup() {'),
      L('  tft.init();', 'Start the screen.'),
      L('  face(0);'),
      L('  mic.setPins(32, 33, -1, 35);', 'Bit clock 32, word select 33, no output, data IN on 35.'),
      L('  mic.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO);', '16,000 samples a second is plenty for speech.'),
      L('  spk.setPins(26, 25, 27);', 'Bit clock 26, word select 25, data OUT on 27.'),
      L('  spk.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO);'),
      L('  pinMode(BTN, INPUT_PULLUP);', 'Pin reads HIGH until the button pulls it to ground.'),
      L('  WiFi.begin(WIFI, PASS);'),
      L('  while (WiFi.status() != WL_CONNECTED) delay(200);', 'Wait until we\'re online.'),
      L('  legsBegin();', 'Stand up (from legs.h).'),
      L('}'),
      L('void loop() {'),
      L('  legsUpdate();', 'Keep walking (or standing) smoothly.'),
      L('  if (digitalRead(BTN) == HIGH) return;', 'Not pressed? Nothing else to do.'),
      L('  face(1);'),
      L('  size_t len; uint8_t* wav = mic.recordWAV(4, &len);', 'Record 4 seconds as a WAV file in memory.'),
      L('  face(2);'),
      L('  HTTPClient http; http.begin(HELPER);'),
      L('  const char* keys[] = {"X-Command"}; http.collectHeaders(keys, 1);', 'Ask HTTPClient to keep this one reply header.'),
      L('  http.addHeader("Content-Type", "audio/wav");'),
      L('  int code = http.POST(wav, len);', 'Send it. The laptop does speech-to-text, the LLM, and text-to-speech.'),
      L('  free(wav);', 'Give the memory back.'),
      L('  if (code == 200) {'),
      L('    int n = http.getSize(); uint8_t* out = (uint8_t*)malloc(n);', 'Room for the answer (WAV bytes).'),
      L('    http.getStreamPtr()->readBytes(out, n);'),
      L('    if (http.header("X-Command") == "walk") walking = true;', 'The helper adds this header when you asked it to walk.'),
      L('    face(3); spk.playWAV(out, n); free(out);', 'Talk!'),
      L('  }'),
      L('  http.end(); face(0);'),
      L('}'),
    ],
  },
  breaks: [
    { title: 'Long silence before the answer', see: '3–6 seconds of "thinking".', why: 'Your voice goes to the laptop, then to an AI service on the internet, and back.', fix: 'Normal. Shorter questions and a faster model help a little.' },
    { title: 'Crackly voice when walking', see: 'Buzz in the speaker while legs move.', why: 'Servo current makes the supply noisy.', fix: 'Amp on the clean 5 V buck, never on servo power.' },
    { title: 'It hears itself', see: 'Echoes and garbage replies.', why: 'Speaker too close to the mic.', fix: 'Mic at the front, speaker at the back, and only record while the button is held.' },
    { title: 'Out of memory', see: 'ESP32 reboots when recording.', why: '4 s of 16-bit sound is 128 KB, a lot for an ESP32.', fix: 'Shorter recordings, or an ESP32 with PSRAM (WROVER / S3).' },
    { title: 'API key in the robot', see: 'Someone finds it in your code on GitHub.', why: 'Anything in the firmware can be read back out.', fix: 'Key on the laptop helper only.' },
  ],
};
