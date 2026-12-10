// Fabrication files: Gerber RS-274X (X2 file attributes) per layer and an Excellon drill file, in mm.
// Gerber's Y axis points up, so y_gerber = board height − y. The board's lower-left corner is (0, 0)
// in every file, which is what lets a fab line the drill file up with the copper.
//
// Status rule (spec 05): these files are a PREVIEW unless the board passes the rule checks, and they
// are never "fabrication-reviewed": that takes a person checking them in a Gerber viewer and the
// fab's own checks.
import { fpFor, placedPads, type Board } from './board';
import type { Shape } from './geom';

const N = (mm: number) => String(Math.round(mm * 1e6)); // 4.6 format, integer nanometres
const mm6 = (x: number) => x.toFixed(6);

class Gerber {
  private ap = new Map<string, number>();
  private body: string[] = [];
  private cur = '';
  private h: number;
  private head: string[];
  constructor(h: number, fn: string, polarity: 'Positive' | 'Negative' = 'Positive') {
    this.h = h;
    this.head = ['%TF.GenerationSoftware,CircuitLab,pcb-lesson,1*%', `%TF.FileFunction,${fn}*%`, `%TF.FilePolarity,${polarity}*%`, '%FSLAX46Y46*%', '%MOMM*%', '%LPD*%'];
  }
  private use(def: string) {
    let d = this.ap.get(def);
    if (d === undefined) { d = 10 + this.ap.size; this.ap.set(def, d); }
    if (this.cur !== def) { this.body.push(`D${d}*`); this.cur = def; }
  }
  private xy(x: number, y: number) { return `X${N(x)}Y${N(this.h - y)}`; }
  flashCircle(x: number, y: number, d: number) { this.use(`C,${mm6(d)}`); this.body.push(`${this.xy(x, y)}D03*`); }
  flashRect(x: number, y: number, w: number, h: number) { this.use(`R,${mm6(w)}X${mm6(h)}`); this.body.push(`${this.xy(x, y)}D03*`); }
  stroke(a: [number, number], b: [number, number], w: number) {
    this.use(`C,${mm6(w)}`);
    this.body.push('G01*', `${this.xy(a[0], a[1])}D02*`, `${this.xy(b[0], b[1])}D01*`);
  }
  region(pts: [number, number][]) {
    this.body.push('G36*', `${this.xy(pts[0][0], pts[0][1])}D02*`, 'G01*', ...pts.slice(1).concat([pts[0]]).map(p => `${this.xy(p[0], p[1])}D01*`), 'G37*');
  }
  shape(s: Shape, grow = 0) {
    if (s.kind === 'stadium') {
      if (s.a[0] === s.b[0] && s.a[1] === s.b[1]) this.flashCircle(s.a[0], s.a[1], 2 * (s.r + grow));
      else this.stroke(s.a, s.b, 2 * (s.r + grow));
      return;
    }
    const xs = s.pts.map(p => p[0]), ys = s.pts.map(p => p[1]);
    const axis = s.pts.every((p, i) => { const q = s.pts[(i + 1) % s.pts.length]; return Math.abs(p[0] - q[0]) < 1e-9 || Math.abs(p[1] - q[1]) < 1e-9; });
    if (axis) this.flashRect((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, Math.max(...xs) - Math.min(...xs) + 2 * grow, Math.max(...ys) - Math.min(...ys) + 2 * grow);
    else this.region(s.pts); // a rotated rectangle (grow ignored: masks here use 0 expansion)
  }
  text() {
    const defs = [...this.ap].map(([def, d]) => `%ADD${d}${def}*%`);
    return [...this.head, ...defs, ...this.body, 'M02*', ''].join('\n');
  }
}

export interface FabFile { name: string; text: string; what: string }

export function fabricationFiles(b: Board): FabFile[] {
  const fpOf = fpFor(b);
  const pads = placedPads(b, fpOf);
  const H = b.h;
  const copper = (side: 'F' | 'B') => {
    const g = new Gerber(H, side === 'F' ? 'Copper,L1,Top' : 'Copper,L2,Bot');
    for (const p of pads) if (p.pad.type === 'thru_hole' || p.pad.layers.includes(`${side}.Cu`)) g.shape(p.shape);
    for (const t of b.tracks) if (t.layer === `${side}.Cu`) g.stroke(t.a, t.b, t.w);
    for (const v of b.vias) g.flashCircle(v.at[0], v.at[1], v.size);
    return g.text();
  };
  const mask = (side: 'F' | 'B') => {
    const g = new Gerber(H, side === 'F' ? 'Soldermask,Top' : 'Soldermask,Bot', 'Negative');
    for (const p of pads) if (p.pad.type !== 'smd' || p.pad.layers.includes(`${side}.Cu`)) g.shape(p.shape); // vias stay covered ("tented")
    return g.text();
  };
  const silk = new Gerber(H, 'Legend,Top');
  for (const c of b.components) {
    const fp = fpOf(c.footprint);
    const rot = (q: [number, number]): [number, number] => { const r = (c.rot * Math.PI) / 180; return [c.x + q[0] * Math.cos(r) + q[1] * Math.sin(r), c.y - q[0] * Math.sin(r) + q[1] * Math.cos(r)]; };
    for (const l of fp.silk) silk.stroke(rot(l.a), rot(l.b), l.w);
  }
  const edge = new Gerber(H, 'Profile,NP');
  const corners: [number, number][] = [[0, 0], [b.w, 0], [b.w, b.h], [0, b.h]];
  corners.forEach((p, i) => edge.stroke(p, corners[(i + 1) % 4], 0.1));

  // Excellon, decimal millimetres
  const holes = [...pads.filter(p => p.pad.drill !== null).map(p => ({ d: p.pad.drill!, x: p.c[0], y: p.c[1], plated: p.pad.type === 'thru_hole' })), ...b.vias.map(v => ({ d: v.drill, x: v.at[0], y: v.at[1], plated: true }))];
  const drillFile = (plated: boolean) => {
    const hs = holes.filter(h => h.plated === plated);
    const sizes = [...new Set(hs.map(h => h.d))].sort((a, z) => a - z);
    const lines = ['M48', '; DRILL file from CircuitLab (decimal millimetres, absolute, origin = board lower-left)', `; ${plated ? 'PLATED' : 'NON-PLATED'} THROUGH holes`, 'FMAT,2', 'METRIC', ...sizes.map((d, i) => `T${i + 1}C${d.toFixed(3)}`), '%', 'G90', 'G05'];
    sizes.forEach((d, i) => { lines.push(`T${i + 1}`); for (const h of hs.filter(x => x.d === d)) lines.push(`X${h.x.toFixed(3)}Y${(H - h.y).toFixed(3)}`); });
    lines.push('T0', 'M30', '');
    return lines.join('\n');
  };
  const name = b.name.replace(/[^A-Za-z0-9_-]+/g, '_') || 'board';
  const files: FabFile[] = [
    { name: `${name}-F_Cu.gtl`, text: copper('F'), what: 'Top copper' },
    { name: `${name}-B_Cu.gbl`, text: copper('B'), what: 'Bottom copper' },
    { name: `${name}-F_Mask.gts`, text: mask('F'), what: 'Top solder mask (openings)' },
    { name: `${name}-B_Mask.gbs`, text: mask('B'), what: 'Bottom solder mask (openings)' },
    { name: `${name}-F_Silkscreen.gto`, text: silk.text(), what: 'Top silkscreen (part outlines; no text)' },
    { name: `${name}-Edge_Cuts.gm1`, text: edge.text(), what: 'Board outline' },
    { name: `${name}-PTH.drl`, text: drillFile(true), what: 'Plated holes' },
  ];
  if (holes.some(h => !h.plated)) files.push({ name: `${name}-NPTH.drl`, text: drillFile(false), what: 'Unplated holes' });
  return files;
}
