import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { SERVO, horn, max98357, pca9685, servo } from '../../models/components';
import { carrier, fasten, screwMesh, servoTabScrews } from '../../models/mount';
import { mergeGeometries } from '../../models/merge';
import { box, circleHole, cyl, group, mat } from '../../models/kit';
import { barrelJack, piCamera, piZero, speaker40, usbMic } from '../../models/parts2';
import { PETG, boxG, exXZ, rotRectHole } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { L } from './util';

const CHAT: [string, string][] = [
  ['What can you see?', 'I can see a person waving at me, and a very messy desk behind them.'],
  ['Tell me a joke', 'I tried to tell a joke about servos, but it didn\'t turn out well.'],
  ['What are you made of?', 'Four little motors, a Raspberry Pi, a camera, and quite a lot of plastic.'],
];
const SKULL = PETG(0xe9e6df), DARK = PETG(0x2b2d33), GREY = PETG(0x8d9198);
const ALU = mat(0x9da2aa, { metal: 0.7, rough: 0.35 });

// ── segmented face shell ──────────────────────────────────────────────────────
// The face is a set of separate printed plates, each a patch of one ellipsoid
// (rx deep, ry tall, rz wide) with real thickness, so the gaps between plates show.
const RX = 60, RY = 76, RZ = 56;
const P = (th: number, ph: number, k = 1) => new THREE.Vector3(RX * k * Math.cos(ph) * Math.cos(th), RY * k * Math.sin(ph), RZ * k * Math.cos(ph) * Math.sin(th));
function shellPatch(th0: number, th1: number, ph0: number, ph1: number, thick = 3, nu = 14, nv = 10): THREE.BufferGeometry {
  const d = Math.PI / 180, g = 0.3; // degrees in, a hairline gap trimmed off every edge (neighbouring plates butt together)
  const t0 = (th0 + g) * d, t1 = (th1 - g) * d, p0 = (ph0 + g) * d, p1 = (ph1 - g) * d;
  const kIn = 1 - thick / 60, pos: number[] = [], idx: number[] = [];
  const add = (v: THREE.Vector3) => { pos.push(v.x, v.y, v.z); return pos.length / 3 - 1; };
  const grid = (k: number) => { const ids: number[][] = []; for (let i = 0; i <= nu; i++) { ids.push([]); for (let j = 0; j <= nv; j++) ids[i].push(add(P(t0 + (t1 - t0) * i / nu, p0 + (p1 - p0) * j / nv, k))); } return ids; };
  const o = grid(1), n = grid(kIn);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    idx.push(o[i][j], o[i + 1][j], o[i + 1][j + 1], o[i][j], o[i + 1][j + 1], o[i][j + 1]);
    idx.push(n[i][j], n[i + 1][j + 1], n[i + 1][j], n[i][j], n[i][j + 1], n[i + 1][j + 1]);
  }
  const rim = (a: number[], b: number[]) => { for (let k = 0; k < a.length - 1; k++) idx.push(a[k], b[k], b[k + 1], a[k], b[k + 1], a[k + 1]); };
  rim(n[0], o[0]); rim(o[nu], n[nu]);
  rim(o.map(r => r[0]), n.map(r => r[0])); rim(n.map(r => r[nv]), o.map(r => r[nv]));
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}
const plateMesh = (th0: number, th1: number, ph0: number, ph1: number, m: THREE.Material = SKULL) => { const me = new THREE.Mesh(shellPatch(th0, th1, ph0, ph1), m); me.castShadow = true; me.receiveShadow = true; return me; };
/** a plate patch moved so its own centre is the group origin (for plates that move: brows, lips) */
function movingPlate(th0: number, th1: number, ph0: number, ph1: number) {
  const c = P(((th0 + th1) / 2) * Math.PI / 180, ((ph0 + ph1) / 2) * Math.PI / 180);
  const g = new THREE.Group(); g.position.copy(c);
  const me = plateMesh(th0, th1, ph0, ph1); me.position.copy(c).multiplyScalar(-1); g.add(me);
  return g;
}

// ── mechanical eye: ribbed iris, lens, socket ring ─────────────────────────────
function eyeball(camera = false) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(14.5, 40, 24), mat(0xe9e7e1, { rough: 0.22 })));
  const face = new THREE.Group(); face.rotation.y = Math.PI / 2; g.add(face);
  const disc = (r0: number, r1: number, m: THREE.Material, z: number) => { const me = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), m); me.position.z = z; face.add(me); return me; };
  disc(3.2, 8.2, mat(camera ? 0x5a0d0a : 0x7d838b, { metal: 0.6, rough: 0.35 }), 14.0);
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; const rib = box(4.4, 0.7, 0.5, mat(camera ? 0xff3b2a : 0x3c4046, { metal: 0.4, rough: 0.4, emissive: camera ? 0xff2010 : undefined }), [Math.cos(a) * 5.8, Math.sin(a) * 5.8, 14.25]); rib.rotation.z = a; face.add(rib); }
  disc(8.2, 9.2, mat(0x2a2c30, { metal: 0.5, rough: 0.3 }), 14.15);
  const pupil = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), mat(0x050505, { rough: 0.05, metal: 0.3 })); pupil.position.z = 14.3; face.add(pupil);
  if (camera) { const lens = new THREE.Mesh(new THREE.CircleGeometry(1.8, 24), mat(0x1b3a7a, { rough: 0.05, metal: 0.6 })); lens.position.z = 14.36; face.add(lens); }
  const glint = new THREE.Mesh(new THREE.CircleGeometry(0.9, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })); glint.position.set(1.6, 1.8, 14.4); face.add(glint);
  return g;
}
function lidShell(lower: boolean) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(16, 36, 14, 0, Math.PI * 2, lower ? Math.PI * 0.62 : 0, Math.PI * 0.38), SKULL);
  (m.material as THREE.Material).side = THREE.DoubleSide; m.castShadow = true; return m;
}

