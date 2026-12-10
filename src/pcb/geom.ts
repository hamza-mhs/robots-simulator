// Plane geometry for copper checks. Board units are millimetres, y pointing down (as in KiCad).
export type Pt = [number, number];
/** A segment swept by a disc (tracks, round and oval pads, vias) or a convex polygon (rectangular pads). */
export type Shape = { kind: 'stadium'; a: Pt; b: Pt; r: number } | { kind: 'poly'; pts: Pt[] };

const sub = (p: Pt, q: Pt): Pt => [p[0] - q[0], p[1] - q[1]];
const dot = (p: Pt, q: Pt) => p[0] * q[0] + p[1] * q[1];
const cross = (p: Pt, q: Pt) => p[0] * q[1] - p[1] * q[0];

export function ptSeg(p: Pt, a: Pt, b: Pt): number {
  const ab = sub(b, a), l = dot(ab, ab);
  const t = l === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l));
  return Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1]);
}
function segsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(sub(b, a), sub(c, a)), d2 = cross(sub(b, a), sub(d, a)), d3 = cross(sub(d, c), sub(a, c)), d4 = cross(sub(d, c), sub(b, c));
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
export function segSeg(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (segsCross(a, b, c, d)) return 0;
  return Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
}
export function inPoly(p: Pt, pts: Pt[]): boolean {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const c = cross(sub(pts[(i + 1) % pts.length], pts[i]), sub(p, pts[i]));
    if (c !== 0) { if (s === 0) s = Math.sign(c); else if (Math.sign(c) !== s) return false; }
  }
  return true;
}
function segPoly(a: Pt, b: Pt, pts: Pt[]): number {
  if (inPoly(a, pts) || inPoly(b, pts)) return 0;
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) d = Math.min(d, segSeg(a, b, pts[i], pts[(i + 1) % pts.length]));
  return d;
}

/** Gap between two copper shapes in mm: positive = clear, ≤ 0 = touching or overlapping. */
export function gap(s: Shape, t: Shape): number {
  if (s.kind === 'stadium' && t.kind === 'stadium') return segSeg(s.a, s.b, t.a, t.b) - s.r - t.r;
  if (s.kind === 'stadium' && t.kind === 'poly') return segPoly(s.a, s.b, t.pts) - s.r;
  if (s.kind === 'poly' && t.kind === 'stadium') return segPoly(t.a, t.b, s.pts) - t.r;
  const p = s as { pts: Pt[] }, q = t as { pts: Pt[] };
  if (p.pts.some(x => inPoly(x, q.pts)) || q.pts.some(x => inPoly(x, p.pts))) return 0;
  let d = Infinity;
  for (let i = 0; i < p.pts.length; i++) d = Math.min(d, segPoly(p.pts[i], p.pts[(i + 1) % p.pts.length], q.pts));
  return d;
}

/** Rotate (x, y) by deg the way KiCad does: positive is counter-clockwise on screen (y down). */
export function rot([x, y]: Pt, deg: number): Pt {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const X = x * c + y * s, Y = -x * s + y * c;
  return [Math.abs(X) < 1e-12 ? 0 : X, Math.abs(Y) < 1e-12 ? 0 : Y];
}

export function bbox(s: Shape): [number, number, number, number] {
  if (s.kind === 'stadium') return [Math.min(s.a[0], s.b[0]) - s.r, Math.min(s.a[1], s.b[1]) - s.r, Math.max(s.a[0], s.b[0]) + s.r, Math.max(s.a[1], s.b[1]) + s.r];
  const xs = s.pts.map(p => p[0]), ys = s.pts.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
