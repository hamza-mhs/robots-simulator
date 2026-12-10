import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { esp32, horn, SERVO } from '../../models/components';
import { carrier, fasten, resistorFlat, screwMesh, servoTower } from '../../models/mount';
import { box, mat } from '../../models/kit';
import { barrelJack, buzzer, ld2410, npn, tft28 } from '../../models/parts2';
import { FILAMENT, PETG } from '../../models/printed';
import type { ProjectDef, RunHooks } from '../types';
import { L, screenTexture } from './util';

const sg = SERVO.SG90;

export const mmRadar: ProjectDef = {
  id: 'mmwave-radar', name: 'Real radar station with a sweep display', tagline: 'A 24 GHz radar module on a turning head finds people, even through thin walls, and draws them on a colour screen with distance and "moving / still".',
  category: 'Sensing & tracking', level: 'Intermediate', time: '1 weekend', brain: 'ESP32', sensors: ['24 GHz mmWave radar (LD2410C)', '2.8" colour screen', 'Buzzer'],
  honest: 'This is real radar (radio waves), unlike the ultrasonic scanner. But the LD2410 is a presence sensor: it tells you how far away the nearest person is and whether they\'re moving, not where they are left-to-right. Turning it on a servo gives a rough direction (its beam is about 60° wide). It sees people well; it\'s not built to see small objects like drones.',
  howItWorks: [
    'The radar chip sends out 24 GHz radio waves and listens for the echoes, 10+ times a second.',
    'Echoes that change a tiny bit each time come from something moving (or breathing): that\'s how it finds people.',
    'A servo turns the radar slowly left and right. At each angle the ESP32 asks: "anyone there, how far, moving or still?"',
    'It draws a dot on the screen at that angle and distance, and beeps when someone comes closer than 1.5 m.',
  ],
  sequence: [['ESP32', 'Servo', 'turn to angle a'], ['Radar', 'ESP32', 'UART 256 000 baud: distance + energy'], ['ESP32', 'ESP32', 'nearest target → (a, d) dot'], ['ESP32', 'Screen', 'SPI: draw sweep + dot + text'], ['ESP32', 'Transistor', 'base current if d < 1.5 m'], ['Transistor', 'Buzzer', 'switches 5 V → beep']],
  build: () => {
    const A = new Asm();
    A.add(A.root, 'base', box(180, 30, 130, PETG(0x2b2d33), [0, 15, 0], 5), 1, [0, -40, 0], 'base');
    const jack = barrelJack(); jack.position.set(-80, 31, 48); A.add(A.root, 'barrelJack', jack, 1, [0, 40, 0], 'jack');
    A.add(A.root, 'foamTape', box(14, 1, 12, mat(0x3a3a3a, { rough: 0.95 }), [-80, 30.5, 48]), 1, [0, 30, 0], 'jack.tape');
    // ESP32 in sockets on a perfboard carrier (on 6 mm standoffs); the alarm transistor, its base resistor and the buzzer live on it too
    const es = esp32(); es.position.set(-40, 0, -42); A.add(A.root, 'esp32', es, 2, [0, 60, 0], 'esp32');
    const cr = carrier(A, A.root, es, 30, 2, { size: [88.9, 60.96], offset: [0, -12], stand: 6, ex: [0, 40, 0], name: 'esp32' });
    // servo tower + radar head
    const tw = servoTower(A, A.root, 'SG90', [55 - (sg.L / 2 - sg.off), 30, -20], 3, 'servo', { extra: 26 });
    const pan = new THREE.Group(); pan.position.set(55 - (sg.L / 2 - sg.off), tw.tipY, -20); A.root.add(pan);
    A.add(pan, 'horn', horn(14), 4, [0, 30, 0], 'horn');
    // holder: plate on the horn + an upright with a window for the radar's pins
    const holder = new THREE.Group(); const HM = PETG(FILAMENT.leg);
    holder.add(box(16, 2.4, 16, HM, [0, 3, 0], 1), box(3, 22, 30, HM, [6, 14, -7], 0.8), box(3, 22, 6, HM, [6, 14, 19], 0.8), box(3, 4, 8, HM, [6, 5, 12], 0.4), box(3, 4, 8, HM, [6, 23, 12], 0.4));
    A.add(pan, 'radarHolder', holder, 4, [0, 40, 0], 'holder');
    for (const [k, x] of [[0, -5], [1, 5]] as const) { const sc = screwMesh(6, 'M2'); sc.position.set(x, 4.2, 0); A.add(pan, 'm2screw', sc, 4, [0, 50, 0], 'holder.screw' + k); }
    // the LD2410 has no mounting holes: it sits on a pad of double-sided foam tape, pins back through the window
    A.add(pan, 'foamTape', box(1.5, 7.5, 22, mat(0x3a3a3a, { rough: 0.95 }), [8.25, 14, -4]), 5, [40, 0, 0], 'radar.tape');
    const rd = ld2410(); orient(rd, [0, 0, -1], [1, 0, 0]); rd.position.set(9, 14, 0); A.add(pan, 'ld2410', rd, 5, [50, 0, 0], 'radar');
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x7dffa8, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
    beam.rotation.z = Math.PI / 2; const beamG = new THREE.Group(); beamG.add(beam);
    // screen stand: foot + panel leaning back at 39°, the TFT on 10 mm nylon spacers (its header pins point back)
    const TA = 0.68, sn = new THREE.Vector3(0, Math.sin(TA), Math.cos(TA));
    const SZ = 45, pc = new THREE.Vector3(-10, 33 + 29 * Math.cos(TA), SZ - 29 * Math.sin(TA) + 14);
    const stand = new THREE.Group();
    const panel = box(96, 58, 3, PETG(FILAMENT.leg), [0, 0, 0], 1); panel.rotation.x = -TA; panel.position.copy(pc);
    stand.add(box(96, 3, 40, PETG(FILAMENT.leg), [-10, 31.5, SZ], 1), panel, box(4, 24, 30, PETG(FILAMENT.leg), [-56, 44, SZ - 10], 0.8), box(4, 24, 30, PETG(FILAMENT.leg), [36, 44, SZ - 10], 0.8));
    A.add(A.root, 'screenStand', stand, 6, [0, 30, 40], 'stand');
    const tft = tft28(); orient(tft, [1, 0, 0], [0, Math.sin(TA), Math.cos(TA)]); tft.position.copy(pc).addScaledVector(sn, 1.5 + 10); A.add(A.root, 'tft28', tft, 6, [0, 40, 60], 'tft');
    fasten(A, A.root, tft, 6, { h: 10, size: 'M3', nylon: true, under: 3, ex: [0, 40, 60], name: 'tft' });
    // alarm: transistor + resistor + buzzer on the carrier
    const q = npn('2N2222'); A.add(cr.group, 'npn', cr.place(q, 30, 18), 7, [0, 30, 0], 'q1');
    const rb = resistorFlat(1000); A.add(cr.group, 'res1k', cr.place(rb, 14, 18), 7, [0, 30, 0], 'rb');
    const bz = buzzer(); A.add(cr.group, 'buzzer', cr.place(bz, -26, 20), 7, [0, 40, 0], 'bz');
    // people walking around (props)
    const props = new THREE.Group(); props.add(beamG);
    const people = [0, 1, 2].map(i => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.CapsuleGeometry(140, 900, 6, 12), new THREE.MeshStandardMaterial({ color: [0x6b7a90, 0x8a6b5a, 0x5a7a6b][i], roughness: 0.8 }))); (g.children[0] as THREE.Mesh).position.y = 590; (g.children[0] as THREE.Mesh).castShadow = true; g.add(new THREE.Mesh(new THREE.SphereGeometry(110, 20, 14), new THREE.MeshStandardMaterial({ color: 0xd8b49a, roughness: 0.7 }))); (g.children[1] as THREE.Mesh).position.y = 1260; g.scale.setScalar(0.32); props.add(g); return g; });
    const screen = screenTexture(tft.userData.screen as THREE.Mesh, 320, 240);
    const dots: { a: number; d: number; mv: boolean; age: number }[] = [];
    let ang = 90, dir = 1, beep = 0;
    const origin = new THREE.Vector3();
    const run: RunHooks = {
      controls: [{ id: 'speed', label: 'Sweep speed', kind: 'slider', min: 0.3, max: 2, step: 0.1, value: 1 }, { id: 'alarm', label: 'Beep when close', kind: 'toggle', value: 1 }],
      rest: () => { pan.rotation.y = 0; },
      frame: ({ t, dt, params }) => {
        ang += dir * 40 * params.speed * dt; if (ang > 150) { ang = 150; dir = -1; } if (ang < 30) { ang = 30; dir = 1; }
        const yaw = (ang - 90) * Math.PI / 180; pan.rotation.y = yaw;
        pan.getWorldPosition(origin); beamG.position.copy(origin); beamG.rotation.y = yaw; const len = 1100; beam.scale.set(len * 0.58, len, len * 0.58); beam.position.set(len / 2 + 12, 14, 0);
        // people: one walks a loop, one stands (breathing), one wanders in and out
        const P = [[900 + 250 * Math.cos(t * 0.4), 450 * Math.sin(t * 0.4), true], [1500, -700, false], [400 + 600 * (0.5 + 0.5 * Math.sin(t * 0.23)), 350, true]] as const;
        let best: { d: number; mv: boolean } | null = null;
        P.forEach(([x, z, mv], i) => {
          people[i].position.set(x, 0, z);
          const dx = x - origin.x, dz = z - origin.z, d = Math.hypot(dx, dz) / 1000, a = Math.atan2(-dz, dx) - yaw;
          if (Math.abs(a) < 0.52 && d < 6 && (!best || d < best.d)) best = { d, mv };
        });
        for (const x of dots) x.age += dt; while (dots.length && dots[0].age > 4) dots.shift();
        const b = best as { d: number; mv: boolean } | null;
        if (b) dots.push({ a: ang, d: b.d, mv: b.mv, age: 0 });
        beep = params.alarm && b && b.d < 1.5 ? beep + dt : 0;
        // draw the screen
        const { g, tex } = screen, W = 320, H = 240, cx = 160, cy = 205, R = 185;
        g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        g.strokeStyle = '#1e5a34'; g.lineWidth = 1.2; g.fillStyle = '#3f8f5f'; g.font = '11px monospace';
        for (const m of [2, 4, 6]) { g.beginPath(); g.arc(cx, cy, (m / 6) * R * 0.95, Math.PI * 1.17, Math.PI * 1.83); g.stroke(); g.fillText(m + 'm', cx + 3, cy - (m / 6) * R * 0.95 + 11); }
        const P2 = (a: number, d: number) => { const th = (180 - a) * Math.PI / 180, r = (d / 6) * R * 0.95; return [cx + Math.cos(th) * r, cy - Math.sin(th) * r]; };
        for (const x of dots) { const [X, Y] = P2(x.a, x.d); g.fillStyle = x.mv ? `rgba(255,190,80,${1 - x.age / 4})` : `rgba(120,200,255,${1 - x.age / 4})`; g.beginPath(); g.arc(X, Y, 4, 0, 7); g.fill(); }
        const [ex, ey] = P2(ang, 6); g.strokeStyle = '#7dffa8'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(ex, ey); g.stroke();
        g.fillStyle = '#0b1a10'; g.fillRect(0, 0, W, 34); g.fillStyle = '#7dffa8'; g.font = 'bold 14px monospace';
        g.fillText(b ? `TARGET ${b.d.toFixed(1)} m  ${b.mv ? 'MOVING' : 'STILL'}` : 'NO TARGET', 8, 22);
        g.fillStyle = '#9fd8b4'; g.font = '12px monospace'; g.fillText(`${Math.round(ang)}°`, W - 44, 22);
        if (beep && Math.floor(beep * 6) % 2 === 0) { g.fillStyle = '#ff4a3a'; g.fillRect(W - 90, 40, 82, 20); g.fillStyle = '#fff'; g.fillText('TOO CLOSE', W - 86, 54); }
        tex.needsUpdate = true;
        return { status: b ? `${Math.round(ang)}° · person at ${b.d.toFixed(1)} m · ${b.mv ? 'moving' : 'still (breathing)'}${beep ? ' · BEEP' : ''}` : `${Math.round(ang)}° · nobody in the beam`, load: beep ? 1 : 0.6 };
      },
    };
    return { asm: A, camera: [200, 320, 480], target: [0, 50, 0], props, run };
  },
  parts: {
    esp32: { name: 'ESP32 DevKit', cat: 'brain', what: 'A fast little computer with Wi-Fi.', why: 'Reads the radar over serial, drives the servo and draws on the screen.', without: 'Nothing happens.', amps: 0.08, rail: 'sup', logic: 3.3, pinMaxmA: 20 },
    ld2410: { name: 'HLK-LD2410C 24 GHz radar', cat: 'sensor', what: 'A tiny radar: radio waves out, echoes back.', why: 'It notices people even when they sit still (it sees breathing) and works in the dark.', without: 'No targets.', spot: 'On the turning head, antennas facing out, nothing metal in front.', specs: [['Range', 'up to ~6 m'], ['Beam', '≈ ±60°'], ['Output', 'distance, moving/still energy (UART)']], amps: 0.08, rail: 'sup', logic: 3.3, vin: [4.5, 6] },
    sg90: { name: 'SG90 servo', cat: 'motor', what: 'Turns to an angle.', why: 'Sweeps the radar left and right.', without: 'One direction only.', amps: 0.01, runAmps: 0.15, peakAmps: 0.5, rail: 'sup', vin: [4.8, 6] },
    tft28: { name: '2.8" ILI9341 colour screen', cat: 'screen', what: '320 × 240 colour pixels over SPI.', why: 'Shows the sweep, the dots and the distance like a real radar scope.', without: 'You\'d need a laptop to see anything.', specs: [['Bus', 'SPI (fast)'], ['Logic', '3.3 V']], amps: 0.09, rail: 'sup', logic: 3.3, vin: [3.3, 5.5] },
    npn: { name: '2N2222 NPN transistor', cat: 'power', what: 'An electronic switch: a small current into the base lets a bigger current flow through.', why: 'The buzzer wants 30 mA; an ESP32 pin should give only a few. The transistor does the heavy lifting.', without: 'The pin works too hard and the beep is weak.', specs: [['Gain', '≥ 100'], ['Max', '600 mA']] },
    res1k: { name: '1 kΩ resistor', cat: 'power', what: 'Limits the base current.', why: 'Without it the transistor\'s base would pull too much from the pin.', without: 'Overloaded pin.', specs: [['Colours', 'brown, black, red, gold']] },
    buzzer: { name: 'Active 5 V buzzer', cat: 'screen', what: 'Makes a beep when it gets power.', why: 'You hear when someone comes too close.', without: 'Silent alarm.', amps: 0.03, rail: 'sup' },
    barrelJack: { name: '5 V 2 A power input', cat: 'power', what: 'Socket for a 5 V adapter.', why: 'USB from a laptop gives only 0.5 A: not enough for servo + screen + radar.', without: 'Brownouts.' },
    perfboard: { name: 'Perfboard', cat: 'hardware', what: 'Holes for soldering.', why: 'Holds the ESP32 and the alarm parts.', without: 'Loose wires.' },
    socket: { name: 'Header sockets', cat: 'hardware', qty: 2, what: 'Sockets.', why: 'ESP32 unplugs for reprogramming.', without: 'Soldered for good.' },
    base: { name: 'Base box', cat: 'printed', what: 'Printed box.', why: 'Holds it all.', without: 'Wobbly.', printed: { material: 'PLA', infill: '15%', time: '4 h' } },
    tower: { name: 'Servo tower', cat: 'printed', what: 'Printed tower.', why: 'Lifts the radar above the screen and table.', without: 'It sees the desk.', printed: { material: 'PLA', infill: '20%', time: '1 h' } },
    radarHolder: { name: 'Radar holder', cat: 'printed', what: 'Printed bracket.', why: 'Holds the radar upright on the horn.', without: 'No turning.', printed: { material: 'PLA', infill: '30%', time: '25 m' } },
    screenStand: { name: 'Screen stand', cat: 'printed', what: 'Angled stand.', why: 'Tilts the screen toward you.', without: 'Hard to read.', printed: { material: 'PLA', infill: '20%', time: '1 h' } },
    horn: { name: 'Servo horn', cat: 'hardware', what: 'Arm on the shaft.', why: 'Holder screws to it.', without: 'No turning.' },
  },
  nameOf: () => null,
  rails: [
    { id: 'sup', name: '5 V 2 A adapter', volts: 5, capA: 2, peakA: 2.5, from: '', kind: 'supply' },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'sup', kind: 'linear', dropout: 1.1 },
  ],
  wires: [
    { id: 'p5', from: 'jack.+', to: 'esp32.VIN', color: 'red', carries: '5 V into the ESP32', why: 'VIN feeds its own 3.3 V regulator.', volts: 5, amps: 0.1 },
    { id: 'pg', from: 'jack.-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    { id: 'rv', from: 'radar.VCC', to: 'jack.+', color: 'red', carries: '5 V for the radar', why: 'The LD2410 runs on 5 V; its signals are 3.3 V.', volts: 5, amps: 0.08 },
    { id: 'rg', from: 'radar.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'rtx', from: 'radar.TX', to: 'esp32.RX2', color: 'yellow', carries: 'Radar data (serial, 256 000 baud)', why: 'Radar TX → ESP32 RX: one talks, one listens.', avoid: 'Leave slack: these wires twist as the head turns.', volts: 3.3 },
    { id: 'rrx', from: 'radar.RX', to: 'esp32.TX2', color: 'white', carries: 'Commands to the radar', why: 'Used to change its settings.', volts: 3.3 },
    { id: 'sv', from: 'servo.plug', to: 'esp32.D13', color: 'orange', carries: 'Servo signal (red → 5 V, brown → GND)', why: 'Any GPIO can make servo pulses on the ESP32.', volts: 3.3 },
    { id: 'svp', from: 'servo.plug', to: 'jack.+', color: 'red', carries: 'Servo power', why: 'From the adapter, not the ESP32.', volts: 5, amps: 0.15 },
    { id: 'tv', from: 'tft.VCC', to: 'jack.+', color: 'red', carries: '5 V for the screen', why: 'The module has its own 3.3 V regulator.', volts: 5, amps: 0.09 },
    { id: 'tg', from: 'tft.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'tcs', from: 'tft.CS', to: 'esp32.D5', color: 'purple', carries: 'SPI chip select', why: '"Screen, listen."', volts: 3.3 },
    { id: 'trst', from: 'tft.RESET', to: 'esp32.D15', color: 'grey', carries: 'Reset', why: 'Clean start.', volts: 3.3 },
    { id: 'tdc', from: 'tft.DC', to: 'esp32.D2', color: 'green', carries: 'Data / command', why: 'Pixels or instructions?', volts: 3.3 },
    { id: 'tmosi', from: 'tft.MOSI', to: 'esp32.D23', color: 'blue', carries: 'SPI data (pixels)', why: 'The ESP32\'s fast SPI pin.', volts: 3.3 },
    { id: 'tsck', from: 'tft.SCK', to: 'esp32.D18', color: 'yellow', carries: 'SPI clock', why: '40 MHz: fast enough for smooth animation.', volts: 3.3 },
    { id: 'tled', from: 'tft.LED', to: 'esp32.3V3', color: 'orange', carries: 'Backlight on', why: 'Always on.', volts: 3.3 },
    { id: 'qb', from: 'esp32.D27', to: 'rb.1', color: 'white', carries: 'Alarm signal → 1 kΩ', why: 'The resistor sets the base current to ≈ 2.6 mA.', volts: 3.3, amps: 0.0026 },
    { id: 'qb2', from: 'rb.2', to: 'q1.B', color: 'white', carries: 'Into the transistor\'s base', why: 'A little current here…', volts: 0.7, amps: 0.0026 },
    { id: 'bzp', from: 'bz.+', to: 'jack.+', color: 'red', carries: '5 V to the buzzer +', why: '…lets a bigger current flow through the buzzer.', volts: 5, amps: 0.03 },
    { id: 'bzm', from: 'bz.-', to: 'q1.C', color: 'black', carries: 'Buzzer − to the collector', why: 'The transistor switches the buzzer\'s ground side ("low-side switch").', volts: 0.2, amps: 0.03 },
    { id: 'qe', from: 'q1.E', to: 'esp32.GND2', color: 'black', carries: 'Emitter to ground', why: 'Current leaves through the emitter.', volts: 0 },
  ],
  steps: [
    { chapter: 'Base', title: 'Base and power socket', say: 'Printed base box with a 5 V 2 A socket.', why: 'Servo + screen + radar together need more than a laptop USB port gives.', add: ['base', 'jack'] },
    { chapter: 'Base', title: 'Perfboard and ESP32', say: 'Header sockets on the perfboard, ESP32 plugged in; 5 V into VIN.', why: 'Sockets let you pull it out to reprogram.', add: ['esp32'], wires: ['p5', 'pg'] },
    { chapter: 'Radar head', title: 'Servo tower', say: 'A printed tower at the back with the servo on top. Signal to GPIO13, power from the socket.', why: 'High up, the radar sees over the desk.', careful: 'Centre the servo (90°) before the horn goes on.', add: ['servo.tower', 'servo'], wires: ['sv', 'svp'], code: [[10, 10], [17, 17]] },
    { chapter: 'Radar head', title: 'Horn and holder', say: 'Horn on the servo, radar holder on the horn.', why: 'Now the holder turns.', add: ['horn', 'holder'] },
    { chapter: 'Radar head', title: 'The radar', say: 'LD2410 in the holder, antennas facing out. 5 V, ground, TX → RX2, RX → TX2.', why: 'Serial: one side talks while the other listens, so TX goes to RX.', careful: 'Nothing metal in front of the antennas.', add: ['radar.tape', 'radar'], wires: ['rv', 'rg', 'rtx', 'rrx'], code: [[3, 4], [15, 16], [23, 25]] },
    { chapter: 'Screen', title: 'Screen on its stand', say: 'The 2.8" screen on an angled stand. 5 V, ground, then five SPI wires.', why: 'SPI is fast enough to redraw the sweep smoothly.', add: ['stand', 'tft'], wires: ['tv', 'tg', 'tcs', 'trst', 'tdc', 'tmosi', 'tsck', 'tled'], code: [[2, 2], [5, 6], [18, 19], [26, 33]] },
    { chapter: 'Alarm', title: 'Transistor switch and buzzer', say: 'GPIO27 → 1 kΩ → transistor base. Buzzer from 5 V to the collector; emitter to ground.', why: 'A pin gives a tiny base current; the transistor lets the buzzer\'s bigger current through.', careful: 'Flat face toward you: legs are E, B, C from left to right.', add: ['q1', 'rb', 'bz'], wires: ['qb', 'qb2', 'bzp', 'bzm', 'qe'], code: [[11, 11], [34, 35]] },
    { chapter: 'Run', title: 'Power on and sweep', say: 'Plug in the adapter. The head sweeps; people show as dots: orange = moving, blue = still.', why: 'Angle from the servo + distance from the radar = a dot.', power: true, code: [[21, 37]] },
  ],
  code: {
    file: 'radar_station.ino', lines: [
      L('#include <ESP32Servo.h>'),
      L('#include <TFT_eSPI.h>', 'Set ILI9341 and the pins below in its User_Setup.h.'),
      L('#include <ld2410.h>', 'The "ld2410" library by ncmreynolds.'),
      L('ld2410 radar;'),
      L('TFT_eSPI tft;'),
      L('const int CX = 160, CY = 205, R = 175;', 'Centre and radius of the radar picture on screen.'),
      L('Servo head;'),
      L('int ang = 30, dir = 2;'),
      L(''),
      L('const int SERVO_PIN = 13;'),
      L('const int BUZZER = 27;', 'Through the 1 kΩ resistor to the transistor.'),
      L(''),
      L('void setup() {'),
      L('  pinMode(BUZZER, OUTPUT);'),
      L('  Serial2.begin(256000, SERIAL_8N1, 16, 17);', 'The radar talks at 256 000 baud on RX2 (16) / TX2 (17).'),
      L('  radar.begin(Serial2);'),
      L('  head.attach(SERVO_PIN);'),
      L('  tft.init(); tft.setRotation(1);', 'Landscape.'),
      L('  tft.fillScreen(TFT_BLACK);'),
      L('}'),
      L('void loop() {'),
      L('  head.write(ang); delay(40);', 'Small step, give it time to settle.'),
      L('  radar.read();', 'Read whatever the radar has sent.'),
      L('  bool moving = radar.movingTargetDetected();'),
      L('  int cm = moving ? radar.movingTargetDistance() : radar.stationaryTargetDistance();', 'Distance of the moving target, or the still one.'),
      L('  float th = radians(180 - ang);'),
      L('  tft.drawLine(CX, CY, CX + cos(th) * R, CY - sin(th) * R, TFT_DARKGREEN);', 'The sweep line.'),
      L('  if (radar.presenceDetected() && cm > 0 && cm < 600) {', 'Someone there, within 6 m?'),
      L('    float r = cm * R / 600.0;'),
      L('    tft.fillCircle(CX + cos(th) * r, CY - sin(th) * r, 3, moving ? TFT_ORANGE : TFT_CYAN);', 'Orange = moving, cyan = still.'),
      L('    tft.fillRect(0, 0, 320, 30, TFT_BLACK);'),
      L('    tft.drawString(String(cm / 100.0, 1) + " m " + (moving ? "MOVING" : "STILL"), 8, 8, 2);', 'Distance and state as text.'),
      L('  }'),
      L('  bool close = radar.presenceDetected() && cm > 0 && cm < 150;'),
      L('  digitalWrite(BUZZER, close);', 'Closer than 1.5 m → transistor on → beep.'),
      L('  ang += dir; if (ang >= 150 || ang <= 30) { dir = -dir; tft.fillScreen(TFT_BLACK); }', 'Bounce at the ends and start a fresh picture.'),
      L('}'),
    ],
  },
  checks: () => [
    { level: 'ok', title: 'Transistor fully on (saturated)', detail: 'The base current is ~9× more than the buzzer needs, so the transistor switches hard on and stays cool.', math: 'Ib = (3.3 − 0.7) V ÷ 1 kΩ = 2.6 mA; needed Ic ÷ hFE = 30 mA ÷ 100 = 0.3 mA' },
    { level: 'ok', title: 'GPIO27 current', detail: 'The pin only supplies the base current.', math: '2.6 mA ≪ 20 mA per pin' },
  ],
  breaks: [
    { title: 'Dots everywhere, even with nobody there', see: 'Ghost targets.', why: 'Fans, curtains and the servo\'s own movement look like "moving".', fix: 'Raise the sensitivity gates in the radar\'s settings; pause briefly at each angle.' },
    { title: 'No data from the radar', see: '"NO TARGET" forever.', why: 'Wrong baud rate, or TX/RX not crossed.', fix: '256 000 baud, radar TX → ESP32 RX2.' },
    { title: 'Screen white', see: 'Backlight on, nothing drawn.', why: 'TFT_eSPI set up for a different screen or different pins.', fix: 'Check User_Setup.h: ILI9341 + your pin numbers.' },
    { title: 'Buzzer weak or silent', see: 'Faint beep.', why: 'Transistor in backwards.', fix: 'Flat face toward you: E, B, C.' },
  ],
};
