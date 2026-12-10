import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Card, Slider } from './Calc';
import { solveIK2 } from './IK2';

type Kind = 'hexapod' | 'rover' | 'arm';

// Shared scene scaffold: renderer, camera, lights, ground, orbit controls, resize handling.
function useScene(host: React.RefObject<HTMLDivElement | null>, build: (s: THREE.Scene, cam: THREE.PerspectiveCamera, ctl: OrbitControls) => (dt: number) => void, deps: unknown[]) {
  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    cam.position.set(34, 26, 34);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true;
    ctl.target.set(0, 3, 0);
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3328, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(20, 40, 15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40 });
    scene.add(sun, sun.target);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const grid = new THREE.GridHelper(400, 200, 0x4a525c, 0x353b43);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.6;
    grid.position.y = 0.01;
    scene.add(grid);
    const tick = build(scene, cam, ctl);
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      tick(dt);
      // endless floor: snap the plane and grid under the camera target in whole-cell steps
      const gx = Math.round(ctl.target.x / 2) * 2, gz = Math.round(ctl.target.z / 2) * 2;
      ground.position.set(gx, 0, gz); grid.position.set(gx, 0.01, gz);
      sun.target.position.copy(ctl.target);
      sun.position.set(ctl.target.x + 20, 40, ctl.target.z + 15);
      ctl.update();
      renderer.render(scene, cam);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose();
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
      el.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

const mat = (c: number, metal = 0.1, rough = 0.6) => new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough });
function link(len: number, w: number, h: number, m: THREE.Material) {
  const g = new THREE.BoxGeometry(len, h, w);
  g.translate(len / 2, 0, 0);
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true;
  return mesh;
}
function servoBox(m: THREE.Material) {
  const s = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.2, 1.2), m);
  s.castShadow = true;
  return s;
}

// ───────────────────────────── HEXAPOD ─────────────────────────────
const GAITS = {
  tripod: { duty: 0.5, off: [0, 0.5, 0, 0.5, 0, 0.5] },
  ripple: { duty: 2 / 3, off: [0, 2 / 3, 1 / 3, 0.5, 1 / 6, 5 / 6] },
  wave: { duty: 5 / 6, off: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6] },
};
// legs in order: RF, RM, RR, LR, LM, LF (angles: x forward, z right)
const LEG_YAW = [45, 90, 135, -135, -90, -45].map(d => (d * Math.PI) / 180);
const LEG_NAMES = ['RF', 'RM', 'RR', 'LR', 'LM', 'LF'];
const COXA = 3, FEMUR = 5, TIBIA = 7.5, MOUNT_R = 6;

interface HexParams { gait: keyof typeof GAITS; walking: boolean; stride: number; turn: number; height: number; lift: number; spread: number; showTargets: boolean }

