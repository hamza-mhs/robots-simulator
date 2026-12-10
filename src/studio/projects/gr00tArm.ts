import * as THREE from 'three';
import { Asm, orient } from '../../models/assembly';
import { box, cable, cyl, group, label, mat, pins } from '../../models/kit';
import { ic, passives, usbPort } from '../../models/detail';
import { PETG } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { L } from './util';

// SO-101-style arm (6 × Feetech STS3215 bus servos) + leader arm + two cameras + a MacBook (model served from a rented GPU),
// running a fine-tuned NVIDIA Isaac GR00T N1.6 policy. Workflow follows the LeRobot docs and
// Seeed Studio's "Fine-tune GR00T N1.6 for LeRobot SO-101 Arm and Deploy on AGX Orin" guide.
const PLA = PETG(0xf3f1ec), PLA2 = PETG(0x2c2e33), BLACK = mat(0x151619, { rough: 0.5 });
const J = ['pan', 'lift', 'elbow', 'wrist', 'roll', 'grip'] as const;
const JN: Record<string, string> = { pan: 'shoulder pan', lift: 'shoulder lift', elbow: 'elbow', wrist: 'wrist flex', roll: 'wrist roll', grip: 'gripper' };

/** STS3215 serial bus servo (≈ 45 × 25 × 35 mm). Shaft axis at origin pointing +Y, top at y = 0, case toward +X. */
function sts(color = 0x1a1b1e) {
  const m = mat(color, { rough: 0.45 });
  const g = group('sts3215', box(45.2, 35, 24.7, m, [10.6, -17.5, 0], 1.6), box(45.6, 0.3, 25.1, mat(0x050505), [10.6, -8, 0]),
    cyl(9, 2.2, m, [0, 1.1, 0], 32), cyl(10.5, 2.4, mat(0xc9ccd1, { metal: 0.7, rough: 0.3 }), [0, 3.4, 0], 32));
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2 + Math.PI / 4; g.add(cyl(1, 0.4, mat(0x111111), [Math.cos(a) * 6.5, 4.7, Math.sin(a) * 6.5], 10)); }
  for (const z of [-6, 6]) g.add(box(5, 6.5, 7.5, mat(0xeeeeea, { rough: 0.6 }), [33.5, -27, z], 0.5));
  const l = label('FEETECH\nSTS3215', 26, 14, { fg: '#e8e8e8', size: 3.2 }); l.position.set(12, -18, 12.4); g.add(l);
  return pins(g, { bus: [36, -27, 0] });
}
function busAdapter() {
  const g = group('busAdapter', box(42, 1.6, 32, mat(0x16467a, { rough: 0.5 }), [0, 0.8, 0], 0.6));
  g.add(ic(7, 7, 20, [-6, 1.6, 2], 'CH343'), passives(-18, -12, 18, 12, 1.6, 14, 4), usbPort('c', [-21, 1.6, 0]));
  for (const z of [-8, 0, 8]) g.add(box(7, 6, 6, mat(0xeeeeea, { rough: 0.6 }), [14, 4.6, z], 0.4));
  g.add(box(8, 8, 10, mat(0x1f8a3a, { rough: 0.6 }), [4, 5.6, -11], 0.5));
  return pins(g, { USB: [-23, 3, 0], 'V+': [2, 9.6, -13], GND: [6, 9.6, -13], BUS: [18, 4.6, 0] });
}
/** 14" MacBook (Apple Silicon), lid open about 110°. Origin = bottom centre. */
function macbook() {
  const AL = mat(0xc9ccd1, { metal: 0.6, rough: 0.35 }), DK = mat(0x111214, { rough: 0.3 });
  const g = group('macbook', box(312, 15.5, 221, AL, [0, 7.75, 0], 6));
  g.add(box(270, 0.6, 104, mat(0x1b1c1f, { rough: 0.6 }), [0, 15.8, -42], 2), box(150, 0.4, 92, mat(0xb9bcc1, { metal: 0.5, rough: 0.25 }), [0, 15.7, 55], 3));
  const lid = new THREE.Group(); lid.position.set(0, 15.5, -110.5); lid.rotation.x = -(110 - 90) * Math.PI / 180;
  lid.add(box(312, 221, 6, AL, [0, 110.5, -3], 6), box(296, 196, 0.4, DK, [0, 114, 0.3], 2));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(290, 186), new THREE.MeshBasicMaterial({ color: 0x0b1020 })); scr.position.set(0, 114, 0.6); lid.add(scr); g.userData.screen = scr;
  g.add(lid);
  for (const z of [-60, -30]) g.add(box(2, 3.4, 8.6, DK, [-156.5, 6, z], 1));
  return pins(g, { USBC1: [-158, 6, -60], USBC2: [-158, 6, -30] });
}
/** USB-C hub with four USB-A ports. Origin = bottom centre. */
function usbHub() {
  const g = group('usbHub', box(90, 11, 30, mat(0x5b5f66, { metal: 0.5, rough: 0.4 }), [0, 5.5, 0], 4));
  for (let i = 0; i < 4; i++) g.add(box(13, 5.5, 2, mat(0x101012), [-30 + i * 20, 5.5, 15.1]));
  g.add(cable([[-45, 5.5, 0], [-60, 4, 0], [-72, 3, -8]], [0x2a2b2f], 1.8));
  return pins(g, { USB1: [-30, 5.5, 16], USB2: [-10, 5.5, 16], USB3: [10, 5.5, 16], USB4: [30, 5.5, 16], IN: [-72, 3, -8] });
}
function usbCam(small = false) {
  const s = small ? 0.6 : 1;
  const g = group('usbCam', box(34 * s, 22 * s, 20 * s, BLACK, [0, 0, 0], 4 * s), cyl(7 * s, 3 * s, mat(0x0a0a0a, { rough: 0.15 }), [0, 0, 11.5 * s], 24));
  (g.children[1] as THREE.Mesh).rotation.x = Math.PI / 2;
  g.add(cyl(4 * s, 1, mat(0x2a3a6a, { rough: 0.05, metal: 0.5 }), [0, 0, 13.2 * s], 20)); (g.children[2] as THREE.Mesh).rotation.x = Math.PI / 2;
  return pins(g, { USB: [0, -11 * s, -8 * s] });
}
function psu(text: string, w = 90) {
  const g = group('psu', box(w, 30, 50, mat(0x1a1a1c, { rough: 0.7 }), [0, 15, 0], 4));
  const l = label(text, w * 0.8, 16, { fg: '#cfcfcf', size: 3.6 }); l.position.set(0, 30.1, 0); g.add(l);
  return pins(g, { '+': [w / 2 + 6, 10, -4], '-': [w / 2 + 6, 10, 4], OUT: [w / 2 + 6, 10, 0] });
}

