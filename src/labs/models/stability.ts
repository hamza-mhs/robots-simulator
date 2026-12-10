// Static stability of a legged or wheeled robot standing still: it stays up while the point under its
// centre of mass (CoM) lies inside the support polygon (the convex hull of the feet touching the ground).
// On a slope of angle θ the point under the CoM moves downhill by h·tan θ, where h is the CoM height.
// Quasi-static only: no momentum, no slipping, rigid legs.
export type P2 = [number, number]; // x forward, y left (mm)

export function hull(pts: P2[]): P2[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P2[] = [], up: P2[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)]; // counter-clockwise
}

/** Signed distance from c to the polygon's boundary: positive inside (the stability margin), negative outside. */
export function margin(poly: P2[], c: P2): number {
  if (poly.length < 3) return -Infinity;
  let inside = true, d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey);
    const side = (ex * (c[1] - a[1]) - ey * (c[0] - a[0])) / L; // > 0: left of the edge = inside for CCW
    if (side < 0) inside = false;
    const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * ex + (c[1] - a[1]) * ey) / (L * L)));
    d = Math.min(d, Math.hypot(c[0] - a[0] - t * ex, c[1] - a[1] - t * ey));
  }
  return inside ? d : -d;
}

/** How far c can move along unit direction u before leaving the polygon (0 if already outside). */
export function reach(poly: P2[], c: P2, u: P2): number {
  if (margin(poly, c) <= 0) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const den = u[0] * ey - u[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - c[0]) * ey - (a[1] - c[1]) * ex) / den, s = ((a[0] - c[0]) * u[1] - (a[1] - c[1]) * u[0]) / den;
    if (t >= 0 && s >= -1e-9 && s <= 1 + 1e-9) best = Math.min(best, t);
  }
  return best;
}

export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;

// ---- the lab's robot: a hexapod seen from above ----------------------------------------------------
export type Stance = 'all' | 'tripod' | 'wave';
export const LEGS = ['front-left', 'middle-left', 'rear-left', 'front-right', 'middle-right', 'rear-right'] as const;
export function feet(spread: number): P2[] {
  const r = spread, c = Math.cos(Math.PI / 4), s = Math.sin(Math.PI / 4);
  return [[r * c, r * s], [0, r], [-r * c, r * s], [r * c, -r * s], [0, -r], [-r * c, -r * s]];
}
/** Which feet are on the ground. Tripod: front-left, rear-left, middle-right down. Wave: only front-left lifted. */
export const down = (st: Stance): boolean[] => (st === 'all' ? [true, true, true, true, true, true] : st === 'tripod' ? [true, false, true, false, true, false] : [false, true, true, true, true, true]);

export interface Pose { spread: number; stance: Stance; comX: number; comY: number; h: number; slope: number; facing: 'uphill' | 'across' }
export interface Verdict { poly: P2[]; com: P2; shifted: P2; margin: number; tipAngle: number; stable: boolean }
export function assess(p: Pose): Verdict {
  const f = feet(p.spread), on = down(p.stance);
  const poly = hull(f.filter((_, i) => on[i]));
  const com: P2 = [p.comX, p.comY];
  // downhill direction in the robot's frame: facing uphill → downhill is backwards (−x); across → to its right (−y)
  const u: P2 = p.facing === 'uphill' ? [-1, 0] : [0, -1];
  const sh = p.h * Math.tan(rad(p.slope));
  const shifted: P2 = [com[0] + u[0] * sh, com[1] + u[1] * sh];
  const m = margin(poly, shifted);
  return { poly, com, shifted, margin: m, tipAngle: deg(Math.atan(reach(poly, com, u) / p.h)), stable: m > 0 };
}