function HexapodView({ p, onAngles }: { p: HexParams; onAngles: (a: number[][]) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const P = useRef(p);
  P.current = p;
  useScene(host, (scene, _cam, ctl) => {
    const robot = new THREE.Group();
    scene.add(robot);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(MOUNT_R + 0.6, MOUNT_R + 0.6, 1.2, 6), mat(0x3a7bd5, 0.2, 0.45));
    body.rotation.y = Math.PI / 6;
    body.castShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(5, 0.8, 3.2), mat(0x1d2a26));
    top.position.y = 1; top.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 3), mat(0xe2483d));
    head.position.set(MOUNT_R + 0.4, 0.4, 0);
    const bodyG = new THREE.Group();
    bodyG.add(body, top, head);
    robot.add(bodyG);
    const servoM = mat(0x22252a, 0.1, 0.5), femurM = mat(0xe8eef5, 0.05, 0.5), tibiaM = mat(0xf2c230, 0.05, 0.5);
    const legs = LEG_YAW.map(a => {
      const mount = new THREE.Group();
      mount.position.set(MOUNT_R * Math.cos(a), 0, MOUNT_R * Math.sin(a));
      bodyG.add(mount);
      const coxaG = new THREE.Group(); mount.add(coxaG);
      coxaG.add(servoBox(servoM), link(COXA, 1, 0.6, femurM));
      const femurG = new THREE.Group(); femurG.position.x = COXA; coxaG.add(femurG);
      femurG.add(servoBox(servoM), link(FEMUR, 0.9, 0.8, femurM));
      const tibiaG = new THREE.Group(); tibiaG.position.x = FEMUR; femurG.add(tibiaG);
      const tib = link(TIBIA, 0.7, 0.7, tibiaM);
      tibiaG.add(servoBox(servoM), tib);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), mat(0x111111));
      foot.position.x = TIBIA; tibiaG.add(foot);
      const tgt = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0x8af0ae }));
      scene.add(tgt);
      return { a, mount, coxaG, femurG, tibiaG, tgt };
    });
    let phase = 0, heading = 0;
    const pos = new THREE.Vector3();
    return (dt: number) => {
      const q = P.current;
      const g = GAITS[q.gait];
      const T = 1.1; // seconds per cycle
      if (q.walking) phase = (phase + dt / T) % 1;
      const reach = MOUNT_R + COXA + q.spread;
      const angles: number[][] = [];
      // body velocity implied by stride (stance feet stay planted)
      const v = q.walking ? q.stride / (g.duty * T) : 0;
      const w = q.walking ? (q.turn * Math.PI / 180) / (g.duty * T) : 0;
      heading += w * dt;
      pos.x += Math.cos(heading) * v * dt;
      pos.z += Math.sin(heading) * v * dt;
      robot.position.set(pos.x, q.height, pos.z);
      robot.rotation.y = -heading;
      legs.forEach((L, i) => {
        const neutral = new THREE.Vector3(reach * Math.cos(L.a), -q.height, reach * Math.sin(L.a));
        let s = 0, lift = 0;
        if (q.walking) {
          const ph = (phase + g.off[i]) % 1;
          if (ph < g.duty) s = 0.5 - ph / g.duty; // stance: +½ → −½
          else { const u = (ph - g.duty) / (1 - g.duty); s = -0.5 + u; lift = Math.sin(Math.PI * u) * q.lift; }
        }
        // stride vector in body frame: forward component + rotational component about body centre
        const tang = new THREE.Vector3(-Math.sin(L.a), 0, Math.cos(L.a)).multiplyScalar(reach * (q.turn * Math.PI / 180));
        const f = neutral.clone().add(new THREE.Vector3(q.stride, 0, 0).add(tang).multiplyScalar(s));
        f.y += lift;
        // IK: relative to mount
        const rel = f.clone().sub(L.mount.position);
        const yaw = Math.atan2(rel.z, rel.x);
        const r = Math.hypot(rel.x, rel.z) - COXA;
        const ik = solveIK2(r, rel.y, FEMUR, TIBIA, true);
        L.coxaG.rotation.y = -yaw;
        L.femurG.rotation.z = ik.t1;
        L.tibiaG.rotation.z = ik.t2;
        let rest = yaw - L.a; rest = Math.atan2(Math.sin(rest), Math.cos(rest));
        angles.push([rest, ik.t1, ik.t2].map(x => (x * 180) / Math.PI));
        L.tgt.visible = q.showTargets;
        const wpos = f.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -heading).add(new THREE.Vector3(pos.x, q.height, pos.z));
        L.tgt.position.copy(wpos);
      });
      ctl.target.lerp(new THREE.Vector3(pos.x, 3, pos.z), 0.08);
      onAnglesThrottle(angles);
    };
    function onAnglesThrottle(a: number[][]) { if (Math.random() < 0.15) onAngles(a); }
  }, []);
  return <div ref={host} className="three-host" />;
}

export function HexapodWidget() {
  const [p, setP] = useState<HexParams>({ gait: 'tripod', walking: true, stride: 4, turn: 0, height: 6, lift: 2.5, spread: 5, showTargets: true });
  const [ang, setAng] = useState<number[][]>([]);
  const set = (k: Partial<HexParams>) => setP(x => ({ ...x, ...k }));
  return (
    <Card title="Hexapod: live 3-DOF IK on 18 joints" foot="Drag to orbit, scroll to zoom. Lengths: coxa 30, femur 50, tibia 75 mm. Angles are what you'd send to each servo (0° = straight out, before your servo's offset calibration).">
      <HexapodView p={p} onAngles={setAng} />
      <div className="seg w-seg">
        {(Object.keys(GAITS) as (keyof typeof GAITS)[]).map(g => <button key={g} className={p.gait === g ? 'on' : ''} onClick={() => set({ gait: g })}>{g}</button>)}
        <button className={p.walking ? 'on' : ''} onClick={() => set({ walking: !p.walking })}>{p.walking ? 'walking' : 'standing'}</button>
        <button className={p.showTargets ? 'on' : ''} onClick={() => set({ showTargets: !p.showTargets })}>IK targets</button>
      </div>
      <div className="w-grid2">
        <Slider label="Stride" value={p.stride} min={0} max={6} step={0.1} onChange={v => set({ stride: v })} show={`${(p.stride * 10).toFixed(0)} mm`} />
        <Slider label="Turn per step" value={p.turn} min={-15} max={15} step={0.5} onChange={v => set({ turn: v })} show={`${p.turn}°`} />
        <Slider label="Body height" value={p.height} min={3} max={10} step={0.1} onChange={v => set({ height: v })} show={`${(p.height * 10).toFixed(0)} mm`} />
        <Slider label="Step height" value={p.lift} min={0.5} max={5} step={0.1} onChange={v => set({ lift: v })} show={`${(p.lift * 10).toFixed(0)} mm`} />
        <Slider label="Foot spread" value={p.spread} min={2} max={10} step={0.1} onChange={v => set({ spread: v })} show={`${(p.spread * 10).toFixed(0)} mm`} />
      </div>
      {ang.length === 6 && (
        <table className="ang-table">
          <thead><tr><th>Leg</th><th>Coxa</th><th>Femur</th><th>Tibia</th></tr></thead>
          <tbody>{ang.map((a, i) => <tr key={i}><td>{LEG_NAMES[i]}</td>{a.map((x, j) => <td key={j}>{x.toFixed(0)}°</td>)}</tr>)}</tbody>
        </table>
      )}
    </Card>
  );
}

