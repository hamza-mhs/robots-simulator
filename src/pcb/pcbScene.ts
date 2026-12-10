// Three.js scene for a board: FR-4, solder mask, exposed pads, holes, tracks under the mask, silkscreen
// and simple part bodies at their datasheet sizes. Shape and placement only, not an electrical model.
import * as THREE from 'three';
import { fpFor, placedPads, type Board } from './board';
import type { Shape } from './geom';

const T = 1.6; // board thickness, mm
function outline(s: Shape, grow = 0): THREE.Shape {
  const sh = new THREE.Shape();
  if (s.kind === 'poly') { s.pts.forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]))); sh.closePath(); return sh; }
  const r = s.r + grow, [ax, ay] = s.a, [bx, by] = s.b;
  if (ax === bx && ay === by) { sh.absarc(ax, ay, r, 0, Math.PI * 2, false); return sh; }
  const ang = Math.atan2(by - ay, bx - ax);
  sh.absarc(bx, by, r, ang - Math.PI / 2, ang + Math.PI / 2, false);
  sh.absarc(ax, ay, r, ang + Math.PI / 2, ang + (3 * Math.PI) / 2, false);
  sh.closePath();
  return sh;
}
/** a flat shape lying on the board at height y (shape coords are board x, board y → world x, z) */
function flat(shapes: THREE.Shape[], y: number, mat: THREE.Material) {
  const g = new THREE.ShapeGeometry(shapes, 16);
  g.rotateX(Math.PI / 2); // (x, y, 0) → (x, 0, y)
  const m = new THREE.Mesh(g, mat); m.position.y = y; return m;
}

