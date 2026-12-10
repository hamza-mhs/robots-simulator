import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { SERVO, batt18650x2, buck, esp32, esp32cam, horn, joystick, ledRing, lipo2s, mpu6050, oled, pca9685, rocker, servo, tb6612, ttMotor, ubec } from '../../models/components';
import { capacitor, carrier, fasten, holesOf, lBracket, resistorFlat, screwMesh, servoTabScrews, servoTower, socketMesh, standoffMesh, terminalBlock } from '../../models/mount';
import { armOnYaw, lampChain } from '../../models/robots/arm';
import { mergeGeometries } from '../../models/merge';
import { box, circleHole, cyl, group, mat, pins } from '../../models/kit';
import { barrelJack, bme280, diode, max9814, mosfet, n20, nrf24, arduinoNano, tft28, vl53l0x } from '../../models/parts2';
import { breakBeam, fan, ina219, ldr, pump, soilProbe, solarPanel, tcs34725 } from '../../models/parts3';
import { PETG, boxG, exXZ, rotRectHole } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { actions } from './actions';
import { BUCK, ESP32, LIPO2, PCA, SWITCH, W, batt2s, i2c, logic5, power, r3v3 } from './advShared';
import { L, screenTexture } from './util';

const ADC = (id: string, from: string, to: string, what: string, why: string): WireDef => W(id, from, to, 'white', what, why, { volts: 3.3 });

