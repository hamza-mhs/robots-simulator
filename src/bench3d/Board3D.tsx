// The 3D bench. It takes exactly the same props as the 2D <Breadboard> (same parts, same holes, same
// callbacks), so the Workbench can show either, or both side by side, from one circuit.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BoardProps } from '../workbench/Breadboard';
import { stripName, stripOf, type Hole } from '../engine/board';
import type { Part } from '../engine/parts';
import { BB, hole3, holeAt, stripHoles, unoPinAt, UNO } from './geom';
import { benchBounds, breadboard, buildPart, deskMat, type Built, type Live } from './parts3d';
import { disposeTree, makeRenderer, pbr, studioBackdrop, studioLights } from './look';
import { governor } from './perf';

export type CamView = 'angle' | 'top' | 'front';
// switch position and knob angle animate in place; anything else that changes rebuilds the part
const sig = (p: Part, damaged: boolean) => { const { closed: _c, pos: _p, ...rest } = p.props; void _c; void _p; return `${p.kind}|${p.pins.join(',')}|${JSON.stringify(rest)}|${damaged ? 1 : 0}`; };
const OFFBOARD = new Set(['battery', 'motor', 'servo']);

export default function Board3D(props: BoardProps & { view?: CamView; onView?: (v: CamView) => void; compact?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  useLayoutEffect(() => { live.current = props; });
  const api = useRef<{ setView: (v: CamView, snap?: boolean) => void } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  // phones open looking straight down: the whole board fits a narrow screen, and that's the wiring view
  const [view, setViewState] = useState<CamView>(() => props.view ?? (window.innerWidth < 600 ? 'top' : 'angle'));
  const initialView = useRef(view);

  useEffect(() => {
    const el = host.current!;
    const renderer = makeRenderer();
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', 'The breadboard in 3D. The same circuit is in the Circuit view and the parts list.');
    renderer.domElement.style.touchAction = 'none';
    const scene = new THREE.Scene();
    scene.background = studioBackdrop();
    studioLights(scene, renderer, 160);
    scene.add(deskMat(), breadboard());

    // hover strip highlight + pending-hole marker
    const hiGeo = new THREE.PlaneGeometry(2.0, 2.0); hiGeo.rotateX(-Math.PI / 2);
    const hiMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false });
    const hi = new THREE.InstancedMesh(hiGeo, hiMat, 64); hi.count = 0; hi.renderOrder = 2; scene.add(hi);
    const pendM = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.28, 10, 32), new THREE.MeshBasicMaterial({ color: 0xfacc15, toneMapped: false }));
    pendM.rotation.x = -Math.PI / 2; pendM.visible = false; scene.add(pendM);
    const probe = (color: number) => { const g = new THREE.Group(); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.6, 6, 16), pbr('probeTip', { color: 0xd0d3d8, metal: 1, rough: 0.25 })); tip.rotation.x = Math.PI; tip.position.y = 3; const grip = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.3, 22, 20), pbr('probe' + color, { color, rough: 0.5 })); grip.position.y = 17; g.add(tip, grip); g.rotation.z = 0.35; g.visible = false; scene.add(g); return g; };
    const redProbe = probe(0xd6342b), blackProbe = probe(0x1d1e21);
    const selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffffff); selBox.visible = false; scene.add(selBox);
    // current flow: glowing dots that travel along each wire carrying current (same phase as the 2D dashes)
    const FLOW_MAX = 800;
    const flow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: 0x8af0ae, toneMapped: false }), FLOW_MAX);
    flow.count = 0; flow.frustumCulled = false; scene.add(flow);

    const cam = new THREE.PerspectiveCamera(30, 1, 1, 4000);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true; ctl.dampingFactor = 0.12;
    ctl.maxPolarAngle = Math.PI * 0.47; ctl.minDistance = 40; ctl.maxDistance = 700;
    ctl.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    ctl.screenSpacePanning = true;

    // ── parts, rebuilt only when a part changes ──
    const objs = new Map<string, { sig: string; b: Built; part: Part }>();
    let lastParts: Part[] | null = null, lastDamage = '';
    let bounds = benchBounds(false, false, false);
    const sync = () => {
      const { parts, damage } = live.current;
      const dmg = JSON.stringify(damage);
      if (parts === lastParts && dmg === lastDamage) return;
      lastParts = parts; lastDamage = dmg;
      const seen = new Set<string>(), slots: Record<string, number> = {};
      for (const p of parts) {
        const slot = OFFBOARD.has(p.kind) ? (slots[p.kind] = (slots[p.kind] ?? -1) + 1) : 0;
        const s = sig(p, !!damage[p.id]) + '#' + slot;
        seen.add(p.id);
        const cur = objs.get(p.id);
        if (cur && cur.sig === s) { cur.part = p; continue; }
        if (cur) { scene.remove(cur.b.group); disposeTree(cur.b.group); }
        let b: Built;
        try { b = buildPart(p, !!damage[p.id], slot); } catch { continue; }
        scene.add(b.group);
        objs.set(p.id, { sig: s, b, part: p });
      }
      for (const [id, o] of objs) if (!seen.has(id)) { scene.remove(o.b.group); disposeTree(o.b.group); objs.delete(id); }
      const kinds = new Set(parts.map(p => p.kind));
      const nb = benchBounds(kinds.has('uno'), kinds.has('battery'), kinds.has('motor') || kinds.has('servo'));
      if (!nb.equals(bounds)) { bounds = nb; frame(cs.view, true); }
    };

    // ── camera views ──
    const cs = { view: initialView.current };
    const tween = { t: 1, fromP: new THREE.Vector3(), toP: new THREE.Vector3(), fromT: new THREE.Vector3(), toT: new THREE.Vector3() };
    const frame = (v: CamView, snap = false) => {
      cs.view = v;
      const c = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
      const aspect = Math.max(0.5, el.clientWidth / Math.max(1, el.clientHeight));
      const fov = (cam.fov * Math.PI) / 180;
      const fitH = size.z / (2 * Math.tan(fov / 2)), fitW = size.x / (2 * Math.tan(fov / 2) * aspect);
      // top view: fit the board's footprint; angled views: fit its bounding sphere, so tall parts near the camera
      // (the 9 V battery, the Uno) are never cut off in a narrow Split pane
      const hfov = 2 * Math.atan(Math.tan(fov / 2) * aspect), r = size.length() / 2;
      const d = v === 'top' ? Math.max(fitH, fitW) : Math.max(Math.max(fitH, fitW) * 0.96, (r / Math.sin(Math.min(fov, hfov) / 2)) * 0.6);
      const target = c.clone(); target.y = 0;
      const pos = v === 'top' ? target.clone().add(new THREE.Vector3(0, d + 10, 0.001))
        : v === 'front' ? target.clone().add(new THREE.Vector3(0, d * 0.35, d * 0.95))
        : target.clone().add(new THREE.Vector3(-d * 0.18, d * 0.78, d * 0.72));
      if (snap) { cam.position.copy(pos); ctl.target.copy(target); tween.t = 1; }
      else { tween.fromP.copy(cam.position); tween.toP.copy(pos); tween.fromT.copy(ctl.target); tween.toT.copy(target); tween.t = 0; }
      ctl.enableRotate = v !== 'top';
    };
    api.current = { setView: (v, snap) => { userMoved = false; frame(v, snap); } };

    // ── picking ──
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const planeBoard = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), planeUno = new THREE.Plane(new THREE.Vector3(0, 1, 0), -UNO.headerTop);
    const setRay = (e: PointerEvent) => { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam); };
    const pickHole = (): Hole | null => {
      const p = new THREE.Vector3();
      if (objs.has(live.current.parts.find(x => x.kind === 'uno')?.id ?? '')) {
        if (ray.ray.intersectPlane(planeUno, p)) { const u = unoPinAt(p.x, p.z); if (u) return u; }
      }
      if (!ray.ray.intersectPlane(planeBoard, p)) return null;
      if (p.x < BB.x0 || p.x > BB.x1 || p.z < BB.z0 || p.z > BB.z1) return null;
      return holeAt(p.x, p.z);
    };
    const pickPart = (): Part | null => {
      const groups = [...objs.values()].map(o => o.b.group);
      const hit = ray.intersectObjects(groups, true)[0];
      const id = hit?.object.userData.partId as string | undefined;
      return id ? live.current.parts.find(p => p.id === id) ?? null : null;
    };
    const ptr: { down: { x: number; y: number; part: Part | null } | null; hover: Hole | null } = { down: null, hover: null };
    const onMove = (e: PointerEvent) => {
      setRay(e);
      const L = live.current;
      const part = L.placing ? null : pickPart();
      renderer.domElement.style.cursor = part ? 'pointer' : L.placing ? 'crosshair' : '';
      const h = part ? null : pickHole();
      if (h !== ptr.hover) { ptr.hover = h; L.onHover(h); }
      const r = renderer.domElement.getBoundingClientRect();
      if (h) setTip({ x: e.clientX - r.left, y: e.clientY - r.top, text: `${h.startsWith('uno:') ? 'Uno ' + h.slice(4) : h.replace(':', '')} · ${stripName(stripOf(h))}` });
      else if (part) setTip({ x: e.clientX - r.left, y: e.clientY - r.top, text: part.kind === 'switch' ? 'Click to flip' : part.kind === 'button' ? 'Press and hold' : 'Click to inspect' });
      else setTip(null);
    };
    const onDown = (e: PointerEvent) => {
      setRay(e);
      const L = live.current;
      const part = L.placing ? null : pickPart();
      ptr.down = { x: e.clientX, y: e.clientY, part };
      if (part) { ctl.enabled = false; L.onPartDown(part, e as unknown as React.PointerEvent); }
    };
    const onUp = (e: PointerEvent) => {
      const d = ptr.down; ptr.down = null; ctl.enabled = true;
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
      setRay(e);
      const L = live.current;
      if (d.part) { L.onPartClick(d.part); return; }
      const h = pickHole();
      if (h) L.onHole(h);
    };
    const onLeave = () => { if (ptr.hover) { ptr.hover = null; live.current.onHover(null); } setTip(null); };
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointerleave', onLeave);

    // ── resize + loop ──
    // refit when the pane changes shape (3D ↔ Split), unless the learner has moved the camera themselves
    let userMoved = false;
    ctl.addEventListener('start', () => { userMoved = true; });
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth, h = Math.max(1, el.clientHeight);
      renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
      cam.aspect = w / h; cam.updateProjectionMatrix();
      if (!userMoved) frame(cs.view, true);
    });
    ro.observe(el);
    const gov = governor(renderer, el, () => { const w = el.clientWidth, h = Math.max(1, el.clientHeight); renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; });
    let lastT = performance.now();
    sync(); frame(cs.view, true);
    let raf = 0, wasPlacing = false;
    const tmp = new THREE.Vector3();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const nowT = performance.now(); gov.frame((nowT - lastT) / 1000); lastT = nowT;
      if (!gov.visible()) return; // off screen or hidden tab
      sync();
      const L = live.current;
      // wiring happens from straight above; turning back is the learner's choice
      if (L.placing && !wasPlacing && cs.view !== 'top') { frame('top'); setViewState('top'); L.onView?.('top'); }
      wasPlacing = L.placing;
      if (tween.t < 1) {
        tween.t = Math.min(1, tween.t + 0.08);
        const k = 1 - Math.pow(1 - tween.t, 3);
        cam.position.lerpVectors(tween.fromP, tween.toP, k); ctl.target.lerpVectors(tween.fromT, tween.toT, k);
      }
      ctl.update();
      const lv: Live = { res: L.res, t: L.t, pressed: L.pressed };
      for (const o of objs.values()) o.b.update?.({ ...lv, part: o.part });
      // highlights
      const hh = L.hoverHole ? stripHoles(L.hoverHole) : [];
      hi.count = Math.min(64, hh.length);
      const m = new THREE.Matrix4();
      for (let i = 0; i < hi.count; i++) { const p = hole3(hh[i]); m.makeTranslation(p.x, p.y + 0.06, p.z); hi.setMatrixAt(i, m); }
      hi.instanceMatrix.needsUpdate = true;
      if (L.pendingHole) { const p = hole3(L.pendingHole); pendM.position.set(p.x, p.y + 0.15, p.z); pendM.visible = true; } else pendM.visible = false;
      for (const [pr, h] of [[redProbe, L.meter.red], [blackProbe, L.meter.black]] as const) {
        if (h) { const p = hole3(h); pr.position.set(p.x, p.y, p.z); pr.visible = true; } else pr.visible = false;
      }
      let nf = 0;
      if (L.showFlow && L.res?.powered) {
        for (const o of objs.values()) {
          const path = o.b.group.userData.flowPath as THREE.Curve<THREE.Vector3> | undefined;
          const r = L.res.parts[o.part.id];
          if (!path || !r || Math.abs(r.i) < 2e-4) continue;
          const n = Math.max(3, Math.round(path.getLength() / 3.2));
          const off = (L.phase[o.part.id] ?? 0) / 11;
          for (let k = 0; k < n && nf < FLOW_MAX; k++) {
            const u = ((((k / n + off * 0.25) % 1) + 1) % 1);
            path.getPointAt(u, tmp); m.makeTranslation(tmp.x, tmp.y, tmp.z); flow.setMatrixAt(nf++, m);
          }
        }
      }
      flow.count = nf; flow.instanceMatrix.needsUpdate = true;
      const sel = L.selected ? objs.get(L.selected) : undefined;
      if (sel) { selBox.box.setFromObject(sel.b.group).expandByScalar(0.8); selBox.visible = true; } else selBox.visible = false;
      renderer.render(scene, cam);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); gov.dispose(); ctl.dispose();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      scene.traverse(o => { const mm = o as THREE.Mesh; mm.geometry?.dispose(); });
      for (const o of objs.values()) disposeTree(o.b.group);
      renderer.dispose(); renderer.forceContextLoss(); el.removeChild(renderer.domElement);
    };
  }, []);


  const pick = (v: CamView) => { setViewState(v); api.current?.setView(v); props.onView?.(v); };
  return (
    <div className={'b3d' + (props.compact ? ' compact' : '')}>
      <div className="b3d-canvas" ref={host} />
      <div className="b3d-views" role="group" aria-label="Camera">
        {(['angle', 'top', 'front'] as CamView[]).map(v => <button key={v} className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => pick(v)}>{v === 'angle' ? '3/4' : v === 'top' ? 'Top' : 'Front'}</button>)}
      </div>
      {tip && <div className="b3d-tip" style={{ left: tip.x + 14, top: tip.y + 12 }}>{tip.text}</div>}
    </div>
  );
}
