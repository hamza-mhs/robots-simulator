import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { esp32, horn, inmp441, ledRing, SERVO } from '../../models/components';
import { carrier, fasten, resistorFlat, screwMesh, servoTower, socketMesh } from '../../models/mount';
import { box, mat } from '../../models/kit';
import { barrelJack, buzzer, npn, tft28 } from '../../models/parts2';
import { FILAMENT, PETG } from '../../models/printed';
import type { ProjectDef, RunHooks } from '../types';
import { L, screenTexture } from './util';

const sg = SERVO.SG90;

export const skywatch: ProjectDef = {
  id: 'sky-watch', name: 'Sky-watch: drone sound detector', tagline: 'Two microphones listen for the buzz of drone propellers, turn toward it, show the direction on a screen and raise an alarm. It only detects: it never targets anything.',
  category: 'Sensing & tracking', level: 'Advanced', time: '2 weekends', brain: 'ESP32', sensors: ['2 × I²S microphones', 'Colour screen', 'LED ring + buzzer'],
  honest: 'Acoustic detection is real (it\'s used professionally, with many more microphones), but a 2-mic hobby version has limits: quiet places only, roughly 20–60 m for a small drone, and wind, lawnmowers and fans fool it. Two mics only tell left/right, not up/down. This is an alarm and a direction pointer, nothing more.',
  howItWorks: [
    'Propellers spinning at thousands of rpm make a strong hum with a "comb" of harmonics (for example 180, 360, 540 Hz…).',
    'Both microphones record at the same instant. The ESP32 runs an FFT: it splits the sound into its frequencies, like a prism splits light.',
    'If the comb pattern is there and loud enough for a moment, it\'s probably a drone.',
    'Sound reaches the nearer microphone first. The tiny time difference (up to 0.6 ms) gives the direction. The servo turns the mic bar toward it.',
    'The screen shows the bearing and confidence; the ring turns red and the buzzer sounds.',
  ],
  sequence: [['Mics', 'ESP32', 'I²S stereo: 16 000 samples/s each'], ['ESP32', 'ESP32', 'FFT: is the propeller comb there?'], ['ESP32', 'ESP32', 'cross-correlate L/R → time delay → bearing'], ['ESP32', 'Servo', 'turn toward the sound'], ['ESP32', 'Screen', 'SPI: bearing, confidence, spectrum'], ['ESP32', 'LED ring + buzzer', 'alarm if confident']],
  build: () => {
    const A = new Asm();
    A.add(A.root, 'base', box(170, 30, 120, PETG(0x2b2d33), [0, 15, 0], 5), 1, [0, -40, 0], 'base');
    const jack = barrelJack(); jack.position.set(-75, 31, 42); A.add(A.root, 'barrelJack', jack, 1, [0, 40, 0], 'jack');
    A.add(A.root, 'foamTape', box(14, 1, 12, mat(0x3a3a3a, { rough: 0.95 }), [-75, 30.5, 42]), 1, [0, 30, 0], 'jack.tape');
    const es = esp32(); es.position.set(-40, 0, -40); A.add(A.root, 'esp32', es, 2, [0, 60, 0], 'esp32');
    const cr = carrier(A, A.root, es, 30, 2, { size: [88.9, 55.88], offset: [0, -10], stand: 6, ex: [0, 40, 0], name: 'esp32' });
    const tw = servoTower(A, A.root, 'SG90', [45 - (sg.L / 2 - sg.off), 30, 10], 3, 'servo', { extra: 46 });
    const pan = new THREE.Group(); pan.position.set(45 - (sg.L / 2 - sg.off), tw.tipY, 10); A.root.add(pan);
    A.add(pan, 'horn', horn(14), 4, [0, 30, 0], 'horn');
    A.add(pan, 'micBar', box(14, 6, 220, PETG(FILAMENT.leg), [0, 4.8, 0], 2), 4, [0, 40, 0], 'bar');
    for (const [k, x] of [[0, -4], [1, 4]] as const) { const sc = screwMesh(6, 'M2'); sc.position.set(x, 7.8, 0); A.add(pan, 'm2screw', sc, 4, [0, 50, 0], 'bar.screw' + k); }
    for (const [z, id] of [[-104, 'micL'], [104, 'micR']] as const) {
      const sk = socketMesh(6); sk.position.set(0, 7.8, z + 5); A.add(pan, 'socket', sk, 5, [0, 30, 0], id + '.socket');
      const m = inmp441(); m.position.set(0, 7.8 + 8.5, z); A.add(pan, 'inmp441', m, 5, [0, 40, z * 0.3], id);
      const f = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 14), mat(0x1a1a1c, { rough: 1 })); f.position.set(0, 7.8 + 8.5 + 4, z); f.userData.fit = true;
      A.add(pan, 'foam', f, 5, [0, 50, 0], id + 'Foam');
    }
    const ring = ledRing(12, 12); ring.position.set(0, 7.8, 40); A.add(pan, 'ledRing', ring, 7, [0, 40, 0], 'ring');
    const TA = 0.68, sn = new THREE.Vector3(0, Math.sin(TA), Math.cos(TA)), SZ = 40;
    const pc = new THREE.Vector3(-10, 33 + 29 * Math.cos(TA), SZ - 29 * Math.sin(TA) + 14);
    const stand = new THREE.Group();
    const panel = box(96, 58, 3, PETG(FILAMENT.leg), [0, 0, 0], 1); panel.rotation.x = -TA; panel.position.copy(pc);
    stand.add(box(96, 3, 40, PETG(FILAMENT.leg), [-10, 31.5, SZ], 1), panel, box(4, 24, 30, PETG(FILAMENT.leg), [-56, 44, SZ - 10], 0.8), box(4, 24, 30, PETG(FILAMENT.leg), [36, 44, SZ - 10], 0.8));
    A.add(A.root, 'screenStand', stand, 6, [0, 30, 40], 'stand');
    const tft = tft28(); orient(tft, [1, 0, 0], [0, Math.sin(TA), Math.cos(TA)]); tft.position.copy(pc).addScaledVector(sn, 1.5 + 10); A.add(A.root, 'tft28', tft, 6, [0, 40, 60], 'tft');
    fasten(A, A.root, tft, 6, { h: 10, size: 'M3', nylon: true, under: 3, ex: [0, 40, 60], name: 'tft' });
    const q = npn('2N2222'); A.add(cr.group, 'npn', cr.place(q, 30, 16), 8, [0, 30, 0], 'q1');
    const rb = resistorFlat(1000); A.add(cr.group, 'res1k', cr.place(rb, 14, 16), 8, [0, 30, 0], 'rb');
    const bz = buzzer(); A.add(cr.group, 'buzzer', cr.place(bz, -26, 18), 8, [0, 40, 0], 'bz');
    // the drone flying past (props)
    const props = new THREE.Group();
    const dr = new THREE.Group(); dr.add(new THREE.Mesh(new THREE.BoxGeometry(60, 18, 40), mat(0xdddddd)));
    for (const [x, z] of [[40, 40], [40, -40], [-40, 40], [-40, -40]]) { const d = new THREE.Mesh(new THREE.CircleGeometry(28, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, side: THREE.DoubleSide })); d.rotation.x = -Math.PI / 2; d.position.set(x, 10, z); dr.add(d); }
    props.add(dr);
    const scr = screenTexture(tft.userData.screen as THREE.Mesh, 320, 240);
    const leds = ring.userData.leds as THREE.Mesh[];
    let conf = 0, bearing = 0;
    const origin = new THREE.Vector3();
    const run: RunHooks = {
      controls: [{ id: 'drone', label: 'Drone nearby', kind: 'toggle', value: 1 }, { id: 'wind', label: 'Wind noise', kind: 'slider', min: 0, max: 1, step: 0.05, value: 0.2 }],
      rest: () => { pan.rotation.y = 0; leds.forEach(l => (l.material as THREE.MeshStandardMaterial).emissive.setHex(0)); },
      frame: ({ t, dt, params }) => {
        const s = t * 0.18;
        const dx = 1600 * Math.cos(s), dz = 1600 * Math.sin(s * 0.7), dy = 650 + 120 * Math.sin(s * 3);
        dr.visible = params.drone > 0; dr.position.set(dx, dy, dz);
        pan.getWorldPosition(origin);
        const trueB = Math.atan2(-(dz - origin.z), dx - origin.x);
        const dist = Math.hypot(dx, dz) / 1000;
        const signal = params.drone ? Math.max(0, 1 - dist / 6) : 0, noise = params.wind * (0.5 + 0.5 * Math.sin(t * 2.3));
        conf += ((signal > 0.15 && signal > noise * 0.6 ? Math.min(1, signal * 1.6 - noise * 0.4) : 0) - conf) * Math.min(1, dt * 1.5);
        if (conf > 0.3) bearing += (trueB + (Math.random() - 0.5) * noise * 0.4 - bearing) * Math.min(1, dt * 2);
        pan.rotation.y += ((conf > 0.3 ? bearing : Math.sin(t * 0.3) * 0.6) - pan.rotation.y) * Math.min(1, dt * 2);
        const alarm = conf > 0.55;
        leds.forEach((l, i) => (l.material as THREE.MeshStandardMaterial).emissive.setHex(alarm ? (Math.floor(t * 4) % 2 ? 0xff2a1a : 0x330000) : conf > 0.3 ? (i % 3 === 0 ? 0xffaa00 : 0) : (Math.floor(t * 8) % 12 === i ? 0x2255ff : 0)));
        // screen: bearing dial + spectrum
        const { g, tex } = scr; g.fillStyle = '#000'; g.fillRect(0, 0, 320, 240);
        g.strokeStyle = '#294'; g.lineWidth = 2; g.beginPath(); g.arc(90, 120, 70, 0, 7); g.stroke();
        g.fillStyle = '#6c8'; g.font = '11px monospace'; g.fillText('FRONT', 72, 44);
        const pa = -pan.rotation.y - Math.PI / 2; g.strokeStyle = alarm ? '#f44' : '#7f8'; g.lineWidth = 4; g.beginPath(); g.moveTo(90, 120); g.lineTo(90 + Math.cos(pa) * 64, 120 + Math.sin(pa) * 64); g.stroke();
        g.fillStyle = '#9fd'; g.font = 'bold 14px monospace'; g.fillText(`BEARING ${Math.round(-pan.rotation.y * 57.3)}°`, 175, 40); g.fillText(`CONF ${Math.round(conf * 100)}%`, 175, 62);
        for (let k = 0; k < 40; k++) { const f = k / 40, comb = params.drone ? Math.max(0, 1 - Math.abs(((f * 40) % 6) - 3) / 0.8) * signal : 0; const h = 6 + 70 * (comb + noise * Math.random() * 0.6); g.fillStyle = comb > 0.2 ? '#fb4' : '#2a6'; g.fillRect(170 + k * 3.5, 220 - h, 2.5, h); }
        g.fillStyle = '#6a8'; g.font = '10px monospace'; g.fillText('0          1 kHz', 170, 234);
        if (alarm) { g.fillStyle = Math.floor(t * 4) % 2 ? '#f33' : '#600'; g.fillRect(170, 80, 140, 28); g.fillStyle = '#fff'; g.font = 'bold 15px monospace'; g.fillText('DRONE NEARBY', 182, 100); }
        tex.needsUpdate = true;
        return { status: alarm ? `Drone heard · bearing ${Math.round(-pan.rotation.y * 57.3)}° · ${Math.round(conf * 100)}% sure · alarm on` : conf > 0.3 ? `Something like a drone… ${Math.round(conf * 100)}%` : 'Listening: nothing drone-like', load: alarm ? 1 : 0.5 };
      },
    };
    return { asm: A, camera: [240, 300, 460], target: [0, 70, 0], props, run };
  },
  parts: {
    esp32: { name: 'ESP32 DevKit', cat: 'brain', what: 'A fast computer with Wi-Fi.', why: 'Fast enough to run FFTs on two microphones in real time, and can send a phone alert over Wi-Fi.', without: 'Nothing listens.', amps: 0.12, rail: 'sup', logic: 3.3, pinMaxmA: 20 },
    inmp441: { name: 'INMP441 I²S microphone', cat: 'sensor', qty: 2, what: 'A digital microphone.', why: 'Both share one I²S bus: one set to "left", one to "right", so they\'re sampled at exactly the same moment.', without: 'No ears, or no direction.', spot: 'At the two ends of a 22 cm bar: the further apart, the bigger the time difference.', specs: [['Bus', 'I²S'], ['L/R pin', 'GND = left, 3.3 V = right']], amps: 0.0014, rail: '3v3', logic: 3.3 },
    foam: { name: 'Foam windscreen', cat: 'hardware', qty: 2, what: 'Foam ball over each mic.', why: 'Wind noise is the biggest enemy of outdoor sound detection.', without: 'False alarms on windy days.' },
    sg90: { name: 'SG90 servo', cat: 'motor', what: 'Turns to an angle.', why: 'Points the mic bar toward the sound, so the bearing is easy to see.', without: 'Bearing only on the screen.', amps: 0.01, runAmps: 0.15, peakAmps: 0.5, rail: 'sup', vin: [4.8, 6] },
    ledRing: { name: 'LED ring (12 × WS2812)', cat: 'screen', what: '12 colour lights on one wire.', why: 'Blue = listening, amber = maybe, flashing red = drone.', without: 'You must look at the screen.', amps: 0.01, runAmps: 0.25, peakAmps: 0.72, rail: 'sup', logic: 5, tol5: true },
    tft28: { name: '2.8" colour screen', cat: 'screen', what: '320 × 240 SPI screen.', why: 'Shows the bearing, confidence and the live spectrum (you can see the propeller comb).', without: 'No details.', amps: 0.09, rail: 'sup', logic: 3.3 },
    npn: { name: '2N2222 transistor', cat: 'power', what: 'A switch for the buzzer.', why: 'The pin gives 2.6 mA; the buzzer needs 30 mA.', without: 'Weak or no beep.' },
    res1k: { name: '1 kΩ resistor', cat: 'power', what: 'Base resistor.', why: 'Limits the pin current.', without: 'Overloaded pin.' },
    buzzer: { name: 'Active buzzer', cat: 'screen', what: 'Beeps when powered.', why: 'The alarm.', without: 'Silent.', amps: 0.03, rail: 'sup' },
    barrelJack: { name: '5 V 2 A input', cat: 'power', what: 'Power socket.', why: 'Enough for the ring at full red.', without: 'No power.' },
    perfboard: { name: 'Perfboard', cat: 'hardware', what: 'Solder board.', why: 'Holds the ESP32 and alarm parts.', without: 'Loose wires.' },
    base: { name: 'Base', cat: 'printed', what: 'Printed box.', why: 'Holds it all.', without: 'Wobbly.', printed: { material: 'PETG (outdoors)', infill: '20%', time: '4 h' } },
    mast: { name: 'Mast', cat: 'printed', what: 'Printed tower.', why: 'Lifts the mics above the table, closer to the sky.', without: 'Muffled sound.', printed: { material: 'PETG', infill: '20%', time: '1 h 30 m' } },
    micBar: { name: 'Microphone bar', cat: 'printed', what: '22 cm printed bar.', why: 'Sets the mic spacing: the code uses the same 0.22 m.', without: 'No direction.', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
    screenStand: { name: 'Screen stand', cat: 'printed', what: 'Angled stand.', why: 'Tilts the screen to you.', without: 'Hard to read.', printed: { material: 'PETG', infill: '20%', time: '1 h' } },
    horn: { name: 'Servo horn', cat: 'hardware', what: 'Arm on the shaft.', why: 'The bar bolts to it.', without: 'No turning.' },
  },
  nameOf: inst => ({ micL: 'Left microphone', micR: 'Right microphone', micLFoam: 'Left windscreen', micRFoam: 'Right windscreen' } as Record<string, string>)[inst] ?? null,
  rails: [
    { id: 'sup', name: '5 V 2 A adapter', volts: 5, capA: 2, peakA: 2.5, from: '', kind: 'supply' },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'sup', kind: 'linear', dropout: 1.1 },
  ],
  wires: [
    { id: 'p5', from: 'jack.+', to: 'esp32.VIN', color: 'red', carries: '5 V into the ESP32', why: 'Its regulator makes 3.3 V for it and the mics.', volts: 5, amps: 0.12 },
    { id: 'pg', from: 'jack.-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    ...(['micL', 'micR'] as const).flatMap((m, i) => [
      { id: m + 'v', from: `${m}.VDD`, to: 'esp32.3V3', color: 'red' as const, carries: '3.3 V', why: 'The mics are 3.3 V parts.', volts: 3.3 },
      { id: m + 'g', from: `${m}.GND`, to: 'esp32.GND2', color: 'black' as const, carries: 'Ground', why: 'Shared ground.', volts: 0 },
      { id: m + 'lr', from: `${m}.L/R`, to: i ? 'esp32.3V3' : 'esp32.GND2', color: (i ? 'red' : 'black') as 'red' | 'black', carries: i ? 'L/R = 3.3 V → I am RIGHT' : 'L/R = GND → I am LEFT', why: 'Two mics share the bus by taking turns: left slot, right slot.', volts: i ? 3.3 : 0 },
      { id: m + 'sck', from: `${m}.SCK`, to: 'esp32.D32', color: 'yellow' as const, carries: 'I²S bit clock (shared)', why: 'Both mics hear the same clock, so their samples line up exactly.', avoid: 'Same length wires on both sides keeps the timing equal.', volts: 3.3 },
      { id: m + 'ws', from: `${m}.WS`, to: 'esp32.D33', color: 'green' as const, carries: 'I²S word select (shared)', why: 'Says "left now" / "right now".', volts: 3.3 },
      { id: m + 'sd', from: `${m}.SD`, to: 'esp32.D35', color: 'white' as const, carries: 'Sound data (shared line)', why: 'Each mic only talks in its own slot.', volts: 3.3 },
    ]),
    { id: 'sv', from: 'servo.plug', to: 'esp32.D13', color: 'orange', carries: 'Servo signal', why: 'Points the bar.', volts: 3.3 },
    { id: 'svp', from: 'servo.plug', to: 'jack.+', color: 'red', carries: 'Servo power', why: 'From the adapter.', volts: 5, amps: 0.15 },
    { id: 'rv', from: 'ring.5V', to: 'jack.+', color: 'red', carries: '5 V for the LEDs', why: 'Up to 0.7 A at full red: straight from the adapter.', volts: 5, amps: 0.25 },
    { id: 'rg', from: 'ring.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'rd', from: 'ring.DIN', to: 'esp32.D4', color: 'green', carries: 'LED colours', why: 'A 3.3 V signal usually works for WS2812 at 5 V; a level shifter makes it bulletproof.', volts: 3.3 },
    { id: 'tv', from: 'tft.VCC', to: 'jack.+', color: 'red', carries: '5 V for the screen', why: 'Module has its own regulator.', volts: 5, amps: 0.09 },
    { id: 'tg', from: 'tft.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'tcs', from: 'tft.CS', to: 'esp32.D5', color: 'purple', carries: 'SPI chip select', why: '"Screen, listen."', volts: 3.3 },
    { id: 'tdc', from: 'tft.DC', to: 'esp32.D2', color: 'green', carries: 'Data / command', why: 'Pixels or instructions.', volts: 3.3 },
    { id: 'tmosi', from: 'tft.MOSI', to: 'esp32.D23', color: 'blue', carries: 'SPI data', why: 'Fast SPI pin.', volts: 3.3 },
    { id: 'tsck', from: 'tft.SCK', to: 'esp32.D18', color: 'yellow', carries: 'SPI clock', why: 'Fast SPI pin.', volts: 3.3 },
    { id: 'trst', from: 'tft.RESET', to: 'esp32.D15', color: 'grey', carries: 'Reset', why: 'Clean start.', volts: 3.3 },
    { id: 'tled', from: 'tft.LED', to: 'esp32.3V3', color: 'orange', carries: 'Backlight', why: 'Always on.', volts: 3.3 },
    { id: 'qb', from: 'esp32.D27', to: 'rb.1', color: 'white', carries: 'Alarm → 1 kΩ', why: 'Base current ≈ 2.6 mA.', volts: 3.3, amps: 0.0026 },
    { id: 'qb2', from: 'rb.2', to: 'q1.B', color: 'white', carries: 'Into the base', why: 'Turns the transistor on.', volts: 0.7, amps: 0.0026 },
    { id: 'bzp', from: 'bz.+', to: 'jack.+', color: 'red', carries: '5 V to the buzzer', why: 'Buzzer power.', volts: 5, amps: 0.03 },
    { id: 'bzm', from: 'bz.-', to: 'q1.C', color: 'black', carries: 'Buzzer − to the collector', why: 'Low-side switch.', volts: 0.2, amps: 0.03 },
    { id: 'qe', from: 'q1.E', to: 'esp32.GND2', color: 'black', carries: 'Emitter to ground', why: 'Current out.', volts: 0 },
  ],
  steps: [
    { chapter: 'Base', title: 'Base, power and ESP32', say: 'Printed base, 5 V socket, perfboard and the ESP32.', why: 'Same start as the radar station.', add: ['base', 'jack', 'esp32'], wires: ['p5', 'pg'] },
    { chapter: 'Ears', title: 'Mast and servo', say: 'A tall mast with the servo on top.', why: 'High mics hear the sky better and the table less.', add: ['servo.tower', 'servo'], wires: ['sv', 'svp'] },
    { chapter: 'Ears', title: 'Microphone bar', say: 'Horn, then the 22 cm bar.', why: 'The spacing sets how big the time difference can be: 0.22 m ÷ 343 m/s ≈ 0.64 ms.', add: ['horn', 'bar'] },
    { chapter: 'Ears', title: 'Two microphones', say: 'An INMP441 at each end, facing up, with foam windscreens. They share SCK, WS and SD; one L/R pin to GND, the other to 3.3 V.', why: 'One I²S bus, two time slots: perfectly synchronised stereo.', careful: 'Same wire lengths to both mics.', add: ['micL', 'micR', 'micLFoam', 'micRFoam'], wires: ['micLv', 'micLg', 'micLlr', 'micLsck', 'micLws', 'micLsd', 'micRv', 'micRg', 'micRlr', 'micRsck', 'micRws', 'micRsd'], code: [[5, 7], [12, 13]] },
    { chapter: 'Display', title: 'Screen', say: 'The 2.8" screen on its stand, SPI to the ESP32.', why: 'Bearing, confidence and live spectrum.', add: ['stand', 'tft'], wires: ['tv', 'tg', 'tcs', 'tdc', 'tmosi', 'tsck', 'trst', 'tled'] },
    { chapter: 'Display', title: 'LED ring', say: 'The ring sits on the bar, between the mics.', why: 'Seen from anywhere in the garden.', add: ['ring'], wires: ['rv', 'rg', 'rd'] },
    { chapter: 'Alarm', title: 'Buzzer switch', say: 'GPIO27 → 1 kΩ → transistor; buzzer between 5 V and the collector.', why: 'Same transistor switch as the radar station.', add: ['q1', 'rb', 'bz'], wires: ['qb', 'qb2', 'bzp', 'bzm', 'qe'] },
    { chapter: 'Listen', title: 'Upload and listen', say: 'Power on outdoors, somewhere quiet. Fly a drone (legally) 20–50 m away to test.', why: 'It needs a few seconds of steady "comb" before it trusts it.', power: true, code: [[16, 26], [35, 46]] },
  ],
  code: {
    file: 'sky_watch.ino', lines: [
      L('#include <ESP_I2S.h>', 'Sound in (ESP32 Arduino core 3.x).'),
      L('#include <arduinoFFT.h>', 'arduinoFFT 2.x: frequency analysis.'),
      L('#include <ESP32Servo.h>'),
      L('const int N = 1024, FS = 16000;', '1024 samples at 16 kHz = 64 ms of sound per look.'),
      L('I2SClass mics;'),
      L('int32_t raw[2 * N];', 'Stereo, interleaved: L, R, L, R…'),
      L('double re[N], im[N], left[N], right[N];'),
      L('ArduinoFFT<double> fft(re, im, N, FS);'),
      L('Servo head; float bearing = 0, conf = 0;'),
      L(''),
      L('void setup() {'),
      L('  mics.setPins(32, 33, -1, 35);', 'SCK 32, WS 33, data in on 35.'),
      L('  mics.begin(I2S_MODE_STD, FS, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_STEREO);', 'Stereo: left mic in one slot, right in the other.'),
      L('  head.attach(13); pinMode(27, OUTPUT);'),
      L('}'),
      L('float combScore() {', 'How strongly the propeller "comb" shows up, 0…1.'),
      L('  for (int i = 0; i < N; i++) { re[i] = left[i]; im[i] = 0; }'),
      L('  fft.windowing(FFTWindow::Hamming, FFTDirection::Forward);'),
      L('  fft.compute(FFTDirection::Forward); fft.complexToMagnitude();', 'Now re[k] = loudness at frequency k × 15.6 Hz.'),
      L('  double best = 0;'),
      L('  for (int f0 = 6; f0 < 26; f0++) {', 'Try fundamentals ~100–400 Hz…'),
      L('    double s = re[f0] + re[2 * f0] + re[3 * f0] + re[4 * f0];', '…and add up its first four harmonics.'),
      L('    best = max(best, s);'),
      L('  }'),
      L('  double avg = 0; for (int k = 5; k < 200; k++) avg += re[k]; avg /= 195;'),
      L('  return constrain((best / (4 * avg) - 2) / 6, 0, 1);', 'Comb much louder than the average background → high score.'),
      L('}'),
      L('int delaySamples() {', 'Cross-correlation: slide right against left, find the best match.'),
      L('  long bestSum = LONG_MIN; int bestLag = 0;'),
      L('  for (int lag = -10; lag <= 10; lag++) {', '±10 samples = ±0.63 ms = the most a 22 cm bar can give.'),
      L('    long s = 0; for (int i = 20; i < N - 20; i++) s += (long)(left[i] / 256) * (long)(right[i + lag] / 256);'),
      L('    if (s > bestSum) { bestSum = s; bestLag = lag; } }'),
      L('  return bestLag;'),
      L('}'),
      L('void loop() {'),
      L('  mics.readBytes((char*)raw, sizeof(raw));', 'Grab 64 ms of stereo sound.'),
      L('  for (int i = 0; i < N; i++) { left[i] = raw[2 * i] >> 8; right[i] = raw[2 * i + 1] >> 8; }', 'Split into left and right.'),
      L('  conf = 0.8 * conf + 0.2 * combScore();', 'Smooth: one loud moment isn\'t a drone.'),
      L('  if (conf > 0.3) {'),
      L('    float dt = delaySamples() / (float)FS;'),
      L('    float a = degrees(asin(constrain(dt * 343.0 / 0.22, -1, 1)));', 'Delay × speed of sound ÷ mic spacing = sin(angle).'),
      L('    bearing = 0.8 * bearing + 0.2 * a;'),
      L('    head.write(90 + bearing);', 'Turn toward the sound.'),
      L('  }'),
      L('  digitalWrite(27, conf > 0.55);', 'Alarm.'),
      L('}'),
    ],
  },
  checks: () => [{ level: 'ok', title: 'Mic spacing vs sample rate', detail: 'The biggest possible delay is about 10 samples, so the bearing has roughly ±6° steps (better with interpolation).', math: '0.22 m ÷ 343 m/s = 0.64 ms × 16 000 Hz ≈ 10 samples' }],
  breaks: [
    { title: 'Alarms on windy days', see: 'Red ring with no drone.', why: 'Wind rumble on the mics.', fix: 'Foam windscreens, and ignore everything below 100 Hz.' },
    { title: 'Bearing jumps around', see: 'Bar twitches back and forth.', why: 'Echoes off walls give false delays.', fix: 'Average longer; mount it away from walls.' },
    { title: 'Always pointing straight ahead', see: 'Bearing stuck at 0°.', why: 'Both mics on the same L/R setting: they talk over each other.', fix: 'One L/R to GND, the other to 3.3 V.' },
    { title: 'Mixed up left and right', see: 'It turns away from the sound.', why: 'Mics swapped.', fix: 'Swap the L/R wires, or flip the sign in code.' },
  ],
};
