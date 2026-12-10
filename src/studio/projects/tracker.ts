import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { esp32cam, horn, ledRing, servo, SERVO } from '../../models/components';
import { fasten, perfboardMesh, screwMesh, servoTabScrews } from '../../models/mount';
import { mergeGeometries } from '../../models/merge';
import { C, box, cyl, group, mat, pins } from '../../models/kit';
import { FILAMENT, PETG, boxG } from '../../models/printed';
import type { ProjectDef, RunHooks } from '../types';
import { L } from './util';

const d = SERVO.MG90S;

function usbC() {
  const g = group('usbc', box(14, 1.6, 18, mat(C.pcbBlack), [0, 0.8, 0], 0.5), box(9, 3.2, 7.4, mat(C.silver, { metal: 0.85, rough: 0.3 }), [0, 3.2, -6], 1.4));
  return pins(g, { '5V': [-3.2, 1.8, 7], GND: [3.2, 1.8, 7] });
}
function capacitor() {
  const g = group('cap', cyl(5, 13, mat(0x1d3fa0, { rough: 0.4 }), [0, 6.5, 0], 24), cyl(4.6, 0.3, mat(C.silver, { metal: 0.8 }), [0, 13.1, 0], 24), box(1.2, 13, 0.3, mat(0xdddddd), [3.6, 6.5, 3.6]));
  return pins(g, { '+': [-1.3, 0, 0], '-': [1.3, 0, 0] });
}
/** A small quadcopter used as the virtual target. */
function drone() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.5 });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(60, 18, 40), m));
  const rotors: THREE.Mesh[] = [];
  for (const [x, z] of [[45, 45], [45, -45], [-45, 45], [-45, -45]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 70), m); arm.position.set(x / 2, 0, z / 2); arm.rotation.y = Math.atan2(x, z); g.add(arm);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 1, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 })); r.position.set(x, 8, z); g.add(r); rotors.push(r);
  }
  const led = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff3b3b })); led.position.set(30, 0, 0); g.add(led);
  g.userData.rotors = rotors;
  return g;
}