type Q = Record<(typeof J)[number], number>;

export const gr00tArm: ProjectDef = {
  id: 'gr00t-arm', name: 'Robot arm with a robot brain model (NVIDIA GR00T)', tagline: 'You show it a task 50 times with a second "leader" arm. NVIDIA\'s GR00T N1.6 model learns from those demos, then the arm does it by itself from what its cameras see.',
  category: 'AI robots', level: 'Advanced', time: '2 weekends + training', brain: 'MacBook (Apple Silicon) + GR00T N1.6 on a rented GPU', sensors: ['Wrist camera', 'Front camera', '6 joint encoders'],
  honest: 'The simulator plays a scripted pick-and-place; it doesn\'t run GR00T. GR00T needs an NVIDIA GPU: fine-tuning needs more than 48 GB of GPU memory, so you rent one by the hour, and the simplest way to run the result is to keep that GPU serving the model while your MacBook runs the arm and cameras. Running it on the Mac itself is only possible through an unofficial community port to Apple\'s MLX (GR00T N1.7, about 420 ms per action chunk, ~10.4 GB of memory, non-commercial licence): it works for a slow arm, but NVIDIA doesn\'t support it. First policies often miss: more, and more varied, demos fix most of it.',
  howItWorks: [
    'The arm is an SO-101: six Feetech STS3215 "bus servos" on one daisy-chained cable. Each servo has an ID and reports its exact angle back.',
    'A second, lighter **leader** arm is your controller. You move it by hand and the follower copies it. While you do, both cameras and all six angles are recorded 30 times a second.',
    'After about 50 recorded demos, you fine-tune **GR00T N1.6**, NVIDIA\'s open robot foundation model (3 billion parameters), on a rented GPU. It already knows a lot about objects and arms; your demos teach it this arm and this task.',
    'A policy server runs the model on the rented GPU. The MacBook runs the client: each time, it sends both camera images, the six angles and your instruction in words, and gets back the next eight joint targets (an "action chunk").',
    'The client sends those targets to the arm, reads new images, and asks again. Seeing, deciding and moving in a loop: that is what "vision-language-action model" means.',
  ],
  pipeline: [
    { title: 'Build two arms', where: 'your desk', what: 'A follower (all STS3215, 1/345 gears) and a leader (mixed gear ratios so it moves easily by hand). Calibrate both.' },
    { title: 'Record demos', where: 'your MacBook', what: 'Teleoperate with the leader arm. LeRobot saves camera video and angles. Start with 50 episodes, 10 per object position.', real: 'LeRobot\'s own advice: at least 50 episodes, and don\'t add variety too fast.' },
    { title: 'Fine-tune GR00T', where: 'rented cloud GPU', what: 'launch_finetune.py starts from nvidia/GR00T-N1.6-3B and trains on your dataset with the NEW_EMBODIMENT tag.', real: 'Needs more than 48 GB of GPU memory. A home RTX card is usually not enough.' },
    { title: 'Deploy', where: 'GPU server + your MacBook', what: 'run_gr00t_server.py on the GPU loads your checkpoint; on the Mac, eval_so100.py streams cameras + angles to it over the network and drives the arm.', real: 'A Jetson AGX Orin next to the robot is the official offline option. On a Mac alone, only an unofficial MLX port (N1.7) exists.' },
    { title: 'Optional: simulate', where: 'RTX PC with Isaac Sim / Isaac Lab', what: 'A digital twin of the arm to test safely or create extra synthetic training data.', real: 'A separate, bigger project: Isaac Sim needs a strong NVIDIA RTX GPU; it doesn\'t run on a Mac.' },
  ],
  sequence: [['Cameras', 'Client', 'wrist + front images'], ['Arm', 'Client', '6 joint angles'], ['Client', 'GR00T server', 'images + angles + "put the cube in the bowl"'], ['GR00T server', 'Client', 'next 8 joint targets'], ['Client', 'Arm', 'one target per tick, then ask again']],
  build: () => {
    const A = new Asm();
    const desk = new THREE.Group(); A.root.add(desk);
    // ── follower arm ──
    const arm = (parent: THREE.Object3D, at: [number, number, number], pre: string, leader: boolean) => {
      const g: Record<string, THREE.Group> = {};
      const base = new THREE.Group(); base.position.set(...at); parent.add(base);
      const S = (key: string) => (leader ? key + 'L' : key);
      A.add(base, S('baseShell'), group('base', box(84, 14, 84, PLA, [0, 7, 0], 4), box(66, 34, 52, PLA, [0, 31, 0], 6), box(24, 10, 84, PLA2, [-46, 5, 0], 2)), 1, [0, -30, 0], pre + 'base');
      const sv = (p: THREE.Object3D, j: string, at2: [number, number, number], X: [number, number, number], Y: [number, number, number], ex: [number, number, number], step: number) => {
        const s = sts(leader ? 0x2a2b2f : 0x1a1b1e); orient(s, X, Y); s.position.set(...at2); return A.add(p, leader ? 'sts3215L' : 'sts3215', s, step, ex, pre + j);
      };
      sv(base, 'pan', [0, 48, 0], [-1, 0, 0], [0, 1, 0], [0, 40, 0], 1);
      const pan = new THREE.Group(); pan.position.set(0, 53, 0); base.add(pan); g.pan = pan;
      A.add(pan, S('shoulder'), group('sh', box(40, 8, 56, PLA, [0, 4, 0], 3), box(36, 54, 6, PLA, [0, 30, 28], 2), box(36, 54, 6, PLA, [0, 30, -28], 2)), 2, [0, 20, 0], pre + 'shoulder');
      sv(pan, 'lift', [0, 46, 14], [0, -1, 0], [0, 0, 1], [0, 0, 40], 2);
      const lift = new THREE.Group(); lift.position.set(0, 46, 0); pan.add(lift); g.lift = lift;
      A.add(lift, S('upperArm'), group('ua', box(30, 116, 8, PLA, [0, 58, 23], 3), box(30, 116, 8, PLA, [0, 58, -23], 3), box(26, 40, 40, PLA, [0, 60, 0], 4)), 3, [0, 0, 30], pre + 'upperArm');
      sv(lift, 'elbow', [0, 116, 14], [0, -1, 0], [0, 0, 1], [0, 0, 40], 3);
      const elbow = new THREE.Group(); elbow.position.set(0, 116, 0); lift.add(elbow); g.elbow = elbow;
      A.add(elbow, S('forearm'), group('fa', box(28, 135, 8, PLA, [0, 67, 22], 3), box(28, 135, 8, PLA, [0, 67, -22], 3)), 4, [0, 0, 30], pre + 'forearm');
      sv(elbow, 'wrist', [0, 135, 14], [0, -1, 0], [0, 0, 1], [0, 0, 40], 4);
      const wrist = new THREE.Group(); wrist.position.set(0, 135, 0); elbow.add(wrist); g.wrist = wrist;
      A.add(wrist, S('wristLink'), group('wl', box(34, 30, 34, PLA, [0, 26, 0], 4)), 5, [0, 20, 0], pre + 'wristLink');
      sv(wrist, 'roll', [0, 55, 0], [0, 0, 1], [0, 1, 0], [0, 30, 0], 5);
      const roll = new THREE.Group(); roll.position.set(0, 60, 0); wrist.add(roll); g.roll = roll;
      A.add(roll, S('gripper'), group('gr', box(46, 10, 40, PLA, [0, 5, 0], 3), box(10, 78, 18, PLA, [-16, 48, 0], 3), box(4, 20, 14, PLA2, [-10, 82, 0], 1.5)), 5, [0, 30, 0], pre + 'gripperBody');
      sv(roll, 'grip', [6, 14, 14], [0, 0, -1], [1, 0, 0], [30, 0, 0], 5);
      const grip = new THREE.Group(); grip.position.set(12, 14, 0); roll.add(grip); g.grip = grip;
      A.add(grip, S('jaw'), group('jaw', box(8, 74, 16, PLA, [6, 38, 0], 3), box(4, 20, 14, PLA2, [0, 70, 0], 1.5)), 5, [20, 0, 0], pre + 'jaw');
      const tip = new THREE.Object3D(); tip.position.set(-4, 86, 0); roll.add(tip);
      if (!leader) { const wc = usbCam(true); orient(wc, [0, 1, 0], [-1, 0, 0]); wc.position.set(-26, 30, 0); A.add(roll, 'usbCam', wc, 7, [-30, 0, 0], 'wristCam'); }
      return { g, tip, base };
    };
    const F = arm(desk, [0, 0, 0], '', false);
    const Ld = arm(desk, [-40, 0, -250], 'L', true);
    // ── electronics ──
    const adF = busAdapter(); adF.position.set(-90, 0, 50); A.add(desk, 'busAdapter', adF, 6, [0, 30, 20], 'adapter');
    const adL = busAdapter(); adL.position.set(-120, 0, -200); A.add(desk, 'busAdapter', adL, 6, [0, 30, -20], 'adapterL');
    const p12 = psu('12 V 5 A', 80); p12.position.set(-200, 0, 70); A.add(desk, 'psu12', p12, 6, [-40, 0, 0], 'psu12');
    const fc = usbCam(); fc.rotation.y = -Math.PI / 2 - 0.35; fc.position.set(330, 120, 120);
    A.add(desk, 'tripod', group('tripod', cyl(3, 108, BLACK, [330, 54, 120], 10), cyl(22, 3, BLACK, [330, 1.5, 120], 24)), 7, [40, 0, 0], 'tripod');
    A.add(desk, 'usbCam', fc, 7, [40, 30, 0], 'frontCam');
    const mb = macbook(); mb.position.set(-330, 0, 40); mb.rotation.y = Math.PI / 2; A.add(desk, 'macbook', mb, 8, [-40, 40, 0], 'mac');
    const hub = usbHub(); hub.position.set(-200, 0, 10); hub.rotation.y = Math.PI / 2; A.add(desk, 'usbHub', hub, 8, [-30, 20, 0], 'hub');
    const pd = psu('USB-C 70 W', 60); pd.position.set(-330, 0, -190); A.add(desk, 'pdAdapter', pd, 8, [-40, 0, 0], 'pd');
    // your hand on the leader arm while recording (shown only then)
    const hand = new THREE.Group(); hand.add(box(22, 60, 70, mat(0xe0b494, { rough: 0.7 }), [0, 0, 0], 10)); hand.visible = false;

    // ── poses (FK decides where the cube and bowl go, so the gripper really meets them) ──
    const setQ = (arm2: typeof F, q: Q) => { arm2.g.pan.rotation.y = q.pan; arm2.g.lift.rotation.z = q.lift; arm2.g.elbow.rotation.z = q.elbow; arm2.g.wrist.rotation.z = q.wrist; arm2.g.roll.rotation.y = q.roll; arm2.g.grip.rotation.z = -q.grip; };
    const HOME: Q = { pan: 0, lift: 0.25, elbow: -1.95, wrist: -0.9, roll: 0, grip: 0.1 };
    const pick = (pan: number, h: number): Q => ({ pan, lift: -0.35, elbow: -1.55 + h * 0.3, wrist: -1.24 - h * 0.3, roll: 0, grip: 0.55 });
    const PLACE: Q = { pan: 1.0, lift: -0.5, elbow: -1.25, wrist: -1.25, roll: 0, grip: 0.08 };
    const tipAt = (q: Q) => { setQ(F, q); A.root.updateMatrixWorld(true); return F.tip.getWorldPosition(new THREE.Vector3()); };
    const props = new THREE.Group();
    const cubeP = tipAt(pick(-0.55, 0)); const bowlP = tipAt(PLACE);
    const cube = box(26, 26, 26, mat(0xe2483d, { rough: 0.5 }), [0, 0, 0], 2); cube.castShadow = true;
    const cubeHome = new THREE.Vector3(cubeP.x, 13, cubeP.z); cube.position.copy(cubeHome); props.add(cube);
    const bowlG = new THREE.Group(); bowlG.position.set(bowlP.x, 0, bowlP.z); props.add(bowlG);
    const bowlGeo = new THREE.CylinderGeometry(52, 36, 34, 40, 1, true); const bowl = new THREE.Mesh(bowlGeo, mat(0x3a7bd5, { rough: 0.4 })); (bowl.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; bowl.position.y = 17; bowl.castShadow = true;
    bowlG.add(bowl, cyl(36, 3, mat(0x3a7bd5, { rough: 0.4 }), [0, 1.5, 0], 40));
    const mat2 = new THREE.Mesh(new THREE.BoxGeometry(520, 1, 380), mat(0x26282c, { rough: 0.95 })); mat2.position.set(120, -0.6, 0); mat2.receiveShadow = true; props.add(mat2);
    setQ(F, HOME); setQ(Ld, HOME);

    // keyframes: [time, pose, event]
    const above = pick(-0.55, 1), at = pick(-0.55, 0), shut = { ...pick(-0.55, 0), grip: 0.12 }, lifted = { ...pick(-0.55, 1), grip: 0.12 };
    const overB = { ...PLACE, elbow: PLACE.elbow + 0.25, wrist: PLACE.wrist - 0.25, grip: 0.12 }, open = { ...PLACE, grip: 0.55 };
    const KF: [number, Q, string?][] = [[0, HOME], [1.4, above], [2.3, at], [2.8, shut, 'grab'], [3.6, lifted], [5.0, overB], [5.6, { ...PLACE, grip: 0.12 }], [6.0, open, 'drop'], [6.8, { ...overB, grip: 0.55 }], [8.2, HOME]];
    const T = 9.2;
    const lerpQ = (a: Q, b: Q, k: number) => { const o = { ...a }; for (const j of J) o[j] = a[j] + (b[j] - a[j]) * k; return o; };
    props.add(hand);
    let t = 0, held = false, dropped = false, fallV = 0, ep = 7, prevPhase = 0, cycle = 0;
    const run: RunHooks = {
      controls: [{ id: 'mode', label: 'Alternate: record a demo, then let GR00T do it', kind: 'toggle', value: 1 }, { id: 'policy', label: 'GR00T drives (when not alternating)', kind: 'toggle', value: 1 }, { id: 'speed', label: 'Speed', kind: 'slider', min: 0.4, max: 1.6, step: 0.1, value: 1 }],
      rest: () => { setQ(F, HOME); setQ(Ld, HOME); t = 0; cycle = 0; hand.visible = false; if (held) { props.attach(cube); held = false; } cube.position.copy(cubeHome); cube.rotation.set(0, 0, 0); dropped = false; },
      frame: ({ dt, params }) => {
        t += dt * params.speed;
        if (t > T) { t -= T; cycle++; if (held) { props.attach(cube); held = false; } cube.position.copy(cubeHome); cube.rotation.set(0, 0, 0); dropped = false; }
        const teleop = params.mode > 0 ? cycle % 2 === 0 : params.policy <= 0;
        if (teleop && t < dt * params.speed * 1.5) ep = ep % 50 + 1;
        let i = 0; while (i < KF.length - 1 && t > KF[i + 1][0]) i++;
        const [t0, q0] = KF[i], [t1, q1] = KF[Math.min(i + 1, KF.length - 1)];
        const k = t1 > t0 ? Math.min(1, (t - t0) / (t1 - t0)) : 1, sm = k * k * (3 - 2 * k);
        const q = lerpQ(q0, q1, sm);
        if (teleop) {
          // you move the leader by its handle; the follower copies it a moment later (bus round trip)
          setQ(Ld, q); const lag = lerpQ(q0, q1, Math.max(0, sm - 0.06)); setQ(F, lag);
          hand.visible = true; A.root.updateMatrixWorld(true); Ld.tip.getWorldPosition(hand.position); hand.position.y += 14;
        } else { setQ(F, q); setQ(Ld, HOME); hand.visible = false; }
        const phase = i;
        if (phase !== prevPhase) {
          const ev = KF[phase][2];
          if (ev === 'grab' && !held) { F.tip.attach(cube); held = true; }
          if (ev === 'drop' && held) { props.attach(cube); held = false; dropped = true; fallV = 0; }
          prevPhase = phase;
        }
        if (dropped && !held) { fallV += dt * 900; cube.position.y = Math.max(16, cube.position.y - fallV * dt); }
        const stage = i < 1 ? 'reaching' : i < 3 ? 'lining up the gripper' : i < 4 ? 'closing the gripper' : i < 6 ? 'carrying' : i < 8 ? 'letting go' : 'going home';
        return teleop
          ? { status: `Recording demo ${ep} of 50 · your hand moves the leader arm (front), the follower copies it · ${stage}`, load: 0.6 }
          : { status: `GR00T drives · "put the red cube in the blue bowl" · ${stage} · the leader arm rests; cameras + angles in → 8 joint targets out`, load: 0.6 };
      },
    };
    return { asm: A, camera: [520, 420, 520], target: [40, 120, -40], run, props };
  },
  parts: {
    sts3215: { name: 'Feetech STS3215 servo (12 V, 1/345)', cat: 'motor', qty: 6, what: 'A "bus servo": many share one cable, each has an ID, and each reports its exact angle back.', why: 'The model needs to know where every joint really is, not just where it was told to go.', without: 'No joint feedback = nothing to learn from.', specs: [['Gearing', '1/345 (follower)'], ['Bus', 'half-duplex serial, daisy-chained'], ['Feedback', 'position, speed, load, temperature']], amps: 0.05, runAmps: 0.3, peakAmps: 0.9, rail: 'servo12', vin: [9, 12.6] },
    sts3215L: { name: 'STS3215 servos for the leader arm', cat: 'motor', qty: 6, what: 'Same servo family with lighter gear ratios (1/191, 1/345, 1/147).', why: 'Light gearing so you can move the leader by hand. Its torque is switched off; only its angles are read.', without: 'No way to show the robot what to do.' },
    busAdapter: { name: 'Bus servo adapter (USB)', cat: 'brain', qty: 2, what: 'Turns USB into the servos\' serial bus, and passes 12 V along the chain.', why: 'One per arm. The Mac sees each arm as a serial port.', without: 'The computer can\'t talk to the servos.', specs: [['Jumpers', 'set to the USB (B) channel']] },
    macbook: { name: 'MacBook (Apple Silicon)', cat: 'brain', what: 'Your laptop.', why: 'Records the demos with LeRobot and runs the client: it reads the cameras and joint angles, asks the GR00T server for the next moves and sends them to the arm.', without: 'Nothing talks to the arm.', spot: 'Beside the arms, cables to a USB-C hub.', specs: [['Runs', 'LeRobot (record, teleoperate), the GR00T client'], ['Not', 'GR00T training or the official server: those need an NVIDIA GPU']], amps: 0, rail: 'mac' },
    usbHub: { name: 'USB-C hub (4 × USB-A)', cat: 'brain', what: 'Splits one USB-C port into four USB-A ports.', why: 'Two bus adapters and two cameras, but a MacBook only has USB-C ports.', without: 'Not enough ports.', amps: 0.02, rail: 'usb5' },
    usbCam: { name: 'USB camera 640 × 480', cat: 'sensor', qty: 2, what: 'Plain webcams.', why: 'One on the wrist (close-up of the grasp), one in front (the whole scene). The model sees both.', without: 'It\'s blind: a VLA model works from images.', spot: 'Never move the front camera after recording: the model learned that exact view.', amps: 0.15, rail: 'usb5' },
    psu12: { name: '12 V 5 A power supply', cat: 'power', what: 'Plug-in adapter for the follower arm\'s servos.', why: 'The 12 V servos draw their power from it, through the adapter board.', without: 'Arm is limp.' },
    pdAdapter: { name: 'MacBook USB-C charger', cat: 'power', what: 'The Mac\'s own charger.', why: 'Long recording sessions with two cameras drain the battery.', without: 'The Mac runs on battery.' },
    baseShell: { name: 'Base', cat: 'printed', what: 'Printed base clamped to the desk.', why: 'The arm must not move: the model learned positions relative to it.', without: 'Wobbly, and the policy misses.', printed: { material: 'PLA', infill: '30%', time: '4 h' } },
    shoulder: { name: 'Shoulder bracket', cat: 'printed', what: 'Rotating shoulder.', why: 'Holds the lift servo.', without: 'No shoulder.', printed: { material: 'PLA', infill: '30%', time: '2 h' } },
    upperArm: { name: 'Upper arm', cat: 'printed', what: 'Upper arm link.', why: 'Sets the reach.', without: 'No arm.', printed: { material: 'PLA', infill: '25%', time: '3 h' } },
    forearm: { name: 'Forearm', cat: 'printed', what: 'Forearm link.', why: 'Reach and wrist mount.', without: 'No arm.', printed: { material: 'PLA', infill: '25%', time: '3 h' } },
    wristLink: { name: 'Wrist', cat: 'printed', what: 'Wrist housing.', why: 'Holds the wrist-roll servo.', without: 'No wrist.', printed: { material: 'PLA', infill: '25%', time: '1 h' } },
    gripper: { name: 'Gripper body', cat: 'printed', what: 'Fixed jaw with the gripper servo.', why: 'Grabs things.', without: 'Can\'t pick anything up.', printed: { material: 'PLA + TPU tips', infill: '30%', time: '2 h' } },
    jaw: { name: 'Moving jaw', cat: 'printed', what: 'The jaw that closes.', why: 'TPU tips grip without crushing.', without: 'No grip.', printed: { material: 'PLA + TPU tips', infill: '30%', time: '1 h' } },
    baseShellL: { name: 'Leader base', cat: 'printed', what: 'Leader arm base.', why: 'Clamped next to the follower.', without: 'No leader.', printed: { material: 'PLA', infill: '20%', time: '3 h' } },
    shoulderL: { name: 'Leader shoulder', cat: 'printed', what: 'Leader shoulder.', why: 'Same shape as the follower so the angles match.', without: 'No leader.', printed: { material: 'PLA', infill: '20%', time: '1 h 30 m' } },
    upperArmL: { name: 'Leader upper arm', cat: 'printed', what: 'Leader link.', why: 'Same lengths as the follower.', without: 'No leader.', printed: { material: 'PLA', infill: '20%', time: '2 h' } },
    forearmL: { name: 'Leader forearm', cat: 'printed', what: 'Leader link.', why: 'Same lengths as the follower.', without: 'No leader.', printed: { material: 'PLA', infill: '20%', time: '2 h' } },
    wristLinkL: { name: 'Leader wrist', cat: 'printed', what: 'Leader wrist.', why: 'Same as the follower.', without: 'No leader.', printed: { material: 'PLA', infill: '20%', time: '1 h' } },
    gripperL: { name: 'Leader handle', cat: 'printed', what: 'A trigger handle instead of a gripper.', why: 'Your finger on the trigger opens and closes the follower\'s gripper.', without: 'No gripper control.', printed: { material: 'PLA', infill: '20%', time: '1 h 30 m' } },
    jawL: { name: 'Leader trigger', cat: 'printed', what: 'The trigger.', why: 'Read as the gripper angle.', without: 'No gripper control.', printed: { material: 'PLA', infill: '20%', time: '40 m' } },
    tripod: { name: 'Camera stand', cat: 'hardware', what: 'Small stand.', why: 'Fixes the front camera\'s view.', without: 'The view shifts and the policy gets confused.' },
  },
  nameOf: inst => {
    const m = inst.match(/^(L?)(pan|lift|elbow|wrist|roll|grip)$/);
    if (m) return `${m[1] ? 'Leader' : 'Follower'} ${JN[m[2]]} servo`;
    const lp = inst.match(/^L(base|shoulder|upperArm|forearm|wristLink|gripperBody|jaw)$/);
    if (lp) return 'Leader ' + ({ base: 'base', shoulder: 'shoulder', upperArm: 'upper arm', forearm: 'forearm', wristLink: 'wrist', gripperBody: 'handle', jaw: 'trigger' } as Record<string, string>)[lp[1]];
    if (inst === 'adapter') return 'Follower bus adapter';
    if (inst === 'adapterL') return 'Leader bus adapter';
    if (inst === 'wristCam') return 'Wrist camera';
    if (inst === 'frontCam') return 'Front camera';
    return null;
  },
  rails: [
    { id: 'servo12', name: '12 V 5 A supply (follower servos)', volts: 12, capA: 5, from: '', kind: 'supply' },
    { id: 'mac', name: 'MacBook USB-C (charger or battery)', volts: 20, capA: 3.5, from: '', kind: 'supply' },
    { id: 'usb5', name: 'USB hub ports (5 V, from the Mac)', volts: 5, capA: 1.5, from: 'mac', kind: 'usb' },
  ],
  wires: [
    { id: 'p+', from: 'psu12.+', to: 'adapter.V+', color: 'red', carries: '12 V for the follower servos', why: 'Enters the adapter and runs down the bus cable to every servo.', avoid: '12 V servos only. A 7.4 V STS3215 on 12 V is damaged.', amps: 1.8, volts: 12, awg: 20 },
    { id: 'p-', from: 'psu12.-', to: 'adapter.GND', color: 'black', carries: 'Ground', why: 'Return path.', volts: 0, awg: 20 },
    ...J.map((j, i): WireDef => ({ id: 'bf' + i, from: i === 0 ? 'adapter.BUS' : `${J[i - 1]}.bus`, to: `${j}.bus`, color: 'grey', carries: `Bus cable to the ${JN[j]} servo (12 V + ground + data)`, why: `Daisy chain: every servo listens on the same wire and answers only to its ID (${i + 1}).`, avoid: 'Set each servo\'s ID one at a time before chaining them (lerobot-setup-motors).', amps: Math.max(0.3, 1.8 - i * 0.3), volts: 12, awg: 22 })),
    ...J.map((j, i): WireDef => ({ id: 'bl' + i, from: i === 0 ? 'adapterL.BUS' : `L${J[i - 1]}.bus`, to: `L${j}.bus`, color: 'grey', carries: `Leader bus to the ${JN[j]} servo`, why: 'Same idea: the leader reports its angles.', volts: 5 })),
    { id: 'uf', from: 'adapter.USB', to: 'hub.USB1', color: 'grey', carries: 'USB: follower arm (/dev/ttyACM0)', why: 'Angles go out and come back over this cable.', volts: 5, amps: 0.05 },
    { id: 'ul', from: 'adapterL.USB', to: 'hub.USB2', color: 'grey', carries: 'USB: leader arm (/dev/ttyACM1)', why: 'Read while you teleoperate.', volts: 5, amps: 0.05 },
    { id: 'uw', from: 'wristCam.USB', to: 'hub.USB3', color: 'grey', carries: 'USB: wrist camera', why: 'Named "wrist" in the camera config.', volts: 5, amps: 0.15 },
    { id: 'uc', from: 'frontCam.USB', to: 'hub.USB4', color: 'grey', carries: 'USB: front camera', why: 'Named "front" in the camera config.', avoid: 'Run its cable along the desk so the arm can\'t catch it.', volts: 5, amps: 0.15 },
    { id: 'pw', from: 'pd.OUT', to: 'mac.USBC2', color: 'black', carries: 'USB-C charger for the Mac', why: 'Keeps the Mac charged during long recording sessions.', volts: 20, amps: 1.5, awg: 20 },
    { id: 'hb', from: 'hub.IN', to: 'mac.USBC1', color: 'grey', carries: 'USB-C: the hub (both arms + both cameras)', why: 'The Mac only has USB-C ports; the hub gives four USB-A ports and powers them.', volts: 5, amps: 0.6 },
  ],
  steps: [
    { chapter: 'Follower arm', title: 'Base and shoulder pan', say: 'Clamp the base to the desk and fit the pan servo, shaft up.', why: 'The model learns positions relative to the base, so it must never move.', careful: 'Give every servo its ID (1 to 6) one at a time before you assemble.', add: ['base', 'pan'] },
    { chapter: 'Follower arm', title: 'Shoulder lift', say: 'The shoulder bracket on the pan servo, then the lift servo inside it.', why: 'Pan turns the arm; lift raises it.', add: ['shoulder', 'lift'] },
    { chapter: 'Follower arm', title: 'Upper arm and elbow', say: 'The upper arm on the lift servo, the elbow servo at its end.', why: 'Lengths must match the official STL files exactly.', add: ['upperArm', 'elbow'] },
    { chapter: 'Follower arm', title: 'Forearm and wrist flex', say: 'Forearm on the elbow, wrist-flex servo at its end.', why: 'Wrist flex points the gripper down at things.', add: ['forearm', 'wrist'] },
    { chapter: 'Follower arm', title: 'Wrist roll, gripper and wrist camera', say: 'Wrist roll, then the gripper with its servo and moving jaw, and the small camera on the side.', why: 'The wrist camera sees exactly what the gripper is about to grab.', add: ['wristLink', 'roll', 'gripperBody', 'grip', 'jaw', 'wristCam'] },
    { chapter: 'Wiring', title: 'Bus adapter and 12 V', say: 'Adapter next to the base, 12 V in, one bus cable chained from servo to servo.', why: 'One cable for all six servos: power and data together.', careful: 'Set the adapter\'s jumpers to the USB (B) channel.', add: ['adapter', 'psu12'], wires: ['p+', 'p-', 'bf0', 'bf1', 'bf2', 'bf3', 'bf4', 'bf5'] },
    { chapter: 'Leader arm', title: 'Build the leader arm', say: 'Same shape, lighter gears, and a trigger handle instead of a gripper.', why: 'You will move this one by hand to teach the follower.', add: ['Lbase', 'Lpan', 'Lshoulder', 'Llift', 'LupperArm', 'Lelbow', 'Lforearm', 'Lwrist', 'LwristLink', 'Lroll', 'LgripperBody', 'Lgrip', 'Ljaw', 'adapterL'], wires: ['bl0', 'bl1', 'bl2', 'bl3', 'bl4', 'bl5'] },
    { chapter: 'Wiring', title: 'Front camera', say: 'A webcam on a stand facing the work area.', why: 'Gives the model the whole scene; the wrist camera gives the close-up.', careful: 'Fix its position for good. Moving it later breaks what the model learned.', add: ['tripod', 'frontCam'] },
    { chapter: 'Wiring', title: 'MacBook and USB hub', say: 'Both arms and both cameras plug into a USB-C hub on the MacBook.', why: 'The Mac records the demos and later runs the client that talks to the model.', add: ['mac', 'hub', 'pd'], wires: ['uf', 'ul', 'uw', 'uc', 'hb', 'pw'] },
    { chapter: 'Teach', title: 'Calibrate and teleoperate', say: 'Calibrate both arms, then move the leader and watch the follower copy it.', why: 'Calibration makes "45°" mean the same on both arms.', power: true, code: [[1, 6]] },
    { chapter: 'Teach', title: 'Record 50 demos', say: 'Record the task 50 times: 10 times at each of 5 cube positions.', why: 'The model learns from variety, but too much variety too soon hurts.', careful: 'Do it the same calm way each time. Shaky demos make shaky policies.', power: true, code: [[8, 22]] },
    { chapter: 'Train', title: 'Fine-tune GR00T on a rented GPU', say: 'Copy the dataset to a GPU server and run launch_finetune.py from the Isaac-GR00T repo.', why: 'Starts from NVIDIA\'s pre-trained 3B model, so 50 demos are enough instead of thousands.', careful: 'Needs more than 48 GB of GPU memory.', code: [[24, 39]] },
    { chapter: 'Run', title: 'Serve the policy, drive from the Mac', say: 'Start the policy server on the GPU machine, then the client on the MacBook with your instruction.', why: 'Server = the model (needs the NVIDIA GPU). Client = cameras, arm and the loop between them (runs fine on the Mac).', careful: 'Keep a hand near the power switch the first few runs.', power: true, code: [[41, 54]] },
  ],
  code: {
    file: 'workflow.sh', lines: [
      L('# 1. Calibrate and teleoperate (LeRobot) on the MacBook', 'On macOS the ports are named /dev/tty.usbmodem…: run lerobot-find-port to see yours, and use those names below instead of /dev/ttyACM0/1.'),
      L('lerobot-calibrate --robot.type=so101_follower --robot.port=/dev/ttyACM0 --robot.id=my_follower', 'Move each joint through its range when asked.'),
      L('lerobot-calibrate --teleop.type=so101_leader --teleop.port=/dev/ttyACM1 --teleop.id=my_leader'),
      L('lerobot-teleoperate \\', 'Leader moves, follower copies. Practise before recording.'),
      L('    --robot.type=so101_follower --robot.port=/dev/ttyACM0 --robot.id=my_follower \\'),
      L('    --teleop.type=so101_leader --teleop.port=/dev/ttyACM1 --teleop.id=my_leader'),
      L(''),
      L('hf auth login', 'Datasets are stored on the Hugging Face Hub.'),
      L('HF_USER=$(NO_COLOR=1 hf auth whoami | awk -F\': *\' \'NR==1 {print $2}\')'),
      L('# 2. Record demonstrations', 'Same camera names (wrist, front) must be used again at run time.'),
      L('lerobot-record \\'),
      L('    --robot.type=so101_follower --robot.port=/dev/ttyACM0 --robot.id=my_follower \\'),
      L('    --robot.cameras="{ wrist: {type: opencv, index_or_path: 0, width: 640, height: 480, fps: 30}, \\'),
      L('                       front: {type: opencv, index_or_path: 2, width: 640, height: 480, fps: 30}}" \\'),
      L('    --teleop.type=so101_leader --teleop.port=/dev/ttyACM1 --teleop.id=my_leader \\'),
      L('    --display_data=true \\'),
      L('    --dataset.repo_id=${HF_USER}/cube_to_bowl \\'),
      L('    --dataset.num_episodes=50 \\', '50 demos: 10 at each of 5 cube positions.'),
      L('    --dataset.single_task="put the red cube in the blue bowl"', 'This sentence becomes the instruction the model learns.'),
      L(''),
      L('# The dataset must be LeRobot v2 format (meta/, videos/, data/) with a modality.json;', 'GR00T reads which columns are cameras, joints and actions from modality.json.'),
      L('# copy the SO-100 example\'s modality.json into meta/ if it is missing.'),
      L(''),
      L('# 3. Fine-tune GR00T N1.6 (on a rented GPU server with more than 48 GB of memory)', 'GR00T training needs an NVIDIA GPU; a Mac can\'t do this part.'),
      L('git clone https://github.com/NVIDIA/Isaac-GR00T && cd Isaac-GR00T', 'Follow its README to install; pin the commit your guide uses.'),
      L('hf download ${HF_USER}/cube_to_bowl --repo-type dataset --local-dir ./demo_data/cube_to_bowl'),
      L('export NUM_GPUS=1'),
      L('CUDA_VISIBLE_DEVICES=0 python gr00t/experiment/launch_finetune.py \\'),
      L('    --base-model-path nvidia/GR00T-N1.6-3B \\', 'Start from NVIDIA\'s pre-trained 3-billion-parameter model.'),
      L('    --dataset-path ./demo_data/cube_to_bowl \\'),
      L('    --embodiment-tag NEW_EMBODIMENT \\', 'Tells GR00T this is a robot body it hasn\'t seen before.'),
      L('    --modality-config-path examples/SO100/so100_config.py \\'),
      L('    --num-gpus $NUM_GPUS \\'),
      L('    --output-dir /tmp/so100 \\'),
      L('    --save-total-limit 5 --save-steps 2000 --max-steps 2000 \\', 'Training length. More steps can help; watch for overfitting.'),
      L('    --global-batch-size 32 \\'),
      L('    --color-jitter-params brightness 0.3 contrast 0.4 saturation 0.5 hue 0.08 \\', 'Random colour changes so room lighting matters less.'),
      L('    --dataloader-num-workers 4'),
      L('# keep the checkpoint on the GPU server: it will serve the model', 'Use your last checkpoint\'s folder name.'),
      L(''),
      L('# 4. Run it: server on the GPU machine, client on the MacBook', 'Two terminals, two machines on the same network (or an SSH tunnel to port 5555).'),
      L('# terminal 1, GPU server: the policy server (the model)'),
      L('uv run python gr00t/eval/run_gr00t_server.py \\'),
      L('    --model-path ./checkpoint-2000 \\'),
      L('    --embodiment-tag NEW_EMBODIMENT', 'Listens on port 5555.'),
      L(''),
      L('# terminal 2, MacBook: the client (cameras + arm + your instruction)'),
      L('uv run python gr00t/eval/real_robot/SO100/eval_so100.py \\', 'Example client from the Isaac-GR00T repo.'),
      L('    --robot.type=so101_follower --robot.port=/dev/ttyACM0 --robot.id=my_follower \\'),
      L('    --robot.cameras="{ wrist: {type: opencv, index_or_path: 0, width: 640, height: 480, fps: 30}, \\'),
      L('                       front: {type: opencv, index_or_path: 2, width: 640, height: 480, fps: 30}}" \\'),
      L('    --policy_host=<gpu-server-address> --policy_port=5555 \\', 'Where the server runs. With an SSH tunnel (ssh -L 5555:localhost:5555 …) this stays localhost.'),
      L('    --lang_instruction="put the red cube in the blue bowl"', 'Same words as the recorded task.'),
      L('# Each answer from the server is a chunk of 8 future actions; the client plays them, then asks again.'),
      L(''),
      L('# Flags change between releases: if one is rejected, check the guide for your version.'),
      L('# Sources: huggingface.co/docs/lerobot and Seeed Studio\'s GR00T N1.6 + SO-101 guide.'),
      L('# Mac-only alternative (unofficial): huggingface.co/tokimoa/groot-n1.7-mlx runs GR00T N1.7 with MLX on Apple Silicon;', 'Its page: ~420 ms per chunk, 10.4 GB peak memory; fine-tuned weights of the same architecture can be swapped in. Not supported by NVIDIA.'),
      L('# you would fine-tune N1.7 (not N1.6) on the GPU server and copy the weights to the Mac.'),
    ],
  },
  breaks: [
    { title: 'It reaches for where the cube used to be', see: 'The arm goes to the right area but misses.', why: 'Too few demos at that position, or the front camera moved.', fix: 'Record more demos there; put the camera back exactly (mark its feet with tape).' },
    { title: 'Follower jerks or a joint stops answering', see: 'One servo twitches or the client reports a missing motor.', why: 'Two servos share an ID, or the bus cable is loose.', fix: 'Re-run motor setup one servo at a time; reseat the chain cables.' },
    { title: 'Training runs out of memory', see: 'CUDA out-of-memory on the GPU server.', why: 'GR00T N1.6 fine-tuning needs more than 48 GB.', fix: 'Rent a bigger GPU, or lower the batch size (slower and sometimes worse).' },
    { title: 'Works in the morning, fails at night', see: 'Success drops when the room light changes.', why: 'The model only saw daylight demos.', fix: 'Record some demos in each lighting, and keep the colour jitter on.' },
  ],
};
