// #/render/<goal>: one full-window product shot per Learn goal, rendered from our own models so the
// cards show what you will actually build. scripts/render-goals.cjs screenshots these into src/assets/goals.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { breadboard, buildPart, deskMat, type Live } from '../bench3d/parts3d';
import { makeRenderer, studioBackdrop, studioLights } from '../bench3d/look';
import SOL from '../content/projects/solutions.json';
import { makePart, type Part } from '../engine/parts';
import { advance, newMeter, newSimState, type SolveResult } from '../engine/solver';
import { PROJECTS } from '../studio/projects';

const SOLUTIONS = SOL as unknown as Record<string, { parts: Part[]; res: SolveResult | null }>;
type Shot = { objs: THREE.Object3D[]; dir: THREE.Vector3; fill: number; live?: Live; updates?: ((l: Live) => void)[]; lift?: number };

function circuit(parts: Part[], res: SolveResult | null, dir: THREE.Vector3, fill = 0.78): Shot {
  const slots: Record<string, number> = {}, updates: ((l: Live) => void)[] = [];
  const objs: THREE.Object3D[] = [deskMat(), breadboard()];
  for (const p of parts) {
    const off = p.kind === 'battery' || p.kind === 'motor' || p.kind === 'servo';
    const b = buildPart(p, false, off ? (slots[p.kind] = (slots[p.kind] ?? -1) + 1) : 0);
    objs.push(b.group); if (b.update) updates.push(l => b.update!({ ...l, part: p }));
  }
  return { objs, dir, fill, live: { res, t: 0, pressed: new Set() }, updates };
}
function solve(parts: Part[], ms = 300): SolveResult | null {
  const st = newSimState(), meter = newMeter(); let ctx, res: SolveResult | null = null;
  for (let i = 0; i < ms; i++) { const o = advance(st, { parts, meter, pressed: new Set(), dt: 0.001 }, ctx); ctx = o.ctx; res = o.res; }
  return res;
}
function robot(id: string, dir: THREE.Vector3): Shot {
  const p = PROJECTS.find(x => x.id === id)!;
  const b = p.build();
  const floor = deskMat(4000);
  floor.position.y = 0;
  return { objs: [floor, b.asm.root], dir, fill: id === 'arm' ? 0.7 : 0.72 };
}
function lineup(): Shot {
  const items: Part[] = [
    makePart('resistor', ['c:10', 'c:14'], { ohms: 4700 }), makePart('led', ['c:10', 'c:11'], { color: 'red' }), makePart('cap', ['c:10', 'c:11'], { uF: 100, vmax: 16 }),
    makePart('ic', ['f:10', 'f:11', 'f:12', 'f:13', 'f:14', 'f:15', 'f:16', 'e:16', 'e:15', 'e:14', 'e:13', 'e:12', 'e:11', 'e:10'], { chip: '74HC08' }),
    makePart('npn', ['c:10', 'c:11', 'c:12']), makePart('pot', ['c:10', 'c:11', 'c:12']), makePart('button', ['c:10', 'c:12']), makePart('led', ['c:10', 'c:11'], { color: 'green' }), makePart('cap', ['c:10', 'c:11'], { uF: 0.1 }),
  ];
  const objs: THREE.Object3D[] = [deskMat()];
  const cols = 3, gap = 26;
  items.forEach((p, i) => {
    const g = buildPart(p, false).group;
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3());
    const holder = new THREE.Group(); g.position.set(-c.x, -box.min.y - 8.5, -c.z); holder.add(g);
    holder.position.set(((i % cols) - 1) * gap * 1.5, 0, (Math.floor(i / cols) - 1) * gap);
    holder.rotation.y = (i % 2 ? 0.25 : -0.2);
    objs.push(holder);
  });
  return { objs, dir: new THREE.Vector3(-0.3, 0.9, 0.85), fill: 0.7 };
}