export const tracker: ProjectDef = {
  id: 'drone-tracker', name: 'Drone-tracking camera', tagline: 'A camera on a pan-tilt head that finds a flying drone and keeps it in the middle of the picture. Lights show what it\'s doing.',
  category: 'Sensing & tracking', level: 'Intermediate', time: '1–2 weekends', brain: 'ESP32-CAM + laptop', sensors: ['Camera (OV2640)', 'LED status ring'],
  honest: 'This only watches: it points a camera, nothing more. The ESP32-CAM is too slow to recognise drones itself, so it streams video over Wi-Fi to your laptop, where a vision model (for example YOLO) finds the drone and sends back "turn left 3°". Expect 5–15 frames a second and a small delay. Outdoors, small drones far away are just a few pixels and get lost easily.',
  howItWorks: [
    'The camera sends a picture over Wi-Fi to your laptop, many times a second.',
    'A program on the laptop finds the drone in the picture and measures how far it is from the centre.',
    'It sends back how to turn: "a bit left, a bit up". The ESP32-CAM moves the two servos.',
    'Drone in the middle → green lights. Searching → blue lights sweep around.',
  ],
  sequence: [['Laptop', 'ESP32-CAM', 'GET /frame'], ['ESP32-CAM', 'Laptop', 'JPEG picture'], ['Laptop', 'Laptop', 'vision model: where is the drone?'], ['Laptop', 'ESP32-CAM', 'GET /move?dx&dy&locked'], ['ESP32-CAM', 'Servos', 'pan / tilt pulses'], ['ESP32-CAM', 'LED ring', 'green = locked']],
  build: () => {
    const A = new Asm();
    const P = PETG(FILAMENT.body), O = PETG(FILAMENT.leg);
    // base: a printed box (2.5 mm walls) with a lid; the pan servo drops through the lid and hangs by its tabs
    const BW = 70, BD = 60, BH = 34, t = 2.5, cx = d.L / 2 - d.off;
    const lidCut = { x0: -d.off - 0.5, x1: d.L - d.off + 0.5, z: d.W / 2 + 0.5 };
    const shell = mergeGeometries([boxG(-BW / 2, BW / 2, 0, t, -BD / 2, BD / 2), boxG(-BW / 2, BW / 2, 0, BH - t, -BD / 2, -BD / 2 + t), boxG(-BW / 2, BW / 2, 0, BH - t, BD / 2 - t, BD / 2), boxG(-BW / 2, -BW / 2 + t, 0, BH - t, -BD / 2, BD / 2),
      boxG(BW / 2 - t, BW / 2, 0, BH - t, -BD / 2, -4), boxG(BW / 2 - t, BW / 2, 0, BH - t, 4, BD / 2), boxG(BW / 2 - t, BW / 2, 10, BH - t, -4, 4), // front wall: slot for the ring's wires
    ].map(g => (g.index ? g.toNonIndexed() : g)));
    A.add(A.root, 'base', new THREE.Mesh(shell, P), 1, [0, -40, 0], 'base');
    const lid = mergeGeometries([boxG(-BW / 2, BW / 2, BH - t, BH, -BD / 2, -lidCut.z), boxG(-BW / 2, BW / 2, BH - t, BH, lidCut.z, BD / 2), boxG(-BW / 2, lidCut.x0, BH - t, BH, -lidCut.z, lidCut.z), boxG(lidCut.x1, BW / 2, BH - t, BH, -lidCut.z, lidCut.z)].map(g => (g.index ? g.toNonIndexed() : g)));
    A.add(A.root, 'lid', new THREE.Mesh(lid, P), 2, [0, 30, 0], 'base.lid');
    const pan = servo('MG90S'); pan.position.set(0, BH + d.tabT / 2 + d.tabY, 0); A.add(A.root, 'mg90s', pan, 2, [0, 60, 0], 'panServo');
    servoTabScrews(A, pan, 'MG90S', 2, 'panServo');
    // inside: USB-C breakout and a 470 µF capacitor on a little perfboard on standoffs, port through the back wall
    const pf = group('perf', perfboardMesh(30.48, 22.86)); pf.userData.holes = (pf.children[0] as THREE.Mesh).userData.holes; pf.position.set(-18, t + 4, 12); A.add(A.root, 'perfboard', pf, 1, [0, 30, 0], 'usb.perf');
    fasten(A, A.root, pf, 1, { h: 4, size: 'M3', nylon: true, ex: [0, 30, 0], name: 'usb.perf' });
    const usb = usbC(); usb.rotation.y = Math.PI / 2; usb.position.set(-BW / 2 + t + 8, t + 4 + 1.6, 12); A.add(A.root, 'usbc', usb, 1, [-30, 30, 0], 'usb');
    const cp0 = capacitor(); cp0.position.set(-12, t + 4 + 1.6, 16); A.add(A.root, 'cap', cp0, 2, [0, 40, 0], 'cap');
    const P1 = new THREE.Group(); P1.position.set(0, pan.position.y + 3.5 + d.spline, 0); A.root.add(P1);
    A.add(P1, 'horn', horn(16), 3, [0, 30, 0], 'panHorn');
    // pan bracket: plate on the horn + an upright with a window for the tilt servo's case
    const tabFace = 12 + d.tabY - d.tabT / 2, wz0 = tabFace - 3, cyc = 30 - cx; // upright z ∈ [wz0, tabFace]
    const br = new THREE.Group();
    br.add(box(40, 3, 34, O, [0, 3.2, 2], 1));
    const up = mergeGeometries([boxG(-13, -d.W / 2 - 0.4, 2, 40, wz0, tabFace), boxG(d.W / 2 + 0.4, 13, 2, 40, wz0, tabFace), boxG(-d.W / 2 - 0.4, d.W / 2 + 0.4, 2, cyc - d.L / 2 - 0.4, wz0, tabFace), boxG(-d.W / 2 - 0.4, d.W / 2 + 0.4, cyc + d.L / 2 + 0.4, 40, wz0, tabFace)].map(g => (g.index ? g.toNonIndexed() : g)));
    br.add(new THREE.Mesh(up, O));
    A.add(P1, 'panBracket', br, 3, [0, 50, 0], 'panBracket');
    for (const [k, x] of [[0, -5], [1, 5]] as const) { const sc = screwMesh(6, 'M2'); sc.position.set(x, 4.7, 0); A.add(P1, 'm2screw', sc, 3, [0, 50, 0], 'panBracket.screw' + k); }
    const tilt = servo('MG90S'); orient(tilt, [0, -1, 0], [0, 0, -1]); tilt.position.set(0, 30, 12); A.add(P1, 'mg90s', tilt, 4, [0, 40, 50], 'tiltServo');
    servoTabScrews(A, tilt, 'MG90S', 4, 'tiltServo', false);
    const T = new THREE.Group(); T.position.set(0, 30, 12 - 3.5 - d.spline); P1.add(T);
    const th = horn(16); orient(th, [0, 1, 0], [0, 0, -1]); A.add(T, 'horn', th, 5, [0, 0, -20], 'tiltHorn');
    // camera holder: L-plate on the tilt horn with a frame the ESP32-CAM presses into (its pin rows sit in a socket strip)
    const cpl = new THREE.Group(); cpl.add(box(3, 46, 34, O, [6, 6, -14], 1), box(14, 3, 34, O, [0, -17, -14], 1), box(6, 3, 34, O, [10, 27.5, -14], 0.5), box(6, 3, 34, O, [10, -15.5, -14], 0.5));
    cpl.userData.fit = true; A.add(T, 'camPlate', cpl, 5, [30, 0, -30], 'camPlate');
    const cam = esp32cam(); orient(cam, [0, 1, 0], [1, 0, 0]); cam.position.set(7.6, 6, -14); A.add(T, 'esp32cam', cam, 6, [60, 0, -40], 'cam');
    const ring = ledRing(12, 12); orient(ring, [0, 1, 0], [1, 0, 0]); ring.position.set(BW / 2, 17, 0); A.add(A.root, 'ledRing', ring, 7, [50, 0, 0], 'ring');
    // virtual drone + sight line
    const props = new THREE.Group();
    const dr = drone(); props.add(dr);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const sight = new THREE.Line(lineGeo, new THREE.LineDashedMaterial({ color: 0x7dffa8, dashSize: 10, gapSize: 8, transparent: true, opacity: 0.7 })); props.add(sight);
    const leds = ring.userData.leds as THREE.Mesh[];
    let yaw = 0, pitch = 0;
    const camW = new THREE.Vector3();
    const run: RunHooks = {
      controls: [{ id: 'speed', label: 'Drone speed', kind: 'slider', min: 0.3, max: 2, step: 0.1, value: 1 }, { id: 'lag', label: 'Laptop delay', kind: 'slider', min: 0, max: 1, step: 0.1, value: 0.3 }],
      rest: () => { P1.rotation.y = 0; T.rotation.z = 0; yaw = pitch = 0; leds.forEach(l => (l.material as THREE.MeshStandardMaterial).emissive.setHex(0)); },
      frame: ({ t, dt, params }) => {
        const s = t * 0.35 * params.speed;
        // figure-eight in front, with a dip behind a "tree line" (lost) once per loop
        const dx = 700 + 160 * Math.cos(s * 2), dz = 520 * Math.sin(s), dy = 300 + 120 * Math.sin(s * 3);
        dr.position.set(dx, dy, dz); dr.rotation.y = -Math.atan2(Math.cos(s) * 520, -320 * Math.sin(s * 2));
        for (const r of dr.userData.rotors as THREE.Mesh[]) r.rotation.y += dt * 40;
        const hidden = Math.sin(s * 0.5) > 0.93;
        dr.visible = true;
        T.getWorldPosition(camW);
        const wantYaw = Math.atan2(-(dz - camW.z), dx - camW.x), wantPitch = Math.atan2(dy - camW.y, Math.hypot(dx - camW.x, dz - camW.z));
        const k = Math.min(1, dt * 6 / (0.3 + params.lag * 2));
        if (!hidden) { yaw += (wantYaw - yaw) * k; pitch += (wantPitch - pitch) * k; }
        else { yaw += Math.sin(t * 1.4) * dt * 0.8; }
        P1.rotation.y = yaw; T.rotation.z = pitch;
        const err = Math.hypot(wantYaw - yaw, wantPitch - pitch) * 57.3;
        const locked = !hidden && err < 6;
        lineGeo.setFromPoints([camW.clone(), dr.position.clone()]); sight.computeLineDistances(); sight.visible = locked;
        leds.forEach((l, i) => { const m = l.material as THREE.MeshStandardMaterial; if (locked) m.emissive.setHex(0x22ff66); else { const on = (Math.floor(t * 10) % 12) === i; m.emissive.setHex(on ? 0x3388ff : hidden ? 0x000000 : 0x0a1a33); } });
        const deg = (r: number) => Math.round(r * 57.3);
        return { status: hidden ? 'Lost it (behind the trees): searching…' : locked ? `Tracking · turn ${deg(yaw)}°, tilt ${deg(pitch)}°` : `Catching up · ${Math.round(err)}° off centre`, load: locked ? 0.5 : 0.9 };
      },
    };
    return { asm: A, camera: [300, 200, 240], target: [40, 50, 0], props, run };
  },
  parts: {
    lid: { name: 'Base lid', cat: 'printed', shell: true, what: 'Printed lid with a cut-out for the pan servo.', why: 'The servo hangs from it by its tabs; the electronics stay inside, dust-free.', without: 'The servo has nothing to hang from.', printed: { material: 'PETG', infill: '25%', time: '40 m' } },
    esp32cam: { logic: 3.3, pinMaxmA: 20, vin: [4.75, 5.25], name: 'ESP32-CAM', cat: 'brain', what: 'A tiny computer with Wi-Fi and a 2-megapixel camera on one board.', why: 'It takes the pictures, streams them, and moves the servos when the laptop says so.', without: 'No eyes and no brain.', spot: 'On the tilt plate, so it looks wherever the head points.', specs: [['Camera', 'OV2640, 2 MP'], ['Power', '5 V, up to ~300 mA with Wi-Fi'], ['Free pins', 'IO12–15, IO2 (without the SD card)']], amps: 0.18, runAmps: 0.28, rail: 'usb' },
    mg90s: { vin: [4.8, 6], peakAmps: 0.5, name: 'MG90S servo', cat: 'motor', qty: 2, what: 'A small motor that turns to an angle and holds it.', why: 'One turns left/right (pan), one tilts up/down.', without: 'The camera only looks one way.', specs: [['Range', '0–180°'], ['Power', '5 V']], amps: 0.01, runAmps: 0.25, rail: 'usb' },
    ledRing: { logic: 5, tol5: true, vin: [4, 5.5], peakAmps: 0.24, name: 'LED ring (12 × WS2812)', cat: 'screen', what: '12 colour lights, controlled through one wire.', why: 'You see at a glance: green = locked on, blue spinning = searching.', without: 'You\'d need the laptop screen to know what it\'s doing.', specs: [['Data', '1 wire'], ['Power', '5 V, up to 60 mA per LED at full white']], amps: 0.01, runAmps: 0.12, rail: 'usb' },
    usbc: { name: 'USB-C power board', cat: 'power', what: 'A socket that takes 5 V from a phone charger or power bank.', why: 'One cable powers everything.', without: 'No power.', specs: [['Use', 'a 5 V 2 A charger']] },
    cap: { name: '1000 µF capacitor', cat: 'power', what: 'A tiny, very fast battery.', why: 'Servos pull sudden gulps of current; this covers them so the camera doesn\'t reset.', without: 'Random ESP32-CAM resets ("brownout") when the servos move.', spot: 'Right across 5 V and GND, close to the servos.' },
    base: { name: 'Base box', cat: 'printed', what: 'Printed box.', why: 'Holds the pan servo and hides the wiring.', without: 'It tips over.', printed: { material: 'PLA', infill: '20%', time: '2 h' } },
    panBracket: { name: 'Pan bracket', cat: 'printed', what: 'Printed L-bracket.', why: 'Turns with the pan servo and holds the tilt servo.', without: 'No up/down.', printed: { material: 'PETG', infill: '40%', time: '30 m' } },
    camPlate: { name: 'Camera plate', cat: 'printed', what: 'Printed plate.', why: 'Holds the camera board on the tilt servo.', without: 'Camera flops around.', printed: { material: 'PETG', infill: '40%', time: '20 m' } },
    horn: { name: 'Servo horn', cat: 'hardware', qty: 2, what: 'Plastic arm on the shaft.', why: 'Brackets screw onto it.', without: 'Nothing turns.' },
  },
  nameOf: inst => ({ panServo: 'Pan servo (left/right)', tiltServo: 'Tilt servo (up/down)', panHorn: 'Pan horn', tiltHorn: 'Tilt horn' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'usb', name: 'USB-C 5 V (2 A charger)', volts: 5, capA: 2, from: '', kind: 'usb', peakA: 2.4 }],
  wires: [
    { id: 'u-c5', from: 'usb.5V', to: 'cam.5V', color: 'red', carries: '5 V for the camera board', why: 'The ESP32-CAM makes its own 3.3 V from this.', avoid: 'Feeding it from a weak USB-serial adapter causes "brownout" resets.', volts: 5, amps: 0.28 },
    { id: 'u-cg', from: 'usb.GND', to: 'cam.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'c+', from: 'usb.5V', to: 'cap.+', color: 'red', carries: '5 V to the capacitor', why: 'A local energy store for servo gulps.', avoid: 'The stripe marks −. Backwards, these can pop.', volts: 5 },
    { id: 'c-', from: 'usb.GND', to: 'cap.-', color: 'black', carries: 'Ground', why: 'Other leg of the capacitor.', volts: 0 },
    { id: 'p-s', from: 'panServo.plug', to: 'cam.IO14', color: 'orange', carries: 'Pan servo signal (red → 5 V, brown → GND)', why: 'IO14 is free when the SD card isn\'t used.', volts: 3.3 },
    { id: 'p-v', from: 'panServo.plug', to: 'cap.+', color: 'red', carries: 'Pan servo power', why: 'Straight from the 5 V supply, not through the camera board.', volts: 5, amps: 0.25 },
    { id: 't-s', from: 'tiltServo.plug', to: 'cam.IO15', color: 'orange', carries: 'Tilt servo signal', why: 'IO15: another free pin.', avoid: 'Leave a loop of slack: this wire bends every time the head turns.', volts: 3.3 },
    { id: 't-v', from: 'tiltServo.plug', to: 'cap.+', color: 'red', carries: 'Tilt servo power', why: 'From the supply, same as the pan servo.', volts: 5, amps: 0.25 },
    { id: 'r-v', from: 'ring.5V', to: 'usb.5V', color: 'red', carries: '5 V for the LEDs', why: 'WS2812 LEDs want 5 V.', volts: 5, amps: 0.12 },
    { id: 'r-g', from: 'ring.GND', to: 'usb.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'r-d', from: 'ring.DIN', to: 'cam.IO13', color: 'green', carries: 'LED colours (data)', why: 'One wire sets all 12 colours, LED by LED.', volts: 3.3 },
  ],
  steps: [
    { title: 'Base and power socket', say: 'A printed box with a USB-C socket on top.', why: 'A phone charger or power bank runs the whole thing.', add: ['base', 'usb.perf', 'usb'] },
    { title: 'Pan servo and capacitor', say: 'The pan servo sits in the top of the box, shaft up. A big capacitor goes across 5 V and ground.', why: 'The capacitor is a tiny fast battery for the moments both servos start at once.', careful: 'Capacitors have a − stripe. Get it right.', add: ['base.lid', 'panServo', 'cap'], wires: ['c+', 'c-'] },
    { title: 'Pan bracket', say: 'A horn on the pan shaft, then the bracket that turns with it.', why: 'Everything above this turns left and right.', careful: 'Centre the servo (90°) first, bracket facing forward.', add: ['panHorn', 'panBracket'] },
    { title: 'Tilt servo', say: 'The tilt servo bolts to the bracket\'s upright, shaft pointing sideways.', why: 'Sideways shaft = nodding up and down.', add: ['tiltServo'] },
    { title: 'Camera plate', say: 'A horn and a plate on the tilt shaft.', why: 'The camera will sit on this plate.', add: ['tiltHorn', 'camPlate'] },
    { title: 'The camera', say: 'The ESP32-CAM on the plate, lens forward. Power from the USB socket, then the two servo signal wires.', why: 'The servos get power from the supply; the camera only sends them signals.', careful: 'Leave slack in every wire going up to the head.', add: ['cam'], wires: ['u-c5', 'u-cg', 'p-s', 'p-v', 't-s', 't-v'], code: [[3, 6], [19, 21]] },
    { title: 'Status lights', say: 'The LED ring on the front: 5 V, ground, one data wire.', why: 'Green = locked on. Blue = searching.', add: ['ring'], wires: ['r-v', 'r-g', 'r-d'], code: [[7, 8], [22, 22]] },
    { title: 'Upload, then run the laptop program', say: 'Program the ESP32-CAM (it needs a USB-serial adapter), plug in USB-C, then start the tracking program on your laptop.', why: 'The camera streams; the laptop finds the drone and sends back angles.', careful: 'Hold IO0 to GND while uploading, then remove it and reset.', power: true, code: [[9, 17], [23, 40]] },
  ],
  code: {
    file: 'tracker_cam.ino', lines: [
      L('#include <WiFi.h>'),
      L('#include <WebServer.h>', 'Tiny web server: the laptop sends angles to it.'),
      L('#include "esp_camera.h"', 'Camera driver that comes with the ESP32 core.'),
      L('#include <ESP32Servo.h>', 'Servo library that works on the ESP32.'),
      L('Servo panS, tiltS;'),
      L('float pan = 90, tilt = 90;', 'Where the head is pointing now (degrees).'),
      L('#include <Adafruit_NeoPixel.h>'),
      L('Adafruit_NeoPixel ring(12, 13);', '12 LEDs on IO13.'),
      L('WebServer server(80);'),
      L('void handleMove() {', 'The laptop calls /move?dx=-3&dy=1 many times a second.'),
      L('  pan  = constrain(pan  + server.arg("dx").toFloat(), 0, 180);', 'Nudge left/right by dx degrees.'),
      L('  tilt = constrain(tilt + server.arg("dy").toFloat(), 20, 160);', 'Nudge up/down. Limits stop it hitting the base.'),
      L('  panS.write(pan); tiltS.write(tilt);'),
      L('  bool locked = server.arg("locked") == "1";'),
      L('  for (int i = 0; i < 12; i++) ring.setPixelColor(i, locked ? ring.Color(0, 80, 20) : ring.Color(0, 0, 0));', 'Green ring when the laptop says "got it".'),
      L('  ring.show(); server.send(200, "text/plain", "ok");'),
      L('}'),
      L('void setup() {'),
      L('  panS.attach(14); tiltS.attach(15);', 'Pan on IO14, tilt on IO15.'),
      L('  panS.write(pan); tiltS.write(tilt);', 'Start looking straight ahead.'),
      L('  startCamera();', 'Sets the AI-Thinker pin map and starts the camera (see the CameraWebServer example).'),
      L('  ring.begin(); ring.setBrightness(40);', '40/255 is plenty and saves power.'),
      L('  WiFi.begin("your-wifi", "your-password");'),
      L('  while (WiFi.status() != WL_CONNECTED) delay(200);'),
      L('  server.on("/move", handleMove);'),
      L('  server.on("/frame", sendJpeg);', 'The laptop fetches pictures here. sendJpeg() grabs one with esp_camera_fb_get() and sends it.'),
      L('  server.begin();'),
      L('}'),
      L('void loop() { server.handleClient(); }', 'Wait for the laptop.'),
      L(''),
      L('// ── on the laptop (Python) ──'),
      L('# while True:'),
      L('#   img = get(CAM + "/frame")', 'Ask for a picture.'),
      L('#   box = detect_drone(img)', 'Your vision model, e.g. YOLO trained on drone pictures.'),
      L('#   if box:'),
      L('#     dx = -(box.cx - W/2) * 0.05', 'How far from the centre, turned into a small turn.'),
      L('#     dy = -(box.cy - H/2) * 0.05'),
      L('#     get(CAM + f"/move?dx={dx}&dy={dy}&locked=1")'),
      L('#   else:'),
      L('#     get(CAM + "/move?dx=2&dy=0&locked=0")', 'Lost it: slowly sweep to search.'),
    ],
  },
  breaks: [
    { title: 'Camera resets when servos move', see: 'Video freezes, board reboots.', why: 'Servo current dips the 5 V supply ("brownout").', fix: 'A 2 A supply, the 1000 µF capacitor, short thick power wires.' },
    { title: 'Head shakes around the target', see: 'Wobbles left-right over the drone.', why: 'It corrects too hard for the delay in the video.', fix: 'Smaller gain (0.05 → 0.03).' },
    { title: 'Loses fast drones', see: 'Falls behind, then searches.', why: 'A few frames per second + servo speed can\'t keep up.', fix: 'Lower resolution for more frames per second; predict where it\'s going.' },
    { title: 'Won\'t upload', see: '"Failed to connect".', why: 'The ESP32-CAM has no USB chip.', fix: 'USB-serial adapter, IO0 to GND while uploading.' },
  ],
};