export const talkingHead: ProjectDef = {
  id: 'talking-head', name: 'Talking robot head (powered by Claude)', tagline: 'An animatronic head in the style of a film robot: a face of separate printed plates, mechanical eyes with lids, moving brows, lip corners, a talking jaw and a neck that pans and nods: 11 servos. It sees, hears and answers using Claude.',
  category: 'AI robots', level: 'Advanced', time: '4–6 weekends', brain: 'Raspberry Pi Zero 2 W + Claude API', sensors: ['Camera', 'USB microphone', 'Speaker'],
  honest: 'Claude does the thinking (and can look at the camera picture); it doesn\'t do speech. Speech-to-text (Vosk) and text-to-speech (Piper) run on the Pi itself, so there\'s a 2–5 s pause before it answers. You need an Anthropic API key, an internet connection, and each question costs a tiny amount. Replies here are pre-written so the simulator works offline.',
  howItWorks: [
    'You talk; the USB mic records 4 seconds of sound.',
    'The Pi turns the sound into words (Vosk, offline speech recognition).',
    'It takes a photo and sends the photo + your words to Claude over the internet.',
    'Claude\'s answer comes back as text; Piper turns it into a voice.',
    'While the voice plays, the Pi measures how loud each slice is and opens the jaw that much. The eyes glance around and blink.',
  ],
  sequence: [['Mic', 'Pi', 'USB audio: 4 s'], ['Pi', 'Pi', 'Vosk: sound → words'], ['Camera', 'Pi', 'photo (JPEG)'], ['Pi', 'Claude API', 'HTTPS: photo + words'], ['Claude API', 'Pi', 'reply text'], ['Pi', 'Pi', 'Piper: text → WAV'], ['Pi', 'Amp + speaker', 'I²S audio'], ['Pi', 'Servo board', 'I²C: jaw angle from loudness, eyes, lids']],
  build: () => {
    const A = new Asm();
    // ── base: printed box (3 mm walls) with a lid; the pan servo hangs from the lid, electronics on the floor (X-ray to see)
    const BX = 85, BZ = 65, BH = 50, WT = 3;
    const tg = (geos: THREE.BufferGeometry[], m: THREE.Material) => new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g))), m);
    const wallX = (x0: number, holes: THREE.Path[]) => { const s = new THREE.Shape(); s.moveTo(-BZ + WT, WT); s.lineTo(BZ - WT, WT); s.lineTo(BZ - WT, BH - WT); s.lineTo(-BZ + WT, BH - WT); s.closePath(); holes.forEach(h => s.holes.push(h)); const g = new THREE.ExtrudeGeometry(s, { depth: WT, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(x0, 0, 0); return g; };
    const sq = (z: number, y: number, w: number, h: number) => rotRectHole(-z, y, w, h, 0); // shape x = −world z after rotateY(π/2)
    const grille: THREE.Path[] = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j <= 5) grille.push(circleHole(-(26 + i * 6), 25 + j * 6, 2));
    A.add(A.root, 'base', tg([boxG(-BX, BX, 0, WT, -BZ, BZ), boxG(-BX, BX, WT, BH - WT, -BZ, -BZ + WT), boxG(-BX, BX, WT, BH - WT, BZ - WT, BZ), wallX(-BX, [sq(40, 11, 12, 12), sq(18, 11, 12, 12)]), wallX(BX - WT, grille)], DARK), 1, [0, -40, 0], 'base');
    const big = SERVO.MG996R;
    const lidS = new THREE.Shape(); lidS.moveTo(-BX, -BZ); lidS.lineTo(BX, -BZ); lidS.lineTo(BX, BZ); lidS.lineTo(-BX, BZ); lidS.closePath();
    lidS.holes.push(rotRectHole(big.L / 2 - big.off, 0, big.L + 0.8, big.W + 0.8, 0));
    A.add(A.root, 'baseLid', new THREE.Mesh(exXZ(lidS, WT, BH - WT, 0), DARK), 6, [0, 50, 0], 'base.lid');
    const jk = barrelJack(); jk.rotation.y = -Math.PI / 2; jk.position.set(-BX + WT + 7, WT + 1, 40); A.add(A.root, 'barrelJack', jk, 2, [-30, 20, 0], 'jack');
    const jp = barrelJack(); jp.rotation.y = -Math.PI / 2; jp.position.set(-BX + WT + 7, WT + 1, 18); A.add(A.root, 'piSupply', jp, 2, [-30, 20, 0], 'jackPi');
    [40, 18].forEach((z, k) => A.add(A.root, 'foamTape', box(12, 1, 14, mat(0x3a3a3a, { rough: 0.95 }), [-BX + WT + 7, WT + 0.5, z]), 2, [-30, 20, 0], (k ? 'jackPi' : 'jack') + '.tape'));
    const pi = piZero(); pi.position.set(-40, WT + 5, -35); A.add(A.root, 'piZero', pi, 3, [0, 50, 0], 'pi');
    fasten(A, A.root, pi, 3, { h: 5, size: 'M2.5', nylon: true, under: WT, ex: [0, 30, 0], name: 'pi' });
    const pc = pca9685('0x40'); pc.position.set(40, WT + 5, -35); A.add(A.root, 'pca9685', pc, 4, [0, 50, 0], 'pca');
    fasten(A, A.root, pc, 4, { h: 5, nylon: true, under: WT, ex: [0, 30, 0], name: 'pca' });
    const amp = max98357(); amp.position.set(40, 0, 30); A.add(A.root, 'max98357', amp, 5, [0, 40, 0], 'amp');
    carrier(A, A.root, amp, WT, 5, { size: [25.4, 25.4], stand: 4, under: WT, rows: [{ n: 7, x: 0, z: 7.6 }], ex: [0, 30, 0], name: 'amp' });
    const sp = speaker40(); orient(sp, [0, 1, 0], [1, 0, 0]); sp.position.set(BX - WT - 4, 25, 26); A.add(A.root, 'speaker40', sp, 5, [40, 0, 0], 'spk');
    [[-24, 0], [24, 0]].forEach(([dz], k) => { const s = screwMesh(10, 'M3'); s.rotation.z = Math.PI / 2; s.position.set(BX - WT - 6, 25, 26 + dz); A.add(A.root, 'm3screw', s, 5, [40, 0, 0], 'spk.screw' + k); });
    A.add(A.root, 'spkClamp', tg([boxG(BX - WT - 6, BX - WT, 2.5 + 17, 2.5 + 33, 26 - 28, 26 - 20), boxG(BX - WT - 6, BX - WT, 2.5 + 17, 2.5 + 33, 26 + 20, 26 + 28)], DARK), 5, [30, 0, 0], 'spk.clamp');
    // ── neck: pan servo hangs from the lid by its tabs; collar + aluminium bar on its horn; tilt servo in a cradle on top
    const svPan = servo('MG996R'); svPan.position.set(0, BH + big.tabT / 2 + big.tabY, 0); A.add(A.root, 'mg996r', svPan, 6, [0, 30, 0], 'servoPan');
    servoTabScrews(A, svPan, 'MG996R', 6, 'servoPan');
    const pan = new THREE.Group(); pan.position.set(0, svPan.position.y + 3.5 + big.spline, 0); A.root.add(pan);
    A.add(pan, 'hornRound', horn(22, 0xcfd3d8), 6, [0, 20, 0], 'panHorn');
    const BAR = 60, BT0 = 1.8 + 8;
    A.add(pan, 'column', group('col', cyl(20, 8, DARK, [0, 1.8 + 4, 0], 32), box(20, BAR, 20, ALU, [0, BT0 + BAR / 2, 0], 1)), 6, [0, 40, 0], 'column');
    [[-12, 0], [12, 0]].forEach(([x], k) => { const s = screwMesh(8, 'M3'); s.position.set(x, BT0, 0); A.add(pan, 'm3screw', s, 6, [0, 50, 0], 'column.screw' + k); });
    const B = BT0 + BAR, YS = B + 20, ZS = 14.7;
    const cwx = big.W / 2 + 0.5, cy0 = YS - big.off - 0.5, cy1 = YS + (big.L - big.off) + 0.5;
    A.add(pan, 'tiltCradle', tg([boxG(-12, 12, B, B + 3, -10, 10), boxG(-12, -cwx, B + 3, YS + 39, 1.1, 4.1), boxG(cwx, 12, B + 3, YS + 39, 1.1, 4.1), boxG(-cwx, cwx, B + 3, cy0, 1.1, 4.1), boxG(-cwx, cwx, cy1, YS + 39, 1.1, 4.1)], DARK), 7, [0, 30, 0], 'tiltCradle');
    [[-7, 0], [7, 0]].forEach(([x], k) => { const s = screwMesh(10, 'M3'); s.position.set(x, B + 3, -5); A.add(pan, 'm3screw', s, 7, [0, 40, 0], 'tiltCradle.screw' + k); });
    const svTilt = servo('MG996R'); orient(svTilt, [0, 1, 0], [0, 0, 1]); svTilt.position.set(0, YS, ZS); A.add(pan, 'mg996r', svTilt, 7, [0, 0, 40], 'servoTilt');
    servoTabScrews(A, svTilt, 'MG996R', 7, 'servoTilt', true, [0, 0, 18]);
    A.add(pan, 'idlerBearing', (() => { const c = cyl(6, 1.7, mat(0xb9bec4, { metal: 0.8, rough: 0.3 }), [0, 0, 0], 20); c.rotation.x = Math.PI / 2; c.position.set(0, YS, ZS - big.H - 0.85); return c; })(), 7, [0, 0, -30], 'servoTilt.bearing');
    const tilt = new THREE.Group(); tilt.position.set(0, YS, 0); pan.add(tilt);
    const HZ = ZS + 3.5 + big.spline;
    A.add(tilt, 'horn', orient(horn(20, 0xcfd3d8), [1, 0, 0], [0, 0, 1]), 7, [0, 0, 30], 'servoTilt.horn');
    tilt.children[tilt.children.length - 1].position.z = HZ;
    const AZ0 = HZ + 1.8, AZ1 = ZS - big.H - 1.7;
    A.add(tilt, 'tiltBracket', tg([boxG(-8, 8, -12, 45, AZ0, AZ0 + 2), boxG(-8, 8, -12, 45, AZ1 - 2, AZ1), boxG(-8, 8, 42, 45, AZ1 - 2, AZ0 + 2)], ALU), 7, [0, 30, 0], 'tiltBr');
    const head = new THREE.Group(); head.position.set(0, 45 + 34, 0); tilt.add(head);    // head centre: the ellipsoid's middle; the bottom deck bolts to the U-bracket
    // ── skull frame: bottom deck (bolted to the U-bracket), top deck, spine and two side posts ──
    const sg = SERVO.SG90, mg = SERVO.MG90S;
    // a servo hanging by its tabs: shaft up on the top deck (tabs on its top face) or shaft down under the bottom deck
    const hang = (model: 'SG90' | 'MG90S', x: number, z: number, yaw: number, deckFace: number, up: boolean) => {
      const d = SERVO[model]; const s = servo(model); s.rotation.set(up ? 0 : Math.PI, yaw, 0, 'YXZ'); s.position.set(x, deckFace + (up ? 1 : -1) * (d.tabT / 2 + d.tabY), z); return s; };
    const TOPS: [string, string, number, number, number][] = [['sg90', 'servoBrowL', 8, -20, Math.PI], ['sg90', 'servoBrowR', 8, 20, Math.PI], ['sg90', 'servoLidUp', 12, 0, Math.PI], ['sg90', 'servoEyeY', -24, 0, Math.PI / 2]];
    const BOTS: [string, string, number, number, number][] = [['sg90', 'servoLipL', 16, -32, Math.PI], ['sg90', 'servoLipR', 16, 32, Math.PI], ['mg90s', 'servoJaw', -27, -18, -Math.PI / 2], ['sg90', 'servoLidLo', -14, 18, Math.PI / 2]];
    // deck outlines with a window for every hanging servo case (yaw: case direction = (cos, −sin) in x/z)
    const deckShape = (pts: [number, number][], svs: [string, string, number, number, number][]) => {
      const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z))); s.closePath();
      svs.forEach(([k, , x, z, yaw]) => { const d = SERVO[k === 'mg90s' ? 'MG90S' : 'SG90']; const c = d.L / 2 - d.off; s.holes.push(rotRectHole(x + Math.cos(yaw) * c, z - Math.sin(yaw) * c, d.L + 1, d.W + 1, -yaw)); });
      return s; };
    const BD0 = -34, BD1 = -30, TD0 = 34, TD1 = 38;
    const bottomS = deckShape([[-34, -30], [-30, -36], [-6, -36], [-4, -39], [27, -39], [27, 39], [-4, 39], [-6, 36], [-30, 36], [-34, 30]], BOTS);
    const topS = deckShape([[-34, -30], [26, -30], [26, 30], [-34, 30]], TOPS);
    A.add(head, 'skullFrame', tg([exXZ(bottomS, BD1 - BD0, BD0, 0), exXZ(topS, TD1 - TD0, TD0, 0), boxG(-40, -34, BD0, TD1, -12, 12),
      boxG(-30, -24, BD0 - 12, TD0, -36, -30), boxG(-30, -24, BD0 - 12, TD0, 30, 36),
      boxG(23, 27, TD1, 62.4, 6, 10), boxG(23, 27, TD1, 62.4, -10, -6), boxG(24, 27, -42, BD0, -4, 4), boxG(24, 47, -42, -39, -4, 4)], DARK), 8, [-40, 0, 0], 'frame');
    [[-6, 0], [6, 0]].forEach(([x], k) => { const s = screwMesh(8, 'M3'); s.position.set(x, BD1, 0); A.add(head, 'm3screw', s, 8, [0, 30, 0], 'frame.screw' + k); });
    // ── servos hanging from the decks by their tabs ──
    const svs: Record<string, THREE.Object3D> = {};
    for (const [k, inst, x, z, yaw] of TOPS) { const s = hang(k === 'mg90s' ? 'MG90S' : 'SG90', x, z, yaw, TD1, true); svs[inst] = A.add(head, k, s, inst === 'servoEyeY' ? 9 : inst === 'servoLidUp' ? 10 : 11, [0, 30, 0], inst); servoTabScrews(A, s, k === 'mg90s' ? 'MG90S' : 'SG90', 9, inst); }
    const hornOn = (inst: string, x: number, z: number, y: number, down: boolean, st: number) => { const h = horn(16); h.rotation.set(down ? Math.PI : 0, inst.startsWith('servoLip') ? Math.PI : 0, 0, 'YXZ'); h.position.set(x, y, z); A.add(head, 'horn', h, st, [0, down ? -20 : 20, 0], inst + '.horn'); };
    for (const [, inst, x, z] of TOPS) hornOn(inst, x, z, TD1 + sg.tabT / 2 + sg.tabY + 3.5 + sg.spline, false, inst === 'servoEyeY' ? 9 : inst === 'servoLidUp' ? 10 : 11);
    for (const [k, inst, x, z] of BOTS) { const d = SERVO[k === 'mg90s' ? 'MG90S' : 'SG90']; hornOn(inst, x, z, BD0 - d.tabT / 2 - d.tabY - 3.5 - d.spline, true, inst === 'servoLidLo' ? 10 : 12); }
    for (const [k, inst, x, z, yaw] of BOTS) { const s = hang(k === 'mg90s' ? 'MG90S' : 'SG90', x, z, yaw, BD0, false); svs[inst] = A.add(head, k, s, inst === 'servoLidLo' ? 10 : 12, [0, -30, 0], inst); servoTabScrews(A, s, k === 'mg90s' ? 'MG90S' : 'SG90', 10, inst); }
    // ── eyes: a cradle plate on the bottom deck; the gimbal rings touch its front, the eyes sit in the gimbals ──
    const eyes: THREE.Group[] = [], upLids: THREE.Mesh[] = [], loLids: THREE.Mesh[] = [];
    const EX = 43, EY = 3;
    const crS = new THREE.Shape(); crS.moveTo(-36, BD1); crS.lineTo(36, BD1); crS.lineTo(36, 20); crS.lineTo(-36, 20); crS.closePath();
    crS.holes.push(rotRectHole(0, 8 - (sg.L / 2 - sg.off), sg.W + 1, sg.L + 1, 0));
    const crG = new THREE.ExtrudeGeometry(crS, { depth: 5, bevelEnabled: false }); crG.rotateY(Math.PI / 2); crG.translate(22, 0, 0);
    A.add(head, 'eyeCradle', tg([crG, boxG(27, 47, -20, -16.6, -25, -21), boxG(27, 47, -20, -16.6, 21, 25), boxG(27, 53.5, -18, -14, -3, 3)], GREY), 9, [-30, 0, 0], 'cradle');
    // eyes-left/right servo hangs in the cradle by its tabs, shaft forward between the eyes
    const sx = servo('SG90'); orient(sx, [0, -1, 0], [1, 0, 0]); sx.position.set(27 + sg.tabY + sg.tabT / 2, 8, 0); svs.servoEyeX = A.add(head, 'sg90', sx, 9, [-30, 0, 0], 'servoEyeX'); servoTabScrews(A, sx, 'SG90', 9, 'servoEyeX', true, [18, 0, 0]);
    for (const [z, id] of [[-23, 'L'], [23, 'R']] as const) {
      const e = eyeball(id === 'L'); e.position.set(EX, EY, z); A.add(head, 'eyeball', e, 9, [50, 0, z], 'eye' + id); eyes.push(e);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(17, 2.1, 10, 40), GREY); ring.rotation.y = Math.PI / 2; ring.position.set(49, EY, z);
      A.add(head, 'eyeSocket', ring, 9, [40, 0, z], 'socket' + id);
      const gim = new THREE.Mesh(new THREE.TorusGeometry(15.2, 0.7, 8, 36), ALU); gim.position.set(EX, EY, z); A.add(head, 'gimbal', gim, 9, [30, 0, z], 'gimbal' + id);
      const u = lidShell(false); u.position.set(EX, EY, z); A.add(head, 'eyelid', u, 10, [30, 30, 0], 'lidUp' + id); upLids.push(u);
      const l = lidShell(true); l.position.set(EX, EY, z); A.add(head, 'eyelidLow', l, 10, [30, -30, 0], 'lidLo' + id); loLids.push(l);
    }
    // push rods (1.2 mm steel wire, Z-bends) from each horn to what it moves; they pass through clearance holes
    const rodBetween = (a: THREE.Vector3, b: THREE.Vector3) => { const m = cyl(0.6, a.distanceTo(b), mat(0xc9ced4, { metal: 0.85 }), [0, 0, 0], 8); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); const g = group('rod', m); g.userData.fit = true; return g; };
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const topTip = TD1 + sg.tabT / 2 + sg.tabY + 3.5 + sg.spline + 1;
    const RODS: [string, THREE.Vector3, THREE.Vector3, number][] = [
      ['rodBrowL', V(22, topTip, -20), V(44, 29, -24), 11], ['rodBrowR', V(22, topTip, 20), V(44, 29, 24), 11],
      ['rodLidUpL', V(27, topTip, 0), V(EX - 6, EY + 14, -12), 10], ['rodLidUpR', V(27, topTip, 0), V(EX - 6, EY + 14, 12), 10],
      ['rodEyeY', V(-9, topTip, 0), V(EX - 12, EY + 6, -16), 9], ['rodEyeX', V(41, 22, 0), V(EX - 4, EY + 10, -10), 9],
    ];
    RODS.forEach(([inst, a, b, st]) => A.add(head, 'pushrod', rodBetween(a, b), st, [0, 0, 0], inst));
    // ── moving face plates ──
    const brows: THREE.Group[] = [], lips: THREE.Group[] = [];
    for (const s2 of [-1, 1]) {
      const b = movingPlate(s2 < 0 ? -54 : 6, s2 < 0 ? -6 : 54, 17, 29); A.add(head, 'browPlate', b, 11, [30, 30, 0], s2 < 0 ? 'browL' : 'browR'); brows.push(b);
      const l = movingPlate(s2 < 0 ? -48 : 18, s2 < 0 ? -18 : 48, -52, -35); A.add(head, 'lipCorner', l, 12, [30, -10, s2 * 20], s2 < 0 ? 'lipL' : 'lipR'); lips.push(l);
    }
    const botTip = BD0 - sg.tabT / 2 - sg.tabY - 3.5 - sg.spline - 1;
    [['rodLipL', V(1, botTip, -32), V(35, -49, -24)], ['rodLipR', V(1, botTip, 32), V(35, -49, 24)], ['rodLidLo', V(1, botTip, 18), V(EX - 8, EY - 13, 12)]].forEach(([inst, a, b]) => A.add(head, 'pushrod', rodBetween(a as THREE.Vector3, b as THREE.Vector3), 12, [0, 0, 0], inst as string));
    // ── jaw: hinged on M3 bolts at the bottom of the side posts; arms run outside the U-bracket to the chin plates ──
    const JH = V(-27, BD0 - 8, 0);
    const jawG = new THREE.Group(); jawG.position.copy(JH); head.add(jawG);
    const jawPlates = group('jawp', plateMesh(-36, 36, -72, -49), plateMesh(-16, 16, -48, -41)); jawPlates.position.copy(JH).multiplyScalar(-1);
    const jawPart = group('jaw', jawPlates);
    for (const s2 of [-1, 1]) { const c = new THREE.CatmullRomCurve3([V(0, 0, s2 * 38.5), V(22, -6, s2 * 37), V(41, -15, s2 * 29), V(49, -20, s2 * 17)]); const t = new THREE.Mesh(new THREE.TubeGeometry(c, 20, 2.4, 8, false), SKULL); t.castShadow = true; jawPart.add(t); }
    A.add(jawG, 'jaw', jawPart, 12, [30, -30, 0], 'jaw');
    A.add(jawG, 'teeth', box(5, 4, 26, mat(0xf2f0ea, { rough: 0.4 }), [40 - JH.x, -46 - JH.y, 0], 1.5), 12, [30, -30, 0], 'teethLow');
    [-1, 1].forEach((s2, k) => { const s = screwMesh(10, 'M3'); s.rotation.x = s2 * Math.PI / 2; s.position.set(0, 0, s2 * 41); A.add(jawG, 'm3screw', s, 12, [0, 0, s2 * 20], 'jaw.hinge' + k); });
    A.add(head, 'pushrod', rodBetween(V(-12, BD0 - mg.tabT / 2 - mg.tabY - 3.5 - mg.spline - 1, -18), V(-5, -46, -37)), 12, [0, 0, 0], 'rodJaw');
    // ── fixed face plates (go on last): edges butt together; the forehead rests on two posts, the upper lip on one ──
    const fixed: [string, string, number, number, number, number][] = [];
    for (const [s2, id] of [[-1, 'L'], [1, 'R']] as const) {
      const m = (a0: number, a1: number): [number, number] => (s2 < 0 ? [-a1, -a0] : [a0, a1]);
      fixed.push(['forehead', 'forehead' + id, ...m(3, 62), 31, 64]);
      fixed.push(['temple', 'temple' + id, ...m(56, 92), -14, 34]);
      fixed.push(['cheek', 'cheekUp' + id, ...m(36, 74), -38, -10]);
      fixed.push(['underEye', 'underEye' + id, ...m(10, 37), -24, -12]);
      fixed.push(['cheekLow', 'cheekLow' + id, ...m(48, 80), -62, -38]);
    }
    fixed.push(['upperLip', 'upperLip', -17, 17, -41, -32]);
    fixed.forEach(([key, inst, a0, a1, b0, b1]) => A.add(head, key, plateMesh(a0, a1, b0, b1), 13, P(((a0 + a1) / 2) * Math.PI / 180, ((b0 + b1) / 2) * Math.PI / 180).normalize().multiplyScalar(40).toArray() as [number, number, number], inst));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(9, 34, 4, 1), SKULL); nose.rotation.set(0, Math.PI / 4, 0); nose.scale.set(0.7, 1, 1); nose.position.set(57, -10, 0); nose.castShadow = true;
    const bridge = box(8, 26, 10, SKULL, [56, 10, 0], 3);
    A.add(head, 'nose', group('nose', nose, bridge), 13, [40, 0, 0], 'nose');
    // ── senses: camera inside the (hollow) left eyeball, mic on the top deck ──
    const cam = piCamera(); orient(cam, [0, 0, 1], [1, 0, 0]); cam.position.set(-6, 0, 0); cam.userData.fit = true; A.add(eyes[0], 'piCamera', cam, 14, [-30, 0, 0], 'cam');
    const mic = usbMic(); mic.position.set(-26, TD1, 22); A.add(head, 'usbMic', mic, 14, [0, 30, 0], 'mic');
    // ── cable harness down the back of the neck (with a slack loop so the neck can turn) ──
    const harness = new THREE.Group(); harness.userData.fit = true;
    [[0xd9822b, 6], [0x8a3b1e, 0], [0xc0392b, -6], [0x2c2c30, 12]].forEach(([c, dz]) => {
      const pts = [V(-36, BD0 - 2, dz), V(-44, -60, dz * 1.2), V(-36, -110, 10 + dz), V(-24, -150, 18 + dz), V(-20, -186, 24 + dz)];
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 1.3, 6, false), mat(c, { rough: 0.5 })); m.castShadow = true; harness.add(m);
    });
    A.add(head, 'harness', harness, 15, [-30, 0, 0], 'harness');

    // ── motion ──
    let talkN = 0, t0 = -99, q = -1, blinkT = 0, look = 0, lookY = 0, lookT = 0, mood = 'calm', moodT = 0;
    const last: Record<string, number> = {};
    const MOODS = ['smile', 'surprised', 'angry', 'sleepy', 'look'];
    const sm = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * Math.min(1, dt * rate);
    const st = { yaw: 0, pitch: 0, lidU: 0, lidL: 0, brow: 0, browTilt: 0, lip: 0, jaw: 0, pan: 0, tilt: 0 };
    const apply = () => {
      eyes.forEach(e => { e.rotation.y = st.yaw; e.rotation.z = st.pitch; });
      upLids.forEach(l => (l.rotation.z = 0.9 - st.lidU * 2.1));
      loLids.forEach(l => (l.rotation.z = -0.35 + st.lidL * 0.7));
      brows.forEach((b, i) => { b.position.y = P(((i ? 30 : -30)) * Math.PI / 180, 23 * Math.PI / 180).y + st.brow * 5; b.rotation.x = (i ? -1 : 1) * st.browTilt * 0.12; });
      lips.forEach((l, i) => { l.rotation.x = (i ? 1 : -1) * st.lip * 0.18; l.position.y = P(0, -43.5 * Math.PI / 180).y + st.lip * 3; });
      jawG.rotation.z = -st.jaw * 0.3;
      pan.rotation.y = st.pan; tilt.rotation.z = st.tilt;
    };
    const run: RunHooks = {
      controls: [
        { id: 'talk', label: 'Ask it something', kind: 'button', value: 0 },
        { id: 'smile', label: 'Smile', kind: 'button', value: 0 }, { id: 'surprised', label: 'Surprised', kind: 'button', value: 0 },
        { id: 'angry', label: 'Frown', kind: 'button', value: 0 }, { id: 'sleepy', label: 'Sleepy', kind: 'button', value: 0 },
        { id: 'look', label: 'Look around', kind: 'button', value: 0 },
        { id: 'eyes', label: 'Eyes wander', kind: 'toggle', value: 1 },
      ],
      rest: () => { Object.keys(st).forEach(k => ((st as Record<string, number>)[k] = 0)); apply(); t0 = -99; mood = 'calm'; },
      frame: ({ t, dt, params }) => {
        if (params.talk !== talkN) { talkN = params.talk; t0 = t; q = (q + 1) % CHAT.length; mood = 'calm'; }
        for (const m of MOODS) { const v = params[m] ?? 0; if (last[m] === undefined) last[m] = v; else if (v !== last[m]) { last[m] = v; mood = m; moodT = 0; t0 = -99; } }
        moodT += dt; if (mood !== 'calm' && moodT > 4) mood = 'calm';
        const e = t - t0;
        lookT -= dt; if (lookT <= 0) { lookT = 0.6 + Math.random() * 1.6; look = params.eyes ? (Math.random() - 0.5) * 0.9 : 0; lookY = params.eyes ? (Math.random() - 0.5) * 0.35 : 0; }
        blinkT += dt; const blink = blinkT % 3.8 > 3.65;
        const talking = e >= 5 && e < 10.5, thinking = e >= 2.4 && e < 5;
        const loud = talking ? Math.abs(Math.sin(e * 11) * Math.sin(e * 3.7)) : 0;
        const T = { yaw: look * 0.7, pitch: lookY, lidU: blink ? 1 : 0.1, lidL: 0, brow: 0, browTilt: 0, lip: 0, jaw: loud, pan: 0, tilt: 0 };
        if (e >= 0 && e < 11) { T.yaw = thinking ? 0.45 : 0; T.pitch = thinking ? 0.3 : 0; T.brow = thinking ? 0.6 : talking ? 0.25 * Math.sin(e * 2.3) : 0; T.pan = thinking ? -0.15 : 0.1 * Math.sin(e * 0.9); T.tilt = thinking ? 0.08 : 0; T.lip = talking ? 0.4 : 0; }
        if (mood === 'smile') { T.lip = 1; T.lidL = 0.6; T.brow = 0.3; }
        if (mood === 'surprised') { T.brow = 1; T.lidU = blink ? 1 : -0.25; T.jaw = 0.8; T.tilt = 0.08; }
        if (mood === 'angry') { T.brow = -0.6; T.browTilt = 1; T.lidU = 0.35; T.lip = -0.8; T.tilt = -0.08; }
        if (mood === 'sleepy') { T.lidU = 0.7 + 0.3 * Math.max(0, Math.sin(moodT * 1.5)); T.lidL = 0.4; T.brow = -0.2; T.tilt = -0.18; T.pan = 0.12; T.jaw = moodT > 2 ? 0.2 : 0; }
        if (mood === 'look') { T.pan = 0.6 * Math.sin(moodT * 1.6); T.yaw = 0.4 * Math.sin(moodT * 1.6 + 0.6); T.tilt = 0.06 * Math.sin(moodT * 3); }
        for (const k of Object.keys(st) as (keyof typeof st)[]) st[k] = sm(st[k], T[k], k === 'jaw' ? 25 : k === 'lidU' ? 30 : 7, dt);
        apply();
        const L2: Record<string, string> = { smile: 'Smiling: lip corners up, lower lids rise', surprised: 'Surprised: brows up, eyes wide, jaw drops', angry: 'Frowning: brows tilt in and down, lips turn down', sleepy: 'Sleepy: heavy lids, head droops', look: 'Looking around: neck pans, eyes lead the head' };
        if (mood !== 'calm') return { status: L2[mood], load: 0.6 };
        if (q < 0) return { status: 'Idle: eyes wander and blink. Press "Ask it something" or try an expression.', load: 0.35 };
        const [ask, ans] = CHAT[q];
        if (e < 2.4) return { status: `Listening… "${ask}"`, load: 0.4 };
        if (thinking) return { status: 'Thinking: words + photo sent to Claude… (eyes look up, brows lift)', load: 0.45 };
        if (talking) return { status: `"${ans}"`, load: 1 };
        return { status: 'Waiting for the next question', load: 0.35 };
      },
    };
    apply();
    return { asm: A, camera: [380, 320, 260], target: [0, 200, 0], run };
  },
  parts: {
    piZero: { name: 'Raspberry Pi Zero 2 W', cat: 'brain', what: 'A tiny Linux computer with Wi-Fi.', why: 'Runs Python, speech recognition, the camera and the connection to Claude.', without: 'No brain at all.', specs: [['CPU', '4 × 1 GHz'], ['Power', '5 V, ≈ 0.5 A busy']], amps: 0.25, runAmps: 0.5, peakAmps: 0.8, rail: 'piS', logic: 3.3, pinMaxmA: 16 },
    pca9685: { name: 'PCA9685 servo board', cat: 'brain', what: 'Makes steady pulses for up to 16 servos.', why: '11 servos, perfectly steady, from two I²C wires. Linux alone would make them twitch.', without: 'Jittery face.', specs: [['Address', '0x40'], ['Channels used', '0–10 of 16']], amps: 0.006, rail: 'pi33', logic: 3.3, tol5: true },
    sg90: { name: 'SG90 micro servo', cat: 'motor', qty: 8, what: 'A tiny motor that goes to an angle.', why: 'Eyes (2), upper and lower lids, two brows, two lip corners. Light plates, light servos.', without: 'That part of the face freezes.', specs: [['Power', '4.8–6 V'], ['Torque', '1.8 kg·cm']], amps: 0.01, runAmps: 0.1, peakAmps: 0.5, rail: 'sup', vin: [4.8, 6] },
    mg90s: { name: 'MG90S servo (jaw)', cat: 'motor', what: 'A small metal-gear servo.', why: 'The jaw moves fast and constantly while talking: metal gears survive that.', without: 'No talking mouth.', amps: 0.01, runAmps: 0.25, peakAmps: 0.7, rail: 'sup', vin: [4.8, 6] },
    mg996r: { name: 'MG996R servo (neck)', cat: 'motor', qty: 2, what: 'A strong metal-gear servo.', why: 'The whole head (≈ 450 g) hangs on the neck: one pans it, one nods it.', without: 'The head can\'t turn to look at you.', amps: 0.01, runAmps: 0.3, peakAmps: 0.9, rail: 'sup', vin: [4.8, 7.2] },
    max98357: { name: 'MAX98357A I²S amplifier', cat: 'power', what: 'Turns digital sound into speaker power.', why: 'The Pi Zero has no audio socket; this gives it a clean voice.', without: 'Silence.', amps: 0.02, runAmps: 0.45, peakAmps: 0.9, rail: 'piS', logic: 3.3, tol5: true, vin: [2.5, 5.5] },
    speaker40: { name: '3 W 40 mm speaker', cat: 'screen', what: 'A paper cone pushed by a magnet.', why: 'Its voice, in the base, facing out.', without: 'Silence.' },
    piCamera: { name: 'Pi camera module', cat: 'sensor', what: 'A small camera on a ribbon cable.', why: 'It looks out through the red left eye, so Claude sees what the head is looking at.', without: 'A blind head.', spot: 'Behind the left eye: it moves with the neck, so the head really looks where it turns.', amps: 0.1, rail: 'pi33' },
    usbMic: { name: 'USB microphone', cat: 'sensor', what: 'A tiny microphone on a USB plug.', why: 'Plug and play on Linux: no extra wiring.', without: 'It can\'t hear you.', spot: 'On the top deck, far from the speaker so it doesn\'t hear itself.', amps: 0.05, rail: 'piS' },
    barrelJack: { name: '6 V 5 A servo supply', cat: 'power', what: 'A socket for a 6 V 5 A adapter.', why: '11 servos get their own supply, so a jaw spike never reboots the Pi.', without: 'Servos starve.' },
    piSupply: { name: '5 V 3 A Pi supply', cat: 'power', what: 'A second socket for the Pi\'s own adapter.', why: 'The Pi and the amp on clean power.', without: 'The Pi browns out when the neck moves.' },
    baseLid: { name: 'Base lid', cat: 'printed', shell: true, what: 'Lid with a cut-out: the pan servo hangs in it by its tabs.', why: 'Carries the whole neck and head.', without: '...', printed: { material: 'PLA', infill: '30%', time: '1 h 30 m' } },
    hornRound: { name: 'Round horn', cat: 'hardware', what: 'Metal disc horn.', why: 'The neck collar bolts to it.', without: '...' },
    tiltCradle: { name: 'Tilt cradle', cat: 'printed', what: 'Foot on the bar plus an upright with a window: the tilt servo hangs in it by its tabs.', why: 'Holds the nod axis square to the neck.', without: '...', printed: { material: 'PETG', infill: '40%', time: '1 h' } },
    idlerBearing: { name: 'Idler bearing', cat: 'hardware', what: 'Flanged bearing on the back of the tilt servo, in line with its shaft.', why: 'The U-bracket\'s second arm turns on it, so the servo shaft isn\'t bent by the head\'s weight.', without: 'The servo shaft takes all the load and wears out.' },
    spkClamp: { name: 'Speaker clamps', cat: 'printed', qty: 2, what: 'Two blocks screwed to the side wall.', why: 'Hold the speaker against the grille.', without: 'Rattles.', printed: { material: 'PLA', infill: '30%', time: '10 m' } },
    base: { name: 'Base box', cat: 'printed', shell: true, what: 'Printed box with a speaker grille and two jack holes.', why: 'Holds the electronics, the speaker and the neck pan servo.', without: 'A heap of boards.', printed: { material: 'PLA', infill: '15%', time: '6 h' } },
    column: { name: 'Neck column', cat: 'printed', what: 'Printed collar on an aluminium bar.', why: 'Stiff enough that the head doesn\'t wobble when it turns.', without: 'Head on the table.', printed: { material: 'PETG + 20 mm aluminium bar', infill: '30%', time: '1 h 30 m' } },
    tiltBracket: { name: 'Tilt bracket', cat: 'hardware', what: 'Aluminium U-bracket: one arm on the tilt horn, the other on the idler bearing.', why: 'Lets the head nod; the skull\'s bottom deck bolts to its top.', without: 'It can only turn, not nod.' },
    horn: { name: 'Servo horns', cat: 'hardware', qty: 10, what: 'Arm horns; the neck tilt one is metal.', why: 'Every push rod hooks into one; the U-bracket bolts to the tilt horn.', without: 'Servo spins, part doesn\'t.' },
    skullFrame: { name: 'Skull frame', cat: 'printed', what: 'Bottom deck (bolted to the U-bracket), top deck, spine, side posts and plate posts; both decks have windows the servos hang in by their tabs.', why: 'Everything inside the head mounts on it; the forehead and upper lip rest on its posts.', without: 'Nothing to build on.', printed: { material: 'PETG', infill: '30%', time: '5 h' } },
    eyeCradle: { name: 'Eye cradle', cat: 'printed', what: 'Upright plate on the bottom deck with two arms forward to the socket rings and a window for the eyes-left/right servo.', why: 'Holds both eye gimbals at 46 mm apart, like real eyes.', without: 'Eyes drift apart.', printed: { material: 'PETG', infill: '40%', time: '1 h' } },
    eyeball: { name: 'Eyeball', cat: 'printed', qty: 2, what: 'Printed ball with a ribbed mechanical iris.', why: 'The left one has a lens hole for the camera and a red LED ring.', without: 'No eyes.', printed: { material: 'PLA (white) + resin iris', infill: '15%', time: '1 h each' } },
    eyeSocket: { name: 'Eye socket ring', cat: 'printed', qty: 2, what: 'Printed ring around each eye.', why: 'Hides the gimbal and frames the eye, like the bone around yours.', without: 'Mechanism shows around the eye.', printed: { material: 'PETG (grey)', infill: '30%', time: '25 m each' } },
    gimbal: { name: 'Eye gimbal', cat: 'hardware', qty: 2, what: 'Small aluminium ring with two pivots.', why: 'Lets each eye turn left/right and up/down.', without: 'Eyes only move one way.' },
    pushrod: { name: 'Push rods', cat: 'hardware', qty: 11, what: '1.2 mm steel wire with Z-bends.', why: 'Two servos move both eyes together.', without: 'Four servos for two eyes.' },
    eyelid: { name: 'Upper eyelid', cat: 'printed', qty: 2, what: 'Thin printed shell.', why: 'Blinks and makes the eyes look sleepy or wide.', without: 'Can\'t blink (creepy).', printed: { material: 'PLA', infill: '100%', time: '30 m each' } },
    eyelidLow: { name: 'Lower eyelid', cat: 'printed', qty: 2, what: 'Smaller printed shell.', why: 'Rises when it smiles: a real smile reaches the eyes.', without: 'Smiles look fake.', printed: { material: 'PLA', infill: '100%', time: '20 m each' } },
    browPlate: { name: 'Brow plate', cat: 'printed', qty: 2, what: 'Moving plate above each eye.', why: 'Brows do most of the emotion: up = surprised, in and down = cross.', without: 'Expressionless.', printed: { material: 'PLA', infill: '20%', time: '45 m each' } },
    lipCorner: { name: 'Lip corner plate', cat: 'printed', qty: 2, what: 'Moving plate at each side of the mouth.', why: 'Corners up = smile, down = serious.', without: 'It can only open and close its mouth.', printed: { material: 'PLA', infill: '20%', time: '40 m each' } },
    jaw: { name: 'Jaw and lower lip', cat: 'printed', what: 'Printed chin plate and lower lip.', why: 'Hinged at the back, pulled by the jaw servo.', without: 'No talking.', printed: { material: 'PLA', infill: '20%', time: '2 h' } },
    teeth: { name: 'Teeth', cat: 'printed', what: 'Printed strip.', why: 'It needs teeth. Obviously.', without: 'Less charm.', printed: { material: 'PLA (white)', infill: '30%', time: '15 m' } },
    forehead: { name: 'Forehead plate', cat: 'printed', qty: 2, what: 'Curved plate.', why: 'Covers the top deck from the front.', without: 'Servos on show.', printed: { material: 'PLA (white)', infill: '15%', time: '1 h 20 m each' } },
    temple: { name: 'Temple plate', cat: 'printed', qty: 2, what: 'Side plate.', why: 'Closes the sides of the face.', without: 'Open sides.', printed: { material: 'PLA (white)', infill: '15%', time: '1 h each' } },
    cheek: { name: 'Upper cheek plate', cat: 'printed', qty: 2, what: 'Plate under the eye socket.', why: 'Frames the eye and hides the lid servo.', without: 'Hollow cheeks.', printed: { material: 'PLA (white)', infill: '15%', time: '50 m each' } },
    underEye: { name: 'Under-eye plate', cat: 'printed', qty: 2, what: 'Small plate below each eye.', why: 'Leaves room for the lower lid to move.', without: 'Gap under the eye.', printed: { material: 'PLA (white)', infill: '15%', time: '20 m each' } },
    cheekLow: { name: 'Lower cheek plate', cat: 'printed', qty: 2, what: 'Plate at the jaw line.', why: 'Hides the lip servos.', without: 'Servos on show.', printed: { material: 'PLA (white)', infill: '15%', time: '50 m each' } },
    upperLip: { name: 'Upper lip', cat: 'printed', what: 'Fixed plate above the mouth.', why: 'The jaw and lip corners move around it.', without: 'No mouth shape.', printed: { material: 'PLA (white)', infill: '20%', time: '30 m' } },
    nose: { name: 'Nose', cat: 'printed', what: 'Printed nose and bridge.', why: 'Joins the two halves of the face down the middle.', without: 'A very strange face.', printed: { material: 'PLA (white)', infill: '20%', time: '35 m' } },
    harness: { name: 'Cable harness', cat: 'hardware', what: '11 servo leads, bundled.', why: 'Runs down the back of the neck with a loop of slack, so the neck can turn.', without: 'Cables snag and pull out when it turns.' },
  },
  nameOf: inst => ({ servoEyeX: 'Eyes left/right servo', servoEyeY: 'Eyes up/down servo', servoLidUp: 'Upper eyelids servo', servoLidLo: 'Lower eyelids servo', servoBrowL: 'Left brow servo', servoBrowR: 'Right brow servo', servoLipL: 'Left lip-corner servo', servoLipR: 'Right lip-corner servo', servoJaw: 'Jaw servo', servoTilt: 'Neck tilt servo', servoPan: 'Neck pan servo', eyeL: 'Left (camera) eye', eyeR: 'Right eye', lidUpL: 'Left upper lid', lidUpR: 'Right upper lid', lidLoL: 'Left lower lid', lidLoR: 'Right lower lid', browL: 'Left brow', browR: 'Right brow', lipL: 'Left lip corner', lipR: 'Right lip corner', jackPi: 'Pi power socket', jack: 'Servo power socket' } as Record<string, string>)[inst] ?? null,
  rails: [
    { id: 'sup', name: '6 V 5 A servo adapter', volts: 6, capA: 5, peakA: 7, from: '', kind: 'supply' },
    { id: 'piS', name: '5 V 3 A Pi adapter', volts: 5.1, capA: 3, from: '', kind: 'supply' },
    { id: 'pi33', name: 'Pi 3.3 V', volts: 3.3, capA: 0.5, from: 'piS', kind: 'buck' },
  ],
  wires: [
    { id: 'p-pi', from: 'jackPi.+', to: 'pi.5V', color: 'red', carries: '5 V into the Pi\'s header', why: 'Its own adapter: servo spikes can\'t reach it.', avoid: 'This skips the Pi\'s input fuse: double-check polarity.', volts: 5.1, amps: 0.6, awg: 22 },
    { id: 'p-pig', from: 'jackPi.-', to: 'pi.GND', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0, awg: 22 },
    { id: 'j-pca', from: 'jack.+', to: 'pca.T+', color: 'red', carries: '6 V servo power', why: 'All 11 servos are fed straight from their adapter.', volts: 6, amps: 1.7, awg: 18 },
    { id: 'j-pcag', from: 'jack.-', to: 'pca.T-', color: 'black', carries: 'Servo ground (also joins the Pi ground via the board)', why: 'Shared ground is needed for the pulses to make sense.', volts: 0, awg: 18 },
    { id: 'i-v', from: 'pi.3V3', to: 'pca.VCC', color: 'orange', carries: '3.3 V logic for the servo board', why: 'Keeps the I²C lines at the Pi\'s 3.3 V.', volts: 3.3 },
    { id: 'i-g', from: 'pi.GND2', to: 'pca.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'i-d', from: 'pi.SDA', to: 'pca.SDA', color: 'blue', carries: 'I²C data', why: 'Angles for all 11 servos.', volts: 3.3 },
    { id: 'i-c', from: 'pi.SCL', to: 'pca.SCL', color: 'yellow', carries: 'I²C clock', why: 'Same bus.', volts: 3.3 },
    ...(['servoEyeX', 'servoEyeY', 'servoLidUp', 'servoLidLo', 'servoBrowL', 'servoBrowR', 'servoLipL', 'servoLipR', 'servoJaw', 'servoTilt', 'servoPan'] as const).map((sv, i): WireDef => ({ id: 's' + i, from: `${sv}.plug`, to: `pca.CH${i}`, color: 'orange', carries: ({ servoEyeX: 'Eyes left/right', servoEyeY: 'Eyes up/down', servoLidUp: 'Upper lids', servoLidLo: 'Lower lids', servoBrowL: 'Left brow', servoBrowR: 'Right brow', servoLipL: 'Left lip corner', servoLipR: 'Right lip corner', servoJaw: 'Jaw', servoTilt: 'Neck tilt', servoPan: 'Neck pan' } as Record<string, string>)[sv], why: `Channel ${i} in the code.`, avoid: i >= 9 ? 'Leave a loop of slack at the neck so turning never pulls the plug.' : undefined, volts: 6 })),
    { id: 'a-v', from: 'amp.VIN', to: 'pi.5V_2', color: 'red', carries: '5 V for the amplifier', why: 'Louder from 5 V.', volts: 5, amps: 0.45 },
    { id: 'a-g', from: 'amp.GND', to: 'pi.GND3', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'a-b', from: 'amp.BCLK', to: 'pi.GPIO18', color: 'yellow', carries: 'I²S bit clock', why: 'GPIO18 is the Pi\'s I²S clock pin.', volts: 3.3 },
    { id: 'a-l', from: 'amp.LRC', to: 'pi.GPIO19', color: 'green', carries: 'I²S left/right clock', why: 'GPIO19 = I²S frame sync.', volts: 3.3 },
    { id: 'a-d', from: 'amp.DIN', to: 'pi.GPIO21', color: 'blue', carries: 'I²S audio data', why: 'GPIO21 = I²S data out.', volts: 3.3 },
    { id: 'sp+', from: 'amp.GAIN', to: 'spk.+', color: 'red', carries: 'Speaker + (from the amp\'s screw terminal)', why: 'The amp pushes the cone back and forth.', volts: 5, amps: 0.4 },
    { id: 'sp-', from: 'amp.SD', to: 'spk.-', color: 'black', carries: 'Speaker −', why: 'Other side of the speaker coil.', volts: 0 },
    { id: 'cam', from: 'cam.CSI', to: 'pi.CSI', color: 'grey', carries: 'Camera ribbon (22-pin, Zero size)', why: 'The camera\'s own fast bus, up through the neck.', avoid: 'Use a 30 cm ribbon and leave slack at the neck; blue tab faces the board.', volts: 3.3 },
    { id: 'mic', from: 'mic.USB', to: 'pi.USB', color: 'grey', carries: 'USB (mic sound in)', why: 'Plug and play.', volts: 5, amps: 0.05 },
  ],
  steps: [
    { chapter: 'Base', title: 'Base box and two power sockets', say: 'The printed base with two sockets: 6 V 5 A for the servos, 5 V 3 A for the Pi.', why: 'Separate supplies: eleven servos can pull spikes that would reboot the Pi.', add: ['base', 'jack', 'jackPi'] },
    { chapter: 'Base', title: 'Raspberry Pi', say: 'The Pi Zero 2 W on the floor of the base, fed from its own socket.', why: 'A clean 5 V keeps it from throttling or rebooting.', add: ['pi'], wires: ['p-pi', 'p-pig'] },
    { chapter: 'Base', title: 'Servo board', say: 'The PCA9685: servo power from the 6 V socket, logic and I²C from the Pi.', why: 'One board drives all 11 servos.', add: ['pca'], wires: ['j-pca', 'j-pcag', 'i-v', 'i-g', 'i-d', 'i-c'], code: [[5, 6]] },
    { chapter: 'Base', title: 'Amplifier and speaker', say: 'MAX98357 on GPIO18/19/21, the speaker on its output, facing out of the base.', why: 'I²S = digital sound, no hum from the servos.', add: ['amp', 'spk'], wires: ['a-v', 'a-g', 'a-b', 'a-l', 'a-d', 'sp+', 'sp-'] },
    { chapter: 'Neck', title: 'Neck pan servo and column', say: 'An MG996R in the base turns the column; the column carries everything above.', why: 'The whole head turns on this one joint, so it needs a strong servo.', careful: 'Centre it first: the head should face forward at 90°.', add: ['base.lid', 'servoPan', 'panHorn', 'column'], wires: ['s10'] },
    { chapter: 'Neck', title: 'Neck tilt', say: 'A second MG996R on top of the column, with an aluminium U-bracket for the head.', why: 'Nodding and tilting the head are half of looking alive.', add: ['tiltCradle', 'servoTilt', 'tiltBr'], wires: ['s9'] },
    { chapter: 'Skull', title: 'Skull frame', say: 'Bottom deck bolted to the U-bracket, spine, side posts and top deck.', why: 'Every servo hangs in a window in one of the decks; the face plates rest on its posts.', add: ['frame'] },
    { chapter: 'Eyes', title: 'Eye cradle, gimbals and eyeballs', say: 'The cradle bar, a gimbal ring per eye, then the eyeballs. The left one has the camera lens.', why: 'Gimbals let each eye move two ways; the cradle keeps them 46 mm apart.', add: ['cradle', 'gimbalL', 'gimbalR', 'eyeL', 'eyeR'] },
    { chapter: 'Eyes', title: 'Eye servos and push rods', say: 'Two SG90s behind the eyes; push rods link both eyes so they move together.', why: 'Linked eyes always look the same way, with half the servos.', careful: 'Centre both servos before you bend the push rods to length.', add: ['servoEyeX', 'servoEyeY', 'rodEyeX', 'rodEyeY'], wires: ['s0', 's1'], code: [[26, 27]] },
    { chapter: 'Eyes', title: 'Camera behind the left eye', say: 'The camera module sits behind the lens hole in the left eye; its ribbon runs down the neck.', why: 'The head sees what it looks at.', add: ['cam'], wires: ['cam'], code: [[16, 16]] },
    { chapter: 'Eyes', title: 'Eyelids', say: 'Upper and lower lids on their pivots, one servo for the uppers and one for the lowers.', why: 'Blinking, sleepy lids and a smile that reaches the eyes.', add: ['lidUpL', 'lidUpR', 'lidLoL', 'lidLoR', 'servoLidUp', 'servoLidLo', 'rodLidUpL', 'rodLidUpR', 'rodLidLo'], wires: ['s2', 's3'], code: [[29, 30]] },
    { chapter: 'Eyes', title: 'Eye sockets', say: 'A grey ring around each eye.', why: 'Hides the gimbal and frames the eye.', add: ['socketL', 'socketR'] },
    { chapter: 'Expression', title: 'Brows', say: 'A servo on the top deck for each brow plate.', why: 'Brows carry most of the emotion.', add: ['servoBrowL', 'servoBrowR', 'browL', 'browR', 'rodBrowL', 'rodBrowR'], wires: ['s4', 's5'], code: [[32, 39]] },
    { chapter: 'Expression', title: 'Lip corners', say: 'One servo per corner of the mouth, under the cheeks.', why: 'Corners up = smile, down = serious.', add: ['servoLipL', 'servoLipR', 'lipL', 'lipR', 'rodLipL', 'rodLipR'], wires: ['s6', 's7'] },
    { chapter: 'Expression', title: 'Jaw', say: 'The chin and lower lip hinge at the back; a metal-gear servo pulls them open.', why: 'It moves constantly while talking, so metal gears.', add: ['servoJaw', 'jaw', 'teethLow', 'rodJaw'], wires: ['s8'], code: [[52, 61]] },
    { chapter: 'Face', title: 'Forehead and temples', say: 'The fixed plates clip onto the frame, top first.', why: 'Leaving them till now kept every screw reachable.', add: ['foreheadL', 'foreheadR', 'templeL', 'templeR'] },
    { chapter: 'Face', title: 'Cheeks, nose and upper lip', say: 'Upper cheeks, under-eye plates, lower cheeks, the nose and the upper lip.', why: 'Small gaps between plates let the moving ones pass without rubbing.', careful: 'Run every expression once by hand: no plate may touch another.', add: ['cheekUpL', 'cheekUpR', 'underEyeL', 'underEyeR', 'cheekLowL', 'cheekLowR', 'nose', 'upperLip'] },
    { chapter: 'Face', title: 'Microphone and harness', say: 'The USB mic on the top deck; bundle all servo leads down the back of the neck.', why: 'Mic far from the speaker; a slack loop lets the neck turn.', add: ['mic', 'harness'], wires: ['mic'] },
    { chapter: 'Software', title: 'Install and add your API key', say: 'pip install anthropic adafruit-circuitpython-servokit vosk picamera2; download a Vosk model and a Piper voice; put your key in ANTHROPIC_API_KEY.', why: 'The key stays on the Pi, in an environment variable, never in the code.', careful: 'Never commit the key to GitHub.', power: true, code: [[1, 14]] },
    { chapter: 'Software', title: 'Talk to it', say: 'Run talk.py. It listens, looks up while it thinks, then answers with a face Claude chose and a moving jaw.', why: 'Claude picks the mood as part of its reply; the Pi turns it into brow and lip angles.', power: true, code: [[41, 50], [63, 70]] },
  ],
  code: {
    file: 'talk.py', lines: [
      L('import base64, json, random, subprocess, time, wave', 'Python on the Pi.'),
      L('import numpy as np'),
      L('import anthropic', 'Anthropic\'s official Python SDK.'),
      L('from vosk import Model, KaldiRecognizer', 'Offline speech recognition.'),
      L('from adafruit_servokit import ServoKit', 'Drives the PCA9685 servo board.'),
      L('kit = ServoKit(channels=16)', 'The board at I²C address 0x40.'),
      L('from picamera2 import Picamera2'),
      L(''),
      L('client = anthropic.Anthropic()', 'Reads your key from the ANTHROPIC_API_KEY environment variable.'),
      L('stt = Model("vosk-model-small-en-us-0.15")', 'A small English model that runs fine on a Pi Zero 2.'),
      L('(EYE_X, EYE_Y, LID_UP, LID_LO, BROW_L, BROW_R,', 'Servo channels, matching the orange wires: 0 to 10.'),
      L(' LIP_L, LIP_R, JAW, NECK_TILT, NECK_PAN) = range(11)'),
      L('SYSTEM = ("You are a friendly robot head. Answer in one or two short sentences. "', 'Short answers = less waiting.'),
      L('          "Start every reply with one mood word in brackets: [happy], [surprised], [thinking] or [serious].")', 'Claude picks the face to make.'),
      L(''),
      L('cam = Picamera2(); cam.start()', 'The camera sits behind the left (red) eye.'),
      L(''),
      L('def listen(seconds=4):', 'Record from the USB mic and turn it into words.'),
      L('    subprocess.run(["arecord", "-D", "plughw:1", "-f", "S16_LE", "-r", "16000", "-d", str(seconds), "in.wav"])'),
      L('    rec = KaldiRecognizer(stt, 16000); rec.AcceptWaveform(open("in.wav", "rb").read()[44:])', 'Skip the 44-byte WAV header; feed the raw samples.'),
      L('    return json.loads(rec.FinalResult())["text"]'),
      L(''),
      L('def move(ch, angle):', 'Every servo is limited to a safe range so a plate can never crash into another.'),
      L('    kit.servo[ch].angle = max(30, min(150, angle))'),
      L(''),
      L('def look(x=90, y=90):', 'Point both eyes: one servo for left/right, one for up/down, linked by push rods.'),
      L('    move(EYE_X, x); move(EYE_Y, y)'),
      L(''),
      L('def blink():', 'Upper lids down, lower lids up a little, then open.'),
      L('    move(LID_UP, 40); move(LID_LO, 110); time.sleep(0.12); move(LID_UP, 120); move(LID_LO, 80)'),
      L(''),
      L('FACES = {', 'Each mood = angles for brows and lip corners (90 = neutral).'),
      L('    "happy":     dict(BROW_L=100, BROW_R=80, LIP_L=60, LIP_R=120),', 'Lip corners up.'),
      L('    "surprised": dict(BROW_L=125, BROW_R=55, LIP_L=90, LIP_R=90),', 'Brows up high.'),
      L('    "thinking":  dict(BROW_L=110, BROW_R=90, LIP_L=95, LIP_R=95),', 'One brow raised.'),
      L('    "serious":   dict(BROW_L=70, BROW_R=110, LIP_L=110, LIP_R=70),', 'Brows down and in, corners down.'),
      L('}'),
      L('def face(mood):'),
      L('    for name, angle in FACES.get(mood, {}).items(): move(globals()[name], angle)'),
      L(''),
      L('def ask_claude(text):', 'Send what it heard plus what it sees.'),
      L('    cam.capture_file("eye.jpg")'),
      L('    img = base64.standard_b64encode(open("eye.jpg", "rb").read()).decode()'),
      L('    msg = client.messages.create(model="claude-sonnet-5-5", max_tokens=150, system=SYSTEM,'),
      L('        messages=[{"role": "user", "content": ['),
      L('            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": img}},', 'The photo from the camera eye.'),
      L('            {"type": "text", "text": text}]}])', 'Your words.'),
      L('    reply = "".join(b.text for b in msg.content if b.type == "text")', 'The reply comes back as a list of blocks; keep the text.'),
      L('    mood, _, words = reply.partition("]")', 'Split "[happy] Hello!" into the mood and the words.'),
      L('    return mood.strip("[ ").lower(), words.strip() or reply'),
      L(''),
      L('def speak(text):', 'Make a voice, play it, and move the jaw with its loudness.'),
      L('    subprocess.run(["piper", "--model", "en_US-lessac-medium.onnx", "--output_file", "reply.wav"], input=text.encode())'),
      L('    w = wave.open("reply.wav"); rate = w.getframerate()'),
      L('    samples = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)'),
      L('    player = subprocess.Popen(["aplay", "reply.wav"])', 'Start playing…'),
      L('    for chunk in np.array_split(samples, max(1, len(samples) // (rate // 20))):', '…and every 50 ms of sound…'),
      L('        loud = min(1, np.sqrt(np.mean(chunk.astype(float) ** 2)) / 6000)', '…measure how loud it is (RMS)…'),
      L('        if loud < 0.08: loud = 0', 'Ignore hiss so the jaw doesn\'t buzz.'),
      L('        move(JAW, 90 + 35 * loud); move(NECK_PAN, 90 + 4 * random.uniform(-1, 1)); time.sleep(0.05)', '…open the jaw that much, and sway a little.'),
      L('    player.wait(); move(JAW, 90)'),
      L(''),
      L('while True:'),
      L('    look(); blink(); face("happy")'),
      L('    heard = listen()', '1. Listen.'),
      L('    if not heard: continue', 'Silence? Try again.'),
      L('    face("thinking"); look(110, 70)', 'Look up while thinking, like people do.'),
      L('    mood, words = ask_claude(heard)', '2. Think (with Claude).'),
      L('    face(mood); look()'),
      L('    speak(words)', '3. Talk.'),
    ],
  },
  breaks: [
    { title: 'Jaw jitters while silent', see: 'The jaw buzzes and twitches.', why: 'Background hiss reads as tiny loudness.', fix: 'Ignore anything below a threshold (e.g. loud < 0.08 → 0).' },
    { title: 'Pi reboots when the servos move', see: 'Random restarts.', why: 'A weak adapter: servos + Pi pull more than it can give.', fix: 'A real 5 V 4 A supply and thick power wires.' },
    { title: 'It hears itself', see: 'It answers its own voice.', why: 'Recording while speaking.', fix: 'Only listen after the speaker finishes; mic far from the speaker.' },
    { title: 'Long pauses', see: '4–8 s before it talks.', why: 'Speech recognition + internet + speech synthesis on a small computer.', fix: 'Shorter answers (max_tokens), a faster Claude model, or a Pi 5.' },
  ],
};
