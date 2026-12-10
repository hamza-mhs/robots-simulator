// Printable geometry and fit checks for STL export (spec 05 "Manufacturing export"). STL carries no
// units: CircuitLab writes millimetres. A pretty mesh is not automatically printable, so each printed
// part is checked here: only its own geometry (never a screw, servo, label or other part attached to
// it), every shell closed, positive volume, and a size that fits a common printer bed.
import * as THREE from 'three';

export const BED: [number, number, number] = [220, 220, 250]; // mm: Ender-3 / Prusa MK-class bed

/** Meshes that belong to this printed part only, with world matrices relative to the part. */
export function printableMeshes(part: THREE.Object3D, key: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D, isRoot: boolean) => {
    if (!isRoot && (o.userData.bomKey && o.userData.bomKey !== key)) return;  // another BOM part (screw, servo…)
    if (o.name === 'label' || o.userData.decor || !o.visible) return;          // ornament never becomes plastic
    if ((o as THREE.Mesh).isMesh && !(o as THREE.Mesh).userData.notPrinted) out.push(o as THREE.Mesh);
    o.children.forEach(c => walk(c, false));
  };
  walk(part, true);
  return out;
}

/**
 * The same triangles split into the pieces they were modelled from: one per mesh, and one per geometry
 * group inside a merged mesh (models/merge.ts keeps those). Each piece is a closed shell on its own.
 */
export function partShells(part: THREE.Object3D, key: string): Float32Array[] {
  const c = part.clone(true);
  c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.set(1, 1, 1);
  c.updateMatrixWorld(true);
  const out: Float32Array[] = [];
  const v = new THREE.Vector3();
  for (const m of printableMeshes(c, key)) {
    const g = m.geometry as THREE.BufferGeometry, pos = g.getAttribute('position'), idx = g.getIndex();
    const n = idx ? idx.count : pos.count;
    const ranges = g.userData.pieces && g.groups.length ? g.groups.map(gr => [gr.start, Math.min(n, gr.start + gr.count)]) : [[0, n]];
    for (const [a, b] of ranges) {
      const t: number[] = [];
      for (let i = a; i < b; i++) { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld); t.push(v.x, v.y, v.z); }
      if (t.length) out.push(new Float32Array(t));
    }
  }
  return out;
}

/** Triangle positions (mm, part frame) for the printable meshes. */
export function partTriangles(part: THREE.Object3D, key: string): Float32Array {
  const c = part.clone(true);
  c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.set(1, 1, 1);
  c.updateMatrixWorld(true);
  const tris: number[] = [];
  const v = new THREE.Vector3();
  for (const m of printableMeshes(c, key)) {
    const g = m.geometry as THREE.BufferGeometry, pos = g.getAttribute('position'), idx = g.getIndex();
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld); tris.push(v.x, v.y, v.z); }
  }
  return new Float32Array(tris);
}

export interface PrintReport {
  flippedEdges: number;
  triangles: number; shells: number; openShells: number; openEdges: number; touchingEdges: number;
  volume: number;            // mm³ (sum of closed shells; overlapping shells are counted twice, so treat it as an upper bound)
  size: [number, number, number]; // bounding box, mm
  fitsBed: boolean; ok: boolean; problems: string[];
}

