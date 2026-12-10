import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { buck, esp32, horn, lipo2s, mpu6050, oled, pca9685, rocker, servo, ubec } from '../../models/components';
import { box, circleHole, cyl, group, mat } from '../../models/kit';
import { PETG, exXY, rotRectHole } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { L, screenTexture } from './util';

// 17-DOF mini humanoid. Joint order (same as the code):
// 0-4 left leg  (hip roll, hip pitch, knee, ankle pitch, ankle roll)   board A CH0-4
// 5-9 right leg (same)                                                 board A CH5-9
// 10-12 left arm (shoulder pitch, shoulder roll, elbow)                board B CH0-2
// 13-15 right arm (same)                                               board B CH3-5
// 16 neck                                                              board B CH6
const ALU = mat(0xb9bec6, { metal: 0.75, rough: 0.32 });
const SHELL = PETG(0xeceef1), DARK = PETG(0x2a2d33), ACCENT = PETG(0xff7a1a);
const LEG = ['hipRoll', 'hipPitch', 'knee', 'ankPitch', 'ankRoll'] as const;
const ARM = ['shPitch', 'shRoll', 'elbow'] as const;
const JNAME: Record<string, string> = { hipRoll: 'hip (sideways)', hipPitch: 'hip (forward)', knee: 'knee', ankPitch: 'ankle (forward)', ankRoll: 'ankle (sideways)', shPitch: 'shoulder (forward)', shRoll: 'shoulder (out)', elbow: 'elbow' };
const JOINTS: string[] = [...LEG.map(j => j + 'L'), ...LEG.map(j => j + 'R'), ...ARM.map(j => j + 'L'), ...ARM.map(j => j + 'R'), 'neck'];

/** U-shaped aluminium bracket: two cheeks joined by a web, open toward -y. */
function uBracket(len: number, gap: number, w = 26) {
  // each cheek: rounded at the horn end, a 4-hole horn pattern round a centre boss hole, a lightening slot
  const cheek = () => {
    const s = new THREE.Shape(), r = w / 2;
    s.moveTo(-r, -len); s.lineTo(r, -len); s.lineTo(r, -r); s.absarc(0, -r, r, 0, Math.PI, false); s.lineTo(-r, -len);
    s.holes.push(circleHole(0, -r, 2.6));
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2; s.holes.push(circleHole(Math.cos(a) * 6.4, -r + Math.sin(a) * 6.4, 1.1)); }
    const sl = len - w - 14;
    if (sl > 6) s.holes.push(rotRectHole(0, -w - 2 - sl / 2, w * 0.36, sl, 0));
    return exXY(s, 1.4, 0, 0.3);
  };
  const a = new THREE.Mesh(cheek(), ALU), b = new THREE.Mesh(cheek(), ALU);
  a.position.z = gap / 2 + 0.3; b.position.z = -gap / 2 - 1.7;
  for (const m of [a, b]) m.castShadow = m.receiveShadow = true;
  const web = box(w, 2, gap + 4, ALU, [0, -len + 1, 0], 0.6);
  for (const x of [-w / 4, w / 4]) web.add(cyl(1.6, 2.2, mat(0x1a1b1e), [x, 0, 0], 12));
  return group('ubr', a, b, web);
}

type Pose = Partial<Record<string, number>>;   // joint -> radians

