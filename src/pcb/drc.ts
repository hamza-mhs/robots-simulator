// Rule checks for the lesson boards. Like KiCad's DRC, these find violations of the rules listed here;
// passing them does not prove the circuit works (that is the simulator's job, on the same netlist).
import { courtyard, fpFor, placedPads, type Board, type Layer } from './board';
import type { Footprint } from './footprints';
import { bbox, gap, inPoly, type Pt, type Shape } from './geom';

export type RuleCode = 'width' | 'drill' | 'annular' | 'lead' | 'body' | 'pins' | 'clearance' | 'short' | 'edge' | 'courtyard' | 'unrouted';
export const RULES: Record<RuleCode, { title: string; why: string }> = {
  width: { title: 'Track too thin', why: 'Thin tracks can be under-etched or break; the fab has a minimum.' },
  drill: { title: 'Hole too small', why: 'Below the fab\'s smallest drill.' },
  annular: { title: 'Copper ring too thin', why: 'The ring of copper around a hole must survive drilling tolerance.' },
  lead: { title: 'Lead won\'t fit the hole', why: 'The hole must be a little bigger than the component\'s lead.' },
  body: { title: 'Footprint too small for the part', why: 'The real part\'s body is bigger than the space the footprint reserves.' },
  pins: { title: 'Footprint pads don\'t match the symbol\'s pins', why: 'Every schematic pin needs a pad with the same number.' },
  clearance: { title: 'Copper too close', why: 'Different nets need a gap the fab can reliably etch, and solder won\'t bridge.' },
  short: { title: 'Short circuit', why: 'Copper of two different nets touches.' },
  edge: { title: 'Too close to the board edge', why: 'Copper and parts need room from where the board is cut.' },
  courtyard: { title: 'Parts overlap', why: 'Two parts\' courtyards overlap: they won\'t both fit.' },
  unrouted: { title: 'Not connected', why: 'Pads that the schematic joins aren\'t joined by copper.' },
};
export interface Violation { code: RuleCode; text: string; at: Pt; refs: string[] }

interface Item { id: string; net: string; layers: Layer[]; shape: Shape; ref?: string; label: string; pad?: boolean }
const BOTH: Layer[] = ['F.Cu', 'B.Cu'];
const f2 = (x: number) => x.toFixed(2);
const center = (s: Shape): Pt => { const [a, b, c, d] = bbox(s); return [(a + c) / 2, (b + d) / 2]; };

export function copperItems(b: Board, fpOf: (n: string) => Footprint = fpFor(b)): Item[] {
  const items: Item[] = [];
  for (const p of placedPads(b, fpOf)) {
    if (p.pad.type === 'np_thru_hole') continue;
    const layers: Layer[] = p.pad.type === 'thru_hole' ? BOTH : (p.pad.layers.includes('B.Cu') ? ['B.Cu'] : ['F.Cu']);
    // an unconnected pad gets a net of its own, so it still needs clearance from everything
    items.push({ id: `${p.ref}.${p.pad.num}`, net: p.net || `unconnected:${p.ref}.${p.pad.num}`, layers, shape: p.shape, ref: p.ref, label: `${p.ref} pad ${p.pad.num}`, pad: true });
  }
  b.tracks.forEach((t, i) => items.push({ id: 't' + i, net: t.net, layers: [t.layer], shape: { kind: 'stadium', a: t.a, b: t.b, r: t.w / 2 }, label: `${t.net} track (${t.layer === 'F.Cu' ? 'top' : 'bottom'})` }));
  b.vias.forEach((v, i) => items.push({ id: 'v' + i, net: v.net, layers: BOTH, shape: { kind: 'stadium', a: v.at, b: v.at, r: v.size / 2 }, label: `${v.net} via` }));
  return items;
}

