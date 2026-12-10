// Component explorer: a real 3D model of the part that pulls apart (explode slider) with each piece named.
// Click a name (or the piece) to read what it does; the three numbers you need from its datasheet sit beside.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { INSIDE, type Inside } from '../bench3d/inside';
import type { InsideKey } from '../bench3d/insideKeys';
import { disposeTree, makeRenderer, studioEnv, studioLights } from '../bench3d/look';
import { calm, governor } from '../bench3d/perf';
import { Slider } from './kit';

export default function InsideViewer({ kind }: { kind: InsideKey }) {
  const host = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null);
  const [apart, setApart] = useState(0.6);
  const [pick, setPick] = useState(0);
  const model: Inside = useMemo(() => INSIDE[kind].make(), [kind]);
  const apartRef = useRef(apart); const pickRef = useRef(pick);
  useEffect(() => { apartRef.current = apart; }, [apart]);
  useEffect(() => { pickRef.current = pick; }, [pick]);

  useEffect(() => {
    const el = host.current!; const r = makeRenderer({ alpha: true });
    el.appendChild(r.domElement);
    const scene = new THREE.Scene(); scene.environment = studioEnv(r);
    studioLights(scene, r, 60);
    const ins = model; scene.add(ins.group);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.5, 2000);
    const ctl = new OrbitControls(cam, r.domElement); ctl.enableDamping = true; ctl.enablePan = false;
    const box = new THREE.Box3().setFromObject(ins.group), mid = box.getCenter(new THREE.Vector3());
    ctl.target.copy(mid); cam.position.copy(mid).add(new THREE.Vector3(1, 0.75, 1.35).normalize().multiplyScalar(ins.size * 2.4));
    ctl.minDistance = ins.size * 0.8; ctl.maxDistance = ins.size * 5;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const onClick = (e: PointerEvent) => {
      const b = r.domElement.getBoundingClientRect(); ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      const hit = ray.intersectObject(ins.group, true)[0]; if (!hit) return;
      const i = ins.pieces.findIndex(p => { let o: THREE.Object3D | null = hit.object; while (o) { if (o === p.obj) return true; o = o.parent; } return false; });
      if (i >= 0) setPick(i);
    };
    const down = { x: 0, y: 0 };
    const pd = (e: PointerEvent) => { down.x = e.clientX; down.y = e.clientY; };
    const pu = (e: PointerEvent) => { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) onClick(e); };
    r.domElement.addEventListener('pointerdown', pd); r.domElement.addEventListener('pointerup', pu);
    const size = () => { const w = el.clientWidth, h = el.clientHeight; r.setSize(w, h, false); cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(size); ro.observe(el); size();
    const gov = governor(r, el, size); let lastT = performance.now();
    const wp = new THREE.Vector3(); let raf = 0, cur = apartRef.current;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const nowT = performance.now(); gov.frame((nowT - lastT) / 1000); lastT = nowT;
      if (!gov.visible()) return;
      cur = calm() ? apartRef.current : cur + (apartRef.current - cur) * 0.18;
      ins.pieces.forEach((p, i) => {
        const base = p.obj.userData.base as THREE.Vector3;
        p.obj.position.copy(base).addScaledVector(p.dir, cur * ins.size * 0.32);
        const on = i === pickRef.current;
        p.obj.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && 'emissive' in m && !m.userData.glow) { m.userData.glow0 ??= m.emissive.getHex(); m.emissive.setHex(on ? 0x241a06 : m.userData.glow0); } });
      });
      ctl.update(); r.render(scene, cam);
      const t = tags.current; if (!t) return;
      ins.pieces.forEach((p, i) => {
        const b2 = new THREE.Box3().setFromObject(p.obj); b2.getCenter(wp); wp.add(p.anchor).project(cam);
        const n = t.children[i] as HTMLElement | undefined; if (!n) return;
        n.style.transform = `translate(${((wp.x + 1) / 2) * el.clientWidth}px, ${((1 - wp.y) / 2) * el.clientHeight}px)`;
        n.style.opacity = wp.z >= 1 ? '0' : i === pickRef.current || cur > 0.3 ? '1' : '0.25';
      });
    };
    loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); gov.dispose(); ctl.dispose(); r.domElement.removeEventListener('pointerdown', pd); r.domElement.removeEventListener('pointerup', pu); disposeTree(scene); r.dispose(); r.domElement.remove(); };
  }, [model]);

  const sel = model.pieces[pick];
  return (
    <div className="inside">
      <div className="inside-stage">
        <div ref={host} className="inside-canvas" role="img" aria-label={`${INSIDE[kind].title} taken apart in 3D. The pieces are listed beside it.`} />
        <div ref={tags} className="inside-tags" aria-hidden>
          {model.pieces.map((_, i) => <button key={i} tabIndex={-1} className={'inside-tag' + (i === pick ? ' on' : '')} onClick={() => setPick(i)}><i>{i + 1}</i></button>)}
        </div>
        <label className="inside-slider">
          <span>Together</span>
          <Slider value={apart} min={0} max={1} step={0.01} onChange={setApart} label="Pull the part apart" format={v => `${Math.round(v * 100)} %`} className="inside-k" />
          <span>Apart</span>
        </label>
      </div>
      <aside className="inside-side">
        <h3>{INSIDE[kind].title}: what's inside</h3>
        <ol className="inside-list">
          {model.pieces.map((p, i) => <li key={i}><button className={i === pick ? 'on' : ''} aria-pressed={i === pick} onClick={() => setPick(i)}><i>{i + 1}</i>{p.label}</button></li>)}
        </ol>
        {sel && <p className="inside-note">{sel.note}</p>}
        <dl className="inside-facts">{model.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p className="muted small">Package sizes follow the standard drawings; inside proportions are typical, not one maker's part.</p>
      </aside>
    </div>
  );
}