export const humanoid: ProjectDef = {
  id: 'humanoid', name: 'Mini humanoid (17 servos)', tagline: 'A 39 cm two-legged humanoid: 17 metal-gear servos, a tilt sensor that knows when it falls, an OLED face, and Claude turning your words into its moves.',
  category: 'Walking robots', level: 'Advanced', time: '4–6 weekends', brain: 'ESP32 + 2 servo boards', sensors: ['IMU (tilt)', 'OLED face', 'Claude on your laptop'],
  honest: 'The simulator plays the moves as smooth keyframes on a flat floor. A real one needs every servo trimmed, and walking needs patient tuning of the sway: expect many falls at first. The Claude replies on the "Ask Claude" button are typical examples, not live calls.',
  howItWorks: [
    'Every joint is one servo: five per leg (two at the hip, a knee, two at the ankle), three per arm and one in the neck. 17 in total.',
    'Two PCA9685 boards make the servo pulses. The ESP32 only sends angles over two I²C wires: legs on board A, arms and head on board B.',
    'Moves are lists of poses (keyframes). The ESP32 glides every joint from one pose to the next. A step is: lean onto one foot (hip and ankle roll), lift and swing the other leg, put it down, lean back.',
    'The tilt sensor (IMU) is read 50 times a second. If the body tips past 35°, the robot stops and goes into a safe crouch instead of thrashing.',
    'You type or say a request on your laptop. Claude picks from a fixed menu of moves (it can never send raw angles) and the laptop sends that move name to the robot over Wi-Fi.',
  ],
  sequence: [['You', 'Laptop', '"say hi to the guests"'], ['Laptop', 'Claude', 'request + the list of allowed moves'], ['Claude', 'Laptop', 'perform(move="wave", times=2)'], ['Laptop', 'ESP32', 'HTTP /move?name=wave'], ['ESP32', 'IMU', 'tilt?'], ['ESP32', 'Servo boards', '17 angles, 50× a second'], ['ESP32', 'Face', 'happy eyes']],
  build: () => {
    const A = new Asm();
    const bot = new THREE.Group(); A.root.add(bot);
    const P = new THREE.Group(); P.position.y = 230; bot.add(P);        // pelvis = hip roll axis height
    const J: Record<string, THREE.Group> = {};
    const axis: Record<string, 'x' | 'y' | 'z'> = {};
    const joint = (parent: THREE.Object3D, name: string, at: [number, number, number], ax: 'x' | 'y' | 'z') => { const g = new THREE.Group(); g.position.set(...at); parent.add(g); J[name] = g; axis[name] = ax; return g; };
    const sv = (parent: THREE.Object3D, key: string, inst: string, at: [number, number, number], X: [number, number, number], Y: [number, number, number], ex: [number, number, number], step: number) => {
      const s = servo('MG996R'); orient(s, X, Y); s.position.set(...at); return A.add(parent, key, s, step, ex, inst);
    };
    const hornOn = (parent: THREE.Object3D, inst: string, at: [number, number, number], X: [number, number, number], Y: [number, number, number], step: number) => {
      const h = horn(20, 0xcfd3d8); orient(h, X, Y); h.position.set(...at); return A.add(parent, 'horn', h, step, [0, 0, 0], inst);
    };

    // ── pelvis and torso (in P, y = 0 is the hip-roll axis) ──
    A.add(P, 'pelvis', group('pelvis', box(64, 14, 100, DARK, [-4, 8, 0], 4)), 1, [0, -20, 0], 'pelvis');
    const torso = group('torso',
      box(4, 112, 104, SHELL, [-36, 72, 0], 2),                          // back
      box(70, 112, 4, SHELL, [0, 72, 52], 2), box(70, 112, 4, SHELL, [0, 72, -52], 2), // sides
      box(70, 4, 104, SHELL, [0, 126, 0], 2),                           // shoulders / top
      box(70, 4, 104, SHELL, [0, 18, 0], 2),                            // floor
    );
    A.add(P, 'torso', torso, 6, [0, 40, 0], 'torso');
    const chest = group('chest', box(4, 104, 100, SHELL, [36, 72, 0], 3), box(1, 40, 60, ACCENT, [38.2, 84, 0], 1), cyl(5, 1.2, DARK, [38.4, 50, 0], 24));
    (chest.children[2] as THREE.Mesh).rotation.z = Math.PI / 2;
    // ── legs ──
    for (const [s, id] of [[-1, 'L'], [1, 'R']] as const) {
      const hr = joint(P, 'hipRoll' + id, [0, 0, s * 34], 'x');
      sv(P, 'mg996r', 'hipRoll' + id, [14, 0, s * 34], [0, 1, 0], [1, 0, 0], [0, 30, s * 20], 2);
      hornOn(hr, 'hornHR' + id, [21.5, 0, 0], [0, -1, 0], [1, 0, 0], 2);
      A.add(hr, 'crossBracket', group('cross', box(8, 26, 40, ALU, [21, -14, 0], 1), box(30, 6, 40, ALU, [6, -24, 0], 1)), 2, [10, -10, 0], 'crossH' + id);
      const hp = joint(hr, 'hipPitch' + id, [0, -24, 0], 'z');
      sv(hp, 'mg996r', 'hipPitch' + id, [0, 0, s * 18.5], [0, -1, 0], [0, 0, s], [0, 0, s * 30], 3);
      hornOn(hr, 'hornHP' + id, [0, -24, s * 26], [-1, 0, 0], [0, 0, s], 3);
      A.add(hp, 'uBracket', uBracket(80, 42), 3, [0, -20, 0], 'thigh' + id);
      const kn = joint(hp, 'knee' + id, [0, -80, 0], 'z');
      sv(kn, 'mg996r', 'knee' + id, [0, 0, s * 18.5], [0, -1, 0], [0, 0, s], [0, 0, s * 30], 4);
      hornOn(hp, 'hornK' + id, [0, -80, s * 26], [1, 0, 0], [0, 0, s], 4);
      A.add(kn, 'uBracket', uBracket(80, 42), 4, [0, -20, 0], 'shin' + id);
      sv(kn, 'mg996r', 'ankPitch' + id, [0, -80, s * 18.5], [0, 1, 0], [0, 0, s], [0, 0, s * 30], 4);
      const ap = joint(kn, 'ankPitch' + id, [0, -80, 0], 'z');
      hornOn(ap, 'hornAP' + id, [0, 0, s * 26], [0, -1, 0], [0, 0, s], 5);
      A.add(ap, 'crossBracket', group('cross', box(26, 8, 48, ALU, [0, -8, 0], 1), box(26, 18, 4, ALU, [0, -18, s * 24], 1)), 5, [0, -10, 0], 'crossA' + id);
      const ar = joint(ap, 'ankRoll' + id, [0, -26, 0], 'x');
      sv(ap, 'mg996r', 'ankRoll' + id, [12, -26, s * 4], [0, 0, -s], [1, 0, 0], [20, 0, 0], 5);
      hornOn(ar, 'hornAR' + id, [19.5, 0, s * 4], [0, 0, -s], [1, 0, 0], 5);
      A.add(ar, 'foot', group('foot', box(104, 5, 62, DARK, [6, -19.5, -s * 2], 2), box(98, 2, 56, mat(0x111214, { rough: 0.95 }), [6, -23, -s * 2], 1), box(6, 16, 40, ALU, [-30, -10, s * 2], 1)), 5, [0, -30, 0], 'foot' + id);
    }
    // ── electronics inside the torso ──
    const bat = lipo2s('2S 7.4V 2200mAh 30C'); orient(bat, [0, 1, 0], [-1, 0, 0]); bat.position.set(-48, 76, 0); A.add(P, 'lipo', bat, 7, [-50, 0, 0], 'lipo');
    const rk = rocker(); orient(rk, [0, 0, 1], [-1, 0, 0]); rk.position.set(-38, 112, -32); A.add(P, 'rocker', rk, 7, [-30, 0, 0], 'rocker');
    const uA = ubec('UBEC 6V 10A'); uA.position.set(0, 26, 22); A.add(P, 'ubec10', uA, 7, [0, 0, 40], 'ubecA');
    const uB = ubec('UBEC 6V 5A'); uB.position.set(0, 26, -22); A.add(P, 'ubec5', uB, 7, [0, 0, -40], 'ubecB');
    const bk = buck(); bk.position.set(-20, 40, 0); A.add(P, 'buck', bk, 7, [0, 20, 0], 'buck');
    const pA = pca9685('0x40'); orient(pA, [1, 0, 0], [0, 0, -1]); pA.position.set(0, 70, 48); A.add(P, 'pca9685', pA, 8, [0, 0, 50], 'pcaA');
    const pB = pca9685('0x41'); orient(pB, [1, 0, 0], [0, 0, 1]); pB.position.set(0, 70, -48); A.add(P, 'pca9685', pB, 8, [0, 0, -50], 'pcaB');
    const es = esp32(); orient(es, [0, 1, 0], [1, 0, 0]); es.position.set(-32, 72, 0); A.add(P, 'esp32', es, 8, [-30, 0, 0], 'esp32');
    const imu = mpu6050(); imu.position.set(6, 22, 0); A.add(P, 'mpu6050', imu, 8, [0, 30, 0], 'mpu');
    A.add(P, 'chest', chest, 11, [50, 0, 0], 'chestPlate');
    // ── arms ──
    for (const [s, id] of [[-1, 'L'], [1, 'R']] as const) {
      sv(P, 'mg996rUp', 'shPitch' + id, [0, 106, s * 58], [0, -1, 0], [0, 0, s], [0, 0, s * 30], 9);
      const sp = joint(P, 'shPitch' + id, [0, 106, s * 66], 'z');
      hornOn(sp, 'hornSP' + id, [0, 0, 0], [0, -1, 0], [0, 0, s], 9);
      A.add(sp, 'crossBracket', group('cross', box(30, 10, 6, ALU, [0, -4, s * 4], 1), box(10, 26, 30, ALU, [10, -18, s * 16], 1)), 9, [0, 0, s * 20], 'crossS' + id);
      const sr = joint(sp, 'shRoll' + id, [0, -20, s * 16], 'x');
      sv(sr, 'mg996rUp', 'shRoll' + id, [8, 0, 0], [0, -1, 0], [1, 0, 0], [0, 0, s * 30], 9);
      A.add(sr, 'uBracket', uBracket(62, 30, 22), 9, [0, -20, 0], 'upperArm' + id);
      const el = joint(sr, 'elbow' + id, [0, -66, 0], 'z');
      sv(el, 'mg996rUp', 'elbow' + id, [0, 0, s * 10], [0, -1, 0], [0, 0, s], [0, 0, s * 30], 10);
      A.add(el, 'hand', group('hand', box(26, 44, 24, DARK, [2, -50, 0], 6), box(10, 22, 8, DARK, [10, -78, 0], 3), box(8, 16, 22, DARK, [-8, -76, 0], 3)), 10, [0, -30, 0], 'hand' + id);
    }
    // ── head ──
    sv(P, 'mg996rUp', 'neck', [-10, 128, 0], [1, 0, 0], [0, 1, 0], [0, 30, 0], 12);
    const nk = joint(P, 'neck', [-10, 136, 0], 'y');
    const head = group('head', box(66, 54, 84, SHELL, [6, 32, 0], 12), box(56, 8, 70, DARK, [6, 2, 0], 3), cyl(2, 18, ALU, [-6, 66, 24], 10), cyl(4.5, 9, ACCENT, [-6, 77, 24], 18));
    A.add(nk, 'head', head, 12, [0, 40, 0], 'headShell');
    const ol = oled(); orient(ol, [0, 0, 1], [1, 0, 0]); ol.position.set(39.5, 34, 0); A.add(nk, 'oled', ol, 12, [30, 0, 0], 'face');
    const face = screenTexture(ol.userData.screen as THREE.Mesh, 128, 64);
    const drawFace = (mood: 'happy' | 'focus' | 'dizzy' | 'think', blink: boolean, t: number) => {
      const { g, tex } = face; g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#8fdcff'; g.strokeStyle = '#8fdcff'; g.lineWidth = 5;
      for (const x of [38, 90]) {
        g.beginPath();
        if (mood === 'dizzy') { g.lineWidth = 4; g.moveTo(x - 10, 18); g.lineTo(x + 10, 38); g.moveTo(x + 10, 18); g.lineTo(x - 10, 38); g.stroke(); continue; }
        if (blink) { g.fillRect(x - 13, 28, 26, 4); continue; }
        if (mood === 'happy') { g.arc(x, 34, 12, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); continue; }
        g.roundRect(x - 11, 14 + (mood === 'think' ? -4 : 0), 22, 26, 7); g.fill();
      }
      if (mood === 'think') for (let k = 0; k < 3; k++) { g.globalAlpha = Math.floor(t * 3) % 3 === k ? 1 : 0.3; g.beginPath(); g.arc(52 + k * 12, 54, 3.5, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
      tex.needsUpdate = true;
    };
    drawFace('happy', false, 0);

    // ── motion ──
    const set = (q: Pose) => { for (const k of JOINTS) { const g = J[k]; if (!g) continue; g.rotation.set(0, 0, 0); g.rotation[axis[k]] = q[k] ?? 0; } };
    const mix = (a: Pose, b: Pose, k: number): Pose => { const o: Pose = {}; for (const j of JOINTS) o[j] = (a[j] ?? 0) * (1 - k) + (b[j] ?? 0) * k; return o; };
    const sm = (x: number) => x * x * (3 - 2 * x);
    // sign helpers: pitch +θ swings a limb forward; roll is mirrored per side
    const leg = (id: 'L' | 'R', hip: number, knee: number, roll = 0): Pose => ({ ['hipPitch' + id]: hip, ['knee' + id]: -knee, ['ankPitch' + id]: knee - hip, ['hipRoll' + id]: roll, ['ankRoll' + id]: -roll });
    const crouch = (d: number): Pose => ({ ...leg('L', d, 2 * d), ...leg('R', d, 2 * d) });
    const STAND: Pose = { ...crouch(0.12), shRollL: 0.12, shRollR: -0.12, elbowL: 0.3, elbowR: 0.3 };
    type Move = { name: string; dur: number; f: (t: number) => Pose; travel?: number; turn?: number };
    const walkPose = (t: number): Pose => {
      const ph = t * Math.PI * 2, sway = 0.13 * Math.sin(ph);
      const liftL = Math.max(0, Math.sin(ph)), liftR = Math.max(0, -Math.sin(ph));
      const swing = 0.22 * Math.cos(ph);
      return { ...STAND, ...leg('L', 0.12 + swing + 0.25 * liftR, 0.24 + 0.5 * liftR, sway), ...leg('R', 0.12 - swing + 0.25 * liftL, 0.24 + 0.5 * liftL, sway), shPitchL: -swing * 0.8, shPitchR: swing * 0.8 };
    };
    const MOVES: Record<string, Move> = {
      stand: { name: 'stand', dur: 1, f: () => STAND },
      wave: { name: 'wave', dur: 3, f: t => { const up = sm(Math.min(1, t * 4)) * sm(Math.min(1, (1 - t) * 4)); return { ...STAND, shPitchR: -0.3 * up, shRollR: -2.5 * up, elbowR: (0.6 + 0.5 * Math.sin(t * 28)) * up, neck: 0.3 * up }; } },
      bow: { name: 'bow', dur: 2.6, f: t => { const k = Math.sin(Math.PI * Math.min(1, t * 1.1)); return { ...STAND, ...leg('L', 0.12 + 0.75 * k, 0.24 + 0.3 * k), ...leg('R', 0.12 + 0.75 * k, 0.24 + 0.3 * k), ankPitchL: -0.12 - 0.15 * k, ankPitchR: -0.12 - 0.15 * k, shPitchL: 0.5 * k, shPitchR: 0.5 * k }; } },
      walk_forward: { name: 'walk_forward', dur: 4, f: t => mix(STAND, walkPose(t * 4), sm(Math.min(1, t * 6, (1 - t) * 6))), travel: 120 },
      turn_left: { name: 'turn_left', dur: 3, f: t => mix(STAND, walkPose(t * 3), sm(Math.min(1, t * 6, (1 - t) * 6))), turn: 0.9 },
      dance: { name: 'dance', dur: 5, f: t => { const b = Math.sin(t * Math.PI * 10), k = sm(Math.min(1, t * 5, (1 - t) * 5)); return mix(STAND, { ...crouch(0.2 + 0.12 * Math.abs(b)), shRollL: 0.4 + 0.8 * Math.max(0, b), shRollR: -0.4 - 0.8 * Math.max(0, -b), elbowL: 1.2, elbowR: 1.2, shPitchL: -0.6, shPitchR: -0.6, neck: 0.4 * b, hipRollL: 0.08 * b, hipRollR: 0.08 * b, ankRollL: -0.08 * b, ankRollR: -0.08 * b }, k); } },
      sit: { name: 'sit', dur: 3, f: t => mix(STAND, { ...crouch(0.95), shPitchL: 0.6, shPitchR: 0.6, elbowL: 0.8, elbowR: 0.8 }, Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.6) },
    };
    const ASK: [string, string, string, number][] = [
      ['"Say hi to the guests"', 'wave', 'Hello everyone!', 2],
      ['"Show some respect to the judges"', 'bow', 'Bowing now.', 1],
      ['"Come over here"', 'walk_forward', 'On my way.', 1],
      ['"Celebrate, we won!"', 'dance', 'Party time!', 1],
      ['"Do a backflip"', 'stand', 'A backflip isn\'t one of my moves, and I\'d fall. I can dance instead!', 1],
    ];
    let cur: Move = MOVES.stand, mt = 0, queue: string[] = [], last: Record<string, number> = {}, x = 0, h = 0, say = '', askI = -1, thinkT = 0, blinkT = 0;
    const start = (n: string) => { cur = MOVES[n] ?? MOVES.stand; mt = 0; };
    const placeRoot = () => { bot.position.set(Math.cos(h) * x, 0, -Math.sin(h) * x); bot.rotation.y = h; };
    const run: RunHooks = {
      controls: [
        { id: 'walk_forward', label: 'Walk', kind: 'button', value: 0 }, { id: 'turn_left', label: 'Turn', kind: 'button', value: 0 },
        { id: 'wave', label: 'Wave', kind: 'button', value: 0 }, { id: 'bow', label: 'Bow', kind: 'button', value: 0 },
        { id: 'dance', label: 'Dance', kind: 'button', value: 0 }, { id: 'sit', label: 'Sit', kind: 'button', value: 0 },
        { id: 'ask', label: 'Ask Claude', kind: 'button', value: 0 },
      ],
      rest: () => { set(STAND); x = h = 0; placeRoot(); cur = MOVES.stand; queue = []; last = {}; say = ''; askI = -1; drawFace('happy', false, 0); },
      frame: ({ dt, t, params }) => {
        for (const k of Object.keys(MOVES).concat('ask')) {
          const v = params[k] ?? 0;
          if (last[k] === undefined) { last[k] = v; continue; }
          if (v !== last[k]) {
            last[k] = v;
            if (k === 'ask') { askI = (askI + 1) % ASK.length; thinkT = 1.2; const [, mv, , n] = ASK[askI]; queue = Array(n).fill(mv); say = ''; }
            else { queue = [k]; thinkT = 0; askI = -1; say = ''; }
          }
        }
        blinkT += dt;
        if (thinkT > 0) { thinkT -= dt; drawFace('think', false, t); set(STAND); return { status: `Claude is choosing a move for ${ASK[askI][0]}…`, load: 0.2 }; }
        if (askI >= 0 && !say) say = ASK[askI][2];
        if (cur.name === 'stand' && queue.length) start(queue.shift()!);
        mt += dt;
        const k = Math.min(1, mt / cur.dur);
        set(cur.f(k));
        if (cur.travel) x += (cur.travel / cur.dur) * dt * (k > 0.1 && k < 0.9 ? 1.25 : 0.4);
        if (cur.turn) h += (cur.turn / cur.dur) * dt;
        if (x > 420) x = 0;
        placeRoot();
        // gentle body lean follows the hips so the sway reads
        P.rotation.x = 0.5 * ((J.hipRollL.rotation.x + J.hipRollR.rotation.x) / 2) * -1;
        const blink = blinkT % 3.4 > 3.25;
        drawFace(cur.name === 'stand' ? 'happy' : 'focus', blink, t);
        if (k >= 1) start('stand');
        const tool = askI >= 0 ? `perform(move="${ASK[askI][1]}"${ASK[askI][3] > 1 ? `, times=${ASK[askI][3]}` : ''})` : '';
        const status = askI >= 0 ? `${ASK[askI][0]} → Claude: ${tool} · "${say}"` : cur.name === 'stand' ? 'Standing · tilt 0° · 17 servos holding' : `Move: ${cur.name.replace('_', ' ')} · ${Math.round(k * 100)}%`;
        return { status, load: cur.name === 'stand' ? 0.35 : cur.name === 'dance' || cur.name === 'walk_forward' ? 1 : 0.6 };
      },
    };
    set(STAND);
    return { asm: A, camera: [520, 360, 420], target: [0, 190, 0], run };
  },
  parts: {
    mg996r: { name: 'MG996R servo (legs)', cat: 'motor', qty: 10, what: 'A strong metal-gear servo: 9–11 kg·cm.', why: 'Legs carry the whole 1.6 kg robot. Small 9 g servos would just sag.', without: 'That joint goes limp and the robot falls.', spot: 'Five per leg, stacked hip to ankle.', specs: [['Torque', '9.4 kg·cm @ 4.8 V, 11 kg·cm @ 6 V'], ['Stall current', '≈ 2.5 A'], ['Weight', '55 g']], amps: 0.01, runAmps: 0.5, peakAmps: 0.9, rail: 'legs', vin: [4.8, 7.2] },
    mg996rUp: { name: 'MG996R servo (arms + neck)', cat: 'motor', qty: 7, what: 'The same servo as the legs.', why: 'One spare type for the whole robot. Arms only lift themselves, so they work much less.', without: 'That arm or the head hangs.', specs: [['Torque', '11 kg·cm @ 6 V']], amps: 0.01, runAmps: 0.2, peakAmps: 0.6, rail: 'arms', vin: [4.8, 7.2] },
    horn: { name: 'Metal disc horn', cat: 'hardware', qty: 17, what: 'Aluminium horn that bolts to the servo spline.', why: 'Plastic horns strip under leg loads.', without: 'Joints slip.' },
    uBracket: { name: 'U bracket (aluminium)', cat: 'hardware', qty: 8, what: 'Bent aluminium bracket from a 17-DOF kit.', why: 'Thighs, shins and upper arms: stiff and light.', without: 'Wobbly legs = wobbly walking.' },
    crossBracket: { name: 'Cross / L bracket', cat: 'hardware', qty: 8, what: 'Aluminium brackets that join two servos at 90°.', why: 'Hip and ankle need two axes at one point.', without: 'Only one axis per joint.' },
    pelvis: { name: 'Pelvis plate', cat: 'printed', what: 'Printed plate that holds both hip-roll servos.', why: 'The legs hang from it.', without: 'No hips.', printed: { material: 'PETG', infill: '40%', time: '2 h' } },
    torso: { name: 'Torso frame', cat: 'printed', what: 'Printed box: back, sides, floor and shoulders.', why: 'Holds boards, battery and the shoulder servos.', without: 'Nowhere for the electronics.', printed: { material: 'PETG', infill: '25%', time: '7 h' } },
    chest: { name: 'Chest plate', cat: 'printed', what: 'Front cover.', why: 'Protects the boards when it falls on its face (it will).', without: 'Boards take the hit.', printed: { material: 'PETG', infill: '20%', time: '2 h 30 m' } },
    foot: { name: 'Foot', cat: 'printed', qty: 2, what: 'Wide printed sole with a rubber pad.', why: 'Feet wider than the hips make standing on one foot possible.', without: 'Falls sideways every step.', printed: { material: 'PETG + TPU pad', infill: '40%', time: '1 h 40 m each' } },
    hand: { name: 'Hand', cat: 'printed', qty: 2, what: 'Simple printed hand.', why: 'Light at the end of the arm = less work for the shoulder.', without: 'Stumps.', printed: { material: 'PETG', infill: '20%', time: '45 m each' } },
    head: { name: 'Head', cat: 'printed', what: 'Printed head with a window for the face.', why: 'Holds the OLED face on the neck servo.', without: 'Headless.', printed: { material: 'PETG', infill: '15%', time: '3 h' } },
    esp32: { logic: 3.3, pinMaxmA: 20, name: 'ESP32 DevKit', cat: 'brain', what: 'Small computer with Wi-Fi.', why: 'Plays the moves, reads the tilt sensor, and listens for commands over Wi-Fi.', without: 'No brain.', amps: 0.12, rail: 'logic', vin: [4.5, 12] },
    pca9685: { logic: 3.3, tol5: true, name: 'PCA9685 servo board', cat: 'brain', qty: 2, what: 'Makes the pulses for 16 servos.', why: '17 servos = two boards: A (0x40) for legs, B (0x41) for arms and head.', without: 'Not enough pulse pins.', specs: [['Addresses', '0x40 and 0x41 (bridge A0 on B)']], amps: 0.006, rail: '3v3' },
    mpu6050: { logic: 3.3, name: 'MPU-6050 tilt sensor', cat: 'sensor', what: 'Feels gravity and rotation.', why: 'Knows when it is falling, and (later) lets you balance actively.', without: 'It keeps thrashing after it falls.', spot: 'Low and central, near the hips: the real balance point.', amps: 0.004, rail: '3v3' },
    oled: { logic: 3.3, name: '0.96" OLED (SSD1306)', cat: 'screen', what: '128 × 64 pixel screen.', why: 'The face: eyes show if it\'s happy, thinking or dizzy.', without: 'No expressions.', amps: 0.02, rail: '3v3' },
    lipo: { name: '2S LiPo 2200 mAh', cat: 'power', what: '7.4 V rechargeable pack.', why: '17 servos pull several amps; this pack gives 20–30 minutes.', without: 'No power.', spot: 'Backpack, high: easy swaps. (Low would balance better.)', specs: [['Voltage', '7.4 V (8.4 full)'], ['Capacity', '2200 mAh'], ['Discharge', '30C']] },
    ubec10: { name: 'UBEC 6 V 10 A (legs)', cat: 'power', what: 'Switching regulator.', why: 'Leg servos alone can pull 9 A when it squats.', without: 'Brown-outs every step.' },
    ubec5: { name: 'UBEC 6 V 5 A (arms)', cat: 'power', what: 'Switching regulator.', why: 'Arms and neck on their own supply, so a leg spike can\'t reset them.', without: 'Shared sags.' },
    buck: { name: 'Buck converter 5 V', cat: 'power', what: 'Small regulator for the brain.', why: 'Clean 5 V, separate from the noisy servo power.', without: 'ESP32 resets when the legs push.' },
    rocker: { name: 'Power switch', cat: 'power', what: 'On/off switch.', why: 'On the back where you can reach it while it walks.', without: 'Unplug the battery every time.' },
  },
  nameOf: inst => {
    const m = inst.match(/^(hipRoll|hipPitch|knee|ankPitch|ankRoll|shPitch|shRoll|elbow)([LR])$/);
    if (m) return `${m[2] === 'L' ? 'Left' : 'Right'} ${JNAME[m[1]]} servo`;
    if (inst === 'neck') return 'Neck servo';
    const side = (c: string) => (c === 'L' ? 'left' : 'right');
    const hn = inst.match(/^horn(HR|HP|K|AP|AR|SP)([LR])$/);
    if (hn) return `Horn, ${side(hn[2])} ${({ HR: 'hip roll', HP: 'hip pitch', K: 'knee', AP: 'ankle pitch', AR: 'ankle roll', SP: 'shoulder' } as Record<string, string>)[hn[1]]}`;
    const cr = inst.match(/^cross([HAS])([LR])$/);
    if (cr) return `${side(cr[2])[0].toUpperCase() + side(cr[2]).slice(1)} ${({ H: 'hip', A: 'ankle', S: 'shoulder' } as Record<string, string>)[cr[1]]} cross bracket`;
    if (inst === 'pcaA') return 'Servo board A (legs, 0x40)';
    if (inst === 'pcaB') return 'Servo board B (arms + head, 0x41)';
    const t = inst.match(/^(thigh|shin|upperArm|foot|hand)([LR])$/);
    if (t) return `${t[2] === 'L' ? 'Left' : 'Right'} ${({ thigh: 'thigh', shin: 'shin', upperArm: 'upper arm', foot: 'foot', hand: 'hand' } as Record<string, string>)[t[1]]}`;
    return null;
  },
  rails: [
    { id: 'batt', name: '2S LiPo 2200 mAh', volts: 7.4, capA: 66, from: '', kind: 'battery', cells: 2, mAh: 2200 },
    { id: 'legs', name: 'Leg servos (UBEC 10 A)', volts: 6, capA: 10, from: 'batt', kind: 'ubec', peakA: 15, vinMax: 26 },
    { id: 'arms', name: 'Arm + neck servos (UBEC 5 A)', volts: 6, capA: 5, from: 'batt', kind: 'ubec', peakA: 7, vinMax: 26 },
    { id: 'logic', name: 'Logic 5 V (buck)', volts: 5, capA: 2, from: 'batt', kind: 'buck', vinMax: 28 },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'logic', kind: 'linear', dropout: 1.1 },
  ],
  wires: [
    { id: 'b-sw', awg: 16, from: 'lipo.+', to: 'rocker.1', color: 'red', carries: 'Battery + (7.4 V)', why: 'The switch cuts everything.', amps: 6, volts: 7.4 },
    { id: 'sw-ua', awg: 16, from: 'rocker.2', to: 'ubecA.IN+', color: 'red', carries: '7.4 V to the legs regulator', why: 'Thick wire: up to 10 A for the legs.', amps: 5, volts: 7.4 },
    { id: 'sw-ub', awg: 18, from: 'rocker.2', to: 'ubecB.IN+', color: 'red', carries: '7.4 V to the arms regulator', why: 'Separate supply for the upper body.', amps: 1.2, volts: 7.4 },
    { id: 'sw-bk', from: 'rocker.2', to: 'buck.IN+', color: 'red', carries: '7.4 V to the logic regulator', why: 'The brain gets its own supply.', amps: 0.1, volts: 7.4 },
    { id: 'g-ua', awg: 16, from: 'lipo.-', to: 'ubecA.IN-', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    { id: 'g-ub', awg: 18, from: 'lipo.-', to: 'ubecB.IN-', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    { id: 'g-bk', from: 'lipo.-', to: 'buck.IN-', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    { id: 'ua-pa', awg: 16, from: 'ubecA.OUT+', to: 'pcaA.T+', color: 'red', carries: '6 V for the 10 leg servos', why: 'Straight to the servo board\'s screw terminal.', avoid: 'The PCA9685 board traces are thin: for long walking sessions run extra wires to the servo rows or use two terminals.', amps: 5, volts: 6 },
    { id: 'ua-pag', awg: 16, from: 'ubecA.OUT-', to: 'pcaA.T-', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    { id: 'ub-pb', awg: 18, from: 'ubecB.OUT+', to: 'pcaB.T+', color: 'red', carries: '6 V for the arm and neck servos', why: 'Their own regulator.', amps: 1.4, volts: 6 },
    { id: 'ub-pbg', awg: 18, from: 'ubecB.OUT-', to: 'pcaB.T-', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0 },
    { id: 'bk-v', from: 'buck.OUT+', to: 'esp32.VIN', color: 'red', carries: '5 V for the ESP32', why: 'VIN feeds its own 3.3 V regulator.', avoid: 'Set the buck to 5.0 V with a meter first.', amps: 0.15, volts: 5 },
    { id: 'bk-g', from: 'buck.OUT-', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'a-v', from: 'esp32.3V3', to: 'pcaA.VCC', color: 'orange', carries: '3.3 V logic for board A', why: 'Chip power only, not servo power.', avoid: 'VCC is not V+.', volts: 3.3, amps: 0.006 },
    { id: 'a-g', from: 'esp32.GND2', to: 'pcaA.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'a-d', from: 'esp32.D21', to: 'pcaA.SDA', color: 'blue', carries: 'I²C data', why: 'One bus for both boards, the IMU and the face.', volts: 3.3 },
    { id: 'a-c', from: 'esp32.D22', to: 'pcaA.SCL', color: 'yellow', carries: 'I²C clock', why: 'Same bus.', volts: 3.3 },
    { id: 'ab-v', from: 'pcaA.VCC_2', to: 'pcaB.VCC', color: 'orange', carries: '3.3 V, passed along', why: 'Daisy-chain header.', volts: 3.3 },
    { id: 'ab-g', from: 'pcaA.GND_2', to: 'pcaB.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'ab-d', from: 'pcaA.SDA_2', to: 'pcaB.SDA', color: 'blue', carries: 'I²C data', why: 'Board B answers at 0x41.', volts: 3.3 },
    { id: 'ab-c', from: 'pcaA.SCL_2', to: 'pcaB.SCL', color: 'yellow', carries: 'I²C clock', why: 'Same clock.', volts: 3.3 },
    { id: 'm-v', from: 'pcaB.VCC_2', to: 'mpu.VCC', color: 'orange', carries: '3.3 V for the IMU', why: 'Same bus, address 0x68.', volts: 3.3 },
    { id: 'm-g', from: 'pcaB.GND_2', to: 'mpu.GND', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'm-d', from: 'pcaB.SDA_2', to: 'mpu.SDA', color: 'blue', carries: 'I²C data', why: 'Tilt readings.', volts: 3.3 },
    { id: 'm-c', from: 'pcaB.SCL_2', to: 'mpu.SCL', color: 'yellow', carries: 'I²C clock', why: 'Same clock.', volts: 3.3 },
    { id: 'o-v', from: 'face.VCC', to: 'esp32.3V3', color: 'orange', carries: '3.3 V for the face', why: 'Runs up the neck with the I²C wires.', volts: 3.3, amps: 0.02 },
    { id: 'o-g', from: 'face.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
    { id: 'o-d', from: 'face.SDA', to: 'esp32.D21', color: 'blue', carries: 'I²C data', why: 'Fourth device on the bus (0x3C).', avoid: 'Leave slack in the neck so turning the head doesn\'t pull the wires.', volts: 3.3 },
    { id: 'o-c', from: 'face.SCL', to: 'esp32.D22', color: 'yellow', carries: 'I²C clock', why: 'Same clock.', volts: 3.3 },
    ...JOINTS.map((j, i): WireDef => ({
      id: 'sv' + i, from: `${j}.plug`, to: i < 10 ? `pcaA.CH${i}` : `pcaB.CH${i - 10}`, color: 'orange',
      carries: j === 'neck' ? 'Neck servo' : `${j.endsWith('L') ? 'Left' : 'Right'} ${JNAME[j.slice(0, -1)]}`,
      why: `Joint ${i} in the code: board ${i < 10 ? 'A' : 'B'}, channel ${i < 10 ? i : i - 10}.`, avoid: 'Brown wire to the GND row.', volts: 6,
    })),
  ],
  steps: [
    { chapter: 'Legs', title: 'Hip-roll servos in the pelvis', say: 'Two MG996Rs bolt into the pelvis plate, shafts pointing forward.', why: 'These tilt each whole leg sideways: that\'s how it shifts weight onto one foot.', careful: 'Centre every servo (1500 µs) before you fit any horn. Do it for all 17 now with a servo tester.', add: ['pelvis', 'hipRollL', 'hipRollR', 'hornHRL', 'hornHRR', 'crossHL', 'crossHR'] },
    { chapter: 'Legs', title: 'Hip-pitch servos and thighs', say: 'A cross bracket turns the axis 90°: the hip-pitch servo hangs below it, and a U-bracket thigh bolts to its horn.', why: 'Two servos at one point = a hip that moves two ways, like yours.', add: ['hipPitchL', 'hipPitchR', 'hornHPL', 'hornHPR', 'thighL', 'thighR'] },
    { chapter: 'Legs', title: 'Knees and shins', say: 'Knee servo at the bottom of each thigh, then the shin bracket.', why: 'Knees do the most work: every squat and step bends them.', add: ['kneeL', 'kneeR', 'hornKL', 'hornKR', 'shinL', 'shinR'] },
    { chapter: 'Legs', title: 'Ankle-pitch servos', say: 'A servo at the bottom of each shin, shaft facing out.', why: 'Keeps the foot flat when the knee bends.', add: ['ankPitchL', 'ankPitchR', 'hornAPL', 'hornAPR', 'crossAL', 'crossAR'] },
    { chapter: 'Legs', title: 'Ankle-roll servos and feet', say: 'The last servo lies along the foot, then the wide feet.', why: 'Ankle roll undoes the hip roll so the foot stays flat while the body leans.', careful: 'Both feet must point straight ahead when the servos are centred.', add: ['ankRollL', 'ankRollR', 'hornARL', 'hornARR', 'footL', 'footR'] },
    { chapter: 'Torso', title: 'Torso frame', say: 'The printed torso bolts onto the pelvis.', why: 'Everything else hangs off it.', add: ['torso'] },
    { chapter: 'Power', title: 'Battery, switch and regulators', say: 'Battery on the back, switch within reach, two UBECs and a buck on the torso floor.', why: 'Three supplies: legs, arms, brain. A leg spike can\'t reset the ESP32.', careful: 'Set the buck to 5.0 V and check both UBECs read 6 V before connecting anything.', add: ['lipo', 'rocker', 'ubecA', 'ubecB', 'buck'], wires: ['b-sw', 'sw-ua', 'sw-ub', 'sw-bk', 'g-ua', 'g-ub', 'g-bk'] },
    { chapter: 'Brain', title: 'Servo boards', say: 'Board A on the right wall, board B on the left. Bridge the A0 pad on board B so it answers at 0x41.', why: 'Two boards on one bus need different addresses.', careful: 'Unbridged, both answer at 0x40 and both legs and arms get the same angles.', add: ['pcaA', 'pcaB'], wires: ['ua-pa', 'ua-pag', 'ub-pb', 'ub-pbg'], code: [[5, 6]] },
    { chapter: 'Brain', title: 'ESP32 and tilt sensor', say: 'ESP32 on the back wall, IMU flat on the torso floor. One I²C bus links all four devices.', why: 'Two wires, four addresses: 0x40, 0x41, 0x68, 0x3C.', add: ['esp32', 'mpu'], wires: ['bk-v', 'bk-g', 'a-v', 'a-g', 'a-d', 'a-c', 'ab-v', 'ab-g', 'ab-d', 'ab-c', 'm-v', 'm-g', 'm-d', 'm-c'], code: [[33, 38], [63, 64]] },
    { chapter: 'Brain', title: 'Plug in the leg servos', say: 'Left leg on board A channels 0–4, right leg on 5–9, hip to ankle.', why: 'The joint order in the code must match the plugs exactly.', careful: 'Label every cable before routing it up the legs.', wires: ['sv0', 'sv1', 'sv2', 'sv3', 'sv4', 'sv5', 'sv6', 'sv7', 'sv8', 'sv9'], code: [[10, 13]] },
    { chapter: 'Arms', title: 'Shoulders and arms', say: 'Shoulder-pitch servos in the torso sides, then shoulder roll, upper arm and elbow.', why: 'Three joints per arm: enough to wave, bow and get up after a fall.', add: ['shPitchL', 'shPitchR', 'hornSPL', 'hornSPR', 'crossSL', 'crossSR', 'shRollL', 'shRollR', 'upperArmL', 'upperArmR', 'elbowL', 'elbowR', 'handL', 'handR'], wires: ['sv10', 'sv11', 'sv12', 'sv13', 'sv14', 'sv15'] },
    { chapter: 'Arms', title: 'Chest plate', say: 'The chest cover closes the torso.', why: 'Humanoids fall on their faces. The plate takes the hit, not the boards.', add: ['chestPlate'] },
    { chapter: 'Head', title: 'Neck, head and face', say: 'Neck servo on top, the head on its horn, and the OLED face wired to the same I²C bus.', why: 'The head turns to "look"; the face shows its mood.', add: ['neck', 'headShell', 'face'], wires: ['sv16', 'o-v', 'o-g', 'o-d', 'o-c'], code: [[39, 46]] },
    { chapter: 'Software', title: 'Trim every joint', say: 'Upload the firmware, then adjust TRIM until it stands straight with every joint at 0°.', why: 'Each servo\'s centre is a few degrees off. Trims fix it in software.', careful: 'Hold it by the torso the first time it powers up. Wrong directions can kick hard.', power: true, code: [[12, 21]] },
    { chapter: 'Software', title: 'Moves', say: 'Moves are keyframe lists. The ESP32 glides between them and checks the tilt sensor every 20 ms.', why: 'Small poses, tested one by one, are how real humanoid moves are made.', power: true, code: [[22, 32], [47, 61]] },
    { chapter: 'Software', title: 'Talk to it through Claude', say: 'Run commander.py on your laptop, type a request, and Claude picks a move from the menu.', why: 'Claude understands what you mean; the robot only ever runs moves you already tested.', careful: 'Keep your API key on the laptop, never on the robot.', power: true, code: [[62, 73]] },
  ],
  code: {
    file: 'humanoid.ino', lines: [
      L('#include <WiFi.h>'),
      L('#include <WebServer.h>', 'Tiny web server: the laptop sends moves as web requests.'),
      L('#include <Adafruit_PWMServoDriver.h>'),
      L('#include <Adafruit_SSD1306.h>'),
      L('Adafruit_PWMServoDriver legs(0x40);', 'Board A: 10 leg servos.'),
      L('Adafruit_PWMServoDriver arms(0x41);', 'Board B: 6 arm servos + neck.'),
      L('Adafruit_SSD1306 face(128, 64, &Wire);'),
      L('WebServer web(80);'),
      L(''),
      L('// 0-4 left leg, 5-9 right leg: hipRoll, hipPitch, knee, anklePitch, ankleRoll', 'Must match where each servo is plugged in.'),
      L('// 10-12 left arm, 13-15 right arm: shoulderPitch, shoulderRoll, elbow; 16 neck'),
      L('const int N = 17;'),
      L('const int DIR[N] = {1,1,1,1,1, -1,-1,-1,-1,-1, 1,1,1, -1,-1,-1, 1};', 'Right-side servos are mirrored, so their angles flip.'),
      L('int TRIM[N] = {0};', 'Per-joint corrections in degrees. Find them with the robot standing.'),
      L('float cur[N];', 'Where every joint is now.'),
      L(''),
      L('void setJoint(int j, float deg) {', 'One joint, in degrees from straight.'),
      L('  cur[j] = deg;'),
      L('  int us = 1500 + (deg * DIR[j] + TRIM[j]) * 10;', '≈ 10 µs per degree on an MG996R.'),
      L('  if (j < 10) legs.writeMicroseconds(j, us); else arms.writeMicroseconds(j - 10, us);'),
      L('}'),
      L('struct Key { float a[N]; int ms; };', 'One pose plus how long to glide to it.'),
      L('bool fallen = false;'),
      L('void glide(const Key &k) {', 'Move every joint smoothly to the next pose.'),
      L('  float from[N]; memcpy(from, cur, sizeof cur);'),
      L('  for (int t = 0; t <= k.ms && !fallen; t += 20) {', 'A new set of angles every 20 ms (50 Hz).'),
      L('    float s = (float)t / k.ms; s = s * s * (3 - 2 * s);', 'Ease in and out: no jerks.'),
      L('    for (int j = 0; j < N; j++) setJoint(j, from[j] + (k.a[j] - from[j]) * s);'),
      L('    checkTilt(); delay(20);'),
      L('  }'),
      L('}'),
      L('void play(const Key *m, int n) { for (int i = 0; i < n && !fallen; i++) glide(m[i]); }'),
      L('float tilt() {', 'Angle from upright, from the MPU-6050 accelerometer.'),
      L('  Wire.beginTransmission(0x68); Wire.write(0x3B); Wire.endTransmission(false);'),
      L('  Wire.requestFrom(0x68, 6); int16_t ax = Wire.read() << 8 | Wire.read(), ay = Wire.read() << 8 | Wire.read(), az = Wire.read() << 8 | Wire.read();'),
      L('  return degrees(acos(constrain(ay / sqrt((float)ax * ax + (float)ay * ay + (float)az * az), -1.0, 1.0)));', 'Mounted with Y up: 0° = standing.'),
      L('}'),
      L('void checkTilt() { if (tilt() > 35) { fallen = true; showFace(2); } }', 'Past 35°: stop the move.'),
      L('void showFace(int mood) {', '0 happy, 1 focused, 2 dizzy.'),
      L('  face.clearDisplay();'),
      L('  for (int x : {38, 90}) {'),
      L('    if (mood == 2) { face.drawLine(x - 9, 18, x + 9, 38, 1); face.drawLine(x + 9, 18, x - 9, 38, 1); }'),
      L('    else face.fillRoundRect(x - 11, mood ? 14 : 22, 22, mood ? 26 : 12, 6, 1);'),
      L('  }'),
      L('  face.display();'),
      L('}'),
      L('#include "moves.h"', 'The keyframes: STAND, WAVE, BOW, WALK… (moves.h, below this file).'),
      L('void doMove(String name, int times) {'),
      L('  fallen = false; showFace(1);'),
      L('  for (int r = 0; r < times && !fallen; r++) {'),
      L('    if (name == "wave") play(WAVE, WAVE_N);'),
      L('    else if (name == "bow") play(BOW, BOW_N);'),
      L('    else if (name == "walk_forward") play(WALK, WALK_N);'),
      L('    else if (name == "turn_left") play(TURN_L, TURN_L_N);'),
      L('    else if (name == "dance") play(DANCE, DANCE_N);'),
      L('    else if (name == "sit") play(SIT, SIT_N);'),
      L('  }'),
      L('  if (fallen) play(CROUCH, CROUCH_N);', 'Fell: curl up instead of flailing.'),
      L('  else play(STAND, STAND_N);'),
      L('  showFace(fallen ? 2 : 0);'),
      L('}'),
      L('void setup() {'),
      L('  Wire.begin(21, 22); Wire.setClock(400000);', 'Fast I²C: 17 angles every 20 ms.'),
      L('  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0); Wire.endTransmission();', 'Wake the IMU.'),
      L('  for (auto *b : {&legs, &arms}) { b->begin(); b->setOscillatorFrequency(27000000); b->setPWMFreq(50); }'),
      L('  face.begin(SSD1306_SWITCHCAPVCC, 0x3C); showFace(0);'),
      L('  play(STAND, STAND_N);', 'Stand up slowly.'),
      L('  WiFi.begin("your-wifi", "password");', 'Same network as your laptop.'),
      L('  while (WiFi.status() != WL_CONNECTED) delay(200);'),
      L('  web.on("/move", [] { doMove(web.arg("name"), max(1L, web.arg("times").toInt())); web.send(200, "text/plain", fallen ? "fell" : "ok"); });', 'GET /move?name=wave&times=2'),
      L('  web.begin();'),
      L('}'),
      L('void loop() { web.handleClient(); }'),
    ],
  },
  extra: [
  {
    file: 'moves.h', where: 'the ESP32 (next to humanoid.ino)', lines: [
      L('// Angles in degrees from straight. Order: L leg (hipRoll, hipPitch, knee, anklePitch, ankleRoll),', 'Starting values: every robot needs its own tuning.'),
      L('// R leg (same), L arm (shoulderPitch, shoulderRoll, elbow), R arm (same), neck. Last number = glide time in ms.'),
      L('#define LEGS_STAND 0, 7, 14, -7, 0,   0, 7, 14, -7, 0', 'Knees slightly bent: a locked-straight leg can\'t absorb a wobble.'),
      L('#define ARMS_REST  0, 7, 17,   0, 7, 17'),
      L('#define LEN(a) (int)(sizeof(a) / sizeof(a[0]))'),
      L(''),
      L('const Key STAND[] = { {{LEGS_STAND, ARMS_REST, 0}, 600} };'),
      L('const Key CROUCH[] = { {{0, 50, 100, -50, 0,  0, 50, 100, -50, 0,  30, 10, 60,  30, 10, 60, 0}, 500} };', 'Safe pose after a fall: low, arms in.'),
      L('const Key SIT[] = { {{0, 55, 110, -55, 0,  0, 55, 110, -55, 0,  35, 7, 45,  35, 7, 45, 0}, 1200}, {{LEGS_STAND, ARMS_REST, 0}, 1200} };'),
      L('const Key BOW[] = {'),
      L('  {{0, 45, 20, -25, 0,  0, 45, 20, -25, 0,  30, 7, 17,  30, 7, 17, 0}, 800},', 'Lean from the hips; ankles push back to keep weight over the feet.'),
      L('  {{LEGS_STAND, ARMS_REST, 0}, 800} };'),
      L('const Key WAVE[] = {'),
      L('  {{LEGS_STAND, 0, 7, 17,  -20, 140, 40, 15}, 500},', 'Right arm up and out, head turns to the guests.'),
      L('  {{LEGS_STAND, 0, 7, 17,  -20, 140, 80, 15}, 250},'),
      L('  {{LEGS_STAND, 0, 7, 17,  -20, 140, 40, 15}, 250},'),
      L('  {{LEGS_STAND, 0, 7, 17,  -20, 140, 80, 15}, 250},'),
      L('  {{LEGS_STAND, ARMS_REST, 0}, 500} };'),
      L('const Key WALK[] = {', 'One full step cycle: lean, lift, swing, land, then the other side.'),
      L('  {{ 8, 7, 14, -7, -8,   8, 7, 14, -7, -8,  ARMS_REST, 0}, 300},', 'Lean right: both hip rolls one way, both ankle rolls the other.'),
      L('  {{ 8, 22, 44, -22, -8,  8, 7, 14, -7, -8,  -10, 7, 17,  10, 7, 17, 0}, 250},', 'Lift the left leg (more hip and knee).'),
      L('  {{ 0, 2, 14, 12, 0,    0, 12, 14, -26, 0,  ARMS_REST, 0}, 250},', 'Put it down ahead, shift back to the middle.'),
      L('  {{-8, 7, 14, -7, 8,   -8, 7, 14, -7, 8,   ARMS_REST, 0}, 300},', 'Lean left.'),
      L('  {{-8, 7, 14, -7, 8,   -8, 22, 44, -22, 8,  10, 7, 17,  -10, 7, 17, 0}, 250},', 'Lift the right leg.'),
      L('  {{ 0, 12, 14, -26, 0,  0, 2, 14, 12, 0,    ARMS_REST, 0}, 250} };'),
      L('const Key TURN_L[] = {', 'Same rhythm, but the hips twist using small opposite pitches.'),
      L('  {{ 8, 7, 14, -7, -8,   8, 7, 14, -7, -8,  ARMS_REST, 0}, 300},'),
      L('  {{ 8, 18, 36, -18, -8,  8, 0, 14, 0, -8,  ARMS_REST, 0}, 300},'),
      L('  {{-8, 0, 14, 0, 8,    -8, 18, 36, -18, 8,  ARMS_REST, 0}, 300},'),
      L('  {{LEGS_STAND, ARMS_REST, 0}, 300} };'),
      L('const Key DANCE[] = {'),
      L('  {{ 6, 15, 30, -15, -6,  6, 15, 30, -15, -6,  -40, 60, 70,  -40, 20, 70,  20}, 300},'),
      L('  {{-6, 15, 30, -15, 6,  -6, 15, 30, -15, 6,   -40, 20, 70,  -40, 60, 70, -20}, 300},'),
      L('  {{ 6, 15, 30, -15, -6,  6, 15, 30, -15, -6,  -40, 60, 70,  -40, 20, 70,  20}, 300},'),
      L('  {{LEGS_STAND, ARMS_REST, 0}, 500} };'),
      L('const int STAND_N = LEN(STAND), CROUCH_N = LEN(CROUCH), SIT_N = LEN(SIT), BOW_N = LEN(BOW), WAVE_N = LEN(WAVE),'),
      L('          WALK_N = LEN(WALK), TURN_L_N = LEN(TURN_L), DANCE_N = LEN(DANCE);'),
    ],
  },
  {
    file: 'commander.py', where: 'your laptop (Python 3, with an Anthropic API key)', lines: [
      L('import anthropic, requests', 'pip install anthropic requests'),
      L(''),
      L('ROBOT = "192.168.1.50"', 'The IP the ESP32 prints on its serial monitor.'),
      L('MOVES = ["stand", "wave", "bow", "walk_forward", "turn_left", "dance", "sit"]', 'The ONLY things Claude can ask for. Each one was tested by you.'),
      L('client = anthropic.Anthropic()', 'Reads ANTHROPIC_API_KEY from your environment.'),
      L(''),
      L('tools = [{', 'Tool use: Claude replies with structured "call this function" blocks.'),
      L('    "name": "perform",'),
      L('    "description": "Make the robot do one of its built-in moves.",'),
      L('    "input_schema": {"type": "object", "properties": {'),
      L('        "move": {"type": "string", "enum": MOVES},', 'enum = it must pick from the menu.'),
      L('        "times": {"type": "integer", "minimum": 1, "maximum": 3}},'),
      L('        "required": ["move"]},'),
      L('}]'),
      L('SYSTEM = ("You control a small humanoid robot on a table. Use the perform tool for physical requests. "', 'Tells Claude what it is and what it can\'t do.'),
      L('          "If a request isn\'t possible with these moves, say so briefly and offer the closest move.")'),
      L(''),
      L('while True:'),
      L('    text = input("you> ")', 'Type a request. (Swap in speech-to-text later, like the talking head.)'),
      L('    msg = client.messages.create(model="claude-sonnet-5-5", max_tokens=300,'),
      L('                                 system=SYSTEM, tools=tools, messages=[{"role": "user", "content": text}])'),
      L('    for block in msg.content:', 'A reply can mix text and tool calls.'),
      L('        if block.type == "text": print("robot>", block.text)'),
      L('        elif block.type == "tool_use":'),
      L('            r = requests.get(f"http://{ROBOT}/move", params=block.input, timeout=30)', 'Waits until the move finishes.'),
      L('            print("robot did", block.input, "->", r.text)'),
    ],
  }],
  checks: () => [
    { level: 'ok', title: 'Leg servo torque', detail: 'Standing on one foot, the ankle and hip-roll servos hold the whole 1.6 kg about 3–4 cm off their axis: ≈ 6 kg·cm. An MG996R gives ≈ 11 kg·cm at 6 V, so there\'s roughly 2× margin. That\'s why 9 g servos can\'t do this.', math: '1.6 kg × 3.5 cm ≈ 5.6 kg·cm  <  11 kg·cm' },
    { level: 'warn', title: 'Knee stall during deep squats', detail: 'A deep crouch puts ≈ 9 kg·cm on each knee and can pull close to stall current (2.5 A each). Keep squats shallow, or use 20 kg·cm servos (DS3218) for the knees.', math: '1.6 kg / 2 legs × ~11 cm lever ≈ 8.8 kg·cm per knee' },
  ],
  breaks: [
    { title: 'Falls sideways when it lifts a foot', see: 'It tips over the moment one foot leaves the floor.', why: 'Not enough sideways lean before lifting: the weight isn\'t over the standing foot yet.', fix: 'More hip/ankle roll in the "lean" keyframe, and pause there 100–200 ms before lifting.' },
    { title: 'Resets mid-move', see: 'Face goes blank and it collapses.', why: 'Servo current sags the battery; the ESP32 browns out.', fix: 'Charge the pack, keep the brain on its own buck, add a 1000 µF capacitor at each servo board\'s terminal.' },
    { title: 'One leg moves the wrong way', see: 'A joint bends backwards.', why: 'That servo is mirrored but its DIR entry isn\'t.', fix: 'Flip that joint\'s sign in DIR[].' },
    { title: 'Claude picks a move you didn\'t expect', see: 'You asked to "jump" and it danced.', why: 'It can only choose from the menu, so it picked the closest one.', fix: 'That\'s the safety design working. Add a new tested move to MOVES and moves.h if you want more.' },
  ],
};