export function buildBoardScene(b: Board): THREE.Group {
  const root = new THREE.Group();
  const fpOf = fpFor(b);
  const pads = placedPads(b, fpOf);
  const mask = new THREE.MeshStandardMaterial({ color: 0x1d5e36, roughness: 0.55, metalness: 0.05 });
  const fr4 = new THREE.MeshStandardMaterial({ color: 0xc9b98a, roughness: 0.9 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9ad55, roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide });
  const trace = new THREE.MeshStandardMaterial({ color: 0x2f8a52, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide });
  const hole = new THREE.MeshBasicMaterial({ color: 0x0b0b0c });
  const silk = new THREE.MeshBasicMaterial({ color: 0xf4f4f0, side: THREE.DoubleSide });

  // board: core with a mask skin on each face, with holes cut through
  const outer = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(b.w, 0), new THREE.Vector2(b.w, b.h), new THREE.Vector2(0, b.h)]);
  const holes = [...pads.filter(p => p.pad.drill).map(p => ({ x: p.c[0], y: p.c[1], r: p.pad.drill! / 2 })), ...b.vias.map(v => ({ x: v.at[0], y: v.at[1], r: v.drill / 2 }))];
  for (const h of holes) { const p = new THREE.Path(); p.absarc(h.x, h.y, h.r, 0, Math.PI * 2, true); outer.holes.push(p); }
  const core = new THREE.ExtrudeGeometry(outer, { depth: T, bevelEnabled: false, curveSegments: 24 });
  core.rotateX(Math.PI / 2); // extrude along +y → down; top face at y = 0
  root.add(new THREE.Mesh(core, [mask, fr4]));

  for (const side of [0, 1] as const) {
    const y = side === 0 ? 0.02 : -T - 0.02;
    const tr = b.tracks.filter(t => t.layer === (side === 0 ? 'F.Cu' : 'B.Cu')).map(t => outline({ kind: 'stadium', a: t.a, b: t.b, r: t.w / 2 }));
    if (tr.length) root.add(flat(tr, y, trace));
    const pd = pads.filter(p => p.pad.type === 'thru_hole' || p.pad.layers.includes(side === 0 ? 'F.Cu' : 'B.Cu')).map(p => {
      const s = outline(p.shape);
      if (p.pad.drill) { const hp = new THREE.Path(); hp.absarc(p.c[0], p.c[1], p.pad.drill / 2, 0, Math.PI * 2, true); s.holes.push(hp); }
      return s;
    });
    const vs = b.vias.map(v => { const s = outline({ kind: 'stadium', a: v.at, b: v.at, r: v.size / 2 }); const hp = new THREE.Path(); hp.absarc(v.at[0], v.at[1], v.drill / 2, 0, Math.PI * 2, true); s.holes.push(hp); return s; });
    root.add(flat([...pd, ...vs], y + (side === 0 ? 0.01 : -0.01), gold));
  }
  // plated barrels
  for (const h of holes) {
    const g = new THREE.CylinderGeometry(h.r, h.r, T, 20, 1, true);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8a6d33, metalness: 0.8, roughness: 0.4, side: THREE.BackSide }));
    m.position.set(h.x, -T / 2, h.y); root.add(m);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(h.r * 0.98, 20), hole); cap.rotation.x = -Math.PI / 2; cap.position.set(h.x, -T + 0.05, h.y); root.add(cap);
  }
  // silkscreen
  const silkShapes: THREE.Shape[] = [];
  for (const c of b.components) {
    const fp = fpOf(c.footprint), r = (c.rot * Math.PI) / 180;
    const P = (q: [number, number]): [number, number] => [c.x + q[0] * Math.cos(r) + q[1] * Math.sin(r), c.y - q[0] * Math.sin(r) + q[1] * Math.cos(r)];
    for (const l of fp.silk) silkShapes.push(outline({ kind: 'stadium', a: P(l.a), b: P(l.b), r: Math.max(0.06, l.w / 2) }));
  }
  if (silkShapes.length) root.add(flat(silkShapes, 0.035, silk));

  // part bodies
  for (const c of b.components) {
    const spec = b.parts.find(p => p.ref === c.ref);
    const ps = pads.filter(p => p.ref === c.ref);
    if (!ps.length) continue;
    const cx = ps.reduce((s, p) => s + p.c[0], 0) / ps.length, cy = ps.reduce((s, p) => s + p.c[1], 0) / ps.length;
    const g = new THREE.Group();
    const leadMat = new THREE.MeshStandardMaterial({ color: 0xc8c8cc, metalness: 0.9, roughness: 0.3 });
    const lead = (x: number, z: number, top: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, top + T + 1, 8), leadMat); m.position.set(x, (top - T - 1) / 2, z); g.add(m); };
    if (spec?.kind === 'led') {
      const red = new THREE.MeshPhysicalMaterial({ color: 0xe0352b, roughness: 0.15, transmission: 0.25, transparent: true, opacity: 0.92, emissive: 0x3a0806 });
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 1, 32), red); fl.position.set(cx, 1.5, cy); g.add(fl);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 5.2, 32), red); body.position.set(cx, 4.6, cy); g.add(body);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), red); dome.position.set(cx, 7.2, cy); g.add(dome);
      for (const p of ps) lead(p.c[0], p.c[1], 1);
    } else if (spec?.kind === 'resistor' && ps.length === 2 && !/Vertical/.test(c.footprint)) {
      const [a, z] = ps, len = Math.hypot(z.c[0] - a.c[0], z.c[1] - a.c[1]), h = 1.25 + 0.6;
      const body = new THREE.Group();
      body.add(new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 6.3, 24), new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 0.6 })));
      [[-1.9, 0xc0392b], [-1.1, 0xc0392b], [-0.3, 0x6b3a1e], [1.9, 0xc9a227]].forEach(([y, col]) => { const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.27, 1.27, 0.45, 24), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })); ring.position.y = y; body.add(ring); });
      body.rotation.z = Math.PI / 2; body.rotation.y = -Math.atan2(z.c[1] - a.c[1], z.c[0] - a.c[0]);
      body.position.set(cx, h, cy); g.add(body);
      for (const p of [a, z]) lead(p.c[0], p.c[1], h);
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, len, 8), leadMat); wire.rotation.z = Math.PI / 2; wire.rotation.y = body.rotation.y; wire.position.set(cx, h, cy); g.add(wire);
    } else if (spec?.kind === 'header') {
      const xs = ps.map(p => p.c[0]), ys = ps.map(p => p.c[1]);
      const blk = new THREE.Mesh(new THREE.BoxGeometry(Math.max(...xs) - Math.min(...xs) + 2.54, 2.5, Math.max(...ys) - Math.min(...ys) + 2.54), new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 }));
      blk.position.set(cx, 1.25, cy); g.add(blk);
      for (const p of ps) { const pin = new THREE.Mesh(new THREE.BoxGeometry(0.64, 11.5, 0.64), gold); pin.position.set(p.c[0], 11.5 / 2 - T - 3, p.c[1]); g.add(pin); }
    } else {
      const fp = fpOf(c.footprint), [x0, y0, x1, y1] = fp.courtyard;
      const box = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.5, 2.5, y1 - y0 - 0.5), new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.7, transparent: true, opacity: 0.85 }));
      const r = (c.rot * Math.PI) / 180, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      box.position.set(c.x + mx * Math.cos(r) + my * Math.sin(r), 1.25, c.y - mx * Math.sin(r) + my * Math.cos(r)); box.rotation.y = r; g.add(box);
      if (spec?.kind === 'resistor') for (const p of ps) lead(p.c[0], p.c[1], 6);
    }
    root.add(g);
  }
  return root;
}

