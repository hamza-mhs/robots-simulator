import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { Card, Slider } from './Calc';

interface Params { W: number; L: number; T: number; R: number; hole: number; inset: number; servo: boolean; sw: number; sl: number }

/** The sketch: a rounded rectangle with 4 mounting holes and an optional servo pocket, in mm. */
function sketch(p: Params) {
  const s = new THREE.Shape();
  const w = p.W / 2, l = p.L / 2, r = Math.min(p.R, w - 0.5, l - 0.5);
  s.moveTo(-w + r, -l);
  s.lineTo(w - r, -l); s.absarc(w - r, -l + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, l - r); s.absarc(w - r, l - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w + r, l); s.absarc(-w + r, l - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w, -l + r); s.absarc(-w + r, -l + r, r, Math.PI, Math.PI * 1.5, false);
  const holes: [number, number][] = [[-w + p.inset, -l + p.inset], [w - p.inset, -l + p.inset], [w - p.inset, l - p.inset], [-w + p.inset, l - p.inset]];
  for (const [x, y] of holes) {
    const h = new THREE.Path();
    h.absarc(x, y, p.hole / 2, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  let pocketOk = true;
  if (p.servo) {
    const a = p.sw / 2, b = p.sl / 2;
    pocketOk = a < w - p.inset - p.hole && b < l - p.inset - p.hole;
    if (pocketOk) {
      const c = new THREE.Path();
      c.moveTo(-a, -b); c.lineTo(-a, b); c.lineTo(a, b); c.lineTo(a, -b); c.lineTo(-a, -b);
      s.holes.push(c);
    }
  }
  return { shape: s, holes, pocketOk };
}

export default function CadWidget() {
  const [p, setP] = useState<Params>({ W: 40, L: 60, T: 3, R: 4, hole: 3.3, inset: 5, servo: true, sw: 12.6, sl: 23.2 });
  const [view, setView] = useState<'3d' | 'sketch'>('3d');
  const set = (k: Partial<Params>) => setP(x => ({ ...x, ...k }));
  const geom = useMemo(() => {
    const { shape } = sketch(p);
    const g = new THREE.ExtrudeGeometry(shape, { depth: p.T, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 2, curveSegments: 24 });
    g.rotateX(-Math.PI / 2);
    return g;
  }, [p]);
  const sk = sketch(p);
  const host = useRef<HTMLDivElement>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);

  useEffect(() => {
    if (view !== '3d') return;
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(35, 1, 1, 2000);
    cam.position.set(70, 80, 90);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.2));
    const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(40, 80, 30); scene.add(d);
    const grid = new THREE.GridHelper(200, 20, 0x5a6470, 0x3a4048); scene.add(grid);
    const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: 0xef8a1f, roughness: 0.55, metalness: 0.05 }));
    meshRef.current = mesh;
    scene.add(mesh);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom, 25), new THREE.LineBasicMaterial({ color: 0x3b2410 }));
    scene.add(edges);
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    let raf = 0;
    const loop = () => { ctl.update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
    loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose(); edges.geometry.dispose(); el.removeChild(renderer.domElement); };
  }, [geom, view]);

  const exportSTL = () => {
    const mesh = meshRef.current ?? new THREE.Mesh(geom);
    const data = new STLExporter().parse(mesh, { binary: true }) as DataView;
    const blob = new Blob([data.buffer as ArrayBuffer], { type: 'model/stl' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `servo-plate-${p.W}x${p.L}x${p.T}.stl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const sc = 3.2, cx = 160, cy = 120;
  return (
    <Card title="Parametric part: servo mounting plate" foot="Units: mm. Hole 3.3 mm = M3 clearance on most FDM printers. Pocket 12.6 × 23.2 mm fits an SG90/MG90S body (~12.2 × 22.8 mm) with ~0.2 mm clearance per side.">
      <div className="seg w-seg">
        <button className={view === '3d' ? 'on' : ''} onClick={() => setView('3d')}>3D solid (extrude)</button>
        <button className={view === 'sketch' ? 'on' : ''} onClick={() => setView('sketch')}>2D sketch</button>
        <button onClick={exportSTL}>Export STL</button>
      </div>
      {view === '3d' ? <div ref={host} className="three-host short" /> : (
        <svg viewBox="0 0 320 240" className="w-svg sketch">
          <defs><pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" fill="none" stroke="var(--line)" strokeWidth="0.5" /></pattern></defs>
          <rect width="320" height="240" fill="url(#grid)" />
          <g transform={`translate(${cx} ${cy}) scale(${sc} ${-sc})`}>
            <path d={shapeToPath(sk.shape)} fill="none" stroke="var(--accent)" strokeWidth={0.5} />
            {sk.shape.holes.map((h, i) => <path key={i} d={pathToD(h)} fill="none" stroke="var(--accent)" strokeWidth={0.5} />)}
          </g>
          <text x={cx} y={cy + (p.L / 2) * sc + 16} className="w-note" textAnchor="middle">W = {p.W} mm</text>
          <text x={cx + (p.W / 2) * sc + 8} y={cy} className="w-note">L = {p.L} mm</text>
          <text x={8} y={16} className="w-note">Sketch: fully constrained by the parameters below</text>
        </svg>
      )}
      {!sk.pocketOk && <p className="w-warn">The servo pocket would cut into the mounting holes: the constraint is violated, so the pocket is skipped. Make the plate bigger.</p>}
      <div className="w-grid2">
        <Slider label="Width W" value={p.W} min={20} max={80} onChange={v => set({ W: v })} show={`${p.W} mm`} />
        <Slider label="Length L" value={p.L} min={20} max={90} onChange={v => set({ L: v })} show={`${p.L} mm`} />
        <Slider label="Thickness" value={p.T} min={1.2} max={8} step={0.2} onChange={v => set({ T: v })} show={`${p.T} mm`} />
        <Slider label="Corner radius" value={p.R} min={0.5} max={10} step={0.5} onChange={v => set({ R: v })} show={`${p.R} mm`} />
        <Slider label="Hole Ø" value={p.hole} min={2} max={5} step={0.1} onChange={v => set({ hole: v })} show={`${p.hole} mm`} />
        <Slider label="Hole inset" value={p.inset} min={3} max={12} step={0.5} onChange={v => set({ inset: v })} show={`${p.inset} mm`} />
      </div>
      <label className="chk"><input type="checkbox" checked={p.servo} onChange={e => set({ servo: e.target.checked })} /> servo pocket (cut feature)</label>
    </Card>
  );
}

function pathToD(path: THREE.Path) {
  const pts = path.getPoints(48);
  return 'M ' + pts.map(v => `${v.x.toFixed(2)} ${v.y.toFixed(2)}`).join(' L ') + ' Z';
}
const shapeToPath = (s: THREE.Shape) => pathToD(s);