// ═════════════════════════════════════════════════════════════════════════════
// 6. Smart greenhouse
// ═════════════════════════════════════════════════════════════════════════════
export const greenhouse: ProjectDef = {
  id: 'greenhouse', name: 'Smart greenhouse', tagline: 'A mini greenhouse that waters itself, opens a roof vent when it\'s hot, runs a fan, and shows everything on a colour screen. Six sensors, three actuators.',
  category: 'Sensing & tracking', level: 'Intermediate', time: '2 weekends', brain: 'ESP32', sensors: ['Soil moisture', 'Temperature, humidity, pressure (BME280)', 'Light (LDR)', 'Water level (float)'],
  honest: 'Capacitive soil sensors drift with soil type: calibrate "dry" and "wet" in your own pot. The simulator speeds a whole day up into a minute.',
  howItWorks: [
    'Every few seconds the ESP32 reads soil moisture, air temperature and humidity, and light.',
    'Soil too dry and the tank has water? A MOSFET switches the pump on for 3 seconds, then it waits for the water to soak in before checking again.',
    'Too hot? A servo opens the roof vent; still too hot, the fan joins in through a second MOSFET.',
    'The colour screen shows today\'s readings and a graph; the same numbers go to your phone over Wi-Fi.',
  ],
  sequence: [['ESP32', 'Soil probe', 'moisture (analog)'], ['ESP32', 'BME280', 'temp, humidity'], ['ESP32', 'LDR', 'light (analog)'], ['ESP32', 'Pump MOSFET', 'water 3 s if dry'], ['ESP32', 'Vent servo', 'open if > 28 °C'], ['ESP32', 'Fan MOSFET', 'on if > 32 °C'], ['ESP32', 'Screen', 'update the dashboard']],
  build: () => {
    const A = new Asm();
    const GL = mat(0xcfe8f5, { opacity: 0.22, rough: 0.05 }), WD = mat(0x8a6a4a, { rough: 0.8 }), WH = PETG(0xe8e8e8), D = PETG(0x2b2d33);
    const tg = (geos: THREE.BufferGeometry[], m: THREE.Material) => new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g))), m);
    // ── planter tray: 12 mm wooden walls, soil inside (top at y = 50); the greenhouse stands on its rim (y = 60)
    const RIM = 60, SOIL = 50;
    A.add(A.root, 'baseTray', group('tray', tg([boxG(-150, 150, 0, 12, -100, 100), boxG(-150, 150, 12, RIM, -100, -88), boxG(-150, 150, 12, RIM, 88, 100), boxG(-150, -138, 12, RIM, -88, 88), boxG(138, 150, 12, RIM, -88, 88)], WD), box(276, SOIL - 12, 176, mat(0x4a3424, { rough: 1 }), [0, (SOIL + 12) / 2, 0])), 1, [0, -30, 0], 'tray');
    const plants = new THREE.Group(); plants.userData.fit = true; // roots go into the soil
    for (const [x, z] of [[-70, -30], [0, 30], [70, -20]]) { const st = cyl(2, 50, mat(0x3a7a2a), [x, 70, z], 8); plants.add(st); for (let k = 0; k < 5; k++) { const lf = new THREE.Mesh(new THREE.SphereGeometry(12, 10, 6), mat(0x3f9a3a, { rough: 0.7 })); lf.scale.set(1, 0.35, 0.6); lf.position.set(x + Math.cos(k * 1.3) * 10, 60 + k * 9, z + Math.sin(k * 1.3) * 10); lf.rotation.y = k; plants.add(lf); } }
    A.add(A.root, 'plants', plants, 1, [0, 30, 0], 'plants');
    // ── printed frame: 12 mm corner posts on the rim and a top ring of rails (y 250–256)
    const TOP = 250;
    A.add(A.root, 'frame', tg([...[[-150, -138], [138, 150]].flatMap(([x0, x1]) => [[-100, -88], [88, 100]].map(([z0, z1]) => boxG(x0, x1, RIM, TOP, z0, z1))),
      boxG(-150, 150, TOP, TOP + 6, -100, -88), boxG(-150, 150, TOP, TOP + 6, 88, 100), boxG(-150, -138, TOP, TOP + 6, -88, 88), boxG(138, 150, TOP, TOP + 6, -88, 88)], WH), 2, [0, 40, 0], 'frame');
    // ── acrylic walls (2 mm) between the posts; the right wall has a hole for the fan and one for the water hose
    const sideWall = (x: number, holes: [number, number, number][]) => { const s = new THREE.Shape(); s.moveTo(-88, RIM); s.lineTo(88, RIM); s.lineTo(88, TOP); s.lineTo(-88, TOP); s.closePath(); holes.forEach(([z, y, r]) => s.holes.push(circleHole(-z, y, r))); const g = new THREE.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(x, 0, 0); return g; };
    const HOSE: [number, number] = [100, 40], FAN: [number, number] = [150, 0];
    A.add(A.root, 'glass', group('glass', box(276, TOP - RIM, 2, GL, [0, (RIM + TOP) / 2, -89]), box(276, TOP - RIM, 2, GL, [0, (RIM + TOP) / 2, 89]), new THREE.Mesh(sideWall(-140, []), GL), new THREE.Mesh(sideWall(138, [[FAN[1], FAN[0], 19], [HOSE[1], HOSE[0], 3.6]]), GL)), 7, [0, 0, 0], 'walls');
    // ── roof vent: one acrylic sheet on two hinges along the back rail
    const vent = new THREE.Group(); vent.position.set(0, TOP + 6, -100); A.root.add(vent);
    A.add(vent, 'roofVent', box(300, 3, 200, GL, [0, 1.5, 100]), 7, [0, 40, 0], 'roof');
    [-80, 80].forEach((x, k) => A.add(A.root, 'hinge', box(24, 9, 2, mat(0xb9bec4, { metal: 0.8, rough: 0.35 }), [x, TOP + 4.5, -101]), 7, [0, 30, -20], 'roof.hinge' + k));
    // vent servo: shaft along +x, hanging through a printed plate under the back rail; its lever lifts the roof near the hinge
    const sg = SERVO.SG90, XS = 100, YS = 236, ZS = -78, px0 = XS - sg.tabY - sg.tabT / 2 - 3, px1 = px0 + 3;
    const cy0 = YS - (sg.L - sg.off) - 0.5, cy1 = YS + sg.off + 0.5, cz0 = ZS - sg.W / 2 - 0.5, cz1 = ZS + sg.W / 2 + 0.5;
    A.add(A.root, 'ventMount', tg([boxG(px0, px1, 212, cy0, -94, -66), boxG(px0, px1, cy1, TOP, -94, -66), boxG(px0, px1, cy0, cy1, -94, cz0), boxG(px0, px1, cy0, cy1, cz1, -66)], D), 6, [0, -30, 0], 'ventServo.mount');
    { const s = screwMesh(10, 'M3', 0x2b2d31, true); s.position.set((px0 + px1) / 2, TOP + 6, -91); A.add(A.root, 'm3screw', s, 6, [0, 30, 0], 'ventServo.mountScrew'); }
    const sv = servo('SG90'); orient(sv, [0, -1, 0], [1, 0, 0]); sv.position.set(XS, YS, ZS); A.add(A.root, 'sg90', sv, 6, [30, 0, 0], 'ventServo');
    servoTabScrews(A, sv, 'SG90', 6, 'ventServo', true, [18, 0, 0]);
    const lev = new THREE.Group(); lev.position.set(XS + 3.5 + sg.spline, YS, ZS); A.root.add(lev);
    A.add(lev, 'horn', orient(horn(16), [0, 0, 1], [1, 0, 0]), 6, [20, 0, 0], 'ventServo.horn');
    const hub = cyl(5, 4, D, [3.8, 0, 0], 20); hub.rotation.z = Math.PI / 2;
    A.add(lev, 'ventLever', group('lever', hub, box(4, 6, 30, D, [3.8, 0, 15], 1.5)), 6, [25, 0, 0], 'ventServo.lever');
    const PHI0 = 0.625; lev.rotation.x = -PHI0;
    // ── fan in the right wall, four M3 screws through the acrylic
    const fn = fan(40); orient(fn, [0, 1, 0], [1, 0, 0]); fn.position.set(140, FAN[0], FAN[1]); A.add(A.root, 'fan', fn, 6, [30, 0, 0], 'fan');
    [[-16, -16], [16, -16], [-16, 16], [16, 16]].forEach(([dy, dz], k) => { const s = screwMesh(14, 'M3'); s.rotation.z = -Math.PI / 2; s.position.set(150, FAN[0] + dy, FAN[1] + dz); A.add(A.root, 'm3screw', s, 6, [40, 0, 0], 'fan.screw' + k); });
    // ── water: an open jar beside the tray, pump on its floor, silicone hose up, through the wall and down to the soil
    const lathe = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(40, 0), new THREE.Vector2(40, 90), new THREE.Vector2(38, 90), new THREE.Vector2(38, 3), new THREE.Vector2(0, 3)], 40);
    const waterM = cyl(37.5, 60, mat(0x3a8fd8, { opacity: 0.55 }), [0, 33.5, 0], 32); waterM.userData.noPhys = true;
    const tank = group('tank', new THREE.Mesh(lathe, mat(0xcfe8f5, { opacity: 0.35 })), waterM);
    tank.position.set(210, 0, 40); A.add(A.root, 'tank', tank, 3, [40, 0, 0], 'tank');
    const pm = pump(); pm.position.set(210, 3, 40); A.add(A.root, 'pump', pm, 3, [40, 30, 0], 'pump');
    const hc = new THREE.CatmullRomCurve3([[210, 46, 40], [210, 80, 40], [208, 98, 40], [196, 100, 40], [150, 100, 40], [128, 100, 40], [96, 96, 40], [72, 78, 40], [62, 60, 40]].map(p => new THREE.Vector3(...(p as [number, number, number]))), false, 'centripetal');
    const hose = new THREE.Mesh(new THREE.TubeGeometry(hc, 80, 3, 10, false), mat(0x2a2a2e, { rough: 0.6 })); const hg = group('hose', hose); hg.userData.fit = true; // slips over the pump nozzle
    A.add(A.root, 'hose', hg, 3, [0, 20, 0], 'hose');
    // ── sensors: soil probe pushed into the soil, BME280 on foam tape on the shaded back wall
    const sp = soilProbe(); orient(sp, [1, 0, 0], [0, 0, 1]); sp.position.set(30, 70, 0); sp.userData.fit = true; A.add(A.root, 'soilProbe', sp, 4, [0, 50, 0], 'soil');
    const be = bme280(); orient(be, [1, 0, 0], [0, 0, 1]); be.position.set(-100, 190, -87); A.add(A.root, 'bme280', be, 4, [0, 0, 30], 'bme');
    A.add(A.root, 'foamTape', box(13, 10, 1, mat(0x3a3a3a, { rough: 0.95 }), [-100, 190, -87.5]), 4, [0, 0, 20], 'bme.tape');
    // ── control box outside on the left: printed shell + front lid with a screen window (X-ray to see inside)
    const bx = new THREE.Group(); bx.position.set(-245, 0, 0); A.root.add(bx);
    const BW = 55, BHt = 130, BD = 22, WT = 3;
    A.add(bx, 'controlBox', tg([boxG(-BW, BW, 0, WT, -BD, BD - WT), boxG(-BW, BW, BHt - WT, BHt, -BD, BD - WT), boxG(-BW, BW, WT, BHt - WT, -BD, -BD + WT), boxG(BW - WT, BW, WT, BHt - WT, -BD + WT, BD - WT),
      boxG(-BW, -BW + WT, 18, BHt - WT, -BD + WT, BD - WT), boxG(-BW, -BW + WT, WT, 18, -BD + WT, -8), boxG(-BW, -BW + WT, WT, 18, 8, BD - WT)], D), 5, [-40, 0, 0], 'box');
    const TY = 85, lidS = new THREE.Shape(); lidS.moveTo(-BW, 0); lidS.lineTo(BW, 0); lidS.lineTo(BW, BHt); lidS.lineTo(-BW, BHt); lidS.closePath();
    { const h = new THREE.Path(); h.moveTo(3 - 36, TY - 25); h.lineTo(3 + 36, TY - 25); h.lineTo(3 + 36, TY + 25); h.lineTo(3 - 36, TY + 25); h.closePath(); lidS.holes.push(h); }
    const lidG = new THREE.ExtrudeGeometry(lidS, { depth: WT, bevelEnabled: false }); lidG.translate(0, 0, BD - WT);
    A.add(bx, 'controlLid', new THREE.Mesh(lidG, D), 5, [0, 0, 40], 'box.lid');
    // inside: everything on a frame turned to face the lid (inner y → +z)
    const inner = new THREE.Group(); inner.rotation.x = Math.PI / 2; inner.position.set(0, 0, -BD + WT); bx.add(inner);
    const es = esp32(); es.position.set(-20, 0, -78 - 14); A.add(inner, 'esp32', es, 5, [0, 30, 0], 'esp32');
    const cr = carrier(A, inner, es, 0, 5, { size: [96.52, 66.04], offset: [-20, -14], stand: 6, ex: [0, 30, 0], name: 'esp32', under: WT });
    const P = (o: THREE.Object3D, x: number, z: number, key: string, inst: string) => A.add(cr.group, key, cr.place(o, x, z), 5, [0, 25, 0], inst);
    P(mosfet(), 18, 14, 'mosfet', 'fetPump'); P(mosfet(), 34, 14, 'mosfet', 'fetFan');
    P(diode(), 18, 26, 'diode', 'dPump'); P(diode(), 34, 26, 'diode', 'dFan');
    P(resistorFlat(10000), 16, -24, 'resistor', 'esp32.rPdPump'); P(resistorFlat(10000), 30, -24, 'resistor', 'esp32.rPdFan');
    P(resistorFlat(10000), 16, -10, 'resistor', 'esp32.rLdr'); P(capacitor(470, 16), 38, -8, 'cap', 'esp32.cap');
    P(terminalBlock(4), -30, 22, 'terminal', 'esp32.term');
    // TFT behind the lid window on 3 mm spacers, M3 screws countersunk from the front
    const tf = tft28(); orient(tf, [1, 0, 0], [0, 0, 1]); tf.position.set(0, TY, BD - WT - 3 - 1.6); A.add(bx, 'tft28', tf, 5, [0, 0, 40], 'screen');
    holesOf(tf).forEach(([hx, hz], k) => {
      const p = new THREE.Vector3(hx, 0, hz).applyQuaternion(tf.quaternion).add(tf.position);
      const so = new THREE.Group(); so.add(standoffMesh(3)); so.rotation.x = Math.PI / 2; so.position.set(p.x, p.y, BD - WT - 3); A.add(bx, 'm3standoff', so, 5, [0, 0, 30], 'screen.standoff' + k);
      const sf = screwMesh(6, 'M3', 0x2b2d31, true); sf.rotation.x = Math.PI / 2; sf.position.set(p.x, p.y, BD); A.add(bx, 'm3screw', sf, 5, [0, 0, 50], 'screen.screw' + k);
      const sb = screwMesh(5, 'M3'); sb.rotation.x = -Math.PI / 2; sb.position.set(p.x, p.y, p.z); A.add(bx, 'm3screw', sb, 5, [0, 0, 20], 'screen.screwB' + k);
    });
    const jk = barrelJack(); jk.rotation.y = -Math.PI / 2; jk.position.set(-BW + WT + 7, WT + 1, 0); A.add(bx, 'barrelJack', jk, 5, [-20, 0, 0], 'jack');
    A.add(bx, 'foamTape', box(12, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [-BW + WT + 7, WT + 0.5, 0]), 5, [-20, 0, 0], 'jack.tape');
    const ld = ldr(); ld.position.set(30, BHt, 0); A.add(bx, 'ldr', ld, 4, [0, 30, 0], 'ldr');
    const scr = screenTexture(tf.userData.screen as THREE.Mesh, 320, 240);
    const acts = actions([{ id: 'heat', label: 'Hot afternoon', dur: 6 }, { id: 'dry', label: 'Soil dries out', dur: 6 }]);
    let t = 0, soil = 55, temp = 24, water = 0.8, ventK = 0, fanOn = false, pumpT = 0;
    const hist: number[] = [];
    const setVent = (k: number) => {
      const phi = PHI0 + k * 0.82; lev.rotation.x = -phi;
      const ty = 30 * Math.sin(phi) + 3 * Math.cos(phi) - 20, tz = 22 + 30 * Math.cos(phi) - 3 * Math.sin(phi);
      vent.rotation.x = -Math.max(0, Math.atan2(ty, tz));
    };
    const run: RunHooks = {
      controls: [{ id: 'auto', label: 'Automatic control', kind: 'toggle', value: 1 }, ...acts.controls],
      rest: () => { setVent(0); t = 0; soil = 55; temp = 24; ventK = 0; acts.reset(); },
      frame: ({ dt, params }) => {
        t += dt; const a = acts.tick(dt, params);
        const day = (Math.sin(t * 0.25) + 1) / 2;
        const outside = 18 + day * 12 + (a?.id === 'heat' ? 12 * a.env : 0);
        temp += (outside + (1 - ventK) * 4 - (fanOn ? 4 : 0) - temp) * dt * 0.4;
        soil -= dt * (a?.id === 'dry' ? 6 : 1.2);
        if (params.auto > 0) {
          if (soil < 35 && pumpT <= 0 && water > 0.05) pumpT = 3;
          ventK += ((temp > 28 ? 1 : 0) - ventK) * dt * 1.5;
          fanOn = temp > 32;
        } else { ventK += (0 - ventK) * dt; fanOn = false; }
        if (pumpT > 0) { pumpT -= dt; soil = Math.min(80, soil + dt * 9); water = Math.max(0, water - dt * 0.01); }
        setVent(ventK);
        fn.children[2].rotation.y += fanOn ? dt * 30 : 0;
        hist.push(temp); if (hist.length > 140) hist.shift();
        const g = scr.g; g.fillStyle = '#0b1210'; g.fillRect(0, 0, 320, 240);
        g.font = 'bold 22px sans-serif'; g.fillStyle = '#e8f5ec'; g.fillText('Greenhouse', 14, 30);
        const tile = (x: number, y: number, k: string, v: string, c: string) => { g.fillStyle = '#16221d'; g.fillRect(x, y, 140, 52); g.fillStyle = '#8ab59a'; g.font = '13px sans-serif'; g.fillText(k, x + 8, y + 18); g.fillStyle = c; g.font = 'bold 22px sans-serif'; g.fillText(v, x + 8, y + 44); };
        tile(14, 44, 'Temperature', `${temp.toFixed(1)} °C`, temp > 30 ? '#ff9f6b' : '#e8f5ec'); tile(166, 44, 'Soil', `${Math.round(soil)} %`, soil < 35 ? '#ffc46b' : '#7ee08a');
        tile(14, 102, 'Light', `${Math.round(day * 900)} lux`, '#e8f5ec'); tile(166, 102, 'Tank', `${Math.round(water * 100)} %`, '#8fdcff');
        g.strokeStyle = '#7ee08a'; g.beginPath(); hist.forEach((v, i) => { const y = 228 - (v - 15) * 3; if (i) g.lineTo(14 + i * 2.1, y); else g.moveTo(14, y); }); g.stroke();
        scr.tex.needsUpdate = true;
        const st = [`${temp.toFixed(1)} °C`, `soil ${Math.round(soil)}%`, pumpT > 0 && 'watering', ventK > 0.5 && 'vent open', fanOn && 'fan on'].filter(Boolean).join(' · ');
        return { status: st, load: pumpT > 0 || fanOn ? 0.9 : 0.3 };
      },
    };
    return { asm: A, camera: [560, 420, 560], target: [-20, 110, 0], run };
  },
  parts: {
    esp32: ESP32,
    tft28: { logic: 3.3, name: '2.8" ILI9341 colour screen', cat: 'screen', what: '320 × 240 colour display (SPI).', why: 'The dashboard: readings and a temperature graph.', without: 'You have to check your phone.', amps: 0.08, rail: '3v3' },
    soilProbe: { logic: 3.3, name: 'Capacitive soil moisture sensor', cat: 'sensor', what: 'A probe that measures how wet the soil is without metal touching it.', why: 'Decides when to water. Capacitive probes don\'t corrode like the cheap two-prong ones.', without: 'Over- or under-watered plants.', amps: 0.005, rail: '3v3', outs: ['AOUT'] },
    bme280: { logic: 3.3, name: 'BME280 sensor', cat: 'sensor', what: 'Temperature, humidity and air pressure in one chip.', why: 'Decides vent and fan.', without: 'Cooked seedlings.', amps: 0.001, rail: '3v3' },
    ldr: { name: 'Light sensor (LDR + 10 kΩ)', cat: 'sensor', what: 'A resistor whose value drops in bright light.', why: 'Logs how much sun the plants got.', without: 'No light data.' },
    pump: { name: '5 V submersible pump', cat: 'motor', what: 'Tiny water pump.', why: 'Moves water from the tank to the soil.', without: 'Manual watering.', amps: 0, runAmps: 0.2, peakAmps: 0.35, rail: 'in', vin: [3, 6] },
    fan: { name: '40 mm 5 V fan', cat: 'motor', what: 'Small fan.', why: 'Extra cooling and air movement against mould.', without: 'Stuffy air.', amps: 0, runAmps: 0.1, peakAmps: 0.2, rail: 'in', vin: [4.5, 6] },
    sg90: { name: 'SG90 servo (vent)', cat: 'motor', what: 'Tiny servo.', why: 'Opens the roof vent.', without: 'Heat builds up.', amps: 0.01, runAmps: 0.05, peakAmps: 0.4, rail: 'in', vin: [4.8, 6] },
    mosfet: { name: 'IRLZ44N MOSFET', cat: 'power', qty: 2, what: 'Logic-level switch on the ESP32 carrier, with a 10 kΩ gate pull-down.', spot: 'At a 3.3 V gate it is not fully on, but for 0.1–0.2 A loads it stays cool. For bigger pumps use an AO3400 or a gate driver.', why: 'One for the pump, one for the fan: GPIO pins can\'t power motors.', without: 'Burnt GPIO pins.' },
    diode: { name: '1N4007 flyback diode', cat: 'power', qty: 2, what: 'One-way valve.', why: 'Catches the kick when a motor switches off.', without: 'MOSFETs die early.' },
    barrelJack: { name: '5 V 3 A adapter socket', cat: 'power', what: 'DC input.', why: 'Mains-powered: it runs all year.', without: 'No power.' },
    baseTray: { name: 'Planter tray', cat: 'hardware', what: 'Wooden tray of soil.', why: 'Home for the plants.', without: '...' },
    plants: { name: 'Seedlings', cat: 'hardware', what: 'Basil, of course.', why: 'The whole point.', without: '...' },
    frame: { name: 'Frame', cat: 'printed', what: 'Four 12 mm corner posts on the tray rim and a top ring of rails.', why: 'The acrylic walls stand on the rim between the posts; the roof rests on the rails.', without: 'Floppy walls.', printed: { material: 'PETG (UV stable)', infill: '25%', time: '6 h' } },
    glass: { name: 'Acrylic walls', cat: 'hardware', what: '2 mm clear acrylic sheets.', why: 'Light in, heat kept.', without: 'Not a greenhouse.' },
    roofVent: { name: 'Roof vent', cat: 'hardware', what: 'Acrylic roof on two hinges at the back.', why: 'Lets hot air out.', without: '...' },
    hinge: { name: 'Small hinge', cat: 'hardware', qty: 2, what: '25 mm steel hinge, glued to the rail and the roof.', why: 'The roof pivots on it.', without: 'The roof slides off.' },
    ventMount: { name: 'Vent servo plate', cat: 'printed', what: 'Plate hanging from the back rail with a window for the servo case.', why: 'The servo hangs in it by its tabs, shaft sideways.', without: '...', printed: { material: 'PETG', infill: '30%', time: '30 m' } },
    ventLever: { name: 'Vent lever', cat: 'printed', what: '30 mm lever screwed to the servo horn.', why: 'Pushes up on the roof close to the hinge: a small movement there opens the front by 80 mm.', without: 'The servo can\'t reach the roof.', printed: { material: 'PETG', infill: '50%', time: '10 m' } },
    horn: { name: 'Servo horn', cat: 'hardware', what: 'Single arm horn.', why: 'The lever screws to it.', without: '...' },
    controlLid: { name: 'Control box lid', cat: 'printed', shell: true, what: 'Front lid with a window for the screen.', why: 'The TFT screws to it from behind on 3 mm spacers.', without: '...', printed: { material: 'PETG', infill: '20%', time: '1 h' } },
    tank: { name: 'Water tank', cat: 'hardware', what: 'Open 450 ml jar beside the tray.', why: 'A week of water.', without: '...' },
    hose: { name: 'Silicone tube', cat: 'hardware', what: '6 mm tube.', why: 'From the pump, through a hole in the side wall, to the soil.', without: '...' },
    controlBox: { name: 'Control box', cat: 'printed', shell: true, what: 'Printed box outside the greenhouse.', why: 'Keeps the electronics dry.', without: 'Damp boards.', printed: { material: 'PETG', infill: '20%', time: '4 h' } },
  },
  nameOf: inst => ({ fetPump: 'Pump MOSFET', fetFan: 'Fan MOSFET', dPump: 'Pump flyback diode', dFan: 'Fan flyback diode', ventServo: 'Vent servo', bme: 'BME280 air sensor', soil: 'Soil sensor', screen: 'Dashboard screen' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'in', name: '5 V 3 A adapter', volts: 5, capA: 3, from: '', kind: 'supply' }, { id: 'logic', name: 'ESP32 5 V', volts: 5, capA: 2, from: 'in', kind: 'supply', dropout: 0 }, r3v3],
  wires: [
    ...power('pe', ['jack.+', 'esp32.VIN'], ['jack.-', 'esp32.GND'], '5 V for the ESP32', 5, 0.2),
    W('pm+', 'jack.+', 'pump.+', 'red', '5 V to the pump', 'The MOSFET switches the − side.', { volts: 5, amps: 0.2 }), W('pm-', 'pump.-', 'fetPump.D', 'black', 'Pump − to MOSFET', 'Low-side switch.', { volts: 5, amps: 0.2 }),
    W('pms', 'fetPump.S', 'jack.-', 'black', 'MOSFET source to ground', '', { volts: 0, amps: 0.2 }), W('pmg', 'esp32.D25', 'fetPump.G', 'green', 'Pump on/off', 'Water for 3 s.', { volts: 3.3 }),
    W('pda', 'dPump.A', 'pump.-', 'grey', 'Diode across the pump', 'Stripe to +.', { volts: 5 }), W('pdk', 'dPump.K', 'pump.+', 'grey', 'Diode cathode to +', '', { volts: 5 }),
    W('fn+', 'jack.+', 'fan.+', 'red', '5 V to the fan', '', { volts: 5, amps: 0.1 }), W('fn-', 'fan.-', 'fetFan.D', 'black', 'Fan − to MOSFET', '', { volts: 5, amps: 0.1 }),
    W('fns', 'fetFan.S', 'jack.-', 'black', 'MOSFET source to ground', '', { volts: 0, amps: 0.1 }), W('fng', 'esp32.D26', 'fetFan.G', 'green', 'Fan on/off', 'Above 32 °C.', { volts: 3.3 }),
    W('fda', 'dFan.A', 'fan.-', 'grey', 'Diode across the fan', '', { volts: 5 }), W('fdk', 'dFan.K', 'fan.+', 'grey', 'Diode cathode to +', '', { volts: 5 }),
    W('sv+', 'jack.+', 'ventServo.plug', 'orange', 'Vent servo (power + signal from D27)', 'Signal on GPIO27.', { volts: 5, amps: 0.05 }),
    W('so-v', 'esp32.3V3', 'soil.VCC', 'orange', '3.3 V for the soil sensor', '', { volts: 3.3 }), W('so-g', 'esp32.GND2', 'soil.GND', 'black', 'Ground', '', { volts: 0 }),
    ADC('so-a', 'soil.AOUT', 'esp32.D34', 'Soil moisture (analog)', 'GPIO34 is input-only, perfect for the ADC.'),
    ADC('ld1', 'esp32.3V3', 'ldr.1', 'LDR top', 'Divider: LDR on top, 10 kΩ to ground.'), ADC('ld2', 'ldr.2', 'esp32.D35', 'Light level (analog)', 'Brighter = higher voltage.'),
    ...i2c('bm', 'bme', 'BME280', { vcc: 'VIN' }),
    W('tf-v', 'esp32.3V3', 'screen.VCC', 'orange', '3.3 V for the screen', '', { volts: 3.3, amps: 0.08 }), W('tf-g', 'esp32.GND2', 'screen.GND', 'black', 'Ground', '', { volts: 0 }),
    W('tf-cs', 'esp32.D15', 'screen.CS', 'purple', 'SPI chip select', 'SPI: the fast bus for screens.', { volts: 3.3 }), W('tf-dc', 'esp32.D2', 'screen.DC', 'purple', 'Data / command', '', { volts: 3.3 }),
    W('tf-mo', 'esp32.D23', 'screen.MOSI', 'purple', 'SPI MOSI', 'Pixels out.', { volts: 3.3 }), W('tf-sk', 'esp32.D18', 'screen.SCK', 'purple', 'SPI clock', '', { volts: 3.3 }),
    W('tf-rs', 'esp32.D4', 'screen.RESET', 'purple', 'Screen reset', '', { volts: 3.3 }), W('tf-bl', 'esp32.3V3', 'screen.LED', 'orange', 'Backlight', 'Always on.', { volts: 3.3 }),
  ],
  steps: [
    { chapter: 'Greenhouse', title: 'Tray, plants, frame', say: 'Planter tray, seedlings, then the printed frame on the tray rim.', why: 'The frame holds the walls and the roof.', add: ['tray', 'plants', 'frame'] },
    { chapter: 'Water', title: 'Tank, pump, hose', say: 'Pump on the floor of the jar, hose up over the rim and in through the side wall.', why: 'The hose ends just above the soil so it drips, not floods.', add: ['tank', 'pump', 'hose'] },
    { chapter: 'Sensors', title: 'Soil and air', say: 'Soil probe pushed in up to its line, BME280 on foam tape on the shaded back wall.', why: 'A sensor in direct sun reads 10 °C too hot.', add: ['soil', 'bme'] },
    { chapter: 'Control box', title: 'Box, ESP32 carrier, screen, power', say: 'ESP32 in sockets on a perfboard screwed to the back of the box; the screen screws to the lid; the jack pokes out of the side; the LDR sits on top.', why: 'Electronics hate humidity, so they live outside.', add: ['box', 'esp32', 'screen', 'jack', 'ldr'], wires: ['pe+', 'pe-', 'tf-v', 'tf-g', 'tf-cs', 'tf-dc', 'tf-mo', 'tf-sk', 'tf-rs', 'tf-bl', 'so-v', 'so-g', 'so-a', 'ld1', 'ld2', 'bmv', 'bmg', 'bmd', 'bmc'], code: [[1, 8]] },
    { chapter: 'Control box', title: 'Pump and fan switches', say: 'Two MOSFETs with 10 kΩ pull-downs and flyback diodes on the carrier; a 470 µF cap and a screw terminal for the pump and fan leads.', why: 'GPIO pins switch the MOSFETs; the MOSFETs switch the motors.', careful: 'Diode stripes to +.', add: ['fetPump', 'fetFan', 'dPump', 'dFan'], wires: ['pm+', 'pm-', 'pms', 'pmg', 'pda', 'pdk'] },
    { chapter: 'Climate', title: 'Fan and vent servo', say: 'Fan screwed through the right wall; servo hanging from the back rail with its lever under the roof.', why: 'Vent first (free), fan only if needed (uses power).', add: ['fan', 'ventServo', 'box.lid'], wires: ['fn+', 'fn-', 'fns', 'fng', 'fda', 'fdk', 'sv+'], code: [[10, 16]] },
    { chapter: 'Climate', title: 'Walls and roof', say: 'Acrylic walls between the posts, the roof on its hinges.', why: 'Last, so everything inside stays reachable.', add: ['walls', 'roof'] },
    { chapter: 'Software', title: 'Rules and dashboard', say: 'Simple if-then rules with waiting times, plus the dashboard.', why: 'Waiting after watering stops it drowning the plant.', power: true, code: [[10, 20]] },
  ],
  code: { file: 'greenhouse.ino', lines: [
    L('#include <Adafruit_BME280.h>'), L('#include <TFT_eSPI.h>', 'Fast screen library; set the pins in User_Setup.h.'), L('#include <ESP32Servo.h>'),
    L('Adafruit_BME280 bme; TFT_eSPI tft; Servo vent;'),
    L('const int SOIL = 34, LIGHT = 35, PUMP = 25, FAN = 26;'),
    L('const int DRY = 2900, WET = 1300;', 'Raw readings in YOUR soil: measure in a dry and a just-watered pot.'),
    L('unsigned long lastWater = 0;'),
    L(''),
    L('void loop() {'),
    L('  int soil = map(analogRead(SOIL), DRY, WET, 0, 100);', 'Raw ADC → 0–100 %.'),
    L('  float t = bme.readTemperature(), h = bme.readHumidity();'),
    L('  if (soil < 35 && millis() - lastWater > 10UL * 60 * 1000) {', 'Dry, and 10 minutes since last watering.'),
    L('    digitalWrite(PUMP, HIGH); delay(3000); digitalWrite(PUMP, LOW); lastWater = millis();'),
    L('  }'),
    L('  vent.write(t > 28 ? 80 : 0);', 'Open the vent above 28 °C.'),
    L('  digitalWrite(FAN, t > 32);', 'Fan only if the vent isn\'t enough.'),
    L('  drawDashboard(t, h, soil, analogRead(LIGHT));'),
    L('  delay(5000);', 'Plants are slow: every 5 s is plenty.'),
    L('}'),
    L('void setup() { bme.begin(0x76); tft.init(); vent.attach(27); pinMode(PUMP, OUTPUT); pinMode(FAN, OUTPUT); }'),
  ] },
  breaks: [
    { title: 'It floods the pot', see: 'Water everywhere.', why: 'Soil reads dry right after watering (water hasn\'t reached the probe yet).', fix: 'Wait 10 minutes between waterings.' },
    { title: 'Temperature reads high in the afternoon', see: '+8 °C in the sun.', why: 'Sensor in direct sun.', fix: 'Shade the BME280 with a little vented cover.' },
    { title: 'Pump runs dry', see: 'Whining pump, no water.', why: 'Tank empty.', fix: 'Add a float switch; never run when the tank is empty.' },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// 7. Solar tracker
// ═════════════════════════════════════════════════════════════════════════════
export const solar: ProjectDef = {
  id: 'solar-tracker', name: 'Dual-axis solar tracker', tagline: 'Four light sensors behind a cross-shaped shade tell which way the sun is. Two servos keep the panel pointing at it, and a power meter shows how much more energy that gives.',
  category: 'Sensing & tracking', level: 'Intermediate', time: 'A weekend', brain: 'Arduino Nano', sensors: ['4 × LDR', 'INA219 power meter', 'OLED'],
  honest: 'A small panel gains roughly 20–40% over a fixed one on a sunny day (less in cloud). The servos use some of that gain, so this is a learning build, not a money-saver.',
  howItWorks: [
    'Four light-dependent resistors sit in the four corners of a cross-shaped shade. If the sun is off to the left, the cross shades the right sensors.',
    'Left minus right says "turn left/right"; top minus bottom says "tilt up/down". When the differences are zero, the panel faces the sun.',
    'Two servos (pan and tilt) move a little each loop, a proportional controller.',
    'An INA219 measures the panel\'s voltage and current; the OLED shows the power in milliwatts.',
  ],
  sequence: [['Nano', 'LDRs ×4', 'analog readings'], ['Nano', 'Nano', 'error = left − right, top − bottom'], ['Nano', 'Servos', 'nudge pan and tilt'], ['Nano', 'INA219', 'I²C: volts, amps'], ['Nano', 'OLED', 'power in mW']],
  build: () => {
    const A = new Asm();
    const D = PETG(0x2b2d33), Y = PETG(0xf0a020), big = SERVO.MG996R, sm = SERVO.MG90S;
    // ── base housing (3 mm walls) and lid; the pan servo hangs from the lid, electronics inside (X-ray)
    const BW = 140, BH = 50, WT = 3;
    A.add(A.root, 'base', new THREE.Mesh(mergeGeometries([boxG(-BW / 2, BW / 2, 0, WT, -BW / 2, BW / 2), boxG(-BW / 2, BW / 2, 0, BH - WT, -BW / 2, -BW / 2 + WT), boxG(-BW / 2, BW / 2, 0, BH - WT, BW / 2 - WT, BW / 2), boxG(-BW / 2, -BW / 2 + WT, 0, BH - WT, -BW / 2, BW / 2), boxG(BW / 2 - WT, BW / 2, 0, BH - WT, -BW / 2, BW / 2)].map(g => (g.index ? g.toNonIndexed() : g))), D), 1, [0, -30, 0], 'base');
    const lidS = new THREE.Shape(); lidS.moveTo(-BW / 2, -BW / 2); lidS.lineTo(BW / 2, -BW / 2); lidS.lineTo(BW / 2, BW / 2); lidS.lineTo(-BW / 2, BW / 2); lidS.closePath();
    lidS.holes.push(rotRectHole(big.L / 2 - big.off, 0, big.L + 0.8, big.W + 0.8, 0), circleHole(-24, 0, 5));
    A.add(A.root, 'baseLid', new THREE.Mesh(exXZ(lidS, WT, BH - WT), D), 2, [0, 40, 0], 'base.lid');
    const sp = servo('MG996R'); sp.position.set(0, BH + big.tabT / 2 + big.tabY, 0); A.add(A.root, 'mg996r', sp, 2, [0, 30, 0], 'servoPan');
    servoTabScrews(A, sp, 'MG996R', 2, 'servoPan');
    const pan = new THREE.Group(); pan.position.set(0, sp.position.y + 3.5 + big.spline, 0); A.root.add(pan);
    A.add(pan, 'hornRound', horn(22), 3, [0, 20, 0], 'servoPan.horn');
    // ── yoke: plate on the horn and two arms; the tilt servo sits in the right arm, an M3 pivot bolt in the left
    const TY = 72, AZ = 63, sy = { x: sm.W / 2 + 0.4, y0: TY - (sm.L - sm.off) - 0.4, y1: TY + sm.off + 0.4 };
    const yokeG = [boxG(-12, 12, 1.8, 6, -AZ - 3, AZ + 3), boxG(-12, 12, 1.8, TY + 14, -AZ - 3, -AZ + 3),
      boxG(-12, -sy.x, 1.8, TY + 14, AZ - 3, AZ + 3), boxG(sy.x, 12, 1.8, TY + 14, AZ - 3, AZ + 3), boxG(-sy.x, sy.x, 1.8, sy.y0, AZ - 3, AZ + 3), boxG(-sy.x, sy.x, sy.y1, TY + 14, AZ - 3, AZ + 3)];
    A.add(pan, 'yoke', new THREE.Mesh(mergeGeometries(yokeG.map(g => (g.index ? g.toNonIndexed() : g))), Y), 3, [0, 20, 0], 'yoke');
    for (const [k, x] of [[0, -7], [1, 7]] as const) { const sc = screwMesh(6, 'M2'); sc.position.set(x, 6, 0); A.add(pan, 'm2screw', sc, 3, [0, 30, 0], 'yoke.screw' + k); }
    const st = servo('MG90S'); orient(st, [0, -1, 0], [0, 0, -1]); st.position.set(0, TY, AZ + 3 + sm.tabY - sm.tabT / 2); A.add(pan, 'mg90s', st, 3, [0, 0, 30], 'servoTilt');
    servoTabScrews(A, st, 'MG90S', 3, 'servoTilt', false);
    const tiltZ = st.position.z - 3.5 - sm.spline;
    const pivot = screwMesh(14, 'M3'); pivot.rotation.x = Math.PI / 2; pivot.position.set(0, TY, -AZ - 3); A.add(pan, 'm3screw', pivot, 4, [0, 0, -20], 'yoke.pivot');
    const tilt = new THREE.Group(); tilt.position.set(0, TY, 0); pan.add(tilt);
    A.add(tilt, 'horn', (() => { const h = horn(16); h.rotation.x = -Math.PI / 2; h.position.z = tiltZ; return h; })(), 4, [0, 0, 20], 'servoTilt.horn');
    // ── panel frame: a printed tray the panel lies in, with a cheek on the horn and one on the pivot bolt
    const cz0 = tiltZ - 1.8 - 3, cz1 = -AZ + 3;
    const frameG = [boxG(-58, 58, -6, -3, -53, 53), boxG(-58, 58, -6, 0, -53, -50), boxG(-58, 58, -6, 0, 50, 53), boxG(-58, -55, -6, 0, -53, 53), boxG(55, 58, -6, 0, -53, 53),
      boxG(-10, 10, -14, 6, cz0, cz0 + 3), boxG(-10, 10, -14, 6, cz1, cz1 + 3), boxG(-10, 10, -14, -6, cz1, cz0 + 3)];
    A.add(tilt, 'panelFrame', new THREE.Mesh(mergeGeometries(frameG.map(g => (g.index ? g.toNonIndexed() : g))), Y), 4, [0, 30, 0], 'panelFrame');
    const panel = solarPanel(110, 100); panel.position.set(0, -3, 0); A.add(tilt, 'solarPanel', panel, 4, [0, 40, 0], 'panel');
    // ── sensor block on the panel: cross-shaped shade with an LDR in each corner
    const SB = { x: -34, y: 0 };
    A.add(tilt, 'shade', group('cross', box(34, 3, 34, D, [SB.x, SB.y + 1.5, 0], 1), box(30, 30, 3, mat(0x111111), [SB.x, SB.y + 18, 0]), box(3, 30, 30, mat(0x111111), [SB.x, SB.y + 18, 0])), 5, [0, 30, 0], 'shade');
    for (const [dx, dz, id] of [[-8, -8, 'TL'], [-8, 8, 'TR'], [8, -8, 'BL'], [8, 8, 'BR']] as const) { const l = ldr(); l.position.set(SB.x + dx, SB.y + 3 - 4, dz); l.userData.fit = true; A.add(tilt, 'ldr', l, 5, [0, 30, 0], 'ldr' + id); }
    // ── inside the base: Nano carrier with the four 10 kΩ divider resistors, the power meter and its load resistor
    const nano = arduinoNano(); nano.position.set(-40, 0, 40); A.add(A.root, 'arduinoNano', nano, 6, [0, 30, 0], 'nano');
    const cr = carrier(A, A.root, nano, WT, 6, { size: [76.2, 50.8], offset: [-10, -12], stand: 5, ex: [0, 30, 0], name: 'nano' });
    [-30, -22, -14, -6].forEach((x, k) => { const r = resistorFlat(10000); r.rotation.y = Math.PI / 2; A.add(cr.group, 'resistor', cr.place(r, x, 12), 6, [0, 25, 0], 'nano.r10k' + k); });
    const ina = ina219(); A.add(cr.group, 'ina219', cr.place(ina, 24, 11), 6, [0, 30, 0], 'ina');
    const load = resistorFlat(47); A.add(A.root, 'resistor', (() => { load.position.set(-20, WT, -40); return load; })(), 6, [0, 25, 0], 'loadR');
    const ol = oled(); orient(ol, [0, 0, 1], [1, 0, 0]); ol.position.set(BW / 2 + 3, 25, -30); A.add(A.root, 'oled', ol, 6, [30, 0, 0], 'screen');
    fasten(A, A.root, ol, 6, { h: 3, size: 'M2', nylon: true, under: WT, ex: [30, 0, 0], name: 'screen' });
    const jk = barrelJack(); jk.rotation.y = -Math.PI / 2; jk.position.set(-BW / 2 + WT + 7, WT + 1, -30); A.add(A.root, 'barrelJack', jk, 6, [0, 20, 0], 'jack');
    A.add(A.root, 'foamTape', box(12, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [-BW / 2 + WT + 7, WT + 0.5, -30]), 6, [0, 20, 0], 'jack.tape');
    const props = new THREE.Group(); const sun = new THREE.Mesh(new THREE.SphereGeometry(18, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd34d })); props.add(sun);
    const scr = screenTexture(ol.userData.screen as THREE.Mesh, 128, 64);
    let t = 0, p = 0, q = 0;
    const acts = actions([{ id: 'cloud', label: 'Cloud passes', dur: 4 }, { id: 'jump', label: 'Torch from the side', dur: 4 }]);
    const run: RunHooks = {
      controls: [{ id: 'track', label: 'Tracking', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Day speed', kind: 'slider', min: 0.2, max: 2, step: 0.1, value: 1 }, ...acts.controls],
      rest: () => { pan.rotation.y = 0; tilt.rotation.z = 0; t = 0; p = q = 0; acts.reset(); },
      frame: ({ dt, params }) => {
        t += dt * params.speed * 0.15; const a = acts.tick(dt, params);
        let az = -1.2 + (t % 2.4), el = 0.25 + 0.75 * Math.sin(Math.min(Math.PI, (t % 2.4) / 2.4 * Math.PI));
        if (a?.id === 'jump') { az = 1.2; el = 0.4; }
        sun.position.set(Math.cos(az) * 420 * Math.cos(el), 40 + Math.sin(el) * 420, -Math.sin(az) * 420 * Math.cos(el));
        if (params.track > 0 && a?.id !== 'cloud') { p += (az - p) * Math.min(1, dt * 1.2); q += (el - q) * Math.min(1, dt * 1.2); }
        pan.rotation.y = p; tilt.rotation.z = -(Math.PI / 2 - q);
        const align = Math.max(0, Math.cos(p - az) * Math.cos(q - el));
        const mw = (a?.id === 'cloud' ? 0.15 : 1) * (680 * align + 20);
        const g = scr.g; g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#8fdcff'; g.font = 'bold 18px monospace'; g.fillText(`${Math.round(mw)} mW`, 6, 26); g.font = '11px monospace'; g.fillText(`aim ${Math.round(align * 100)}%`, 6, 44); g.fillText(params.track > 0 ? 'tracking' : 'fixed', 6, 58); scr.tex.needsUpdate = true;
        return { status: a?.id === 'cloud' ? 'Cloud: all four sensors dim equally, so it holds still (no hunting)' : `${Math.round(mw)} mW · pointing ${Math.round(align * 100)}% at the sun`, load: 0.4 };
      },
    };
    return { asm: A, camera: [380, 320, 380], target: [0, 110, 0], run, props };
  },
  parts: {
    baseLid: { name: 'Base lid', cat: 'printed', shell: true, what: 'Lid with a cut-out for the pan servo.', why: 'The pan servo hangs from it by its tabs.', without: '...', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
    hornRound: { name: 'Round horn', cat: 'hardware', what: 'Disc horn.', why: 'The yoke bolts to it.', without: '...' },
    horn: { name: 'Servo horn', cat: 'hardware', what: 'Arm horn.', why: 'The panel frame bolts to it.', without: '...' },
    panelFrame: { name: 'Panel frame', cat: 'printed', what: 'Printed tray with two cheeks.', why: 'The panel lies in it; one cheek bolts to the tilt horn, the other turns on an M3 pivot bolt.', without: 'The panel has no axis.', printed: { material: 'PETG', infill: '30%', time: '2 h 30 m' } },
    arduinoNano: { logic: 5, pinMaxmA: 20, name: 'Arduino Nano', cat: 'brain', what: 'Small Arduino.', why: 'Four analog inputs, two servos, I²C: plenty.', without: 'No brain.', amps: 0.025, rail: 'in', vin: [4.5, 5.5] },
    ldr: { name: 'LDR + 10 kΩ resistor', cat: 'sensor', qty: 4, what: 'Light-dependent resistor.', why: 'One per quadrant behind the cross shade.', without: 'No idea where the sun is.', spot: 'All four as close to the cross as possible: that makes the shade work.' },
    shade: { name: 'Cross shade', cat: 'printed', what: 'Printed black cross.', why: 'Casts a shadow on the sensors on the far side from the sun.', without: 'All four read the same.', printed: { material: 'PLA (black)', infill: '20%', time: '20 m' } },
    solarPanel: { name: '6 V 1 W solar panel', cat: 'power', what: 'Small photovoltaic panel.', why: 'What we\'re aiming.', without: 'Nothing to track.' },
    ina219: { logic: 5, name: 'INA219 power meter', cat: 'sensor', what: 'Measures voltage and current over I²C.', why: 'Shows the extra power tracking gives you.', without: 'You have to trust it works.', amps: 0.001, rail: 'in' },
    oled: { logic: 5, name: '0.96" OLED', cat: 'screen', what: '128 × 64 screen.', why: 'Live power reading.', without: 'No numbers.', amps: 0.02, rail: 'in' },
    mg996r: { name: 'MG996R (pan)', cat: 'motor', what: 'Strong servo.', why: 'Turns the whole head.', without: 'Can\'t follow east to west.', amps: 0.01, runAmps: 0.15, peakAmps: 0.8, rail: 'in', vin: [4.8, 7.2] },
    mg90s: { name: 'MG90S (tilt)', cat: 'motor', what: 'Small metal-gear servo.', why: 'Tilts the panel up and down.', without: 'Can\'t follow the sun\'s height.', amps: 0.01, runAmps: 0.08, peakAmps: 0.4, rail: 'in', vin: [4.8, 6] },
    base: { name: 'Base housing', cat: 'printed', shell: true, what: 'Printed box, 3 mm walls.', why: 'Heavy and wide so wind can\'t tip it; the electronics live inside.', without: '...', printed: { material: 'PETG', infill: '40%', time: '3 h' } },
    yoke: { name: 'Yoke', cat: 'printed', what: 'U-shaped bracket.', why: 'Carries the tilt axis.', without: '...', printed: { material: 'PETG', infill: '40%', time: '2 h' } },
    barrelJack: { name: '5 V 2 A adapter', cat: 'power', what: 'DC input.', why: 'Powers the Nano and servos.', without: 'No power.' },
  },
  nameOf: inst => ({ ldrTL: 'Top-left LDR', ldrTR: 'Top-right LDR', ldrBL: 'Bottom-left LDR', ldrBR: 'Bottom-right LDR', servoPan: 'Pan servo', servoTilt: 'Tilt servo' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'in', name: '5 V 2 A adapter', volts: 5, capA: 2, from: '', kind: 'supply', peakA: 2.5 }],
  wires: [
    ...power('pn', ['jack.+', 'nano.5V'], ['jack.-', 'nano.GND'], '5 V for the Nano', 5, 0.05),
    W('sp', 'servoPan.plug', 'nano.D9', 'orange', 'Pan servo (signal on D9; power from the 5 V rail)', 'Servo library pin.', { volts: 5 }),
    W('stt', 'servoTilt.plug', 'nano.D10', 'orange', 'Tilt servo (D10)', '', { volts: 5 }),
    ...(['TL', 'TR', 'BL', 'BR'] as const).flatMap((k, i): WireDef[] => [W('l' + k + 'v', 'nano.5V', `ldr${k}.1`, 'red', `${k} LDR top`, 'Divider with a 10 kΩ to ground.', { volts: 5 }), W('l' + k + 'a', `ldr${k}.2`, `nano.A${i}`, 'white', `${k} light level → A${i}`, 'More light = higher voltage.', { volts: 5 })]),
    ...i2c('in', 'ina', 'power meter', { mcu: 'nano', v: '5V', g: 'GND2' }).map(w => ({ ...w, from: w.from.replace('nano.D21', 'nano.A4').replace('nano.D22', 'nano.A5'), volts: w.volts === 3.3 ? 5 : w.volts })),
    ...i2c('ol', 'screen', 'OLED', { mcu: 'nano', v: '5V', g: 'GND2' }).map(w => ({ ...w, from: w.from.replace('nano.D21', 'nano.A4').replace('nano.D22', 'nano.A5'), volts: w.volts === 3.3 ? 5 : w.volts })),
    W('pv+', 'panel.+', 'ina.IN+', 'red', 'Panel + into the power meter', 'Current flows through the meter\'s tiny resistor.', { volts: 6, amps: 0.15 }), W('pv-', 'ina.IN-', 'panel.-', 'black', 'Back to the panel through a load', 'A 47 Ω resistor as a dummy load.', { volts: 0, amps: 0.15 }),
  ],
  steps: [
    { chapter: 'Mount', title: 'Base and pan servo', say: 'The MG996R in the base, shaft up.', why: 'It carries everything above it.', add: ['base', 'nano', 'ina', 'loadR', 'jack', 'base.lid', 'servoPan', 'servoPan.horn'], wires: ['sp'] },
    { chapter: 'Mount', title: 'Yoke and tilt servo', say: 'The yoke on the pan horn, tilt servo on one arm.', why: 'Two axes = point anywhere in the sky.', add: ['yoke', 'servoTilt', 'yoke.pivot'], wires: ['stt'] },
    { chapter: 'Panel', title: 'Panel', say: 'The solar panel on the tilt axis.', why: 'Balanced on the axis so the servo isn\'t fighting gravity.', add: ['servoTilt.horn', 'panelFrame', 'panel'] },
    { chapter: 'Panel', title: 'Cross shade and four LDRs', say: 'The black cross with an LDR in each corner.', why: 'Shadow on the far sensors = direction to the sun.', add: ['shade', 'ldrTL', 'ldrTR', 'ldrBL', 'ldrBR'], wires: ['lTLv', 'lTLa', 'lTRv', 'lTRa', 'lBLv', 'lBLa', 'lBRv', 'lBRa'] },
    { chapter: 'Electronics', title: 'Power meter and screen', say: 'The INA219 (inside the base, on the Nano\'s carrier) sits in the panel\'s + lead, with a 47 Ω load; the OLED goes on the front.', why: 'You see the gain in real numbers.', add: ['screen'], wires: ['pn+', 'pn-', 'inv', 'ing', 'ind', 'inc', 'olv', 'olg', 'old', 'olc', 'pv+', 'pv-'] },
    { chapter: 'Software', title: 'Follow the light', say: 'Compare left/right and top/bottom, nudge the servos.', why: 'A dead band stops it twitching in cloud.', power: true, code: [[1, 14]] },
  ],
  code: { file: 'tracker.ino', lines: [
    L('#include <Servo.h>'), L('#include <Adafruit_INA219.h>'), L('Servo pan, tilt; Adafruit_INA219 ina; int p = 90, q = 45;'),
    L('void loop() {'),
    L('  int tl = analogRead(A0), tr = analogRead(A1), bl = analogRead(A2), br = analogRead(A3);'),
    L('  int dx = (tl + bl) - (tr + br);', 'Positive = brighter on the left.'),
    L('  int dy = (tl + tr) - (bl + br);', 'Positive = brighter on top.'),
    L('  if (abs(dx) > 40) p += dx > 0 ? 1 : -1;', 'Dead band of 40: ignore small differences.'),
    L('  if (abs(dy) > 40) q += dy > 0 ? 1 : -1;'),
    L('  p = constrain(p, 0, 180); q = constrain(q, 10, 90);'),
    L('  pan.write(p); tilt.write(q);'),
    L('  float mw = ina.getPower_mW();', 'Panel power right now.'),
    L('  show(mw); delay(30);'),
    L('}'),
  ] },
  breaks: [
    { title: 'It hunts back and forth', see: 'Constant twitching.', why: 'Dead band too small or sensors unmatched.', fix: 'Bigger dead band; calibrate each LDR in the same light.' },
    { title: 'It gets lost after sunset', see: 'Points at a lamp.', why: 'It follows the brightest thing.', fix: 'Below a light threshold, park facing east for the morning.' },
    { title: 'Servo buzzes in the wind', see: 'Shaking panel.', why: 'Panel too big for the servo.', fix: 'Smaller panel, or worm-gear motors.' },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// 8. Robotic desk lamp
// ═════════════════════════════════════════════════════════════════════════════
export const lamp: ProjectDef = {
  id: 'desk-lamp', name: 'Robot desk lamp', tagline: 'A Pixar-style lamp with four joints. It follows your hand with a laser sensor, wakes up when you clap, nods, shakes its head and changes colour.',
  category: 'Music & fun', level: 'Intermediate', time: '2 weekends', brain: 'ESP32', sensors: ['Laser distance (in the head)', 'Microphone (claps)', 'IMU'],
  honest: 'One laser sensor only measures distance in one direction, so "following your hand" means keeping the hand a set distance away and scanning a little side to side. A camera would do this properly.',
  howItWorks: [
    'Four servos: base turn, shoulder, elbow and head tilt. Like a real desk lamp, plus a motor in each joint.',
    'A VL53L0X laser in the head measures how far your hand is. Closer than 15 cm: it backs off; further than 25 cm: it leans in.',
    'A MAX9814 mic listens for claps: a short, loud spike. Two claps wake it up or send it to sleep.',
    'A 12-LED ring in the head is the light; its colour shows its mood.',
  ],
  sequence: [['ESP32', 'Mic', 'loud spike?'], ['ESP32', 'Laser', 'hand distance'], ['ESP32', 'ESP32', 'keep the hand at 20 cm'], ['ESP32', 'Servo board', '4 joint angles'], ['ESP32', 'LED ring', 'colour = mood']],
  build: () => {
    const A = new Asm();
    const C = PETG(0xe8e2d4), D = PETG(0x2b2d33);
    // ── base: a printed puck (3 mm walls, lid on top); the yaw servo hangs from the lid, electronics inside (X-ray)
    const R = 70, BH = 44, big = SERVO.MG996R;
    const ring = new THREE.LatheGeometry([new THREE.Vector2(R - 3, 3), new THREE.Vector2(R, 3), new THREE.Vector2(R, BH - 3), new THREE.Vector2(R - 3, BH - 3), new THREE.Vector2(R - 3, 3)], 64);
    A.add(A.root, 'base', new THREE.Mesh(mergeGeometries([cyl(R, 3, C, [0, 1.5, 0], 64).geometry.clone().translate(0, 1.5, 0).toNonIndexed(), ring.toNonIndexed()]), C), 1, [0, -30, 0], 'base');
    const lidS = new THREE.Shape(); lidS.absarc(0, 0, R, 0, Math.PI * 2, false); lidS.holes.push(rotRectHole(big.L / 2 - big.off, 0, big.L + 0.8, big.W + 0.8, 0), circleHole(-40, 0, 5));
    A.add(A.root, 'baseLid', new THREE.Mesh(exXZ(lidS, 3, BH - 3), C), 3, [0, 40, 0], 'base.lid');
    const s0 = servo('MG996R'); s0.position.set(0, BH + big.tabT / 2 + big.tabY, 0); A.add(A.root, 'mg996r', s0, 3, [0, 60, 0], 'servoBase');
    servoTabScrews(A, s0, 'MG996R', 3, 'servoBase');
    // inside the base
    const es = esp32(); es.position.set(-24, 0, -32); A.add(A.root, 'esp32', es, 2, [0, 30, 0], 'esp32');
    const cr = carrier(A, A.root, es, 3, 2, { size: [60.96, 45.72], offset: [0, -6], stand: 4, ex: [0, 30, 0], name: 'esp32' });
    const pc = pca9685('0x40'); pc.position.set(-14, 3 + 5, 34); A.add(A.root, 'pca9685', pc, 2, [0, 30, 0], 'pca');
    fasten(A, A.root, pc, 2, { h: 5, size: 'M2.5', nylon: true, ex: [0, 30, 0], name: 'pca' });
    const mic = max9814(); mic.rotation.y = Math.PI; mic.position.set(52, 3 + 1, -20); A.add(A.root, 'max9814', mic, 2, [0, 30, 0], 'mic');
    A.add(A.root, 'foamTape', box(26, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [52, 3.5, -20]), 2, [0, 20, 0], 'mic.tape');
    const jk = barrelJack(); jk.rotation.y = Math.PI / 2; jk.position.set(-60, 4, 0); A.add(A.root, 'barrelJack', jk, 2, [-20, 0, 0], 'jack');
    A.add(A.root, 'foamTape', box(12, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [-60, 3.5, 0]), 2, [-20, 0, 0], 'jack.tape');
    const bk = buck(); bk.position.set(40, 4, 26); A.add(A.root, 'buck', bk, 2, [20, 20, 0], 'buck');
    A.add(A.root, 'foamTape', box(22, 1, 17, mat(0x3a3a3a, { rough: 0.95 }), [40, 3.5, 26]), 2, [20, 0, 0], 'buck.tape');
    const cap = capacitor(1000, 10); A.add(cr.group, 'cap', cr.place(cap, -20, 16), 2, [0, 20, 0], 'esp32.cap');
    // ── the arm: same printed parts as the desktop arm, set up as a lamp
    const chain = lampChain(A, A.root, s0.position.y + 3.5 + big.spline, 120, 110);
    // ── head: a bracket on the head servo's horn carries the shade off to the side; LED ring inside, laser on top
    const hd = chain.head, SZ = 4.8 + 30;
    A.add(hd, 'headBracket', group('hb', box(30, 18, 3, D, [9, 0, 3.3], 1), box(6, 18, SZ - 4.8, D, [22, 0, 4.8 + (SZ - 4.8) / 2], 1)), 8, [0, 0, 30], 'headBracket');
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(15, 30, 48, 40, 1, true), C); (cone.material as THREE.Material).side = THREE.DoubleSide; cone.rotation.z = Math.PI / 2; cone.position.set(53, 0, SZ); cone.castShadow = true;
    const backCap = cyl(17, 4, C, [0, 0, 0], 32); backCap.rotation.z = Math.PI / 2; backCap.position.set(27, 0, SZ);
    A.add(hd, 'shade', group('shade', cone, backCap), 8, [30, 0, 0], 'headShade');
    const ring2 = ledRing(); orient(ring2, [0, 0, 1], [1, 0, 0]); ring2.position.set(29 + (18.8 - 15) / 15 * 48, 0, SZ); A.add(hd, 'ledRing', ring2, 9, [30, 0, 0], 'leds');
    const tof = vl53l0x(); orient(tof, [0, 0, -1], [1, 0, 0]); tof.position.set(36, 28.5, SZ); A.add(hd, 'vl53l0x', tof, 9, [20, 20, 0], 'tof');
    A.add(hd, 'tofBracket', box(12, 3, 16, D, [33, 18, SZ], 0.5), 9, [20, 20, 0], 'tof.bracket');
    const lens = (ring2.userData.leds as THREE.Mesh[] | undefined) ?? [];
    const yaw = chain.yaw, sh = chain.shoulder, el = chain.elbow;
    const props = new THREE.Group(); const hand = group('hand', box(20, 70, 50, mat(0xe0b494, { rough: 0.7 }), [0, 0, 0], 10)); props.add(hand);
    const acts = actions([{ id: 'nod', label: 'Nod "yes"', dur: 2.5 }, { id: 'shake', label: 'Shake "no"', dur: 2.5 }, { id: 'clap', label: 'Clap twice (wake / sleep)', dur: 3 }, { id: 'stretch', label: 'Stretch', dur: 3.5 }]);
    let t = 0, awake = true, b = 0, s = -0.35, e = -1.2, hTilt = 0.35;
    const pose = () => { yaw.rotation.y = b; sh.rotation.z = Math.PI / 2 + s; el.rotation.z = e; hd.rotation.z = -hTilt - (Math.PI / 2 + s) - e; };
    pose();
    const run: RunHooks = {
      controls: [{ id: 'follow', label: 'Follow my hand', kind: 'toggle', value: 1 }, ...acts.controls],
      rest: () => { b = 0; s = -0.35; e = -1.2; hTilt = 0.35; pose(); acts.reset(); awake = true; },
      frame: ({ dt, params }) => {
        t += dt; const a = acts.tick(dt, params);
        if (a?.id === 'clap' && a.t < dt * 1.5) awake = !awake;
        const hx = 360 + 40 * Math.sin(t * 0.7), hy = 260 + 50 * Math.sin(t * 0.9), hz = 80 * Math.sin(t * 0.5);
        hand.position.set(hx, hy, hz); hand.visible = params.follow > 0 && awake;
        let tb = 0, ts = -0.35, te = -1.2, th = 0.35;
        if (!awake) { tb = 0; ts = 0.15; te = -2.4; th = 1.2; }
        else if (params.follow > 0) { tb = Math.atan2(-hz, hx); ts = -0.4 - (hx - 360) * 0.004; te = -1.2 + (hy - 260) * 0.005; th = 0.05 - (hy - 260) * 0.004; }
        if (a?.id === 'nod') th += 0.35 * Math.sin(a.t * 9) * a.env;
        if (a?.id === 'shake') tb += 0.4 * Math.sin(a.t * 8) * a.env;
        if (a?.id === 'stretch') { ts = 0.05 * a.env + ts * (1 - a.env); te = -0.15 * a.env + te * (1 - a.env); th = (-0.9 + 0.3 * Math.sin(a.t * 3)) * a.env + th * (1 - a.env); }
        const k = Math.min(1, dt * 4); b += (tb - b) * k; s += (ts - s) * k; e += (te - e) * k; hTilt += (th - hTilt) * k;
        pose();
        const col = !awake ? 0x221a10 : a?.id === 'shake' ? 0xff5040 : a?.id === 'nod' ? 0x60ff90 : 0xffe2a8;
        lens.forEach(m => { const mm = m.material as THREE.MeshStandardMaterial; if (mm.emissive) { mm.emissive.setHex(col); mm.emissiveIntensity = awake ? 1.6 : 0.2; } });
        const dist = Math.round(Math.hypot(hx - 200, hy - 260) / 10);
        return { status: !awake ? 'Asleep: clap twice to wake it' : a ? ({ nod: 'Nodding yes (green)', shake: 'Shaking no (red)', clap: 'Clap clap! Waking up', stretch: 'Stretching after a nap' } as Record<string, string>)[a.id] : params.follow > 0 ? `Following your hand · ≈ ${dist} cm away` : 'Lighting your desk', load: 0.5 };
      },
    };
    return { asm: A, camera: [460, 380, 420], target: [60, 160, 0], run, props };
  },
  parts: {
    esp32: ESP32, pca9685: PCA,
    mg996r: { name: 'MG996R servo', cat: 'motor', qty: 2, what: 'Strong servo.', why: 'Base turn and shoulder carry the whole arm.', without: 'Arm sags.', amps: 0.01, runAmps: 0.25, peakAmps: 0.9, rail: 'servo', vin: [4.8, 7.2] },
    mg90s: { name: 'MG90S servo (elbow)', cat: 'motor', what: 'Metal-gear micro servo.', why: 'Light elbow joint.', without: '...', amps: 0.01, runAmps: 0.12, peakAmps: 0.4, rail: 'servo', vin: [4.8, 6] },
    sg90: { name: 'SG90 servo (head)', cat: 'motor', what: 'Micro servo.', why: 'Nods the head.', without: 'Stiff neck.', amps: 0.01, runAmps: 0.06, peakAmps: 0.3, rail: 'servo', vin: [4.8, 6] },
    ledRing: { name: 'WS2812 12-LED ring', cat: 'screen', what: 'Twelve colour LEDs on one data wire.', why: 'The lamp\'s light, and its mood colour.', without: 'Not a lamp.', amps: 0.05, runAmps: 0.45, peakAmps: 0.72, rail: 'servo', vin: [4, 5.5] },
    vl53l0x: { logic: 3.3, name: 'VL53L0X laser distance', cat: 'sensor', what: 'Laser rangefinder.', why: 'Measures your hand distance.', without: 'Can\'t follow you.', amps: 0.02, rail: '3v3' },
    max9814: { logic: 3.3, name: 'MAX9814 microphone', cat: 'sensor', what: 'Mic with automatic gain.', why: 'Hears claps.', without: 'Can\'t wake up.', amps: 0.003, rail: '3v3', outs: ['OUT'] },
    base: { name: 'Base housing', cat: 'printed', shell: true, what: 'A round printed box with 3 mm walls.', why: 'Holds the electronics; put a bag of sand in the free space: a long arm needs a heavy foot.', without: 'It topples.', printed: { material: 'PETG', infill: '20%', time: '4 h' } },
    baseLid: { name: 'Base lid', cat: 'printed', shell: true, what: 'Lid with a cut-out for the base servo.', why: 'The base servo hangs from it by its tabs.', without: 'Nothing holds the yaw servo.', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
    turntable: { name: 'Turntable + shoulder cradle', cat: 'printed', what: 'Disc on the base servo with uprights that hold the shoulder servo by its tabs.', why: 'Carries the arm.', without: '...', printed: { material: 'PETG', infill: '40%', time: '2 h' } },
    hornRound: { name: 'Round horn', cat: 'hardware', what: 'Disc horn.', why: 'The turntable bolts to it.', without: '...' },
    horn: { name: 'Servo horns', cat: 'hardware', qty: 3, what: 'Arm horns.', why: 'Each link and the head bracket bolt to one.', without: '...' },
    arm: { name: 'Arm links', cat: 'printed', qty: 2, what: 'Flat links, each ending in a pocket for the next servo.', why: 'Upper arm and forearm.', without: '...', printed: { material: 'PETG', infill: '30%', time: '1 h 30 m each' } },
    headBracket: { name: 'Head bracket', cat: 'printed', what: 'L-bracket on the head servo\'s horn.', why: 'Holds the shade beside the arm.', without: '...', printed: { material: 'PETG', infill: '40%', time: '25 m' } },
    tofBracket: { name: 'Sensor shelf', cat: 'printed', what: 'Small shelf on the shade.', why: 'The laser sensor sits on it, looking where the light points.', without: '...', printed: { material: 'PETG', infill: '30%', time: '10 m' } },
    shade: { name: 'Shade', cat: 'printed', what: 'Printed cone with a back cap.', why: 'Points the light, and makes the face.', without: '...', printed: { material: 'PLA', infill: '15%', time: '3 h' } },
    barrelJack: { name: '5 V 4 A adapter', cat: 'power', what: 'DC input.', why: 'Servos plus LEDs at full white.', without: 'No power.' },
    buck: { ...BUCK, name: 'USB 5 V to the ESP32', why: 'Shown as the ESP32 feed.' },
  },
  nameOf: inst => ({ servoBase: 'Base servo', servoShoulder: 'Shoulder servo', servoElbow: 'Elbow servo', servoHead: 'Head servo', upperArm: 'Upper arm', foreArm: 'Forearm', leds: 'LED ring' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'servo', name: '5 V 4 A adapter', volts: 5, capA: 4, from: '', kind: 'supply', peakA: 5 }, { id: 'logic', name: 'ESP32 5 V', volts: 5, capA: 2, from: 'servo', kind: 'supply', dropout: 0 }, r3v3],
  wires: [
    ...power('ps', ['jack.+', 'pca.T+'], ['jack.-', 'pca.T-'], '5 V for the servos', 5, 0.6, 20),
    ...power('pe', ['jack.+', 'esp32.VIN'], ['jack.-', 'esp32.GND'], '5 V for the ESP32', 5, 0.15),
    ...i2c('pc', 'pca', 'servo board'), ...i2c('tf', 'tof', 'laser', { vcc: 'VIN' }),
    W('mv', 'esp32.3V3', 'mic.VDD', 'orange', '3.3 V for the mic', '', { volts: 3.3 }), W('mg', 'esp32.GND2', 'mic.GND', 'black', 'Ground', '', { volts: 0 }),
    ADC('mo', 'mic.OUT', 'esp32.D34', 'Sound level (analog)', 'Sampled fast to catch claps.'),
    W('lv', 'jack.+', 'leds.5V', 'red', '5 V for the LEDs', 'Up to 0.7 A at full white.', { volts: 5, amps: 0.45, awg: 22 }), W('lg', 'jack.-', 'leds.GND', 'black', 'Ground', '', { volts: 0, awg: 22 }),
    W('ld', 'esp32.D5', 'leds.DIN', 'green', 'LED data', 'One wire controls all 12 LEDs. 3.3 V data usually works for a short wire.', { volts: 3.3 }),
    ...(['servoBase', 'servoShoulder', 'servoElbow', 'servoHead'] as const).map((s, i): WireDef => W('s' + i, `${s}.plug`, `pca.CH${i}`, 'orange', ['Base', 'Shoulder', 'Elbow', 'Head'][i], `Channel ${i}.`, { volts: 5 })),
  ],
  steps: [
    { chapter: 'Base', title: 'Base, electronics, turntable', say: 'Electronics inside the base housing; the turn servo hangs from the lid; turntable on its horn.', why: 'A long arm needs a heavy, low foot.', add: ['base', 'esp32', 'pca', 'mic', 'jack', 'buck', 'base.lid', 'servoBase', 'turntable', 'turntable.horn'] },
    { chapter: 'Arm', title: 'Shoulder and upper arm', say: 'Shoulder servo on the turntable, twin rails up.', why: 'The shoulder does the heavy lifting.', add: ['servoShoulder', 'servoShoulder.horn', 'upperArm'] },
    { chapter: 'Arm', title: 'Elbow and forearm', say: 'Elbow servo between the rails, forearm on its horn.', why: 'Reach.', add: ['servoElbow', 'servoElbow.horn', 'foreArm'] },
    { chapter: 'Head', title: 'Head, shade, LEDs, laser', say: 'Head servo, the shade, the LED ring inside and the laser on top.', why: 'The laser looks where the light shines.', add: ['servoHead', 'servoHead.horn', 'headBracket', 'headShade', 'leds', 'tof'] },
    { chapter: 'Electronics', title: 'Wire it up', say: 'Servo leads to the servo board, LED ring and laser up the arm, mic and power in the base.', why: 'Low weight = stable lamp.', wires: ['ps+', 'ps-', 'pe+', 'pe-', 'pcv', 'pcg', 'pcd', 'pcc', 'tfv', 'tfg', 'tfd', 'tfc', 'mv', 'mg', 'mo', 'lv', 'lg', 'ld', 's0', 's1', 's2', 's3'] },
    { chapter: 'Software', title: 'Claps, hand following, moods', say: 'Clap detection, distance keeping, colour moods.', why: 'Simple rules feel surprisingly alive.', power: true, code: [[1, 14]] },
  ],
  code: { file: 'lamp.ino', lines: [
    L('#include <VL53L0X.h>'), L('#include <Adafruit_NeoPixel.h>'), L('VL53L0X tof; Adafruit_NeoPixel ring(12, 5);'),
    L('bool awake = true; unsigned long lastClap = 0;'),
    L('void loop() {'),
    L('  int peak = 0; for (int i = 0; i < 200; i++) peak = max(peak, abs(analogRead(34) - 1900));', '10 ms of sound: find the loudest sample.'),
    L('  if (peak > 1200) {', 'A clap is a very loud, very short spike.'),
    L('    if (millis() - lastClap < 600) awake = !awake;', 'Two claps within 0.6 s.'),
    L('    lastClap = millis();'),
    L('  }'),
    L('  if (!awake) { sleepPose(); ring.fill(ring.Color(20, 12, 4)); ring.show(); return; }'),
    L('  int d = tof.readRangeContinuousMillimeters();'),
    L('  if (d < 150) lean(-1); else if (d < 400 && d > 250) lean(+1);', 'Keep your hand about 20 cm away.'),
    L('  ring.fill(ring.Color(255, 226, 168)); ring.show();', 'Warm white.'),
    L('}'),
  ] },
  breaks: [
    { title: 'It topples forward', see: 'Lamp tips over when reaching.', why: 'Base too light.', fix: 'Fill the base with sand or bolt it down.' },
    { title: 'Claps not heard', see: 'No reaction.', why: 'Threshold too high for your room.', fix: 'Print the peak values and set the threshold above normal noise.' },
    { title: 'LEDs flicker when the arm moves', see: 'Brightness dips.', why: 'Servo current sags the 5 V.', fix: '4 A adapter, 1000 µF capacitor at the LED ring.' },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// 9. Tracked tank with an arm and FPV camera
// ═════════════════════════════════════════════════════════════════════════════
export const tank: ProjectDef = {
  id: 'tank-arm', name: 'Tracked rover with arm and FPV camera', tagline: 'A tank-tracked rover carrying a 4-joint arm with a gripper. You drive it from a home-made two-joystick remote while watching its camera on your phone.',
  category: 'Wheeled robots', level: 'Advanced', time: '3 weekends', brain: 'ESP32 (rover) + Arduino Nano (remote)', sensors: ['ESP32-CAM video', 'IMU', '2.4 GHz radio link'],
  honest: 'Cheap printed tracks slip and pop off on rough ground; keep them tight. The camera video goes over Wi-Fi to your phone; the radio link is only for the controls, so the robot still stops safely if video lags.',
  howItWorks: [
    'Two motors drive the left and right tracks. Same speed = straight; opposite = spin on the spot (skid steering).',
    'The remote (Arduino Nano + two joysticks + nRF24 radio) sends 50 packets a second; the rover\'s nRF24 receives them.',
    'Left stick = drive, right stick = the arm\'s base and shoulder; buttons toggle elbow and gripper.',
    'If no packet arrives for 0.5 s, the rover stops: a failsafe.',
    'An ESP32-CAM on the mast streams video over Wi-Fi so you can drive out of sight.',
  ],
  sequence: [['Remote', 'Radio', '50 packets/s: sticks + buttons'], ['Radio', 'ESP32', 'SPI: latest packet'], ['ESP32', 'Motor driver', 'left/right track PWM'], ['ESP32', 'Servo board', 'arm angles'], ['ESP32-CAM', 'Phone', 'Wi-Fi video'], ['ESP32', 'ESP32', 'no packet for 0.5 s? stop']],
  build: () => {
    const A = new Asm();
    const bot = new THREE.Group(); A.root.add(bot);
    const DK = PETG(0x3a4a2a), DECK = PETG(0x2b2d33), TR = mat(0x161616, { rough: 0.95 });
    // ── hull: an open-top printed tub (3 mm walls) with a removable deck lid. X-ray shows what's inside.
    const HX = 105, HZ = 52, HY0 = 15, HY1 = 73, T = 3, AX = 30, SPR = 28, SX = 94;
    const rk = { y: 50, z: 0, h: 19.4, w: 13.4 }; // rocker cut-out in the back wall
    const hull = mergeGeometries([
      boxG(-HX, HX, HY0, HY0 + T, -HZ, HZ),
      boxG(-HX, HX, HY0, HY1, -HZ, -HZ + T), boxG(-HX, HX, HY0, HY1, HZ - T, HZ),
      boxG(HX - T, HX, HY0, HY1, -HZ, HZ),
      // back wall with the switch cut-out
      boxG(-HX, -HX + T, HY0, rk.y - rk.h / 2, -HZ, HZ), boxG(-HX, -HX + T, rk.y + rk.h / 2, HY1, -HZ, HZ),
      boxG(-HX, -HX + T, rk.y - rk.h / 2, rk.y + rk.h / 2, -HZ, -rk.w / 2), boxG(-HX, -HX + T, rk.y - rk.h / 2, rk.y + rk.h / 2, rk.w / 2, HZ),
      // corner posts the deck screws into
      ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sx, sz]) => boxG(sx * (HX - T) - (sx > 0 ? 7 : 0), sx * (HX - T) + (sx > 0 ? 0 : 7), HY0 + T, HY1, sz * (HZ - T) - (sz > 0 ? 7 : 0), sz * (HZ - T) + (sz > 0 ? 0 : 7))),
    ].map(g => (g.index ? g.toNonIndexed() : g)));
    A.add(bot, 'hull', new THREE.Mesh(hull, DK), 1, [0, -30, 0], 'hull');
    // deck lid: cut-out for the arm's base servo, slot for the motor leads
    const deckS = new THREE.Shape(); deckS.moveTo(-HX, -HZ); deckS.lineTo(HX, -HZ); deckS.lineTo(HX, HZ); deckS.lineTo(-HX, HZ); deckS.closePath();
    const big = SERVO.MG996R, ARMX = 58;
    deckS.holes.push(rotRectHole(ARMX + big.L / 2 - big.off, 0, big.L + 0.8, big.W + 0.8, 0), rotRectHole(-6, 0, 16, 8, 0));
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) deckS.holes.push(circleHole(sx * (HX - 6.5), sz * (HZ - 6.5), 1.65));
    const deckTop = HY1 + 3;
    A.add(bot, 'deck', pins(new THREE.Mesh(exXZ(deckS, 3, HY1), DECK), { slotTop: [-6, HY1 + 8, 0], slotBot: [-6, HY1 - 6, 0] }), 4, [0, 60, 0], 'deck');
    ([[-1, -1], [-1, 1], [1, -1], [1, 1]] as const).forEach(([sx, sz], k) => { const s = screwMesh(8, 'M3'); s.position.set(sx * (HX - 6.5), deckTop, sz * (HZ - 6.5)); A.add(bot, 'm3screw', s, 4, [0, 80, 0], 'deck.screw' + k); });
    // ── running gear: rear drive sprocket on each motor shaft, front idler, three road wheels, rubber track around them
    const tracks: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const zc = side * (HZ + 18), nm = side < 0 ? 'L' : 'R';
      const m = ttMotor(); m.position.set(-SX, AX, side * (HZ - T - 9.6)); if (side < 0) m.rotation.x = Math.PI; A.add(bot, 'ttMotor', m, 2, [0, 0, side * -30], 'motor' + nm);
      for (const [k, x] of [[0, -SX + 8], [1, -SX + 30]] as const) { const s = screwMesh(26, 'M3'); s.rotation.x = side * Math.PI / 2; s.position.set(x, AX + 5, side * (HZ - T)); A.add(bot, 'm3x30', s, 2, [0, 0, side * 20], `motor${nm}.screw${k}`); }
      const spr = group('sprocket', cyl(SPR - 5, 30, mat(0x2b2d33), [0, 0, 0], 24).rotateX(Math.PI / 2)); for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; spr.add(box(4, 4, 30, mat(0x2b2d33), [Math.cos(a) * (SPR - 4.5), Math.sin(a) * (SPR - 4.5), 0]).rotateZ(a)); }
      spr.position.set(-SX, AX, zc); A.add(bot, 'sprocket', spr, 3, [0, 0, side * 40], 'sprocket' + nm);
      const idl = group('idler', cyl(SPR - 5, 30, mat(0x2b2d33), [0, 0, 0], 24).rotateX(Math.PI / 2), cyl(3, HZ + 18 - (HZ - 0), mat(0x9aa0a6, { metal: 0.8 }), [0, 0, -side * 9], 12).rotateX(Math.PI / 2));
      idl.position.set(SX, AX, zc); A.add(bot, 'idler', idl, 3, [0, 0, side * 40], 'idler' + nm);
      for (const [k, x] of [[0, -45], [1, 0], [2, 45]] as const) {
        const rw = group('roadWheel', cyl(12, 26, mat(0x2b2d33), [0, 0, 0], 20).rotateX(Math.PI / 2), cyl(2.5, 18, mat(0x9aa0a6, { metal: 0.8 }), [0, 0, -side * 13 - side * 9 + side * 0], 10).rotateX(Math.PI / 2));
        rw.position.set(x, AX - SPR + 5 + 12, zc); A.add(bot, 'roadWheel', rw, 3, [0, 0, side * 40], `road${nm}${k}`);
      }
      const tg = new THREE.Group(); tg.position.set(0, AX, zc); bot.add(tg); tracks.push(tg);
      const belt = group('track', box(2 * SX, 5, 34, TR, [0, SPR - 2.5, 0]), box(2 * SX, 5, 34, TR, [0, -SPR + 2.5, 0]));
      for (const ex of [-SX, SX]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(SPR, SPR, 34, 32, 1, true, ex < 0 ? 0 : Math.PI, Math.PI), TR); r.rotation.x = Math.PI / 2; r.rotation.y = 0; r.position.x = ex; (r.material as THREE.Material).side = THREE.DoubleSide; r.rotateY(0); belt.add(r); }
      for (let k = 0; k < 18; k++) belt.add(box(5, 2, 34, mat(0x2b2b2b), [-SX + 5 + k * 10.5, SPR + 1, 0]), box(5, 2, 34, mat(0x2b2b2b), [-SX + 5 + k * 10.5, -SPR - 1, 0]));
      A.add(tg, 'track', belt, 3, [0, 0, side * 70], 'track' + nm);
    }
    // ── inside the hull (see it with X-ray): battery strapped to the floor, regulators on foam tape, switch in the back wall
    const fl = HY0 + T;
    const lp = lipo2s('2S 7.4V 2200mAh'); lp.position.set(-14, fl + 9, 0); A.add(bot, 'lipo', lp, 5, [0, 80, 0], 'lipo');
    const ub = ubec('UBEC 6V 5A'); ub.position.set(64, fl + 1 + 4.5, -28); A.add(bot, 'ubec', ub, 5, [0, 90, 0], 'ubec');
    A.add(bot, 'foamTape', box(45, 1, 20, mat(0x3a3a3a, { rough: 0.95 }), [64, fl + 0.5, -28]), 5, [0, 70, 0], 'ubec.tape');
    const bk = buck(); bk.position.set(86, fl + 1, 30); bk.rotation.y = Math.PI / 2; A.add(bot, 'buck', bk, 5, [0, 90, 0], 'buck');
    A.add(bot, 'foamTape', box(17, 1, 22, mat(0x3a3a3a, { rough: 0.95 }), [86, fl + 0.5, 30]), 5, [0, 70, 0], 'buck.tape');
    const sw = rocker(); orient(sw, [0, 0, 1], [-1, 0, 0]); sw.position.set(-HX, rk.y, 0); A.add(bot, 'rocker', sw, 5, [-30, 0, 0], 'rocker');
    // ── deck electronics: one carrier board with sockets for the ESP32, motor driver, radio and IMU
    const es = esp32(); es.position.set(-55, 0, -17); A.add(bot, 'esp32', es, 6, [0, 40, 0], 'esp32');
    const cr = carrier(A, bot, es, deckTop, 6, { size: [86.36, 58.42], offset: [-15, -12], stand: 6, ex: [0, 40, 0], name: 'esp32', under: 3 });
    const yB = es.position.y;
    const tb = tb6612(); tb.position.set(-15, yB, -19); A.add(bot, 'tb6612', tb, 6, [0, 40, 0], 'drv');
    [[-8.9, 0], [8.9, 1]].forEach(([z, k]) => { const s = socketMesh(8); s.position.set(25, 1.6, -14 + z); A.add(cr.group, 'socket', s, 6, [0, 30, 0], 'drv.socket' + k); });
    const rf = nrf24(true); rf.position.set(-30, yB + 6 - 1.6 - 8.5 + 8.5, 9); A.add(bot, 'nrf24', rf, 6, [0, 40, 0], 'radio');
    [-11.27, -8.73].forEach((x, k) => { const s = socketMesh(4); s.rotation.y = Math.PI / 2; s.position.set(10 + x, 1.6, 14); A.add(cr.group, 'socket', s, 6, [0, 30, 0], 'radio.socket' + k); });
    const im = mpu6050(); im.position.set(-65, yB, 9 - 6.5); A.add(bot, 'mpu6050', im, 6, [0, 40, 0], 'imu');
    { const s = socketMesh(8); s.position.set(-25, 1.6, 14); A.add(cr.group, 'socket', s, 6, [0, 30, 0], 'imu.socket'); }
    const c10 = capacitor(10, 16); A.add(cr.group, 'cap', cr.place(c10, 36, 22), 6, [0, 30, 0], 'radio.cap');
    const c470 = capacitor(470, 10); A.add(cr.group, 'cap', cr.place(c470, -38, 22), 6, [0, 30, 0], 'esp32.cap');
    const pc = pca9685('0x40'); pc.position.set(-45, deckTop + 6, 38); A.add(bot, 'pca9685', pc, 6, [0, 40, 0], 'pca');
    fasten(A, bot, pc, 6, { h: 6, size: 'M2.5', nylon: true, under: 3, ex: [0, 40, 0], name: 'pca' });
    // ── camera mast at the back corner: printed post + a holder the ESP32-CAM slides into
    A.add(bot, 'mast', group('mast', box(10, 70, 10, DECK, [-95, deckTop + 35, 40], 1), box(22, 3, 22, DECK, [-95, deckTop + 1.5, 40], 1)), 7, [0, 30, 0], 'mast');
    const holder = group('camHolder', box(30, 3, 46, DECK, [0, -1.5, 0], 0.8), box(30, 12, 3, DECK, [0, 4.5, -22.5], 0.5), box(30, 12, 3, DECK, [0, 4.5, 22.5], 0.5));
    holder.rotation.z = -Math.PI / 2; holder.userData.fit = true; holder.position.set(-88.5, deckTop + 70 + 15, 40); A.add(bot, 'camHolder', holder, 7, [0, 40, 0], 'mast.holder');
    const cam = esp32cam(); orient(cam, [0, 0, 1], [1, 0, 0]); cam.position.set(-87, deckTop + 70 + 15, 40); A.add(bot, 'esp32cam', cam, 7, [30, 30, 0], 'cam');
    // ── arm: base servo hangs from the deck by its tabs, the 4-DOF arm (same parts as the desktop arm) above it
    const bs = servo('MG996R'); bs.position.set(ARMX, deckTop + big.tabT / 2 + big.tabY, 0); A.add(bot, 'mg996r', bs, 8, [0, 60, 0], 'servoBase');
    servoTabScrews(A, bs, 'MG996R', 8, 'servoBase');
    const armG = new THREE.Group(); armG.position.set(ARMX, 0, 0); bot.add(armG);
    const arm = armOnYaw(A, armG, bs.position.y + 3.5 + big.spline, 8);
    // ── the remote: a printed tray with a lid, two joysticks under the lid, Nano + radio on a carrier, 2 × 18650 for power
    const rem = new THREE.Group(); rem.position.set(20, 0, 260); A.root.add(rem);
    const RW = 150, RD = 80, RH = 34;
    A.add(rem, 'remoteCase', new THREE.Mesh(mergeGeometries([boxG(-RW / 2, RW / 2, 0, 2.5, -RD / 2, RD / 2), boxG(-RW / 2, RW / 2, 0, RH, -RD / 2, -RD / 2 + 2.5), boxG(-RW / 2, RW / 2, 0, RH, RD / 2 - 2.5, RD / 2), boxG(-RW / 2, -RW / 2 + 2.5, 0, RH, -RD / 2, RD / 2), boxG(RW / 2 - 2.5, RW / 2, 0, RH, -RD / 2, RD / 2)].map(g => (g.index ? g.toNonIndexed() : g))), DECK), 9, [0, -30, 0], 'remote');
    const lidS = new THREE.Shape(); lidS.moveTo(-RW / 2, -RD / 2); lidS.lineTo(RW / 2, -RD / 2); lidS.lineTo(RW / 2, RD / 2); lidS.lineTo(-RW / 2, RD / 2); lidS.closePath(); lidS.holes.push(circleHole(-45, 0, 12), circleHole(45, 0, 12), circleHole(-72.5 + 3.5 + 0.5, 22, 4)); // stick holes + antenna
    A.add(rem, 'remoteLid', new THREE.Mesh(exXZ(lidS, 2.5, RH), DECK), 10, [0, 60, 0], 'remote.lid');
    for (const [k, x] of [[0, -45], [1, 45]] as const) { const j = joystick(); j.rotation.y = Math.PI / 2; j.position.set(x + 2, RH - 1.6 - 9 - 6 + 6, 0); A.add(rem, 'joystick', j, 10, [0, 40, 0], 'joy' + k); }
    const rb = batt18650x2(); rb.position.set(0, 2.5, -14); A.add(rem, 'batt18650x2', rb, 9, [0, 30, 0], 'remBatt');
    const nn = arduinoNano(); nn.position.set(4, 0, 22); A.add(rem, 'arduinoNano', nn, 9, [0, 30, 0], 'nano');
    const rc = carrier(A, rem, nn, 2.5, 9, { size: [101.6, 27.94], offset: [22, 0], stand: 3, ex: [0, 30, 0], name: 'nano' });
    const r2 = nrf24(true); r2.rotation.y = Math.PI; r2.position.set(-38.5, nn.position.y, 22); A.add(rem, 'nrf24', r2, 9, [0, 30, 0], 'radioTx');
    [-9.23, -11.77].forEach((x, k) => { const sk = socketMesh(4); sk.rotation.y = Math.PI / 2; sk.position.set(x, 1.6, 0); A.add(rc.group, 'socket', sk, 9, [0, 20, 0], 'radioTx.socket' + k); });
    const rcap = capacitor(10, 16); A.add(rc.group, 'cap', rc.place(rcap, -2, 9), 9, [0, 20, 0], 'radioTx.cap');
    const acts = actions([{ id: 'pick', label: 'Pick something up', dur: 5 }, { id: 'spin', label: 'Spin on the spot', dur: 3 }, { id: 'lost', label: 'Lose the radio', dur: 3 }]);
    let x = 0, h = 0, t = 0;
    const setArm = (yb: number, s1: number, s2: number, g: number) => { arm.yaw.rotation.y = yb; arm.shoulder.rotation.z = s1; arm.elbow.rotation.z = s2; arm.fingers[0].rotation.z = g; arm.fingers[1].rotation.z = -g; };
    const fold = () => setArm(Math.PI, 1.95, -2.5, 0.15); // parked: folded back over the deck
    fold();
    const run: RunHooks = {
      controls: [{ id: 'drive', label: 'Drive (demo path)', kind: 'toggle', value: 1 }, ...acts.controls],
      rest: () => { bot.position.set(0, 0, 0); bot.rotation.y = 0; x = h = 0; fold(); acts.reset(); },
      frame: ({ dt, params }) => {
        t += dt; const a = acts.tick(dt, params);
        let v = 0, w = 0;
        if (a?.id === 'spin') w = 1.6; else if (a?.id === 'lost') { v = 0; } else if (a?.id !== 'pick' && params.drive > 0) { v = 80; w = 0.35 * Math.sin(t * 0.5); }
        h += w * dt; x += v * dt; if (x > 700) x = 0;
        bot.position.set(Math.cos(h) * x, 0, -Math.sin(h) * x); bot.rotation.y = h;
        tracks.forEach((tg, i) => { const off = ((t * (v + (i ? 1 : -1) * w * 80)) % 10.5 + 10.5) % 10.5; tg.children[0].children.slice(4).forEach((c, k) => { c.position.x = -SX + 5 + ((Math.floor(k / 2) * 10.5 + off) % (2 * SX - 10)); }); });
        if (a?.id === 'pick') {
          const k = a.k, reach = k < 0.3 ? k / 0.3 : k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
          setArm(0, 1.6 - 0.55 * reach, -1.2 - 0.9 * reach, k < 0.45 ? 0.4 : 0.05);
        } else fold();
        return { status: a?.id === 'lost' ? 'No radio packet for 0.5 s → failsafe: tracks stop, arm holds' : a?.id === 'pick' ? 'Arm: reach forward and down, close the gripper, lift' : a?.id === 'spin' ? 'Skid-steer spin: left track forward, right track back' : params.drive > 0 ? 'Driving · 50 packets/s from the remote · video to your phone' : 'Parked', load: v || w || a ? 0.8 : 0.2 };
      },
    };
    return { asm: A, camera: [420, 360, 480], target: [0, 70, 80], run };
  },
  parts: {
    m3x30: { name: 'M3 × 30 mm screw', cat: 'hardware', what: 'A long M3 machine screw.', why: 'Clamps the arm\'s turntable stack together through the bearing.', without: 'The turntable wobbles and the arm drifts off target.' },
    horn: { name: 'Servo horn', cat: 'hardware', what: 'The plastic arm that fits on a servo\'s splined shaft.', why: 'Each arm link screws to one, so the servo can turn it.', without: 'The servo turns but the link doesn\'t move with it.' },
    esp32: ESP32, pca9685: PCA, buck: BUCK, rocker: { ...SWITCH, spot: 'Snapped into a cut-out in the back wall of the hull.' }, lipo: { ...LIPO2, spot: 'On the hull floor, the lowest point: the arm can reach out without tipping the tank.' },
    ttMotor: { name: 'TT gear motor', cat: 'motor', qty: 2, what: 'Yellow gear motor.', why: 'One per track, bolted to the hull side wall with two M3 × 30 through the gearbox; the shaft goes through the wall into the drive sprocket.', without: 'Can\'t drive.', amps: 0, runAmps: 0.25, peakAmps: 0.8, rail: 'batt', vin: [3, 6], pwmMax: 0.7 },
    tb6612: { logic: 3.3, name: 'TB6612FNG motor driver', cat: 'brain', what: 'Two-motor driver.', why: 'Left and right tracks.', without: 'The ESP32 can\'t drive motors itself.', amps: 0.002, rail: '3v3' },
    nrf24: { logic: 3.3, name: 'nRF24L01+ PA/LNA radio', cat: 'sensor', qty: 2, what: '2.4 GHz radio, up to ~500 m line of sight.', why: 'Fast, simple control link, independent of Wi-Fi.', without: 'No remote control.', amps: 0.012, runAmps: 0.12, peakAmps: 0.13, rail: '3v3' },
    esp32cam: { logic: 3.3, name: 'ESP32-CAM', cat: 'sensor', what: 'ESP32 with a camera.', why: 'Streams video to your phone over Wi-Fi.', without: 'You can only drive where you can see.', amps: 0.12, runAmps: 0.25, peakAmps: 0.4, rail: 'logic' },
    mg996r: { name: 'MG996R servo', cat: 'motor', qty: 3, what: 'Strong metal-gear servo.', why: 'Arm base (hangs from the deck by its tabs), shoulder and elbow.', without: 'The arm can\'t lift.', amps: 0.01, runAmps: 0.25, peakAmps: 0.9, rail: 'servo', vin: [4.8, 7.2] },
    mg90s: { name: 'MG90S servo (gripper)', cat: 'motor', what: 'Metal-gear micro servo.', why: 'Turns the gripper gears.', without: 'Can\'t grab.', amps: 0.01, runAmps: 0.12, peakAmps: 0.4, rail: 'servo', vin: [4.8, 6] },
    mpu6050: { logic: 3.3, name: 'MPU-6050 IMU', cat: 'sensor', what: 'Tilt sensor.', why: 'Warns before it tips on a slope (with the arm out).', without: 'It rolls over.', amps: 0.004, rail: '3v3' },
    ubec: { name: 'UBEC 6 V 5 A', cat: 'power', what: 'Servo regulator.', why: 'Four servos need their own supply.', without: 'Brown-outs.' },
    arduinoNano: { logic: 5, pinMaxmA: 20, name: 'Arduino Nano (remote)', cat: 'brain', what: 'In the remote.', why: 'Reads joysticks, sends packets.', without: 'No remote.', amps: 0.02, rail: 'rem', vin: [6, 12] },
    joystick: { logic: 5, name: 'Joystick module', cat: 'sensor', qty: 2, what: 'Two potentiometers and a push button.', why: 'Left: drive. Right: arm. Screwed under the lid, sticks through the holes.', without: 'No controls.', amps: 0.001, rail: 'rem5', outs: ['VRx', 'VRy'] },
    batt18650x2: { name: '2 × 18650 holder (remote)', cat: 'power', what: 'Two Li-ion cells in series, 7.4 V.', why: 'Powers the remote for many hours.', without: 'Dead remote.' },
    hull: { name: 'Hull (open tub)', cat: 'printed', shell: true, what: 'Printed body with 3 mm walls and four corner posts.', why: 'Battery, regulators and motors live inside; the deck lid screws on top.', without: 'Nothing holds the tracks apart.', printed: { material: 'PETG', infill: '25%', time: '8 h' } },
    deck: { name: 'Deck lid', cat: 'printed', shell: true, what: 'Printed lid, 3 mm.', why: 'Carries the electronics and the arm; four M3 screws into the hull\'s corner posts.', without: 'Electronics open to dirt.', printed: { material: 'PETG', infill: '30%', time: '2 h' } },
    track: { name: 'Rubber track', cat: 'hardware', qty: 2, what: 'Rubber band track with moulded grousers.', why: 'Grip on rough ground.', without: 'No traction.' },
    sprocket: { name: 'Drive sprocket', cat: 'printed', qty: 2, what: 'Toothed wheel on the motor shaft.', why: 'Its teeth push the track.', without: 'The track slips.', printed: { material: 'PETG', infill: '50%', time: '50 m each' } },
    idler: { name: 'Front idler', cat: 'printed', qty: 2, what: 'Free wheel on an M5 axle bolt.', why: 'Holds the front of the track.', without: 'The track falls off.', printed: { material: 'PETG', infill: '40%', time: '45 m each' } },
    roadWheel: { name: 'Road wheel', cat: 'printed', qty: 6, what: 'Small wheel on a 5 mm axle bolt.', why: 'Spreads the tank\'s weight along the bottom of the track.', without: 'The track sags between the ends.', printed: { material: 'PETG', infill: '40%', time: '20 m each' } },
    hornRound: { name: 'Round servo horn', cat: 'hardware', what: 'Disc horn.', why: 'Carries the turntable.', without: '...' },
    turntable: { name: 'Turntable + shoulder cradle', cat: 'printed', what: 'Disc on the base horn with uprights that hold the shoulder servo by its tabs.', why: 'Turns the whole arm.', without: '...', printed: { material: 'PETG', infill: '40%', time: '2 h' } },
    upperArm: { name: 'Upper arm', cat: 'printed', what: 'Flat link with a pocket for the elbow servo.', why: 'Reach.', without: '...', printed: { material: 'PETG', infill: '35%', time: '1 h 30 m' } },
    forearm: { name: 'Forearm', cat: 'printed', what: 'Flat link with a pocket for the gripper servo.', why: 'Reach.', without: '...', printed: { material: 'PETG', infill: '35%', time: '1 h 20 m' } },
    palm: { name: 'Gripper palm', cat: 'printed', what: 'Plate over the gears.', why: 'Holds the passive gear\'s pin.', without: '...', printed: { material: 'PETG', infill: '40%', time: '25 m' } },
    gear: { name: 'Gripper gear', cat: 'printed', qty: 2, what: '14-tooth gear.', why: 'The servo turns one, they mesh, both fingers close together.', without: '...', printed: { material: 'PETG', infill: '60%', time: '10 m each' } },
    finger: { name: 'Gripper finger', cat: 'printed', qty: 2, what: 'Finger with a grippy tip.', why: 'Grabs.', without: '...', printed: { material: 'PETG + TPU tips', infill: '40%', time: '20 m each' } },
    mast: { name: 'Camera mast', cat: 'printed', what: 'Printed post with a foot.', why: 'The camera sees over the arm.', without: '...', printed: { material: 'PETG', infill: '30%', time: '1 h' } },
    camHolder: { name: 'Camera holder', cat: 'printed', what: 'Slotted holder; the ESP32-CAM slides in.', why: 'The ESP32-CAM has no mounting holes.', without: 'The camera hangs on its wires.', printed: { material: 'PETG', infill: '30%', time: '30 m' } },
    remoteCase: { name: 'Remote tray', cat: 'printed', shell: true, what: 'Printed tray.', why: 'Holds the battery, Nano and radio.', without: '...', printed: { material: 'PLA', infill: '15%', time: '4 h' } },
    remoteLid: { name: 'Remote lid', cat: 'printed', shell: true, what: 'Lid with two holes for the sticks.', why: 'The joysticks screw underneath it.', without: '...', printed: { material: 'PLA', infill: '15%', time: '1 h 30 m' } },
  },
  nameOf: inst => ({ trackL: 'Left track', trackR: 'Right track', motorL: 'Left track motor', motorR: 'Right track motor', servoBase: 'Arm base servo', servoShoulder: 'Shoulder servo', servoElbow: 'Elbow servo', servoGrip: 'Gripper servo', radio: 'Rover radio', radioTx: 'Remote radio', cam: 'FPV camera (ESP32-CAM)', joy0: 'Left stick (drive)', joy1: 'Right stick (arm)', remBatt: 'Remote battery' } as Record<string, string>)[inst] ?? null,
  rails: [batt2s(), { id: 'servo', name: 'Servo 6 V (UBEC)', volts: 6, capA: 5, from: 'batt', kind: 'ubec', peakA: 7, vinMax: 26 }, logic5(), r3v3,
    { id: 'rem', name: 'Remote 2 × 18650', volts: 7.4, capA: 5, from: '', kind: 'battery', cells: 2, mAh: 2500 }, { id: 'rem5', name: 'Nano 5 V', volts: 5, capA: 0.4, from: 'rem', kind: 'linear', dropout: 1.2, vinMax: 20 }],
  wires: [
    ...[
      W('b-sw', 'lipo.+', 'rocker.1', 'red', 'Battery +', 'The switch cuts everything.', { volts: 7.4, amps: 2.5, awg: 18 }),
      W('sw-u', 'rocker.2', 'ubec.IN+', 'red', '7.4 V to the servo regulator', '', { volts: 7.4, amps: 1, awg: 18 }), W('g-u', 'lipo.-', 'ubec.IN-', 'black', 'Ground', '', { volts: 0, awg: 18 }),
      W('sw-b', 'rocker.2', 'buck.IN+', 'red', '7.4 V to the buck', '', { volts: 7.4, amps: 0.3 }), W('g-b', 'lipo.-', 'buck.IN-', 'black', 'Ground', '', { volts: 0 }),
    ],
    ...[
      W('d-vm', 'rocker.2', 'drv.VM', 'red', '7.4 V motor power', 'PWM capped at 70% so the 6 V motors are happy.', { volts: 7.4, amps: 0.5, awg: 22 }), W('d-g', 'lipo.-', 'drv.GND', 'black', 'Ground', '', { volts: 0, awg: 22 }),
      W('mL+', 'drv.AO1', 'motorL.+', 'red', 'Left motor', '', { volts: 7.4, amps: 0.25 }), W('mL-', 'drv.AO2', 'motorL.-', 'black', 'Left motor (other side)', '', { volts: 7.4 }),
      W('mR+', 'drv.BO1', 'motorR.+', 'red', 'Right motor', '', { volts: 7.4, amps: 0.25 }), W('mR-', 'drv.BO2', 'motorR.-', 'black', 'Right motor (other side)', '', { volts: 7.4 }),
      ...power('u-p', ['ubec.OUT+', 'pca.T+'], ['ubec.OUT-', 'pca.T-'], '6 V for the arm servos', 6, 1, 20),
      ...power('b-e', ['buck.OUT+', 'esp32.VIN'], ['buck.OUT-', 'esp32.GND'], '5 V for the ESP32', 5, 0.2),
      ...power('b-c', ['buck.OUT+', 'cam.5V'], ['buck.OUT-', 'cam.GND'], '5 V for the camera', 5, 0.25),
    ].map(w => ({ ...w, via: ['deck.slotBot', 'deck.slotTop'] })),
    W('d-vc', 'esp32.3V3', 'drv.VCC', 'orange', '3.3 V logic', '', { volts: 3.3 }), W('d-sb', 'esp32.3V3', 'drv.STBY', 'orange', 'Driver enabled', '', { volts: 3.3 }),
    W('d-a1', 'esp32.D25', 'drv.AIN1', 'green', 'Left track direction', '', { volts: 3.3 }), W('d-a2', 'esp32.D26', 'drv.AIN2', 'green', 'Left track direction', '', { volts: 3.3 }), W('d-pa', 'esp32.D27', 'drv.PWMA', 'yellow', 'Left track speed', '', { volts: 3.3 }),
    W('d-b1', 'esp32.D14', 'drv.BIN1', 'green', 'Right track direction', '', { volts: 3.3 }), W('d-b2', 'esp32.D12', 'drv.BIN2', 'green', 'Right track direction', '', { volts: 3.3 }), W('d-pb', 'esp32.D13', 'drv.PWMB', 'yellow', 'Right track speed', '', { volts: 3.3 }),
    ...i2c('pc', 'pca', 'servo board'), ...i2c('im', 'imu', 'IMU'),
    W('r-v', 'esp32.3V3', 'radio.VCC', 'orange', '3.3 V for the radio (10 µF cap right at its socket)', 'The PA version pulls current spikes: the capacitor smooths them.', { volts: 3.3, amps: 0.12 }), W('r-g', 'esp32.GND2', 'radio.GND', 'black', 'Ground', '', { volts: 0 }),
    W('r-ce', 'esp32.D4', 'radio.CE', 'purple', 'Radio CE', '', { volts: 3.3 }), W('r-cs', 'esp32.D5', 'radio.CSN', 'purple', 'Radio chip select', 'SPI', { volts: 3.3 }),
    W('r-sk', 'esp32.D18', 'radio.SCK', 'purple', 'SPI clock', '', { volts: 3.3 }), W('r-mo', 'esp32.D23', 'radio.MOSI', 'purple', 'SPI MOSI', '', { volts: 3.3 }), W('r-mi', 'esp32.D19', 'radio.MISO', 'purple', 'SPI MISO', '', { volts: 3.3 }),
    ...(['servoBase', 'servoShoulder', 'servoElbow', 'servoGrip'] as const).map((sv, i): WireDef => W('s' + i, `${sv}.plug`, `pca.CH${i}`, 'orange', ['Arm base', 'Shoulder', 'Elbow', 'Gripper'][i], `Channel ${i}.`, { volts: 6 })),
    W('rb+', 'remBatt.+', 'nano.VIN', 'red', '7.4 V into the Nano', 'The Nano makes its own 5 V.', { volts: 7.4, amps: 0.05 }), W('rb-', 'remBatt.-', 'nano.GND', 'black', 'Ground', '', { volts: 0 }),
    W('t-v', 'nano.3V3', 'radioTx.VCC', 'orange', '3.3 V for the remote\'s radio', 'From the Nano\'s 3.3 V pin (+ 10 µF cap).', { volts: 3.3 }), W('t-g', 'nano.GND2', 'radioTx.GND', 'black', 'Ground', '', { volts: 0 }),
    W('t-sk', 'nano.D13', 'radioTx.SCK', 'purple', 'SPI clock', 'The radio\'s pins are 5 V tolerant.', { volts: 5 }), W('t-mo', 'nano.D11', 'radioTx.MOSI', 'purple', 'SPI MOSI', '', { volts: 5 }),
    W('t-mi', 'nano.D12', 'radioTx.MISO', 'purple', 'SPI MISO', '', { volts: 3.3 }), W('t-ce', 'nano.D9', 'radioTx.CE', 'purple', 'Radio CE', '', { volts: 5 }), W('t-cs', 'nano.D10', 'radioTx.CSN', 'purple', 'Radio chip select', '', { volts: 5 }),
    ...([0, 1] as const).flatMap((k): WireDef[] => [
      W(`j${k}v`, 'nano.5V', `joy${k}.5V`, 'red', '5 V for the stick', 'Each axis is a potentiometer across 5 V.', { volts: 5 }), W(`j${k}g`, 'nano.GND2', `joy${k}.GND`, 'black', 'Ground', '', { volts: 0 }),
      W(`j${k}x`, `joy${k}.VRx`, `nano.A${k * 2}`, 'white', k ? 'Arm turn' : 'Drive turn', 'Centre ≈ 512.', { volts: 5 }), W(`j${k}y`, `joy${k}.VRy`, `nano.A${k * 2 + 1}`, 'white', k ? 'Arm lift' : 'Drive forward/back', 'Centre ≈ 512.', { volts: 5 }),
      W(`j${k}s`, `joy${k}.SW`, `nano.D${k + 2}`, 'green', k ? 'Gripper toggle' : 'Horn', 'Uses the Nano\'s internal pull-up: pressed = LOW.', { volts: 5 }),
    ]),
  ],
  steps: [
    { chapter: 'Chassis', title: 'Hull and motors', say: 'Two TT motors bolted inside the back of the hull, shafts out through the side walls.', why: 'Rear drive pulls the track tight along the bottom.', add: ['hull', 'motorL', 'motorR'] },
    { chapter: 'Chassis', title: 'Sprockets, idlers, road wheels, tracks', say: 'Sprockets on the motor shafts, idlers and road wheels on axle bolts, then stretch the tracks on.', why: 'Road wheels share the weight so the track doesn\'t sag.', add: ['sprocketL', 'sprocketR', 'idlerL', 'idlerR', 'road*', 'trackL', 'trackR'] },
    { chapter: 'Power', title: 'Battery, switch, regulators', say: 'Battery on the hull floor; UBEC for servos and buck for the brains on foam tape; switch in the back wall.', why: 'Low weight = it doesn\'t tip when the arm reaches out.', add: ['lipo', 'rocker', 'ubec', 'buck'], wires: ['b-sw', 'sw-u', 'g-u', 'sw-b', 'g-b'] },
    { chapter: 'Brain', title: 'Deck lid and carrier board', say: 'Screw the deck on; the carrier board with sockets for the ESP32, driver, radio and IMU goes on standoffs.', why: 'Plug-in modules: you can swap any of them without desoldering.', add: ['deck', 'esp32', 'drv', 'radio', 'imu', 'pca'], wires: ['d-vm', 'd-g', 'd-vc', 'd-sb', 'd-a1', 'd-a2', 'd-pa', 'd-b1', 'd-b2', 'd-pb', 'mL+', 'mL-', 'mR+', 'mR-', 'u-p+', 'u-p-', 'b-e+', 'b-e-', 'pcv', 'pcg', 'pcd', 'pcc', 'imv', 'img', 'imd', 'imc', 'r-v', 'r-g', 'r-ce', 'r-cs', 'r-sk', 'r-mo', 'r-mi'], code: [[1, 8]] },
    { chapter: 'Arm', title: 'Base servo and arm', say: 'The base MG996R drops through the deck and hangs by its tabs; turntable, shoulder, upper arm, elbow, forearm, gripper.', why: 'Front-mounted so it can reach the ground.', add: ['servoBase', 'hornRound', 'turntable', 'servoShoulder', 'horn', 'upperArm', 'servoElbow', 'forearm', 'servoGrip', 'palm', 'gear', 'finger'], wires: ['s0', 's1', 's2', 's3'] },
    { chapter: 'Camera', title: 'Mast and FPV camera', say: 'ESP32-CAM slides into its holder on the mast, powered from the buck.', why: 'High up, it sees over the arm.', add: ['mast', 'cam'], wires: ['b-c+', 'b-c-'] },
    { chapter: 'Remote', title: 'Remote control', say: 'Battery, Nano on a carrier and the radio in the tray; joysticks screwed under the lid.', why: 'A dedicated radio is faster and more reliable than Wi-Fi for steering.', add: ['remote', 'remBatt', 'nano', 'radioTx', 'remote.lid', 'joy0', 'joy1'], wires: ['rb+', 'rb-', 't-v', 't-g', 't-sk', 't-mo', 't-mi', 't-ce', 't-cs', 'j0v', 'j0g', 'j0x', 'j0y', 'j0s', 'j1v', 'j1g', 'j1x', 'j1y', 'j1s'] },
    { chapter: 'Software', title: 'Packets and failsafe', say: 'The rover drives from the latest packet and stops if none arrive.', why: 'A runaway robot with an arm is no fun.', power: true, code: [[1, 16]] },
  ],
  code: { file: 'rover.ino', lines: [
    L('#include <RF24.h>'), L('RF24 radio(4, 5);', 'CE, CSN pins.'),
    L('struct Packet { int8_t drive, turn, armBase, shoulder; uint8_t buttons; };', 'What the remote sends, 50 times a second.'),
    L('Packet p; unsigned long lastPacket = 0;'),
    L('void setup() { radio.begin(); radio.setPALevel(RF24_PA_LOW); radio.openReadingPipe(1, 0xF0F0F0F0E1LL); radio.startListening(); }'),
    L('void tracks(int l, int r) { motor(0, l); motor(1, r); }', 'Skid steering.'),
    L(''), L(''),
    L('void loop() {'),
    L('  if (radio.available()) { radio.read(&p, sizeof p); lastPacket = millis(); }'),
    L('  if (millis() - lastPacket > 500) { tracks(0, 0); return; }', 'Failsafe: lost the remote? Stop.'),
    L('  tracks(p.drive + p.turn, p.drive - p.turn);', 'Mix forward + turn into left/right.'),
    L('  moveArm(p.armBase, p.shoulder);'),
    L('  if (p.buttons & 1) toggleGripper();'),
    L('  if (tiltDeg() > 25) tracks(0, 0);', 'About to tip on a slope.'),
    L('}'),
  ] },
  breaks: [
    { title: 'Track pops off', see: 'Track lies on the floor.', why: 'Loose track or misaligned wheels.', fix: 'Tension idler; add guide teeth.' },
    { title: 'Radio drops out', see: 'Rover stops every few metres.', why: 'PA module brown-out.', fix: '10 µF capacitor right at the radio\'s power pins.' },
    { title: 'It tips over with the arm out', see: 'Falls sideways on a slope.', why: 'High centre of mass.', fix: 'Battery lower, arm tucked while driving; the IMU check stops it.' },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// 10. Colour-sorting conveyor
// ═════════════════════════════════════════════════════════════════════════════
export const sorter: ProjectDef = {
  id: 'color-sorter', name: 'Colour-sorting conveyor', tagline: 'Balls roll onto a conveyor belt; a light gate spots each one, a colour sensor reads it, and a servo flipper pushes it into the right bin. Counts on a screen.',
  category: 'Sensing & tracking', level: 'Intermediate', time: '2 weekends', brain: 'Arduino Nano', sensors: ['Colour sensor (TCS34725)', 'IR break-beam', 'OLED counter'],
  honest: 'Colour sensors care a lot about lighting and distance: shield the sensor from room light and keep the ball the same distance from it every time. The simulator\'s readings are perfect.',
  howItWorks: [
    'A small N20 motor drives the belt at a steady speed through a relay-free MOSFET switch.',
    'When a ball breaks the infrared light gate, the Nano knows exactly when it will reach the colour sensor (belt speed × distance).',
    'The TCS34725 measures red, green and blue light reflected from the ball; the biggest share decides the colour.',
    'A servo flipper waits for the ball to arrive at its bin and flicks it off the belt. The OLED counts each colour.',
  ],
  sequence: [['Light gate', 'Nano', 'ball passed!'], ['Nano', 'Colour sensor', 'I²C: R, G, B'], ['Nano', 'Nano', 'biggest share = colour'], ['Nano', 'Flipper servos', 'flick at the right bin'], ['Nano', 'OLED', 'counts']],
  build: () => {
    const A = new Asm();
    const FR = PETG(0x2b2d33), OR = PETG(0xf0a020), sg = SERVO.SG90;
    // ── base board on four rubber feet; everything screws to it (y = BT is its top)
    const BT = 9;
    A.add(A.root, 'baseBoard', box(490, 6, 240, mat(0xc9a77a, { rough: 0.8 }), [0, BT - 3, 0], 1), 1, [0, -30, 0], 'baseBoard');
    [[-230, -105], [230, -105], [-230, 105], [230, 105]].forEach(([x, z], k) => A.add(A.root, 'rubberFoot', cyl(6, 3, mat(0x1a1a1a, { rough: 0.9 }), [x, 1.5, z], 20), 1, [0, -20, 0], 'foot' + k));
    // ── two printed side rails (6 mm), screwed up from under the base; rollers turn on steel axles through them
    const AX = BT + 44, RT = BT + 55; // axle height, rail top
    for (const [k, z] of [[0, -42], [1, 42]] as const) {
      A.add(A.root, 'frame', box(450, 55, 6, FR, [0, BT + 27.5, z], 1), 1, [0, 0, z > 0 ? 30 : -30], 'rail' + k);
      [-180, 0, 180].forEach((x, j) => { const s = screwMesh(12, 'M3', 0x2b2d31, true); s.rotation.x = Math.PI; s.position.set(x, 3, z); A.add(A.root, 'm3screw', s, 1, [0, -30, 0], `rail${k}.screw${j}`); });
    }
    // slider bed under the belt's top run so it can't sag
    A.add(A.root, 'bed', box(388, 3, 78, FR, [0, AX + 10.5, 0], 0.5), 2, [0, 30, 0], 'bed');
    const rollers: THREE.Group[] = [];
    for (const [k, x] of [[0, -210], [1, 210]] as const) {
      const rg = new THREE.Group(); rg.position.set(x, AX, 0); A.root.add(rg); rollers.push(rg);
      const r = cyl(12, 77, OR, [0, 0, 0], 28); r.rotation.x = Math.PI / 2; r.add(box(2, 77, 1, mat(0x8a5a10), [0, 0, 11.6]));
      const ax = cyl(2.5, 98, mat(0xb9bec4, { metal: 0.85, rough: 0.3 }), [0, 0, 0], 12); ax.rotation.x = Math.PI / 2; ax.userData.noPhys = true;
      A.add(rg, 'roller', group('roller', r, ax), 2, [0, 30, 0], 'roller' + k);
    }
    // the belt: one closed loop around both rollers (1.5 mm rubber)
    const bs = new THREE.Shape(); bs.moveTo(-210, AX - 13.5); bs.lineTo(210, AX - 13.5); bs.absarc(210, AX, 13.5, -Math.PI / 2, Math.PI / 2, false); bs.lineTo(-210, AX + 13.5); bs.absarc(-210, AX, 13.5, Math.PI / 2, Math.PI * 1.5, false);
    const bh = new THREE.Path(); bh.moveTo(-210, AX - 12); bh.absarc(-210, AX, 12, -Math.PI / 2, -Math.PI * 1.5, true); bh.lineTo(210, AX + 12); bh.absarc(210, AX, 12, Math.PI / 2, -Math.PI / 2, true); bh.lineTo(-210, AX - 12); bs.holes.push(bh);
    const bg = new THREE.ExtrudeGeometry(bs, { depth: 70, bevelEnabled: false, curveSegments: 24 }); bg.translate(0, 0, -35);
    A.add(A.root, 'belt', new THREE.Mesh(bg, mat(0x161616, { rough: 0.95 })), 2, [0, 40, 0], 'beltLoop');
    const BTOP = AX + 13.5, BALL = 11, BY = BTOP + BALL;
    // ── N20 drive motor on the +z side: shaft into the drive roller, body in a printed saddle with a zip tie
    const m = n20(); m.rotation.y = Math.PI / 2; m.position.set(-210, AX, 45 + 9); (m.children[2] as THREE.Mesh).userData.noPhys = true; A.add(A.root, 'n20', m, 2, [0, 0, 30], 'motor');
    A.add(A.root, 'motorMount', box(18, AX - 5 - BT, 24, FR, [-210, (BT + AX - 5) / 2, 57], 1), 2, [0, 0, 40], 'motor.saddle');
    A.add(A.root, 'zipTie', box(4, 1.2, 24, mat(0x111111), [-210, AX + 5.6, 57]), 2, [0, 20, 40], 'motor.tie');
    // ── IR light gate: emitter and receiver on the rail tops, facing each other across the belt
    for (const [inst, z, ry] of [['gateTx', -42, 0], ['gate', 42, Math.PI]] as const) {
      const bb = breakBeam(); bb.rotation.y = ry; bb.position.set(-130, RT, z); A.add(A.root, 'breakBeam', bb, 3, [0, 20, z > 0 ? 20 : -20], inst);
      const s = screwMesh(16, 'M2', 0x9aa0a6); s.position.set(-130, RT + 14, z); A.add(A.root, 'm2screw', s, 3, [0, 30, 0], inst + '.screw');
    }
    // ── colour sensor in a light hood: a printed tunnel over the belt, legs screwed down into the rails
    const HT = RT + 39;
    const hoodG = [boxG(-85, -35, RT, HT, -45, -39), boxG(-85, -35, RT, HT, 39, 45), boxG(-85, -35, HT, HT + 3, -45, 45)];
    A.add(A.root, 'hood', new THREE.Mesh(mergeGeometries(hoodG.map(g => (g.index ? g.toNonIndexed() : g))), FR), 3, [0, 40, 0], 'hood');
    [-78, -42].forEach((x, i) => [-42, 42].forEach((z, j) => { const s = screwMesh(45, 'M3'); s.position.set(x, HT + 3, z); A.add(A.root, 'm3screw', s, 3, [0, 50, 0], `hood.screw${i}${j}`); }));
    const cs = tcs34725(); orient(cs, [1, 0, 0], [0, -1, 0]); cs.position.set(-60, HT, 0); A.add(A.root, 'tcs34725', cs, 3, [0, 30, 0], 'colour');
    [-7, 7].forEach((z, i) => { const s = screwMesh(6, 'M2', 0x9aa0a6); s.position.set(-68, HT + 3, z); A.add(A.root, 'm2screw', s, 3, [0, 30, 0], 'colour.screw' + i); });
    // ── three flippers: an SG90 shaft-up in a printed tower beside the −z rail, paddle on its horn just above the belt
    const flippers: THREE.Group[] = [], FX = [40, 120, 200], FZ = -56;
    FX.forEach((x, i) => {
      const tw = servoTower(A, A.root, 'SG90', [x, BT, FZ], 4, 'flip' + i, { baseT: 6, extra: 25.8 });
      const f = new THREE.Group(); f.position.set(x, tw.tipY, FZ); A.root.add(f); flippers.push(f);
      A.add(f, 'horn', (() => { const h = horn(16); h.rotation.y = Math.PI; return h; })(), 4, [0, 20, 0], `flip${i}.horn`);
      A.add(f, 'flipper', group('paddle', cyl(6, 16, OR, [0, 1.8 + 8, 0], 24), box(56, 16, 4, OR, [-33, 1.8 + 8, 0], 1)), 4, [0, 30, 0], 'paddle' + i);
      const s = screwMesh(6, 'M2', 0x9aa0a6); s.position.set(0, 1.8 + 16, 0); A.add(f, 'm2screw', s, 4, [0, 40, 0], `paddle${i}.screw`);
      void sg;
    });
    // ── bins on the +z side, one in front of each flipper
    const BINX = FX.map(x => x - 25);
    BINX.forEach((x, i) => { const bm = mat([0xe0483d, 0x45b05a, 0x3a7bd5][i], { rough: 0.6 }); A.add(A.root, 'bin', group('bin', box(60, 3, 60, bm, [x, BT + 1.5, 82], 1), box(60, 41, 3, bm, [x, BT + 23.5, 53.5], 1), box(60, 41, 3, bm, [x, BT + 23.5, 110.5], 1), box(3, 41, 54, bm, [x - 28.5, BT + 23.5, 82], 1), box(3, 41, 54, bm, [x + 28.5, BT + 23.5, 82], 1)), 5, [0, 0, 30], 'bin' + i); });
    // ── electronics on the −z side: Nano carrier with the MOSFET driver, gate resistors, flyback diode and a 470 µF cap
    const nano = arduinoNano(); nano.position.set(-150, 0, -92); A.add(A.root, 'arduinoNano', nano, 6, [0, 30, 0], 'nano');
    const cr = carrier(A, A.root, nano, BT, 6, { size: [81.28, 45.72], offset: [-15, -6], stand: 6, ex: [0, 30, 0], name: 'nano', under: 6 });
    const fet = mosfet(); A.add(cr.group, 'mosfet', cr.place(fet, 22, -12), 6, [0, 25, 0], 'fet');
    const dio = diode(); A.add(cr.group, 'diode', cr.place(dio, 22, 2), 6, [0, 25, 0], 'flyback');
    const rg = resistorFlat(220); A.add(cr.group, 'resistor', cr.place(rg, -22, 15), 6, [0, 25, 0], 'nano.rGate');
    const rp = resistorFlat(10000); A.add(cr.group, 'resistor', cr.place(rp, 20, 12), 6, [0, 25, 0], 'nano.rPull');
    const c470 = capacitor(470, 16); A.add(cr.group, 'cap', cr.place(c470, 34, 16), 6, [0, 25, 0], 'nano.cap');
    const jk = barrelJack(); jk.rotation.y = -Math.PI / 2; jk.position.set(-215, BT + 1, -90); A.add(A.root, 'barrelJack', jk, 6, [-20, 0, 0], 'jack');
    A.add(A.root, 'foamTape', box(12, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [-215, BT + 0.5, -90]), 6, [-20, 0, 0], 'jack.tape');
    // ── OLED counter on a printed stand at the front
    A.add(A.root, 'oledStand', (() => { const b = lBracket(34, 40, 24, 3, 0x2b2d33); b.position.set(-130, BT, 92); return b; })(), 6, [0, 0, 30], 'screen.stand');
    const ol = oled(); orient(ol, [1, 0, 0], [0, 0, 1]); ol.position.set(-130, BT + 20, 92 - 12 + 3 + 3); A.add(A.root, 'oled', ol, 6, [0, 0, 30], 'screen');
    fasten(A, A.root, ol, 6, { h: 3, size: 'M2', nylon: true, under: 3, ex: [0, 0, 30], name: 'screen' });
    const scr = screenTexture(ol.userData.screen as THREE.Mesh, 128, 64);
    const props = new THREE.Group();
    const COLS = [0xe0483d, 0x45b05a, 0x3a7bd5];
    const balls: { m: THREE.Mesh; c: number; x: number; z: number; y: number; vy: number; state: number }[] = [];
    const counts = [0, 0, 0];
    let spawnT = 0;
    const run: RunHooks = {
      controls: [{ id: 'run', label: 'Conveyor on', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Belt speed', kind: 'slider', min: 0.5, max: 1.6, step: 0.1, value: 1 }],
      rest: () => { balls.forEach(b => props.remove(b.m)); balls.length = 0; counts.fill(0); flippers.forEach(f => (f.rotation.y = 0)); rollers.forEach(r => (r.rotation.z = 0)); },
      frame: ({ dt, params }) => {
        const on = params.run > 0, v = on ? 70 * params.speed : 0;
        rollers.forEach(r => (r.rotation.z -= (v * dt) / 13.5));
        spawnT -= dt;
        if (on && spawnT <= 0) { spawnT = 1.6 / params.speed; const c = Math.floor(Math.random() * 3); const mm = new THREE.Mesh(new THREE.SphereGeometry(BALL, 20, 14), mat(COLS[c], { rough: 0.35 })); mm.castShadow = true; props.add(mm); balls.push({ m: mm, c, x: -195, z: 0, y: BY, vy: 0, state: 0 }); }
        let msg = on ? 'Belt running' : 'Stopped';
        for (const b of balls) {
          if (b.state === 0) { b.x += v * dt; if (Math.abs(b.x + 130) < 5) msg = 'Light gate: ball passed'; if (Math.abs(b.x + 60) < 5) msg = `Colour sensor: ${['RED', 'GREEN', 'BLUE'][b.c]} (R:G:B ${b.c === 0 ? '62:20:18' : b.c === 1 ? '18:60:22' : '15:25:60'})`; if (b.x >= BINX[b.c]) { b.x = BINX[b.c]; b.state = 1; counts[b.c]++; } }
          else if (b.state === 1) { b.z += dt * 220; if (b.z > 50) b.state = 2; }
          else if (b.state === 2) { b.z = Math.min(82, b.z + dt * 120); b.vy -= 2000 * dt; b.y = Math.max(BT + 3 + BALL, b.y + b.vy * dt); if (b.y <= BT + 3 + BALL) b.state = 3; }
          b.m.position.set(b.x, b.y, b.z);
        }
        while (balls.length > 16) { props.remove(balls[0].m); balls.shift(); }
        flippers.forEach((f, i) => { const kick = balls.some(b => b.state === 1 && b.c === i); f.rotation.y += ((kick ? 1.25 : 0) - f.rotation.y) * Math.min(1, dt * 14); });
        const g = scr.g; g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64); g.font = 'bold 14px monospace';
        ['#ff6b5e', '#7ee08a', '#7fb0ff'].forEach((c, i) => { g.fillStyle = c; g.fillText(`${['R', 'G', 'B'][i]} ${counts[i]}`, 6 + i * 42, 38); }); scr.tex.needsUpdate = true;
        return { status: `${msg} · sorted R ${counts[0]} · G ${counts[1]} · B ${counts[2]}`, load: on ? 0.6 : 0.1 };
      },
    };
    return { asm: A, camera: [320, 360, 480], target: [0, 50, 0], run, props };
  },
  parts: {
    arduinoNano: { logic: 5, pinMaxmA: 20, name: 'Arduino Nano', cat: 'brain', what: 'Small Arduino.', why: 'Timing, servo pulses and I²C.', without: 'No brain.', amps: 0.025, rail: 'in', vin: [4.5, 5.5] },
    tcs34725: { logic: 3.3, tol5: true, name: 'TCS34725 colour sensor', cat: 'sensor', what: 'Measures red, green, blue and clear light, with its own white LED.', why: 'Reads each ball\'s colour.', without: 'It can\'t sort.', amps: 0.02, rail: 'in' },
    breakBeam: { logic: 5, name: 'IR break-beam (emitter + receiver)', cat: 'sensor', what: 'An infrared LED on one side, a receiver on the other.', why: 'Knows exactly when a ball passes.', without: 'Timing guesswork.', amps: 0.01, rail: 'in', outs: ['OUT'] },
    n20: { name: 'N20 gear motor', cat: 'motor', what: 'Small gear motor.', why: 'Drives the belt at a steady speed.', without: 'Static belt.', amps: 0, runAmps: 0.1, peakAmps: 0.4, rail: 'in', vin: [3, 6] },
    sg90: { name: 'SG90 servo', cat: 'motor', qty: 3, what: 'Micro servo.', why: 'One flipper per bin.', without: 'Everything falls off the end.', amps: 0.01, runAmps: 0.05, peakAmps: 0.4, rail: 'in', vin: [4.8, 6] },
    mosfet: { name: 'IRLZ44N MOSFET', cat: 'power', what: 'Logic-level switch for the belt motor, on the Nano\'s carrier board.', why: 'GPIO pins can\'t drive motors.', without: 'Burnt pin.', spot: '220 Ω in series with the gate, 10 kΩ from gate to ground so the belt stays off while the Nano boots.' },
    diode: { name: '1N4007 flyback diode', cat: 'power', what: 'Across the motor, stripe to +.', why: 'Motor turn-off spike.', without: 'Dead MOSFET.' },
    oled: { logic: 5, name: '0.96" OLED', cat: 'screen', what: 'Small screen.', why: 'Shows the counts.', without: 'No counts.', amps: 0.02, rail: 'in' },
    barrelJack: { name: '5 V 2 A adapter', cat: 'power', what: 'DC input.', why: 'Powers everything.', without: 'No power.' },
    baseBoard: { name: 'Base board', cat: 'hardware', what: '6 mm plywood, 490 × 240 mm.', why: 'Everything screws to it, so the rails, towers and bins stay lined up.', without: 'Parts drift and the timing changes.' },
    frame: { name: 'Side rails', cat: 'printed', qty: 2, what: 'Printed rails, 6 mm thick.', why: 'Hold the roller axles; low enough that a ball can be pushed over the near rail.', without: '...', printed: { material: 'PETG', infill: '30%', time: '4 h' } },
    bed: { name: 'Slider bed', cat: 'printed', what: 'Flat plate between the rails, under the belt.', why: 'Stops the top run sagging so the ball stays at a fixed height under the sensor.', without: 'Balls bounce and the colour reading jumps.', printed: { material: 'PETG', infill: '20%', time: '1 h 30 m' } },
    roller: { name: 'Roller on steel axle', cat: 'hardware', qty: 2, what: '24 mm roller on a 5 mm axle through both rails.', why: 'The belt wraps round them; the N20 turns the left one.', without: 'No belt.' },
    belt: { name: 'Conveyor belt', cat: 'hardware', what: 'Closed rubber loop, 70 mm wide.', why: 'Moves the balls.', without: '...' },
    motorMount: { name: 'Motor saddle', cat: 'printed', what: 'Block under the N20, zip-tied.', why: 'Holds the motor in line with the roller axle.', without: 'The shaft wobbles and the belt speed varies.', printed: { material: 'PETG', infill: '40%', time: '40 m' } },
    servoTower: { name: 'Flipper towers', cat: 'printed', qty: 3, what: 'Hollow towers; each SG90 hangs by its tabs.', why: 'Puts each paddle just above the belt.', without: '...', printed: { material: 'PETG', infill: '30%', time: '1 h each' } },
    hood: { name: 'Light hood', cat: 'printed', shell: true, what: 'Dark printed tunnel over the belt.', why: 'Blocks room light so readings stay stable.', without: 'Colours change with the weather.', printed: { material: 'PLA (black)', infill: '15%', time: '1 h' } },
    flipper: { name: 'Flipper paddle', cat: 'printed', qty: 3, what: 'Printed paddle on the servo horn.', why: 'Sweeps a ball off the belt.', without: '...', printed: { material: 'PETG', infill: '30%', time: '20 m each' } },
    horn: { name: 'Servo horn', cat: 'hardware', what: 'Arm horn.', why: 'The paddle screws to it.', without: '...' },
    oledStand: { name: 'Screen stand', cat: 'printed', what: 'Small L-bracket.', why: 'Holds the OLED upright at the front.', without: '...', printed: { material: 'PLA', infill: '20%', time: '30 m' } },
    bin: { name: 'Bins', cat: 'hardware', qty: 3, what: 'Red, green and blue cups.', why: 'Where sorted balls land.', without: '...' },
  },
  nameOf: inst => ({ flip0: 'Red flipper servo', flip1: 'Green flipper servo', flip2: 'Blue flipper servo', gate: 'Light gate', colour: 'Colour sensor', fet: 'Belt MOSFET' } as Record<string, string>)[inst] ?? null,
  rails: [{ id: 'in', name: '5 V 2 A adapter', volts: 5, capA: 2, from: '', kind: 'supply', peakA: 2.5 }],
  wires: [
    ...power('pn', ['jack.+', 'nano.5V'], ['jack.-', 'nano.GND'], '5 V for the Nano', 5, 0.05),
    W('m+', 'jack.+', 'motor.+', 'red', '5 V to the belt motor', '', { volts: 5, amps: 0.1 }), W('m-', 'motor.-', 'fet.D', 'black', 'Motor − to MOSFET', '', { volts: 5, amps: 0.1 }),
    W('fs', 'fet.S', 'jack.-', 'black', 'MOSFET source to ground', '', { volts: 0 }), W('fg', 'nano.D5', 'fet.G', 'green', 'Belt speed (PWM), through 220 Ω', 'D5 is a PWM pin. The 220 Ω limits the gate charging current; a 10 kΩ from gate to ground keeps the belt off at boot.', { volts: 5 }),
    W('da', 'flyback.A', 'motor.-', 'grey', 'Diode across the motor', '', { volts: 5 }), W('dk', 'flyback.K', 'motor.+', 'grey', 'Diode cathode to +', '', { volts: 5 }),
    W('ev', 'nano.5V', 'gateTx.VCC', 'red', '5 V for the IR emitter', '', { volts: 5, amps: 0.01 }), W('eg', 'nano.GND2', 'gateTx.GND', 'black', 'Emitter ground', '', { volts: 0 }),
    W('bv', 'nano.5V', 'gate.VCC', 'red', '5 V for the receiver', '', { volts: 5, amps: 0.01 }), W('bg', 'nano.GND2', 'gate.GND', 'black', 'Ground', '', { volts: 0 }),
    W('bo', 'gate.OUT', 'nano.D2', 'white', 'Beam broken → interrupt on D2', 'D2 supports interrupts: exact timing. The receiver is open-collector, so D2 uses its internal pull-up.', { volts: 5 }),
    W('cv', 'nano.5V', 'colour.VIN', 'red', '5 V into the sensor\'s regulator', 'The breakout has its own 3.3 V regulator and level shifting.', { volts: 5, amps: 0.02 }), W('cg', 'nano.GND2', 'colour.GND', 'black', 'Ground', '', { volts: 0 }),
    W('cd', 'nano.A4', 'colour.SDA', 'blue', 'I²C data', 'Nano I²C = A4/A5.', { volts: 5 }), W('cc', 'nano.A5', 'colour.SCL', 'yellow', 'I²C clock', '', { volts: 5 }),
    W('ov', 'nano.5V', 'screen.VCC', 'red', '5 V for the OLED', '', { volts: 5, amps: 0.02 }), W('og', 'nano.GND2', 'screen.GND', 'black', 'Ground', '', { volts: 0 }),
    W('od', 'nano.A4', 'screen.SDA', 'blue', 'I²C data (OLED)', 'Same bus as the colour sensor.', { volts: 5 }), W('oc', 'nano.A5', 'screen.SCL', 'yellow', 'I²C clock (OLED)', '', { volts: 5 }),
    ...[0, 1, 2].map((i): WireDef => W('s' + i, `flip${i}.plug`, `nano.D${9 + i}`, 'orange', `${['Red', 'Green', 'Blue'][i]} flipper (power from the 5 V rail)`, `Signal on D${9 + i}.`, { volts: 5 })),
  ],
  steps: [
    { chapter: 'Conveyor', title: 'Base and side rails', say: 'Rubber feet under the base; two rails screwed up from underneath.', why: 'One flat board keeps every part in line.', add: ['baseBoard', 'foot0', 'foot1', 'foot2', 'foot3', 'rail0', 'rail1', 'rail0.screw0', 'rail0.screw1', 'rail0.screw2', 'rail1.screw0', 'rail1.screw1', 'rail1.screw2'] },
    { chapter: 'Conveyor', title: 'Rollers, bed and belt', say: 'Axles through the rails, slider bed between them, belt loop round the rollers.', why: 'Belt tension decides how steady the speed is; the bed keeps the top run flat.', add: ['roller0', 'roller1', 'bed', 'beltLoop'] },
    { chapter: 'Conveyor', title: 'Belt motor', say: 'N20 in its saddle, shaft into the drive roller, zip-tied down.', why: 'Shaft in line with the axle = no wobble.', add: ['motor', 'motor.saddle', 'motor.tie'] },
    { chapter: 'Sensing', title: 'Light gate', say: 'Emitter and receiver on the rail tops, facing each other.', why: 'Exact arrival time for each ball.', add: ['gateTx', 'gate', 'gateTx.screw', 'gate.screw'], wires: ['ev', 'eg', 'bv', 'bg', 'bo'], code: [[5, 6]] },
    { chapter: 'Sensing', title: 'Colour sensor under its hood', say: 'Sensor screwed under the hood roof, looking down; hood legs screwed into the rails.', why: 'Stable lighting and a fixed distance = stable colours.', add: ['hood', 'colour', 'colour.screw0', 'colour.screw1', 'hood.screw00', 'hood.screw01', 'hood.screw10', 'hood.screw11'], wires: ['cv', 'cg', 'cd', 'cc'], code: [[8, 12]] },
    { chapter: 'Sorting', title: 'Flippers and bins', say: 'Three SG90 towers along the far rail, a paddle on each horn, a bin opposite each.', why: 'Each colour gets its own exit.', add: ['flip0', 'flip0.tower', 'flip0.horn', 'paddle0', 'bin0', 'flip1', 'flip1.tower', 'flip1.horn', 'paddle1', 'bin1', 'flip2', 'flip2.tower', 'flip2.horn', 'paddle2', 'bin2'], wires: ['s0', 's1', 's2'] },
    { chapter: 'Electronics', title: 'Nano carrier and motor driver', say: 'Nano in sockets on a perfboard with the MOSFET, 220 Ω + 10 kΩ, the flyback diode and a 470 µF cap.', why: 'The cap stops the three servos browning out the Nano when they all move.', careful: 'Diode stripe to motor +.', add: ['nano', 'fet', 'flyback', 'nano.rGate', 'nano.rPull', 'nano.cap', 'jack', 'jack.tape'], wires: ['pn+', 'pn-', 'm+', 'm-', 'fs', 'fg', 'da', 'dk'] },
    { chapter: 'Electronics', title: 'Counter screen', say: 'OLED on its stand at the front.', why: 'See it working.', add: ['screen.stand', 'screen'], wires: ['ov', 'og', 'od', 'oc'] },
    { chapter: 'Software', title: 'Timing and colour', say: 'Light gate → wait → read colour → schedule a flick.', why: 'Belt speed × distance = when it arrives.', power: true, code: [[1, 18]] },
  ],
  code: { file: 'sorter.ino', lines: [
    L('#include <Adafruit_TCS34725.h>'), L('#include <Servo.h>'),
    L('Adafruit_TCS34725 tcs(TCS34725_INTEGRATIONTIME_50MS, TCS34725_GAIN_4X); Servo flip[3];'),
    L('volatile unsigned long seen = 0;'),
    L('void ballPassed() { seen = millis(); }', 'Runs instantly when the beam breaks (interrupt).'),
    L('void setup() { pinMode(2, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(2), ballPassed, FALLING); for (int i = 0; i < 3; i++) flip[i].attach(9 + i); tcs.begin(); analogWrite(5, 180); }'),
    L('const int TO_SENSOR = 1000, TO_BIN[3] = {1500, 2600, 3700};', 'Milliseconds from the gate, measured with your belt speed.'),
    L('int colourOf() {'),
    L('  uint16_t r, g, b, c; tcs.getRawData(&r, &g, &b, &c);'),
    L('  if (r > g && r > b) return 0;', 'Biggest share wins.'),
    L('  return g > b ? 1 : 2;'),
    L('}'),
    L('void loop() {'),
    L('  if (seen && millis() - seen > TO_SENSOR) {'),
    L('    int c = colourOf(); unsigned long t0 = seen; seen = 0;'),
    L('    while (millis() - t0 < TO_BIN[c]) {}', 'Wait until it reaches its bin (fine for one ball at a time; use a queue for more).'),
    L('    flip[c].write(90); delay(250); flip[c].write(0); count[c]++; show();'),
    L('  }'),
    L('}'),
  ] },
  breaks: [
    { title: 'Wrong bin sometimes', see: 'A red ball in the green bin.', why: 'Belt speed changed (battery, load) so the timing is off.', fix: 'Constant supply; or a second gate at each flipper.' },
    { title: 'Colours read wrong', see: 'Everything reads "red".', why: 'Room light leaking in.', fix: 'Close the hood; calibrate with each colour ball.' },
    { title: 'Missed balls', see: 'No reaction to some balls.', why: 'Beam not blocked fully by small balls.', fix: 'Lower the gate so the beam crosses the ball\'s middle.' },
  ],
};