export function drc(b: Board, fpOf: (n: string) => Footprint = fpFor(b)): Violation[] {
  const out: Violation[] = [];
  const R = b.rules;
  const add = (code: RuleCode, text: string, at: Pt, refs: string[] = []) => out.push({ code, text, at, refs });

  // parts vs footprints
  for (const c of b.components) {
    const fp = fpOf(c.footprint), spec = b.parts.find(p => p.ref === c.ref);
    if (!spec) continue;
    const missing = spec.pins.filter(pin => !fp.pads.some(p => p.num === pin.num));
    if (missing.length) add('pins', `${c.ref}: footprint ${fp.name} has no pad ${missing.map(m => `${m.num} (${m.name})`).join(', ')}.`, [c.x, c.y], [c.ref]);
    const [x0, y0, x1, y1] = fp.courtyard;
    // standing parts (LEDs, headers, vertical resistors) need their diameter to fit; lying ones their length too
    const cw = Math.max(x1 - x0, y1 - y0), ch = Math.min(x1 - x0, y1 - y0), standing = spec.kind !== 'resistor' || /Vertical/.test(fp.name);
    if (spec.bodyDia > ch + 1e-9 || (!standing && spec.bodyLen > cw + 1e-9)) add('body', `${c.ref} is a ${spec.body}; ${fp.name} reserves only ${f2(x1 - x0)} × ${f2(y1 - y0)} mm.`, [c.x, c.y], [c.ref]);
    for (const p of fp.pads) if (p.drill !== null && p.drill < spec.lead + 0.1) add('lead', `${c.ref} pad ${p.num}: ${p.drill} mm hole for a ${spec.lead} mm lead (needs ≥ ${f2(spec.lead + 0.1)} mm).`, [c.x, c.y], [c.ref]);
  }
  // holes and widths
  for (const p of placedPads(b, fpOf)) {
    if (p.pad.drill === null) continue;
    if (p.pad.drill < R.minDrill) add('drill', `${p.ref} pad ${p.pad.num}: ${p.pad.drill} mm hole, minimum ${R.minDrill} mm.`, p.c, [p.ref]);
    const ring = (Math.min(...p.pad.size) - p.pad.drill) / 2;
    if (p.pad.type === 'thru_hole' && ring < R.minAnnular - 1e-9) add('annular', `${p.ref} pad ${p.pad.num}: ${f2(ring)} mm ring, minimum ${R.minAnnular} mm.`, p.c, [p.ref]);
  }
  b.vias.forEach(v => {
    if (v.drill < R.minDrill) add('drill', `Via at ${f2(v.at[0])}, ${f2(v.at[1])}: ${v.drill} mm hole, minimum ${R.minDrill} mm.`, v.at);
    const ring = (v.size - v.drill) / 2;
    if (ring < R.minAnnular - 1e-9) add('annular', `Via at ${f2(v.at[0])}, ${f2(v.at[1])}: ${f2(ring)} mm ring, minimum ${R.minAnnular} mm.`, v.at);
  });
  b.tracks.forEach(t => { if (t.w < R.minTrack - 1e-9) add('width', `${t.net} track is ${t.w} mm wide, minimum ${R.minTrack} mm.`, [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2]); });

  // copper to copper, and to the edge
  const items = copperItems(b, fpOf);
  const bb = items.map(i => bbox(i.shape));
  for (let i = 0; i < items.length; i++) {
    const [x0, y0, x1, y1] = bb[i];
    const e = Math.min(x0, y0, b.w - x1, b.h - y1);
    if (e < R.edge - 1e-9) add('edge', `${items[i].label} is ${e < 0 ? 'outside the board' : f2(e) + ' mm from the edge'} (minimum ${R.edge} mm).`, center(items[i].shape), items[i].ref ? [items[i].ref!] : []);
    for (let j = i + 1; j < items.length; j++) {
      const A = items[i], B = items[j];
      if (A.net === B.net || !A.layers.some(l => B.layers.includes(l))) continue;
      const q = bb[j];
      if (q[0] > x1 + R.clearance || q[2] < x0 - R.clearance || q[1] > y1 + R.clearance || q[3] < y0 - R.clearance) continue;
      const g = gap(A.shape, B.shape);
      if (g <= 1e-9) add('short', `${A.label} (${A.net.startsWith('unconnected') ? 'no net' : A.net}) touches ${B.label} (${B.net.startsWith('unconnected') ? 'no net' : B.net}).`, center(B.shape), [A.ref, B.ref].filter(Boolean) as string[]);
      else if (g < R.clearance - 1e-9) add('clearance', `${A.label} and ${B.label}: ${f2(g)} mm apart, minimum ${R.clearance} mm.`, center(B.shape), [A.ref, B.ref].filter(Boolean) as string[]);
    }
  }
  // parts on the board and not on each other
  const cy = b.components.map(c => courtyard(c, fpOf(c.footprint)));
  cy.forEach((poly, i) => {
    if (poly.some(([x, y]) => x < 0 || y < 0 || x > b.w || y > b.h)) add('edge', `${b.components[i].ref} hangs over the board edge.`, [b.components[i].x, b.components[i].y], [b.components[i].ref]);
    for (let j = i + 1; j < cy.length; j++) {
      const g = gap({ kind: 'poly', pts: poly }, { kind: 'poly', pts: cy[j] });
      // touching courtyards are allowed (KiCad's rule too); overlapping area is not
      const overlap = g <= 0 && (poly.some(p => inPoly(p, cy[j]) && !onEdge(p, cy[j])) || cy[j].some(p => inPoly(p, poly) && !onEdge(p, poly)) || crosses(poly, cy[j]));
      if (overlap) add('courtyard', `${b.components[i].ref} and ${b.components[j].ref} overlap.`, [(b.components[i].x + b.components[j].x) / 2, (b.components[i].y + b.components[j].y) / 2], [b.components[i].ref, b.components[j].ref]);
    }
  });

  // connectivity, per net: copper that touches on a shared layer is one island
  const nets = new Set(b.parts.flatMap(p => p.pins.map(x => x.net)).filter(Boolean));
  for (const net of nets) {
    const its = items.filter(i => i.net === net);
    const parent = its.map((_, k) => k);
    const find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k])));
    for (let i = 0; i < its.length; i++) for (let j = i + 1; j < its.length; j++)
      if (its[i].layers.some(l => its[j].layers.includes(l)) && gap(its[i].shape, its[j].shape) <= 1e-9) parent[find(i)] = find(j);
    const groups = new Map<number, Item[]>();
    its.forEach((it, k) => { if (it.pad) { const r = find(k); groups.set(r, [...(groups.get(r) ?? []), it]); } });
    if (groups.size > 1) {
      const gs = [...groups.values()];
      add('unrouted', `${net}: ${gs.map(g => g.map(x => x.id).join(' + ')).join(' is not joined to ')}.`, center(gs[1][0].shape), gs.flat().map(x => x.ref!).filter(Boolean));
    }
  }
  return out;
}

function onEdge(p: Pt, poly: Pt[]): boolean {
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; const cr = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); if (Math.abs(cr) < 1e-9 && p[0] >= Math.min(a[0], b[0]) - 1e-9 && p[0] <= Math.max(a[0], b[0]) + 1e-9 && p[1] >= Math.min(a[1], b[1]) - 1e-9 && p[1] <= Math.max(a[1], b[1]) + 1e-9) return true; }
  return false;
}
function crosses(p: Pt[], q: Pt[]): boolean {
  const cr = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) {
    const a = p[i], b = p[(i + 1) % p.length], c = q[j], d = q[(j + 1) % q.length];
    const d1 = cr(a, b, c), d2 = cr(a, b, d), d3 = cr(c, d, a), d4 = cr(c, d, b);
    if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return true;
  }
  return false;
}

/** preview → rule-checked. "Fabrication-reviewed" is a human sign-off this app never grants. */
export function boardStatus(v: Violation[]): 'preview' | 'rule-checked' { return v.length ? 'preview' : 'rule-checked'; }
