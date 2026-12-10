import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { buck, esp32 } from '../../models/components';
import { carrier, resistorFlat, screwMesh } from '../../models/mount';
import { box, cyl, group, mat } from '../../models/kit';
import { barrelJack, diode, max9814, mosfet, solenoid } from '../../models/parts2';
import { FILAMENT, PETG } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { L } from './util';

const CH = [{ id: 'A', name: 'drum', pin: 'D25', z: 0 }, { id: 'B', name: 'cowbell', pin: 'D26', z: 95 }, { id: 'C', name: 'bottle', pin: 'D27', z: -95 }] as const;
const PATTERN = ['A..A..A.A...A...', '..B...B...B...B.', '....C.......C..C'];

export const drummer: ProjectDef = {
  id: 'robot-drummer', name: 'Robot drummer', tagline: 'Three solenoids hit a drum, a cowbell and a bottle. Clap a rhythm and it plays it back. A transistor switch with a protection diode for every hit.',
  category: 'Music & fun', level: 'Intermediate', time: 'A weekend', brain: 'ESP32', sensors: ['Microphone (MAX9814)'],
  howItWorks: [
    'A solenoid is a coil of wire with a metal rod inside. Put 12 V on the coil and the rod shoots out: that\'s the drumstick.',
    'An ESP32 pin can\'t give 0.5 A at 12 V, so each solenoid gets a MOSFET: a switch that a 3.3 V signal can turn on.',
    'When the coil switches off, it kicks back a big voltage spike. A diode across the coil catches it so the MOSFET survives.',
    'The microphone listens for claps. The ESP32 measures the gaps between them and plays the same rhythm back.',
  ],
  sequence: [['Mic', 'ESP32', 'analog: clap peaks'], ['ESP32', 'ESP32', 'gaps between claps → rhythm'], ['ESP32', 'MOSFET', '3.3 V on the gate for 25 ms'], ['MOSFET', 'Solenoid', '12 V across the coil: rod shoots out'], ['Solenoid', 'Diode', 'switch-off spike, safely looped back']],
  build: () => {
    const A = new Asm();
    A.add(A.root, 'base', box(320, 8, 280, PETG(0x6b4a2e), [0, 4, 0], 4), 1, [0, -30, 0], 'base');
    // instruments
    const drum = group('drum', cyl(60, 55, mat(0xb52a2a, { rough: 0.35 }), [0, 27.5, 0], 48), cyl(61, 4, mat(0xc9ced4, { metal: 0.85, rough: 0.3 }), [0, 55, 0], 48), cyl(58, 0.5, mat(0xf2efe6, { rough: 0.8 }), [0, 57.2, 0], 48), cyl(61, 4, mat(0xc9ced4, { metal: 0.85, rough: 0.3 }), [0, 2, 0], 48));
    drum.position.set(70, 8, 0); A.add(A.root, 'drum', drum, 2, [0, 0, 0], 'drum');
    const bell = group('bell', box(34, 55, 26, mat(0xc9a14a, { metal: 0.85, rough: 0.35 }), [0, 27.5, 0], 3), cyl(3, 30, mat(0x333333), [0, 70, 0], 10)); bell.position.set(70, 8, 95); A.add(A.root, 'cowbell', bell, 2, [0, 0, 0], 'bell');
    const bottle = group('bottle', cyl(18, 70, mat(0x2f7d4a, { opacity: 0.75, rough: 0.1 }), [0, 35, 0], 32), cyl(7, 30, mat(0x2f7d4a, { opacity: 0.75, rough: 0.1 }), [0, 85, 0], 24, 8)); bottle.position.set(70, 8, -95); A.add(A.root, 'bottle', bottle, 2, [0, 0, 0], 'bottle');
    const tops = { A: 66, B: 64, C: 109 };
    const plungers: THREE.Object3D[] = [];
    for (const c of CH) {
      // one printed part per instrument: upright + arm + a drop plate at the tip the solenoid screws to
      const sy = 8 + tops[c.id] + 37, armY = sy + 15 + 5;
      const sa = group('standArm', box(14, armY + 5 - 8, 20, PETG(FILAMENT.leg), [-5, 8 + (armY + 5 - 8) / 2, c.z], 1.5), box(74.5, 10, 20, PETG(FILAMENT.leg), [-12 + 74.5 / 2, armY, c.z], 1.5), box(3, armY + 5 - (sy - 15), 20, PETG(FILAMENT.leg), [61, (armY + 5 + sy - 15) / 2, c.z], 0.6), box(30, 3, 30, PETG(FILAMENT.leg), [-5, 9.5, c.z], 1));
      A.add(A.root, 'stand', sa, 3, [0, 0, 0], 'stand' + c.id);
      for (const [k, dz] of [[0, -8], [1, 8]] as const) { const sc = screwMesh(10, 'M3', 0x2b2d31, true); sc.rotation.x = Math.PI; sc.position.set(-5, 0, c.z + dz); A.add(A.root, 'm3screw', sc, 3, [0, -20, 0], `stand${c.id}.screw${k}`); }
      const sol = solenoid(); orient(sol, [0, -1, 0], [1, 0, 0]); sol.position.set(62.5, sy, c.z); A.add(A.root, 'solenoid', sol, 4, [0, 50, 0], 'sol' + c.id); plungers.push(sol.userData.plunger);
      for (const [k, dy] of [[0, -8], [1, 8]] as const) { const sc = screwMesh(6, 'M3'); sc.rotation.z = Math.PI / 2; sc.position.set(59.5, sy + dy, c.z); A.add(A.root, 'm3screw', sc, 4, [0, 50, 0], `sol${c.id}.screw${k}`); }
    }
    // driver board at the back: ESP32 in sockets, three MOSFET switches with gate resistors, pull-downs and flyback diodes
    const es = esp32(); es.rotation.y = Math.PI / 2; es.position.set(-130, 0, -40); A.add(A.root, 'esp32', es, 6, [0, 50, 0], 'esp32');
    const cr = carrier(A, A.root, es, 8, 5, { size: [228.6, 127], offset: [40, -40], stand: 6, ex: [0, 30, 0], name: 'board', under: 8 });
    const P = (wx: number, wz: number): [number, number] => [-wz, wx + 90]; // world → carrier frame
    const at = (o: THREE.Object3D, wx: number, wz: number) => { const [x, z] = P(wx, wz); return cr.place(o, x, z); };
    const jack = barrelJack(); A.add(cr.group, 'barrelJack', at(jack, -145, 100), 5, [-30, 30, 0], 'jack');
    const bk = buck(); A.add(cr.group, 'buck', at(bk, -120, 60), 6, [0, 30, 0], 'buck');
    CH.forEach((c, i) => {
      const z = -70 + i * 70;
      const q = mosfet(); A.add(cr.group, 'mosfet', at(q, -80, z), 7, [0, 40, 0], 'q' + c.id);
      const rg = resistorFlat(220); A.add(cr.group, 'res220', at(rg, -100, z + 14), 7, [0, 30, 0], 'rg' + c.id);
      const rp = resistorFlat(10000); A.add(cr.group, 'res10k', at(rp, -80, z + 24), 7, [0, 30, 0], 'rp' + c.id);
      const d = diode(); A.add(cr.group, 'diode', at(d, -50, z), 8, [0, 30, 0], 'd' + c.id);
    });
    const mic = max9814(); A.add(cr.group, 'max9814', at(mic, -145, -100), 9, [0, 30, 0], 'mic');
    const hits = [0, 0, 0];
    let step = -1, clap = 0;
    const run: RunHooks = {
      controls: [{ id: 'play', label: 'Play', kind: 'toggle', value: 1 }, { id: 'bpm', label: 'Tempo (BPM)', kind: 'slider', min: 60, max: 180, step: 5, value: 110 }, { id: 'clap', label: 'Clap a rhythm (demo)', kind: 'button', value: 0 }],
      rest: () => { plungers.forEach(p => (p.position.x = 0)); step = -1; },
      frame: ({ t, dt, params }) => {
        if (params.clap !== clap) { clap = params.clap; }
        const s = Math.floor(t * params.bpm / 60 * 4) % 16;
        if (params.play && s !== step) { step = s; PATTERN.forEach((p, i) => { if (p[s] !== '.') hits[i] = 0.025 * 4; }); }
        hits.forEach((h, i) => { hits[i] = Math.max(0, h - dt); plungers[i].position.x = hits[i] > 0.05 ? 8 : 0; });
        const on = hits.filter(h => h > 0.05).length;
        return { status: params.play ? `Step ${step + 1}/16 · ${on ? `${on} solenoid${on > 1 ? 's' : ''} on: ${(on * 0.5).toFixed(1)} A at 12 V` : 'all off'}` : 'Stopped', load: on ? on / 1.5 : 0.1 };
      },
    };
    return { asm: A, camera: [420, 380, 420], target: [0, 60, 0], run };
  },
  parts: {
    solenoid: { name: '12 V push solenoid', cat: 'motor', qty: 3, what: 'A coil and a steel rod. Power the coil and the rod jumps out.', why: 'Fast, hard hits: exactly what a drumstick does.', without: 'That instrument stays quiet.', specs: [['Coil', '≈ 24 Ω'], ['Current', '12 V ÷ 24 Ω = 0.5 A'], ['Stroke', '10 mm']], amps: 0, runAmps: 0.17, peakAmps: 0.5, rail: 'v12', vin: [11, 13] },
    mosfet: { name: 'IRLZ44N logic-level MOSFET', cat: 'power', qty: 3, what: 'An electronic switch for big currents. A few volts on the gate (G) connects drain (D) to source (S).', why: '"Logic-level" means 3.3 V on the gate is enough to switch it well. A normal IRFZ44N needs 10 V.', without: 'The ESP32 pin would have to drive 0.5 A: impossible.', specs: [['Gate', 'fully on by ~4 V, works at 3.3 V for 0.5 A'], ['Max', '47 A, 55 V']] },
    res220: { name: '220 Ω gate resistor', cat: 'power', qty: 3, what: 'A small resistor in the gate wire.', why: 'Limits the brief current spike when the gate charges, and damps ringing.', without: 'Usually works, but the pin sees nasty spikes.' },
    res10k: { name: '10 kΩ pull-down', cat: 'power', qty: 3, what: 'Resistor from gate to ground.', why: 'While the ESP32 boots, its pins float. The pull-down keeps the MOSFET firmly OFF.', without: 'Solenoids may fire randomly at power-up.' },
    diode: { name: '1N4007 flyback diode', cat: 'power', qty: 3, what: 'A one-way valve for current.', why: 'Switching a coil off makes a voltage spike of 100 V+. The diode gives that current a safe loop back through the coil.', without: 'MOSFETs die after a few hundred hits.', spot: 'Right across each solenoid: stripe (cathode) to +12 V.' },
    esp32: { name: 'ESP32 DevKit', cat: 'brain', what: 'A fast little computer.', why: 'Precise timing for the beat, and fast enough to listen to claps.', without: 'No rhythm.', amps: 0.08, rail: 'v5', logic: 3.3, pinMaxmA: 20 },
    max9814: { name: 'MAX9814 microphone + amp', cat: 'sensor', what: 'A microphone with automatic volume control.', why: 'Hears your claps clearly, quiet or loud.', without: 'Can\'t copy your rhythm.', amps: 0.003, rail: '3v3', logic: 3.3 },
    buck: { name: 'LM2596 buck (12 → 5 V)', cat: 'power', what: 'Turns 12 V into 5 V efficiently.', why: 'The ESP32 needs 5 V; burning 7 V in a linear regulator would waste heat.', without: 'No brain power.', specs: [['Set', '5.0 V with a meter first']] },
    barrelJack: { name: '12 V 3 A input', cat: 'power', what: 'Socket for a 12 V adapter.', why: 'Three solenoids at once = 1.5 A, with room to spare.', without: 'No power.' },
    perfboard: { name: 'Driver board (perfboard)', cat: 'hardware', what: 'Holes for soldering.', why: 'Three identical switch circuits side by side.', without: 'A rat\'s nest.' },
    base: { name: 'Base board', cat: 'printed', what: 'Wooden base.', why: 'Heavy and solid, so hits don\'t move the instruments.', without: 'It walks across the table.', printed: { material: 'Plywood', infill: '—', time: '—' } },
    stand: { name: 'Stand + arm', cat: 'printed', qty: 3, what: 'Printed upright.', why: 'Holds each solenoid above its instrument.', without: 'Nothing to hit from.', printed: { material: 'PETG', infill: '40%', time: '1 h each' } },
    drum: { name: 'Small drum', cat: 'hardware', what: 'A toy snare.', why: 'Boom.', without: '—' },
    cowbell: { name: 'Cowbell', cat: 'hardware', what: 'A small metal bell.', why: 'More cowbell.', without: '—' },
    bottle: { name: 'Glass bottle', cat: 'hardware', what: 'An empty bottle.', why: 'Pling.', without: '—' },
  },
  nameOf: inst => { const c = CH.find(x => inst.endsWith(x.id) && inst.length <= 6); if (!c) return null; const k = inst.slice(0, -1); return ({ sol: `${c.name} solenoid`, q: `${c.name} MOSFET`, rg: `${c.name} gate resistor`, rp: `${c.name} pull-down`, d: `${c.name} flyback diode`, stand: `${c.name} stand`, arm: `${c.name} arm` } as Record<string, string>)[k] ?? null; },
  rails: [
    { id: 'v12', name: '12 V 3 A adapter', volts: 12, capA: 3, peakA: 4, from: '', kind: 'supply' },
    { id: 'v5', name: '5 V (LM2596 buck)', volts: 5, capA: 2, from: 'v12', kind: 'buck', vinMax: 40 },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'v5', kind: 'linear', dropout: 1.1 },
  ],
  wires: ((): WireDef[] => {
    const W: WireDef[] = [
      { id: 'j-b', from: 'jack.+', to: 'buck.IN+', color: 'red', carries: '12 V into the buck', why: 'Makes 5 V for the ESP32.', volts: 12, amps: 0.05 },
      { id: 'j-bg', from: 'jack.-', to: 'buck.IN-', color: 'black', carries: 'Ground', why: 'Return.', volts: 0 },
      { id: 'b-e', from: 'buck.OUT+', to: 'esp32.VIN', color: 'red', carries: '5 V for the ESP32', why: 'VIN takes 5 V.', avoid: 'Set the buck to 5.0 V first: it may arrive set to 12 V.', volts: 5, amps: 0.08 },
      { id: 'b-eg', from: 'buck.OUT-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Shared ground: the MOSFET gates need it.', volts: 0 },
      { id: 'mv', from: 'mic.VDD', to: 'esp32.3V3', color: 'red', carries: '3.3 V for the mic', why: 'Mic output then stays within 0–3.3 V.', volts: 3.3 },
      { id: 'mg', from: 'mic.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared.', volts: 0 },
      { id: 'mo', from: 'mic.OUT', to: 'esp32.D34', color: 'white', carries: 'Sound level (analog)', why: 'GPIO34 is an input-only ADC pin.', volts: 1.6 },
    ];
    for (const c of CH) W.push(
      { id: 'g' + c.id, from: `esp32.${c.pin}`, to: `rg${c.id}.1`, color: 'yellow', carries: `${c.name}: hit signal (3.3 V)`, why: 'HIGH for 25 ms = one hit.', volts: 3.3 },
      { id: 'gr' + c.id, from: `rg${c.id}.2`, to: `q${c.id}.G`, color: 'yellow', carries: 'Through 220 Ω into the gate', why: 'Gentle gate charging.', volts: 3.3 },
      { id: 'pd' + c.id, from: `rp${c.id}.1`, to: `q${c.id}.G`, color: 'grey', carries: '10 kΩ pull-down on the gate', why: 'Keeps it off while the ESP32 boots.', volts: 0 },
      { id: 'pg' + c.id, from: `rp${c.id}.2`, to: 'jack.-', color: 'black', carries: 'Pull-down to ground', why: 'Other end of the pull-down.', volts: 0 },
      { id: 's' + c.id, from: `q${c.id}.S`, to: 'jack.-', color: 'black', carries: 'Source to ground', why: 'Coil current returns to the supply through here.', volts: 0, amps: 0.5, awg: 22 },
      { id: 'd' + c.id, from: `q${c.id}.D`, to: `sol${c.id}.-`, color: 'blue', carries: 'Drain to the solenoid −', why: 'The MOSFET switches the coil\'s ground side.', volts: 12, amps: 0.5, awg: 22 },
      { id: 'p' + c.id, from: `sol${c.id}.+`, to: 'jack.+', color: 'red', carries: '12 V to the solenoid +', why: 'The coil is always connected to 12 V; the MOSFET completes the circuit.', volts: 12, amps: 0.5, awg: 22 },
      { id: 'dk' + c.id, from: `d${c.id}.K`, to: `sol${c.id}.+`, color: 'red', carries: 'Diode stripe (K) to +12 V', why: 'Normally the diode does nothing (it\'s backwards)…', volts: 12 },
      { id: 'da' + c.id, from: `d${c.id}.A`, to: `q${c.id}.D`, color: 'blue', carries: 'Diode A to the solenoid − / drain', why: '…until switch-off, when it loops the coil\'s current safely round.', avoid: 'Backwards, the diode is a dead short across 12 V the moment the MOSFET turns on.', volts: 12 },
    );
    return W;
  })(),
  steps: [
    { chapter: 'Instruments', title: 'Base and instruments', say: 'A heavy base board with the drum, cowbell and bottle.', why: 'Heavy = the hits don\'t make things wander.', add: ['base', 'drum', 'bell', 'bottle'] },
    { chapter: 'Instruments', title: 'Stands and arms', say: 'One printed stand and arm per instrument.', why: 'The slot lets you adjust the height.', add: ['stand'] },
    { chapter: 'Instruments', title: 'Solenoids', say: 'A solenoid in each arm, rod pointing down at its instrument.', why: 'Set it so the rod just reaches the instrument at full stroke.', add: ['solA', 'solB', 'solC'] },
    { chapter: 'Power', title: 'Driver board, 12 V input, buck', say: 'Perfboard at the back, 12 V socket, buck converter set to 5 V.', why: 'Solenoids use 12 V; the ESP32 uses 5 V from the buck.', careful: 'Adjust the buck to 5.0 V with a meter before connecting the ESP32.', add: ['esp32', 'jack', 'buck'], wires: ['j-b', 'j-bg', 'b-e', 'b-eg'] },
    { chapter: 'Switches', title: 'One MOSFET switch (drum)', say: 'GPIO25 → 220 Ω → gate. 10 kΩ from gate to ground. Source to ground, drain to the solenoid\'s − wire, solenoid + to 12 V.', why: 'A low-side switch: the MOSFET connects the coil to ground when the gate is HIGH.', careful: 'IRLZ44N legs, front view: G, D, S.', add: ['qA', 'rgA', 'rpA'], wires: ['gA', 'grA', 'pdA', 'pgA', 'sA', 'dA', 'pA'], code: [[1, 1], [8, 11]] },
    { chapter: 'Switches', title: 'Its flyback diode', say: 'A 1N4007 across the solenoid: stripe to +12 V, other end to the drain.', why: 'Catches the switch-off spike that would otherwise kill the MOSFET.', careful: 'Stripe to + or you short the supply.', add: ['dA'], wires: ['dkA', 'daA'] },
    { chapter: 'Switches', title: 'Two more switches', say: 'Same circuit twice more: cowbell on GPIO26, bottle on GPIO27.', why: 'Each instrument has its own switch, so they can hit together.', add: ['qB', 'rgB', 'rpB', 'dB', 'qC', 'rgC', 'rpC', 'dC'], wires: ['gB', 'grB', 'pdB', 'pgB', 'sB', 'dB', 'pB', 'dkB', 'daB', 'gC', 'grC', 'pdC', 'pgC', 'sC', 'dC', 'pC', 'dkC', 'daC'] },
    { chapter: 'Ears', title: 'Microphone', say: 'MAX9814: 3.3 V, ground, OUT to GPIO34.', why: 'Hears your claps.', add: ['mic'], wires: ['mv', 'mg', 'mo'], code: [[13, 21]] },
    { chapter: 'Play', title: 'Power on and play', say: 'Plug in 12 V. It plays the beat; clap four times and it copies you.', why: '16 steps per bar; each step decides which solenoids fire.', power: true, code: [[2, 7], [22, 34]] },
  ],
  code: {
    file: 'drummer.ino', lines: [
      L('const int PIN[3] = {25, 26, 27};', 'Drum, cowbell, bottle: each to its MOSFET gate.'),
      L('const char* PATTERN[3] = {', 'A 16-step beat: x = hit, . = rest.'),
      L('  "x..x..x.x...x...",', 'Drum.'),
      L('  "..x...x...x...x.",', 'Cowbell on the off-beats.'),
      L('  "....x.......x..x" };', 'Bottle.'),
      L('int bpm = 110;'),
      L(''),
      L('void hit(int ch) {', 'One hit = a short pulse.'),
      L('  digitalWrite(PIN[ch], HIGH);', 'Gate 3.3 V → MOSFET on → coil gets 12 V → rod shoots out.'),
      L('  delay(25);', '25 ms is enough for the rod to strike. Longer just heats the coil.'),
      L('  digitalWrite(PIN[ch], LOW); }', 'Off: the spring pulls it back; the diode eats the spike.'),
      L(''),
      L('unsigned long claps[5]; int nClaps = 0;'),
      L('void listen() {', 'Record up to 5 claps.'),
      L('  int level = abs(analogRead(34) - 2048);', 'Mic sits at mid-scale; a clap swings it far.'),
      L('  if (level > 1200 && (nClaps == 0 || millis() - claps[nClaps - 1] > 120)) claps[nClaps++] = millis();', 'Loud and not the same clap echoing? Note the time.'),
      L('  if (nClaps == 5 || (nClaps && millis() - claps[nClaps - 1] > 2000)) {', 'Five claps, or a 2 s pause: play it back.'),
      L('    for (int i = 0; i < nClaps; i++) { if (i) delay(claps[i] - claps[i - 1] - 25); hit(0); }'),
      L('    nClaps = 0;'),
      L('  }'),
      L('}'),
      L('void setup() {'),
      L('  for (int p : PIN) { pinMode(p, OUTPUT); digitalWrite(p, LOW); }', 'Off at start (the 10 kΩ pull-downs held them off while booting).'),
      L('}'),
      L('void loop() {'),
      L('  static int step = 0; static unsigned long next = 0;'),
      L('  listen();'),
      L('  if (millis() < next) return;'),
      L('  next = millis() + 60000 / bpm / 4;', 'Sixteenth notes: 4 steps per beat.'),
      L('  for (int ch = 0; ch < 3; ch++) if (PATTERN[ch][step] == \'x\') digitalWrite(PIN[ch], HIGH);', 'Fire everything due on this step together…'),
      L('  delay(25);'),
      L('  for (int ch = 0; ch < 3; ch++) digitalWrite(PIN[ch], LOW);', '…then release.'),
      L('  step = (step + 1) % 16;'),
      L('}'),
    ],
  },
  checks: () => [
    { level: 'ok', title: 'Solenoid current', detail: 'All three firing together stays well inside the 3 A adapter.', math: '3 × 12 V ÷ 24 Ω = 1.5 A' },
    { level: 'ok', title: 'MOSFET at 3.3 V gate', detail: 'The IRLZ44N is "logic level": at Vgs ≈ 3.3 V its on-resistance is well under 0.1 Ω at 0.5 A, so it barely warms.', math: 'P = I² × R ≈ 0.5² × 0.08 = 0.02 W' },
    { level: 'ok', title: 'Average coil heat', detail: '25 ms pulses a few times a second keep the average power low; holding a solenoid on continuously would get it hot.', math: '6 W × (25 ms × 4 hits/s) = 0.6 W average' },
    { level: 'ok', title: 'Gate resistors', detail: '220 Ω limits the gate charging spike from the pin; 10 kΩ keeps the gate at 0 V while the ESP32 boots.', math: 'Peak gate current ≈ 3.3 V ÷ 220 Ω = 15 mA, only for nanoseconds' },
  ],
  breaks: [
    { title: 'MOSFET dies after a while', see: 'One solenoid stuck on, MOSFET hot.', why: 'Missing or backwards flyback diode: switch-off spikes punch through it.', fix: '1N4007 across the coil, stripe to +12 V.' },
    { title: 'Solenoids fire at power-up', see: 'A burst of hits when you plug in.', why: 'Floating gates while the ESP32 boots.', fix: '10 kΩ pull-downs on every gate.' },
    { title: 'Weak hits', see: 'Quiet taps.', why: 'Normal IRFZ44N (not logic-level) only half-on at 3.3 V.', fix: 'Use IRLZ44N, or a gate driver.' },
    { title: 'Supply shorts on the first hit', see: 'Adapter cuts out.', why: 'Diode backwards: it shorts 12 V to ground through the MOSFET.', fix: 'Stripe (cathode) to +12 V.' },
    { title: 'Hot solenoids', see: 'Too hot to touch.', why: 'Pulses too long, or stuck on in code.', fix: 'Keep pulses ~25 ms.' },
  ],
};
