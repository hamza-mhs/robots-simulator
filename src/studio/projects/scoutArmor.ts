// Armoured shells for the Scout hexapod: the same robot with a printed faceted carapace on top.
import * as THREE from 'three';
import { box, cyl, group, mat } from '../../models/kit';
import { mergeGeometries } from '../../models/merge';
import { HEX, PETG } from '../../models/printed';
import type { ProjectDef } from '../types';
import { scoutHexapod } from './scoutHexapod';
import { screenTexture } from './util';

const yTop = HEX.plateT + HEX.plateGap + HEX.plateT;
const ARM = mat(0x1b1d22, { rough: 0.55 }), TRIM = PETG(0xff8a3d), DARK = mat(0x0b0c0e, { rough: 0.9 }), BOLT = mat(0xb9bec6, { metal: 0.85, rough: 0.3 });
// footprint: stays inside the coxa ring (r < 52 at the sides) and behind the face plate (x ≤ 52.5); reaches back over the speaker shelf

function eyeStrip(w: number, h: number) {
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x000000 })); const t = screenTexture(scr, 256, Math.round(256 * h / w));
  return { scr, t };
}
/** Sweep a cross-section along x: stations of (x, [z, y][] from one skirt edge over the top to the other). Open front (the face plate closes it), closed back. */
function sweep(st: [number, [number, number][]][], capBack = true): THREE.BufferGeometry {
  const pos: number[] = []; const P = (x: number, q: [number, number]) => [x, q[1], q[0]];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < st.length - 1; i++) { const [xa, A] = st[i], [xb, B] = st[i + 1]; for (let k = 0; k < A.length - 1; k++) quad(P(xa, A[k]), P(xb, B[k]), P(xb, B[k + 1]), P(xa, A[k + 1])); }
  if (capBack) { const [x, R] = st[st.length - 1]; const tris = THREE.ShapeUtils.triangulateShape(R.map(([z, y]) => new THREE.Vector2(z, y)), []); for (const [i, j, k] of tris) pos.push(...P(x, R[i]), ...P(x, R[j]), ...P(x, R[k])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
// carapace stations relative to the top plate: x, skirt half-width, shoulder half-width, roof half-width, roof height.
// Skirt sits 13 mm up so it clears the coxa servo tops (11 mm); roof clears the ESP32 (44) and the speaker shelf (amp 36, FET 41).
// High brow at the face, raked down to the tail: the wedge.
const SKIRT = 13;
// skirt follows the top plate's hex outline (+2 mm) so the carapace overhangs the servo ring like a hull
const ST: number[][] = [[52.5, 45, 34, 18, 52, 17], [40, 53, 46, 24, 51, 13], [20, 66, 49, 26, 50, 13], [0, 76, 50, 26, 49, 13], [-20, 66, 49, 26, 48, 13], [-40, 53, 46, 24, 47, 13], [-64, 40, 36, 18, 44, 13], [-86, 28, 26, 14, 38, 13]]; // x, skirt, shoulder, roof half-widths, roof height, skirt height
const CURTAIN = 2.5; // the lip drops to 2.5 mm above the top plate
const lerpSt = (x: number) => { for (let i = 0; i < ST.length - 1; i++) { const a = ST[i], b = ST[i + 1]; if (x <= a[0] && x >= b[0]) { const t = (a[0] - x) / (a[0] - b[0]); return a.map((v, k) => v + (b[k] - v) * t); } } return ST[x > 0 ? 0 : ST.length - 1]; };
const section = ([, ws, wsh, wr, h, sk]: number[], dy = 0): [number, number][] => [[ws, sk], [wsh, h - 14], [wr, h], [-wr, h], [-wsh, h - 14], [-ws, sk]].map(([z, y]) => [z, y + yTop + dy] as [number, number]);

function build(variant: 'wedge' | 'rhino') {
  const r = scoutHexapod.build();
  const A = r.asm; const body = A.parts.find(p => p.key === 'plateBottom')!.obj.parent!;
  const shell = new THREE.Mesh(sweep(ST.map(s => [s[0], section(s)])), ARM); shell.castShadow = true;
  (shell.material as THREE.Material).side = THREE.DoubleSide;
  const sh = group('armor', shell);
  // closed front wall facing the head (cable port in the middle); its lower edge sits above the swinging pan yoke
  { const R = section(ST[0]); const tris = THREE.ShapeUtils.triangulateShape(R.map(([z, y]) => new THREE.Vector2(z, y)), []); const pos: number[] = [];
    for (const [i, j, k] of tris) pos.push(...[R[i], R[j], R[k]].flatMap(([z, y]) => [ST[0][0], y, z]));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); sh.add(new THREE.Mesh(g, ARM));
    sh.add(box(1, 8, 14, DARK, [ST[0][0] + 0.3, yTop + 26, 0], 1)); }
  // curtain lip under the skirt edge, from the cheeks back round the tail
  for (const s2 of [1, -1]) { const pos: number[] = []; const C = ST.slice(1); const E = (x: number, w: number, y: number) => [x, yTop + y, s2 * w];
    for (let i = 0; i < C.length - 1; i++) { const a = C[i], b = C[i + 1]; pos.push(...E(a[0], a[1], SKIRT), ...E(b[0], b[1], SKIRT), ...E(b[0], b[1], CURTAIN), ...E(a[0], a[1], SKIRT), ...E(b[0], b[1], CURTAIN), ...E(a[0], a[1], CURTAIN)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); sh.add(new THREE.Mesh(g, ARM)); }
  { const t = ST[ST.length - 1]; sh.add(box(0.01, SKIRT - CURTAIN, t[1] * 2, ARM, [t[0], yTop + (SKIRT + CURTAIN) / 2, 0])); }
  // four posts from the top plate carry the shell: two at the back, two beside the deck front (clear of the speaker bracket and the buck)
  for (const [px, pz] of [[-50, 32], [-50, -32], [47, 22], [47, -22]] as const) { const st = lerpSt(px); const az = Math.abs(pz), yIn = az <= st[3] ? st[4] : st[4] - 14 + (st[2] - az) / (st[2] - st[3]) * 14; sh.add(box(6, yIn + 0.4, 6, ARM, [px, yTop + (yIn + 0.4) / 2, pz], 0.5)); }
  // orange trim along both shoulder lines and the skirt nose
  for (const s of [1, -1]) {
    const pts = ST.map(([x, , wsh, , h]) => new THREE.Vector3(x - (x === 52.5 ? 0.6 : 0), yTop + h - 14 + 0.3, s * (wsh + 0.4)));
    sh.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0), 60, 1.1, 6, false), TRIM));
  }
  // dorsal spine: a raised ridge down the roof (taller horn ridge on the rhino)
  const rh = variant === 'rhino' ? 9 : 4;
  sh.add(new THREE.Mesh(sweep(ST.slice(0, 5).map(([x, , , , h]) => [x - (x === 52.5 ? 3 : 0), [[6, h + yTop - 0.4], [2.2, h + yTop + rh * (x > 0 ? 1 : 0.6)], [-2.2, h + yTop + rh * (x > 0 ? 1 : 0.6)], [-6, h + yTop - 0.4]] as [number, number][]])), variant === 'rhino' ? TRIM : ARM));
  // bolt heads on the roof, louvres on the tail
  for (const [x, z] of [[24, 15], [24, -15], [-28, 15], [-28, -15]] as const) sh.add(cyl(2.2, 1.6, BOLT, [x, yTop + lerpSt(x)[4] + 0.6, z], 6));
  for (let k = 0; k < 4; k++) sh.add(box(0.8, 2, 16, DARK, [-86.5, yTop + 20 + k * 4.5, 0]));
  // side armour plates: raised slabs on each flank between the shoulder trim and the skirt
  for (const s of [1, -1]) {
    const x0 = 28, x1 = -32; const a0 = lerpSt(x0), a1 = lerpSt(x1);
    const P = (st: number[], x: number, f: number) => { const y = SKIRT + 4 + (st[4] - 14 - SKIRT - 8) * f; const z = st[1] + (st[2] - st[1]) * ((y - SKIRT) / (st[4] - 14 - SKIRT)); return new THREE.Vector3(x, yTop + y, s * (z + 1.2)); };
    const q = [P(a0, x0, 0), P(a1, x1, 0), P(a1, x1, 1), P(a0, x0, 1)];
    const g = new THREE.BufferGeometry().setFromPoints([q[0], q[1], q[2], q[0], q[2], q[3]]); g.computeVertexNormals();
    const slab = new THREE.Mesh(g, PETG(0x353a42)); (slab.material as THREE.Material).side = THREE.DoubleSide; sh.add(slab);
    for (const [x, f] of [[x0 - 4, 0.15], [x0 - 4, 0.85], [x1 + 4, 0.15], [x1 + 4, 0.85]] as const) { const v = P(lerpSt(x), x, f); const bo = cyl(1.6, 1.4, BOLT, [v.x, v.y, v.z + s * 0.4], 6); bo.rotation.x = Math.PI / 2; sh.add(bo); }
  }
  // the camera head is the face now; the rhino keeps an orange horn on the brow
  const eyes = { t: null as null | ReturnType<typeof eyeStrip>['t'], t2: null as null | ReturnType<typeof eyeStrip>['t'], round: false };
  if (variant === 'rhino') { const horn = new THREE.Mesh(new THREE.ConeGeometry(5, 22, 6), TRIM); horn.position.set(42, yTop + 57, 0); horn.rotation.z = -1.0; sh.add(horn); }
  // ── graphite printed parts, orange only as trim
  const isOrange = (m: THREE.Material) => { const c = (m as THREE.MeshStandardMaterial).color; if (!c) return false; const h = { h: 0, s: 0, l: 0 }; c.getHSL(h); return h.h > 0.02 && h.h < 0.13 && h.s > 0.6 && h.l > 0.3 && m !== TRIM; };
  const GRAPH = PETG(0x2b2e34);
  A.root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || m.parent === sh) return; if (!Array.isArray(m.material) && isOrange(m.material)) m.material = GRAPH; });
  // chin and tail armour: wedges on the front and back edges of the plate stack (x = ±64 flats), clear of the battery below
  for (const dir of [-1] as const) { // tail only: the pan servo now hangs in front of the plates
    const x0 = dir * 64.6, x1 = dir * 80;
    const g = sweep([[x0, [[16, 0.5], [16, yTop - 0.5], [-16, yTop - 0.5], [-16, 0.5]]], [x1, [[9, 6], [9, yTop - 6], [-9, yTop - 6], [-9, 6]]]]);
    const cap0 = sweep([[x0, [[16, 0.5], [16, yTop - 0.5], [-16, yTop - 0.5], [-16, 0.5]]], [x0 - dir * 0.01, [[16, 0.5], [16, yTop - 0.5], [-16, yTop - 0.5], [-16, 0.5]]]]);
    const m = new THREE.Mesh(mergeGeometries([g, cap0]), ARM); (m.material as THREE.Material).side = THREE.DoubleSide; sh.add(m);
    sh.add(box(1.6, 2, 18, TRIM, [x1 + dir * 0.6, yTop / 2, 0]));
  }
  // claw blades on every tibia (shin side, past the knee servo case which ends at x = 16.7)
  for (const pt of A.parts.filter(q => q.key === 'tibia')) {
    const cs = new THREE.Shape(); cs.moveTo(19, -7); cs.quadraticCurveTo(46, 24, 72, 3); cs.lineTo(72, -2); cs.quadraticCurveTo(46, 11, 19, -14); cs.closePath();
    const g = new THREE.ExtrudeGeometry(cs, { depth: 7, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.8, bevelSegments: 1 }); g.translate(0, 0, 19.5);
    const claw = new THREE.Mesh(g, ARM); claw.castShadow = true; pt.obj.add(claw);
    const edge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(20, -5.6, 23), new THREE.Vector3(46, 23.6, 23), new THREE.Vector3(71, 3.6, 23)), 24, 1, 6, false), TRIM); pt.obj.add(edge);
  }
  // thigh plates: a pointed armour plate on the outside of each femur bar
  for (const pt of A.parts.filter(q => q.key === 'femur')) {
    const ps = new THREE.Shape(); ps.moveTo(9, -5); ps.lineTo(26, -8.5); ps.lineTo(34, 0); ps.lineTo(26, 8.5); ps.lineTo(9, 5); ps.closePath();
    const g = new THREE.ExtrudeGeometry(ps, { depth: 2, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.6, bevelSegments: 1 }); g.translate(0, 0, 7.6);
    pt.obj.add(new THREE.Mesh(g, ARM)); pt.obj.add(box(14, 1.2, 0.8, TRIM, [20, 0, 10.6]));
  }
  A.add(body, 'armorShell', sh, 14, [0, 120, 0], 'armor');
  // the balance overlay counts the armour: shell ≈ 75 g (1.6 mm PETG), tail + 6 thigh plates + 6 claw blades ≈ 30 g
  (A.root.userData.extraKg as { kg: number; at: THREE.Object3D }[] | undefined)?.push({ kg: 0.075, at: sh }, { kg: 0.03, at: body });
  // animate the eyes in Run mode
  const base = r.run!;
  const drawEyes = (t: number) => { for (const E of [eyes.t, eyes.t2]) { if (!E) continue; const { g, tex } = E; const W = g.canvas.width, Hh = g.canvas.height; g.fillStyle = '#020507'; g.fillRect(0, 0, W, Hh); const bl = (t % 4) > 3.85 ? 0.12 : 1, lx = Math.sin(t * 0.7) * W * 0.06; g.fillStyle = '#5ff0ff';
    if (eyes.round) { g.beginPath(); g.ellipse(W / 2 + lx, Hh / 2, W * 0.22, Hh * 0.32 * bl, 0, 0, 7); g.fill(); g.fillStyle = '#020507'; g.beginPath(); g.arc(W / 2 + lx + 10, Hh / 2 - 14, 10, 0, 7); g.fill(); }
    else for (const x of [0.5]) { g.beginPath(); g.moveTo(W * x - 34 + lx, Hh * 0.35); g.lineTo(W * x + 34 + lx, Hh * (x < 0.5 ? 0.55 : 0.35)); g.lineTo(W * x + 30 + lx, Hh * (0.35 + 0.35 * bl)); g.lineTo(W * x - 30 + lx, Hh * (0.35 + 0.35 * bl)); g.closePath(); g.fill(); }
    tex.needsUpdate = true; } };
  drawEyes(0);
  r.run = { ...base, frame: s => { drawEyes(s.t); return base.frame(s); } };
  return r;
}
const info = (name: string): ProjectDef['parts'][string] => ({ name, cat: 'printed', shell: true, what: 'Raked faceted carapace, 1.6 mm PETG with internal ribs, plus a tail wedges, 6 thigh plates and 6 claw blades. All cosmetic: no change to leg lengths or the gait maths.', why: 'Protects the boards and gives the robot its look; the display eyes sit on the brow.', without: 'Bare electronics.', printed: { material: 'PETG', infill: '15%', time: '7 h' } });
export const scoutWedge: ProjectDef = { ...scoutHexapod, id: 'scout-wedge', name: 'Scout hexapod · Wedge armour', build: () => build('wedge'), parts: { ...scoutHexapod.parts, armorShell: info('Wedge armour shell') }, steps: [...scoutHexapod.steps, { title: 'Armour', say: 'The low wedge carapace drops over the electronics onto four posts: its closed front wall stops just behind the head (with a cable port), and a curtain lip hides the servo ring. The tail wedge, thigh plates and claw blades bolt on last.', why: 'Looks the part, and lifts off in one move. It weighs about 70–90 g: watch the servo load in Run mode.', add: ['armor'] }] };
export const scoutRhino: ProjectDef = { ...scoutHexapod, id: 'scout-rhino', name: 'Scout hexapod · Rhino armour', build: () => build('rhino'), parts: { ...scoutHexapod.parts, armorShell: info('Rhino armour shell') }, steps: [...scoutHexapod.steps, { title: 'Armour', say: 'The carapace with the orange horn ridge drops over the electronics onto four posts, its front wall just behind the head. The tail wedge, thigh plates and claw blades bolt on last.', why: 'Looks the part, and lifts off in one move. It weighs about 70–90 g: watch the servo load in Run mode.', add: ['armor'] }] };
