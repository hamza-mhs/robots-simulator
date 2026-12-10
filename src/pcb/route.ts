// Helpers for the editor: which pads still need joining (the "ratsnest"), and a deliberately simple
// assisted router (straight or one-bend routes, top then bottom) for touch screens. It only accepts a
// route that adds no rule violation; otherwise it says so and the student routes by hand.
import { cloneBoard, placedPads, type Board, type Layer, type PlacedPad, type Track } from './board';
import { copperItems, drc } from './drc';
import { gap, type Pt } from './geom';

/** Groups of pads per net that copper already joins. */
export function islands(b: Board): Map<string, PlacedPad[][]> {
  const pads = placedPads(b), items = copperItems(b);
  const out = new Map<string, PlacedPad[][]>();
  const nets = new Set(pads.map(p => p.net).filter(Boolean));
  for (const net of nets) {
    const its = items.filter(i => i.net === net);
    const parent = its.map((_, k) => k);
    const find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k])));
    for (let i = 0; i < its.length; i++) for (let j = i + 1; j < its.length; j++)
      if (its[i].layers.some(l => its[j].layers.includes(l)) && gap(its[i].shape, its[j].shape) <= 1e-9) parent[find(i)] = find(j);
    const groups = new Map<number, PlacedPad[]>();
    its.forEach((it, k) => { if (it.pad) { const p = pads.find(q => `${q.ref}.${q.pad.num}` === it.id)!; groups.set(find(k), [...(groups.get(find(k)) ?? []), p]); } });
    out.set(net, [...groups.values()]);
  }
  return out;
}

/** Shortest pad-to-pad lines that would join each net's islands (Prim's algorithm over islands). */
export function ratsnest(b: Board): { net: string; a: Pt; b: Pt }[] {
  const lines: { net: string; a: Pt; b: Pt }[] = [];
  for (const [net, groups] of islands(b)) {
    if (groups.length < 2) continue;
    const joined = [groups[0]], rest = groups.slice(1);
    while (rest.length) {
      let best: { d: number; i: number; a: Pt; b: Pt } | null = null;
      rest.forEach((g, i) => { for (const p of g) for (const q of joined.flat()) { const d = Math.hypot(p.c[0] - q.c[0], p.c[1] - q.c[1]); if (!best || d < best.d) best = { d, i, a: q.c, b: p.c }; } });
      const bb = best!;
      lines.push({ net, a: bb.a, b: bb.b });
      joined.push(rest.splice(bb.i, 1)[0]);
    }
  }
  return lines;
}

const key = (b: Board) => drc(b).filter(v => v.code !== 'unrouted').map(v => v.code + v.text).sort().join('|');

/** Try to join one missing connection of `net`. Returns the tracks to add, or null if no simple route is clean. */
export function assistRoute(b: Board, net: string, w = 0.5): Track[] | null {
  const missing = ratsnest(b).find(r => r.net === net);
  if (!missing) return [];
  const before = key(b);
  const { a, b: z } = missing;
  const paths: Pt[][] = [];
  const dx = z[0] - a[0], dy = z[1] - a[1];
  if (Math.abs(dx) < 1e-9 || Math.abs(dy) < 1e-9 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 1e-9) paths.push([a, z]);
  paths.push([a, [z[0], a[1]], z], [a, [a[0], z[1]], z]);
  // 45° then straight, both ways round
  const s = Math.min(Math.abs(dx), Math.abs(dy));
  paths.push([a, [a[0] + Math.sign(dx) * s, a[1] + Math.sign(dy) * s], z], [a, [z[0] - Math.sign(dx) * s, z[1] - Math.sign(dy) * s], z]);
  for (const layer of ['F.Cu', 'B.Cu'] as Layer[]) {
    for (const p of paths) {
      const tracks: Track[] = [];
      for (let i = 0; i + 1 < p.length; i++) if (Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) > 1e-9) tracks.push({ net, layer, a: [...p[i]] as Pt, b: [...p[i + 1]] as Pt, w });
      const t = cloneBoard(b); t.tracks.push(...tracks);
      if (key(t) === before) return tracks;
    }
  }
  return null;
}
