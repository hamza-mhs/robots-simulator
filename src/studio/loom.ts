// Wire looms: wires that run between the same two parts travel together as a flat bundle, the way a servo lead
// or a hand-made harness does, with cable ties along it. Each wire fans out of the bundle to its own pin at
// both ends. Pure geometry so it can be tested without a renderer.
import * as THREE from 'three';

export interface LoomWire { id: string; from: string; to: string; via?: string[] }
/** Groups of wire indices that share both end parts (unordered) and have no hand-routed waypoints. */
export function findBundles(wires: LoomWire[], partOf: (ref: string) => string | null): number[][] {
  const by = new Map<string, number[]>();
  wires.forEach((w, i) => {
    if (w.via?.length) return;
    const a = partOf(w.from), b = partOf(w.to);
    if (!a || !b || a === b) return;
    const k = [a, b].sort().join('|');
    by.set(k, [...(by.get(k) ?? []), i]);
  });
  return [...by.values()].filter(g => g.length >= 2);
}

export const WIRE_D = 1.6; // jumper / servo wire outer diameter, mm (26–28 AWG with insulation)
const UP = new THREE.Vector3(0, 1, 0);

/** How high a free wire bows between two pins. The bow scales with the horizontal run, so a wire up a mast to a
 *  sensor on top doesn't loop far above it: the steeper the run, the more its top settles toward the middle. */
export function archOf(A: THREE.Vector3, B: THREE.Vector3, liftMax = 40, liftMin = 8): { lift: number; top: number } {
  const dh = Math.hypot(B.x - A.x, B.z - A.z), dy = Math.abs(B.y - A.y);
  const lift = Math.min(liftMax, Math.max(liftMin, Math.max(dh, dy * 0.3) * 0.25));
  const k = Math.min(1, Math.max(0, dy / Math.max(dh, 1) - 0.5));
  const high = Math.max(A.y, B.y) + lift, low = (A.y + B.y) / 2 + lift;
  return { lift, top: high + (low - high) * k };
}

export interface LoomPlan { centre: THREE.CatmullRomCurve3; side: THREE.Vector3; order: number[]; lift: number }
/** Shared centreline of a bundle and the left-to-right order of its wires (so the ribbon doesn't twist at the A end). */
export function planLoom(ends: { a: THREE.Vector3; b: THREE.Vector3 }[], liftMax = 40, liftMin = 8): LoomPlan {
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  for (const e of ends) { A.add(e.a); B.add(e.b); }
  A.divideScalar(ends.length); B.divideScalar(ends.length);
  const { lift, top } = archOf(A, B, liftMax, liftMin);
  const side = B.clone().sub(A).cross(UP); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
  const at = (t: number) => { const p = A.clone().lerp(B, t); p.y = top; return p; };
  const centre = new THREE.CatmullRomCurve3([A.clone().addScaledVector(UP, lift * 0.55), at(0.25), at(0.5), at(0.75), B.clone().addScaledVector(UP, lift * 0.55)], false, 'centripetal');
  const order = ends.map((e, i) => [i, e.a.clone().sub(A).dot(side)] as const).sort((x, y) => x[1] - y[1]).map(x => x[0]);
  return { centre, side, order, lift };
}
/** Control points for member `i`: up out of its pin, into its lane of the ribbon, along, and out again to its pin. */
export function memberPoints(plan: LoomPlan, i: number, n: number, a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3[] {
  const lane = (plan.order.indexOf(i) - (n - 1) / 2) * WIRE_D;
  const c = plan.centre;
  const pts = [0.25, 0.5, 0.75].map(t => c.getPoint(t).addScaledVector(plan.side, lane));
  return [a.clone(), a.clone().addScaledVector(UP, plan.lift * 0.55), ...pts, b.clone().addScaledVector(UP, plan.lift * 0.55), b.clone()];
}
/** Where the cable ties go: one per ~45 mm of the shared run (at least one), each with the run's direction there. */
export function tiePlaces(plan: LoomPlan): { pos: THREE.Vector3; dir: THREE.Vector3 }[] {
  const run = plan.centre.getLength() * 0.5;
  const n = Math.max(1, Math.min(4, Math.round(run / 45)));
  return Array.from({ length: n }, (_, k) => {
    const t = n === 1 ? 0.5 : 0.25 + (0.5 * k) / (n - 1);
    return { pos: plan.centre.getPoint(t), dir: plan.centre.getTangent(t).normalize() };
  });
}
/** A nylon cable tie around a flat ribbon of n wires: a strap loop plus the ratchet head. Axis along +Z. */
export function cableTie(n: number, m: THREE.Material): THREE.Group {
  const w = n * WIRE_D / 2 + 0.55, h = WIRE_D / 2 + 0.55;
  const loop = new THREE.Shape(); loop.absellipse(0, 0, w + 0.45, h + 0.45, 0, Math.PI * 2, false, 0);
  const hole = new THREE.Path(); hole.absellipse(0, 0, w, h, 0, Math.PI * 2, true, 0); loop.holes.push(hole);
  const strap = new THREE.Mesh(new THREE.ExtrudeGeometry(loop, { depth: 2.4, bevelEnabled: false, curveSegments: 24 }), m); strap.position.z = -1.2;
  const head = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 3.6), m); head.position.set(0, h + 1.4, 0);
  const g = new THREE.Group(); g.add(strap, head); g.name = 'cableTie';
  return g;
}