// ───────────────────────────── ROVER ─────────────────────────────
function RoverView({ vl, vr, reset }: { vl: number; vr: number; reset: number }) {
  const host = useRef<HTMLDivElement>(null);
  const V = useRef({ vl, vr });
  V.current = { vl, vr };
  useScene(host, (scene, _cam, ctl) => {
    const TRACK = 12;
    const bot = new THREE.Group(); scene.add(bot);
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(16, 1, 10), mat(0xd64f8d, 0.1, 0.5)); chassis.position.y = 3; chassis.castShadow = true;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(6, 1.6, 5), mat(0x1d2a26)); deck.position.set(-1, 4.3, 0); deck.castShadow = true;
    const sonar = new THREE.Group();
    for (const z of [-1.3, 1.3]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1, 16), mat(0xc0c4c8, 0.6, 0.3)); c.rotation.z = Math.PI / 2; c.position.set(8.2, 3.6, z); sonar.add(c); }
    bot.add(chassis, deck, sonar);
    const wheels: THREE.Mesh[] = [];
    for (const [x, z] of [[4.5, -6.5], [-4.5, -6.5], [4.5, 6.5], [-4.5, 6.5]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 2, 24), mat(0x1b1b1b, 0, 0.9));
      w.rotation.x = Math.PI / 2; w.position.set(x, 3, z); w.castShadow = true;
      const hub = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.1, 0.6), mat(0xf2c230)); w.add(hub);
      bot.add(w); wheels.push(w);
    }
    const trailG = new THREE.BufferGeometry();
    const N = 1500, buf = new Float32Array(N * 3);
    trailG.setAttribute('position', new THREE.BufferAttribute(buf, 3));
    const trail = new THREE.Line(trailG, new THREE.LineBasicMaterial({ color: 0x8af0ae }));
    scene.add(trail);
    let x = 0, z = 0, th = 0, n = 0, acc = 0;
    return (dt: number) => {
      const { vl, vr } = V.current;
      const v = (vl + vr) / 2, w = (vr - vl) / TRACK;
      th += w * dt;
      x += Math.cos(th) * v * dt; z -= Math.sin(th) * v * dt;
      bot.position.set(x, 0, z); bot.rotation.y = th;
      wheels.forEach((wh, i) => { (wh.children[0] as THREE.Mesh).rotation.y -= ((i < 2 ? vl : vr) / 3) * dt; });
      acc += dt;
      if (acc > 0.05 && (vl || vr)) {
        acc = 0;
        if (n >= N) { buf.copyWithin(0, 3); n = N - 1; }
        buf.set([x, 0.05, z], n * 3); n++;
        trailG.setDrawRange(0, n);
        trailG.attributes.position.needsUpdate = true;
      }
      ctl.target.lerp(new THREE.Vector3(x, 3, z), 0.06);
    };
  }, [reset]);
  return <div ref={host} className="three-host" />;
}

export function RoverWidget() {
  const [vl, setVl] = useState(10), [vr, setVr] = useState(14), [reset, setReset] = useState(0);
  const v = (vl + vr) / 2, w = (vr - vl) / 12;
  return (
    <Card title="Differential-drive rover" foot="Track width 120 mm. v = (vR + vL)/2, ω = (vR − vL)/track. Turning radius = v/ω.">
      <RoverView vl={vl} vr={vr} reset={reset} />
      <Slider label="Left wheel" value={vl} min={-20} max={20} step={0.5} onChange={setVl} show={`${(vl * 10).toFixed(0)} mm/s`} />
      <Slider label="Right wheel" value={vr} min={-20} max={20} step={0.5} onChange={setVr} show={`${(vr * 10).toFixed(0)} mm/s`} />
      <div className="seg w-seg">
        <button onClick={() => { setVl(12); setVr(12); }}>Straight</button>
        <button onClick={() => { setVl(-10); setVr(10); }}>Spin</button>
        <button onClick={() => { setVl(0); setVr(12); }}>Pivot</button>
        <button onClick={() => { setVl(0); setVr(0); }}>Stop</button>
        <button className="ghost" onClick={() => setReset(r => r + 1)}>Reset</button>
      </div>
      <div className="w-stats">
        <div className="w-stat"><span>v</span><b>{(v * 10).toFixed(0)} mm/s</b></div>
        <div className="w-stat"><span>ω</span><b>{((w * 180) / Math.PI).toFixed(0)} °/s</b></div>
        <div className="w-stat"><span>Turn radius</span><b>{Math.abs(w) < 1e-6 ? '∞ (straight)' : `${Math.abs((v / w) * 10).toFixed(0)} mm`}</b></div>
      </div>
    </Card>
  );
}