export function analyse(tri: Float32Array): PrintReport {
  const nT = tri.length / 9;
  const q = (x: number) => Math.round(x * 1e3); // weld at 1 µm
  const vid = new Map<string, number>();
  const id = (i: number) => { const k = `${q(tri[i])},${q(tri[i + 1])},${q(tri[i + 2])}`; let n = vid.get(k); if (n === undefined) vid.set(k, (n = vid.size)); return n; };
  const tv: number[] = [];
  for (let t = 0; t < nT; t++) for (let c = 0; c < 3; c++) tv.push(id(t * 9 + c * 3));
  // edges → triangles
  const edges = new Map<string, number[]>();
  const degenerate = new Set<number>();
  for (let t = 0; t < nT; t++) {
    const a = tv[t * 3], b = tv[t * 3 + 1], c = tv[t * 3 + 2];
    if (a === b || b === c || a === c) { degenerate.add(t); continue; }
    for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = x < y ? `${x}_${y}` : `${y}_${x}`; (edges.get(k) ?? edges.set(k, []).get(k)!).push(t); }
  }
  // shells = triangles connected through shared edges
  const parent = Array.from({ length: nT }, (_, i) => i);
  const find = (x: number): number => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
  for (const ts of edges.values()) for (let i = 1; i < ts.length; i++) { const a = find(ts[0]), b = find(ts[i]); if (a !== b) parent[b] = a; }
  const shellOf = new Map<number, number[]>();
  for (let t = 0; t < nT; t++) if (!degenerate.has(t)) (shellOf.get(find(t)) ?? shellOf.set(find(t), []).get(find(t))!).push(t);
  // an edge used by an odd number of triangles is a hole; an even number above 2 is where closed
  // shells touch along a face or line (slicers union those, so it's reported but not a failure)
  let openEdges = 0, touchingEdges = 0, flippedEdges = 0;
  const openShell = new Set<number>();
  const dir = (t: number, x: number, y: number) => { const a = tv[t * 3], b = tv[t * 3 + 1], c = tv[t * 3 + 2]; return (a === x && b === y) || (b === x && c === y) || (c === x && a === y) ? 1 : -1; };
  for (const [k, ts] of edges) {
    if (ts.length % 2 === 1) { openEdges++; openShell.add(find(ts[0])); }
    else if (ts.length > 2) touchingEdges++;
    // a closed, outward-facing shell uses each edge once in each direction; the same direction twice
    // means a face points the wrong way (slicers then mis-fill or reject the part)
    else { const [x, y] = k.split('_').map(Number); if (dir(ts[0], x, y) === dir(ts[1], x, y)) flippedEdges++; }
  }
  let volume = 0;
  for (const [root, ts] of shellOf) {
    if (openShell.has(root)) continue;
    let v = 0;
    for (const t of ts) { const o = t * 9; v += (tri[o] * (tri[o + 4] * tri[o + 8] - tri[o + 5] * tri[o + 7]) - tri[o + 1] * (tri[o + 3] * tri[o + 8] - tri[o + 5] * tri[o + 6]) + tri[o + 2] * (tri[o + 3] * tri[o + 7] - tri[o + 4] * tri[o + 6])) / 6; }
    volume += Math.abs(v);
  }
  const box = new THREE.Box3();
  for (let i = 0; i < tri.length; i += 3) box.expandByPoint(new THREE.Vector3(tri[i], tri[i + 1], tri[i + 2]));
  const s = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
  const size: [number, number, number] = [s.x, s.y, s.z];
  // any orientation that fits: sort both and compare
  const fitsBed = [...size].sort((a, b) => b - a).every((d, i) => d <= [...BED].sort((a, b) => b - a)[i]);
  const problems: string[] = [];
  if (!nT) problems.push('no printable geometry');
  if (openShell.size) problems.push(`${openShell.size} shell(s) not closed (${openEdges} open edges)`);
  if (flippedEdges) problems.push(`faces point the wrong way along ${flippedEdges} edges (inconsistent winding)`);
  if (!fitsBed) problems.push(`${size.map(d => d.toFixed(0)).join(' × ')} mm does not fit a ${BED.join(' × ')} mm bed`);
  if (nT && Math.min(...size) < 0.4) problems.push('thinner than one 0.4 mm nozzle line');
  return { triangles: nT, shells: shellOf.size, openShells: openShell.size, openEdges, touchingEdges, flippedEdges, volume, size, fitsBed, ok: !problems.length, problems };
}

/** Binary STL (little-endian, millimetres) straight from triangle positions. */
export function toBinaryStl(tri: Float32Array, name = 'CircuitLab part, units: mm'): ArrayBuffer {
  const n = tri.length / 9, buf = new ArrayBuffer(84 + 50 * n), dv = new DataView(buf);
  const head = new TextEncoder().encode(name.slice(0, 79));
  new Uint8Array(buf, 0, 80).set(head);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const o = t * 9, b = 84 + t * 50;
    const ux = tri[o + 3] - tri[o], uy = tri[o + 4] - tri[o + 1], uz = tri[o + 5] - tri[o + 2];
    const vx = tri[o + 6] - tri[o], vy = tri[o + 7] - tri[o + 1], vz = tri[o + 8] - tri[o + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    dv.setFloat32(b, nx, true); dv.setFloat32(b + 4, ny, true); dv.setFloat32(b + 8, nz, true);
    for (let k = 0; k < 9; k++) dv.setFloat32(b + 12 + k * 4, tri[o + k], true);
    dv.setUint16(b + 48, 0, true);
  }
  return buf;
}