function shot(goal: string): Shot | null {
  switch (goal) {
    case 'robots': return robot('arm', new THREE.Vector3(1, 0.42, 0.9));
    case 'machines': return robot('hexapod', new THREE.Vector3(0.9, 0.7, 1));
    case 'components': return lineup();
    case 'logic': { const s = SOLUTIONS['p-staircase']; const parts = s.parts.map(p => (p.id === 'swA' ? { ...p, props: { ...p.props, closed: 1 } } : p.id === 'swB' ? { ...p, props: { ...p.props, closed: 0 } } : p)); return circuit(parts, solve(parts), new THREE.Vector3(-0.2, 0.85, 0.75), 0.74); }
    case 'circuits': { const s = SOLUTIONS['p-staircase']; void s; const parts: Part[] = [
      makePart('battery', ['bp:1', 'bn:1'], { volts: 9, rint: 1.5 }, 'b'), makePart('wire', ['bp:4', 'h:4'], { color: '#e2483d' }),
      makePart('resistor', ['g:4', 'g:9'], { ohms: 470 }), makePart('led', ['f:9', 'f:10'], { color: 'red' }, 'l1'), makePart('wire', ['j:10', 'bn:10'], { color: '#2b2b2b' }),
      makePart('resistor', ['i:12', 'i:16'], { ohms: 470 }), makePart('wire', ['bp:12', 'j:12'], { color: '#e2483d' }), makePart('led', ['h:16', 'h:17'], { color: 'green' }, 'l2'), makePart('wire', ['j:17', 'bn:17'], { color: '#2b2b2b' }),
      makePart('cap', ['c:20', 'c:21'], { uF: 100, vmax: 16 }), makePart('wire', ['tp:20', 'a:20'], { color: '#e2483d' }), makePart('wire', ['a:21', 'tn:21'], { color: '#2b2b2b' }),
      makePart('wire', ['bp:29', 'tp:29'], { color: '#e2483d' }), makePart('wire', ['bn:28', 'tn:28'], { color: '#2b2b2b' }),
    ]; return circuit(parts, solve(parts), new THREE.Vector3(-0.25, 0.85, 0.75), 0.74); }
    case 'mcu': { const s = SOLUTIONS['p-traffic']; return circuit(s.parts, s.res, new THREE.Vector3(-0.15, 0.95, 0.85), 0.82); }
  }
  return null;
}

export default function RenderGoal({ goal }: { goal: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!; const s = shot(goal); if (!s) return;
    const r = makeRenderer({ preserve: true }); r.setPixelRatio(1);
    const W = el.clientWidth, H = el.clientHeight; r.setSize(W, H); el.appendChild(r.domElement);
    const scene = new THREE.Scene(); scene.background = studioBackdrop('#26272c', '#0d0d0f');
    const content = new THREE.Group(); for (const o of s.objs) content.add(o); scene.add(content);
    const box = new THREE.Box3(); for (const o of s.objs) if (!(o as THREE.Mesh).isMesh || !((o as THREE.Mesh).material instanceof THREE.ShadowMaterial)) box.expandByObject(o);
    const span = box.getSize(new THREE.Vector3()).length();
    studioLights(scene, r, span * 0.7);
    if (s.live) for (const u of s.updates ?? []) u(s.live);
    const cam = new THREE.PerspectiveCamera(26, W / H, 1, span * 20);
    const c = box.getCenter(new THREE.Vector3());
    const rad = span / 2;
    const d = rad / Math.sin((cam.fov * Math.PI) / 360) * s.fill;
    cam.position.copy(c).addScaledVector(s.dir.clone().normalize(), d); cam.lookAt(c);
    r.render(scene, cam);
    document.title = 'ready';
    return () => { r.dispose(); el.innerHTML = ''; };
  }, [goal]);
  return <div ref={host} style={{ position: 'fixed', inset: 0, zIndex: 100, background: '#0d0d0f' }} />;
}
