import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { Card, Slider } from './Calc';
import { DEFAULT_CFG, DEFAULT_GAIT, GAITS, HexapodSim, LEG_NAMES, SERVOS, legTargets, type GaitParams, type HexConfig } from '../physics/hexapodSim';
import { widgetBus } from '../ui/widgetBus';

let rapierReady: Promise<void> | null = null;
const S = 100; // render scale: 1 m → 100 units

interface Stats { t: number; x: number; y: number; fallen: boolean; mass: number; femur: number[]; knee: number[]; contacts: number }

export default function PhysicsWidget() {
  const host = useRef<HTMLDivElement>(null);
  const [cfg, setCfg] = useState<HexConfig>({ ...DEFAULT_CFG });
  const [g, setG] = useState<GaitParams>({ ...DEFAULT_GAIT });
  const [ready, setReady] = useState(false);
  const [gen, setGen] = useState(0); // rebuild the world
  const [stats, setStats] = useState<Stats | null>(null);
  const G = useRef(g);
  G.current = g;
  const best = useRef(0);

  useEffect(() => { rapierReady ??= RAPIER.init(); rapierReady.then(() => setReady(true)); }, []);

  useEffect(() => {
    if (!ready) return;
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    cam.position.set(32, 24, 32);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true;
    ctl.target.set(0, 4, 0);
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3328, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(20, 40, 15); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40 });
    scene.add(sun, sun.target);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const grid = new THREE.GridHelper(800, 80, 0x4a525c, 0x353b43); grid.position.y = 0.02; scene.add(grid);
    // 10 cm distance markers: a recycled pool that always surrounds the robot (endless floor)
    const markers = Array.from({ length: 31 }, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 30), new THREE.MeshBasicMaterial({ color: 0x3d4550 })); scene.add(m); return m; });
    const follow = (x: number, z: number) => {
      // ground plane and grid jump in whole-cell steps, so the lines look fixed while the floor never ends
      const cx = Math.round(x / 10) * 10, cz = Math.round(z / 10) * 10;
      ground.position.set(cx, 0, cz); grid.position.set(cx, 0.02, cz);
      const k0 = Math.round(x / 10) - 15;
      markers.forEach((m, i) => {
        const k = k0 + i;
        m.position.set(k * 10, 0.04, cz);
        (m.material as THREE.MeshBasicMaterial).color.setHex(k === 0 ? 0xe2483d : k % 5 ? 0x3d4550 : 0xf2c230);
      });
    };
    follow(0, 0);
    const sim = new HexapodSim(RAPIER, cfg, G.current);
    const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 });
    const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry((cfg.mountR + 0.008) * S, (cfg.mountR + 0.008) * S, 0.024 * S, 6), mat(0x3a7bd5));
    bodyMesh.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 3), mat(0xe2483d)); head.position.set(cfg.mountR * S + 0.6, 0.4, 0); bodyMesh.add(head);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5, 0.8, 3.2), mat(0x1d2a26)); deck.position.y = 1; bodyMesh.add(deck);
    scene.add(bodyMesh);
    const linkMeshes = sim.links.map(l => {
      const grp = new THREE.Group();
      const geo = new THREE.BoxGeometry(l.len * S, l.seg === 0 ? 0.8 : 0.9, l.seg === 2 ? 0.7 : 1.0);
      const m = new THREE.Mesh(geo, mat(l.seg === 2 ? 0xf2c230 : 0xe8eef5)); m.castShadow = true;
      grp.add(m);
      const servo = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 1.2), mat(0x22252a)); servo.position.x = -l.len * S / 2; servo.castShadow = true; grp.add(servo);
      scene.add(grp);
      return grp;
    });
    // the link body frames are unrotated at build; leg direction is baked into geometry orientation below
    const legDir = sim.links.map(l => Math.atan2(Math.sin([45, 90, 135, -135, -90, -45][l.leg] * Math.PI / 180), Math.cos([45, 90, 135, -135, -90, -45][l.leg] * Math.PI / 180)));
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    best.current = 0;
    let raf = 0, last = performance.now(), acc = 0;
    const q = new THREE.Quaternion(), yawQ = new THREE.Quaternion();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      sim.step(dt, G.current);
      const bt = sim.body.translation(), br = sim.body.rotation();
      bodyMesh.position.set(bt.x * S, bt.y * S, bt.z * S);
      bodyMesh.quaternion.set(br.x, br.y, br.z, br.w);
      sim.links.forEach((l, i) => {
        const t = l.body.translation(), r = l.body.rotation();
        linkMeshes[i].position.set(t.x * S, t.y * S, t.z * S);
        q.set(r.x, r.y, r.z, r.w);
        yawQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -legDir[i]);
        linkMeshes[i].quaternion.copy(q).multiply(yawQ);
      });
      ctl.target.lerp(new THREE.Vector3(bt.x * S, 4, bt.z * S), 0.05);
      follow(ctl.target.x, ctl.target.z);
      sun.target.position.copy(ctl.target); sun.position.set(ctl.target.x + 20, 40, ctl.target.z + 15);
      ctl.update();
      renderer.render(scene, cam);
      acc += dt;
      if (acc > 0.2) {
        acc = 0;
        // static load estimate: weight shared by feet on the ground × horizontal lever arms
        const { angles } = legTargets(cfg, G.current, sim.phase);
        const footLinks = sim.links.filter(l => l.seg === 2);
        const contacts = footLinks.map(l => {
          const t = l.body.translation(), r = l.body.rotation();
          const half = l.len / 2, a = [45, 90, 135, -135, -90, -45][l.leg] * Math.PI / 180;
          const tip = new THREE.Vector3(Math.cos(a) * half, 0, Math.sin(a) * half).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
          return t.y + tip.y < 0.016;
        });
        const n = Math.max(1, contacts.filter(Boolean).length);
        const F = (sim.totalMass() * 9.81) / n;
        const femur = angles.map((ang, i) => { if (!contacts[i]) return 0; const r = cfg.femur * Math.cos(ang[1]) + cfg.tibia * Math.cos(ang[1] + ang[2]); return (F * Math.abs(r)) / sim.torqueLimit; });
        const knee = angles.map((ang, i) => { if (!contacts[i]) return 0; const r = cfg.tibia * Math.cos(ang[1] + ang[2]); return (F * Math.abs(r)) / sim.torqueLimit; });
        best.current = Math.max(best.current, bt.x);
        const s: Stats = { t: sim.t, x: bt.x, y: bt.y, fallen: sim.fallen, mass: sim.totalMass(), femur, knee, contacts: contacts.filter(Boolean).length };
        setStats(s);
        widgetBus.physics = { ...s, best: best.current, servo: cfg.servo, frameMass: cfg.frameMass, gait: G.current.gait, walking: G.current.walking, height: G.current.height, peakFemur: Math.max(...femur) };
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose(); sim.free(); el.removeChild(renderer.domElement); };
  }, [ready, cfg, gen]);

  const setGait = (k: Partial<GaitParams>) => setG(x => ({ ...x, ...k }));
  const peak = stats ? Math.max(...stats.femur) : 0;
  return (
    <Card title="Physics lab: hexapod with real gravity, friction and torque-limited servos"
      foot="Rapier rigid-body engine at 240 Hz. Each joint is a position-controlled motor capped at the servo's stall torque, so too much weight makes it sag or collapse. Load % is a static estimate: weight shared by the feet on the ground × each leg's horizontal lever arm.">
      {!ready && <div className="three-host loading-box">Loading physics engine…</div>}
      <div ref={host} className="three-host" style={{ display: ready ? 'block' : 'none' }} />
      <div className="phys-stats">
        <div className={'w-stat ' + (stats?.fallen ? 'bad' : 'ok')}><span>State</span><b>{!stats ? '…' : stats.fallen ? 'FALLEN' : stats.y < g.height * 0.85 ? 'sagging' : 'standing'}</b></div>
        <div className="w-stat"><span>Walked</span><b>{stats ? (stats.x * 100).toFixed(1) : 0} cm</b></div>
        <div className="w-stat"><span>Body height</span><b>{stats ? (stats.y * 1000).toFixed(0) : 0} mm</b></div>
        <div className="w-stat"><span>Total mass</span><b>{stats ? (stats.mass * 1000).toFixed(0) : 0} g</b></div>
        <div className={'w-stat ' + (peak > 1 ? 'bad' : peak > 0.5 ? 'warn' : 'ok')}><span>Worst femur load</span><b>{(peak * 100).toFixed(0)}% of stall</b></div>
        <div className="w-stat"><span>Feet down</span><b>{stats?.contacts ?? 0} / 6</b></div>
      </div>
      {stats && (
        <div className="leg-loads">
          {LEG_NAMES.map((n, i) => (
            <div key={n} className="leg-load"><span>{n}</span><div className="w-bar"><div style={{ width: `${Math.min(100, stats.femur[i] * 100)}%` }} className={stats.femur[i] > 1 ? 'bad' : stats.femur[i] > 0.5 ? 'warn' : 'ok'} /><span className="w-bar-mark" /></div></div>
          ))}
        </div>
      )}
      <div className="seg w-seg">
        {(Object.keys(GAITS) as (keyof typeof GAITS)[]).map(k => <button key={k} className={g.gait === k ? 'on' : ''} onClick={() => setGait({ gait: k })}>{k}</button>)}
        <button className={g.walking ? 'on' : ''} onClick={() => setGait({ walking: !g.walking })}>{g.walking ? 'walking' : 'standing'}</button>
        <button onClick={() => setGen(n => n + 1)}>Reset robot</button>
      </div>
      <div className="seg w-seg">
        {Object.keys(SERVOS).map(k => <button key={k} className={cfg.servo === k ? 'on' : ''} onClick={() => setCfg(c => ({ ...c, servo: k as HexConfig['servo'] }))}>{k} · {(SERVOS[k].torque / 0.0981).toFixed(1)} kg·cm</button>)}
      </div>
      <div className="w-grid2">
        <Slider label="Frame + battery" value={cfg.frameMass} min={0.1} max={2.5} step={0.05} onChange={v => setCfg(c => ({ ...c, frameMass: v }))} show={`${(cfg.frameMass * 1000).toFixed(0)} g`} />
        <Slider label="Body height" value={g.height} min={0.035} max={0.1} step={0.002} onChange={v => setGait({ height: v })} show={`${(g.height * 1000).toFixed(0)} mm`} />
        <Slider label="Foot spread" value={g.spread} min={0.02} max={0.09} step={0.002} onChange={v => setGait({ spread: v })} show={`${(g.spread * 1000).toFixed(0)} mm`} />
        <Slider label="Stride" value={g.stride} min={0} max={0.06} step={0.002} onChange={v => setGait({ stride: v })} show={`${(g.stride * 1000).toFixed(0)} mm`} />
        <Slider label="Step height" value={g.lift} min={0.005} max={0.05} step={0.001} onChange={v => setGait({ lift: v })} show={`${(g.lift * 1000).toFixed(0)} mm`} />
        <Slider label="Cycle time" value={g.period} min={0.4} max={3} step={0.05} onChange={v => setGait({ period: v })} show={`${g.period.toFixed(2)} s`} />
        <Slider label="Turn per step" value={g.turn} min={-15} max={15} step={0.5} onChange={v => setGait({ turn: v })} show={`${g.turn}°`} />
      </div>
      <p className="muted small">Changing the servo or the mass rebuilds the robot. Gait sliders apply live.</p>
    </Card>
  );
}