/**
 * 3MF (3D Manufacturing Format) package contents for one part: unlike STL it states its units
 * (millimetres), shares vertices between triangles and carries a name. Returns the files to zip.
 *
 * 3MF requires every mesh object to be manifold (each edge used by exactly two triangles). Some parts
 * are built from several closed shells that touch or overlap (a tub from five walls); those are written
 * as one object per shell, all placed in the build, which slicers merge. Vertices are welded to
 * 0.1 µm, and triangles that collapse when welded are dropped.
 */
export function threeMfFiles(input: Float32Array | Float32Array[], name: string): Record<string, string> {
  const pieces = Array.isArray(input) ? input : [input];
  // weld (per piece: pieces never share vertices, so a piece's edges only pair with its own)
  const pts: [number, number, number][] = [], faces: [number, number, number][] = [];
  for (const tri of pieces) {
    const key = new Map<string, number>();
    const id = (o: number) => {
      const x = Math.round(tri[o] * 1e4) / 1e4, y = Math.round(tri[o + 1] * 1e4) / 1e4, z = Math.round(tri[o + 2] * 1e4) / 1e4;
      const k = `${x},${y},${z}`;
      let n = key.get(k);
      if (n === undefined) { n = pts.length; key.set(k, n); pts.push([x, y, z]); }
      return n;
    };
    for (let o = 0; o < tri.length; o += 9) { const a = id(o), b = id(o + 3), c = id(o + 6); if (a !== b && b !== c && a !== c) faces.push([a, b, c]); }
  }
  // shells: faces joined across edges that exactly two faces use
  const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const users = new Map<string, number[]>();
  faces.forEach((f, i) => { for (const [a, b] of [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]]) { const k = edgeKey(a, b); const u = users.get(k); if (u) u.push(i); else users.set(k, [i]); } });
  const parent = faces.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const u of users.values()) if (u.length === 2) parent[find(u[0])] = find(u[1]);
  const shells = new Map<number, number[]>();
  faces.forEach((_, i) => { const r = find(i); const s0 = shells.get(r); if (s0) s0.push(i); else shells.set(r, [i]); });
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const objects: string[] = [], items: string[] = [];
  let oid = 0;
  for (const fs of shells.values()) {
    oid++;
    const local = new Map<number, number>(), vs: string[] = [];
    const lv = (g: number) => { let n = local.get(g); if (n === undefined) { n = vs.length; local.set(g, n); const p = pts[g]; vs.push(`<vertex x="${p[0]}" y="${p[1]}" z="${p[2]}"/>`); } return n; };
    const ts = fs.map(i => { const f = faces[i]; return `<triangle v1="${lv(f[0])}" v2="${lv(f[1])}" v3="${lv(f[2])}"/>`; });
    objects.push(`<object id="${oid}" type="model" name="${esc(name)}${shells.size > 1 ? ` (shell ${oid})` : ''}"><mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh></object>`);
    items.push(`<item objectid="${oid}"/>`);
  }
  return {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n',
    '3D/3dmodel.model': `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${esc(name)}</metadata><metadata name="Application">CircuitLab</metadata><resources>${objects.join('')}</resources><build>${items.join('')}</build></model>\n`,
  };
}

/** Markdown fit-check report for a project's printed parts. */
export function fitReport(rows: { key: string; name: string; qty: number; r: PrintReport }[]): string {
  const lines = ['# Print fit checks', '', 'Units: **millimetres** (STL files carry no units; import at scale 1 in mm).', `Bed checked: ${BED.join(' × ')} mm, any orientation.`, '',
    '| Part | Qty | Size (mm) | Shells | Closed | Volume (cm³, upper bound) | Result |', '|---|---|---|---|---|---|---|'];
  for (const { name, qty, r } of rows) lines.push(`| ${name} | ${qty} | ${r.size.map(d => d.toFixed(1)).join(' × ')} | ${r.shells} | ${r.openShells ? 'no' : 'yes'} | ${(r.volume / 1000).toFixed(1)} | ${r.ok ? 'pass' : r.problems.join('; ')} |`);
  lines.push('', '## Status: not manufacturing-verified', 'These checks prove the files are closed, millimetre-scaled and fit a bed. They do **not** prove the parts fit together, the holes line up with your hardware, or that the part is strong enough. Print one of each critical part (servo pockets, horn holes, bearing seats) and test-fit before printing the full set. Strength depends on material, walls and orientation, not on infill percentage alone.');
  return lines.join('\n') + '\n';
}