// ───────────────────────────── ARM ─────────────────────────────
function ArmView({ tgt, onIk }: { tgt: [number, number, number]; onIk: (a: { base: number; sh: number; el: number; ok: boolean }) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const T = useRef(tgt);
  T.current = tgt;
  useScene(host, (scene) => {
    const L1 = 10, L2 = 9, H = 4;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.5, 2, 32), mat(0x2a2f36, 0.3, 0.4)); base.position.y = 1; base.castShadow = true;
    scene.add(base);
    const yawG = new THREE.Group(); yawG.position.y = H; scene.add(yawG);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 3), mat(0x8a4fc7)); tower.position.y = -0.8; tower.castShadow = true; yawG.add(tower);
    const shG = new THREE.Group(); yawG.add(shG);
    shG.add(servoBox(mat(0x22252a)), link(L1, 1.4, 1.4, mat(0xe8eef5)));
    const elG = new THREE.Group(); elG.position.x = L1; shG.add(elG);
    elG.add(servoBox(mat(0x22252a)), link(L2, 1.1, 1.1, mat(0xf2c230)));
    const grip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2, 2), mat(0xe2483d)); grip.position.x = L2 + 0.6; elG.add(grip);
    const tg = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), new THREE.MeshBasicMaterial({ color: 0x8af0ae, transparent: true, opacity: 0.8 }));
    scene.add(tg);
    let k = 0;
    return () => {
      const [x, y, z] = T.current;
      tg.position.set(x, y, z);
      const yaw = Math.atan2(z, x);
      const r = Math.hypot(x, z), h = y - H;
      const ik = solveIK2(r, h, L1, L2, true);
      yawG.rotation.y = -yaw;
      shG.rotation.z = ik.t1; elG.rotation.z = ik.t2;
      if (++k % 6 === 0) onIk({ base: (yaw * 180) / Math.PI, sh: (ik.t1 * 180) / Math.PI, el: (ik.t2 * 180) / Math.PI, ok: ik.reachable });
    };
  }, []);
  return <div ref={host} className="three-host" />;
}

export function ArmWidget() {
  const [t, setT] = useState<[number, number, number]>([12, 6, 4]);
  const [a, setA] = useState({ base: 0, sh: 0, el: 0, ok: true });
  return (
    <Card title="3-DOF arm: base yaw + 2-link IK" foot="Upper arm 100 mm, forearm 90 mm. Same maths as one hexapod leg, mounted upright.">
      <ArmView tgt={t} onIk={setA} />
      <Slider label="Target X" value={t[0]} min={-18} max={18} step={0.2} onChange={v => setT([v, t[1], t[2]])} show={`${(t[0] * 10).toFixed(0)} mm`} />
      <Slider label="Target Y (up)" value={t[1]} min={0} max={22} step={0.2} onChange={v => setT([t[0], v, t[2]])} show={`${(t[1] * 10).toFixed(0)} mm`} />
      <Slider label="Target Z" value={t[2]} min={-18} max={18} step={0.2} onChange={v => setT([t[0], t[1], v])} show={`${(t[2] * 10).toFixed(0)} mm`} />
      <div className="w-stats">
        <div className="w-stat"><span>Base</span><b>{a.base.toFixed(0)}°</b></div>
        <div className="w-stat"><span>Shoulder</span><b>{a.sh.toFixed(0)}°</b></div>
        <div className="w-stat"><span>Elbow</span><b>{a.el.toFixed(0)}°</b></div>
        <div className={'w-stat ' + (a.ok ? 'ok' : 'bad')}><span>Reach</span><b>{a.ok ? 'ok' : 'out of reach'}</b></div>
      </div>
    </Card>
  );
}

export default function Robot3D({ kind }: { kind: Kind }) {
  return kind === 'hexapod' ? <HexapodWidget /> : kind === 'rover' ? <RoverWidget /> : <ArmWidget />;
}
