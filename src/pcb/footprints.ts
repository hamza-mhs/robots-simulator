// Footprints: exact pad geometry read from KiCad library files (src/pcb/kicad, copied unmodified from
// the KiCad footprint library; see SOURCE.txt and KICAD-LICENSE.md). Reads the KiCad 5 "module" and
// KiCad 6+ "footprint" forms. Graphics on other layers are kept only as outlines for drawing.
import { at, head, kid, kids, num, parseSexpr, str, type SList } from './sexpr';
import { rot, type Pt } from './geom';

export type PadShape = 'rect' | 'circle' | 'oval' | 'roundrect';
export interface Pad {
  num: string;
  type: 'thru_hole' | 'smd' | 'np_thru_hole';
  shape: PadShape;
  /** position and rotation inside the footprint (footprint at 0°) */
  at: [number, number, number];
  size: [number, number];
  /** round drill diameter, or null for SMD */
  drill: number | null;
  layers: string[];
}
export interface Line { a: Pt; b: Pt; w: number }
export interface Footprint {
  name: string;
  descr: string;
  pads: Pad[];
  /** courtyard box: the area no other part may enter */
  courtyard: [number, number, number, number];
  silk: Line[];
  fab: Line[];
  /** objects this reader does not understand, by kind; never silently dropped */
  unsupported: Record<string, number>;
}

function arcLines(c: Pt, start: Pt, angle: number, w: number): Line[] {
  const n = Math.max(4, Math.ceil(Math.abs(angle) / 10)), out: Line[] = [];
  let prev = start;
  for (let i = 1; i <= n; i++) {
    const p = rot([start[0] - c[0], start[1] - c[1]], -(angle * i) / n); // KiCad 5 arc angle: clockwise on screen
    const q: Pt = [c[0] + p[0], c[1] + p[1]];
    out.push({ a: prev, b: q, w }); prev = q;
  }
  return out;
}
function circleLines(c: Pt, r: number, w: number): Line[] { return arcLines(c, [c[0] + r, c[1]], 360, w); }
const widthOf = (l: SList) => num(kid(l, 'width')?.[1], NaN) || num(kid(kid(l, 'stroke') ?? [], 'width')?.[1], 0.12);
const pt = (l: SList | undefined): Pt => [num(l?.[1], 0), num(l?.[2], 0)];

export function readFootprint(l: SList): Footprint {
  const kind = head(l);
  if (kind !== 'module' && kind !== 'footprint') throw new Error('Not a footprint.');
  const fp: Footprint = { name: str(l[1]) ?? '?', descr: str(kid(l, 'descr')?.[1]) ?? '', pads: [], courtyard: [0, 0, 0, 0], silk: [], fab: [], unsupported: {} };
  const crt: Pt[] = [];
  const skip = new Set(['layer', 'tedit', 'descr', 'tags', 'fp_text', 'model', 'attr', 'property', 'uuid', 'tstamp', 'version', 'generator', 'generator_version', 'path', 'at', 'sheetname', 'sheetfile', 'embedded_fonts', 'zone_connect', 'clearance', 'solder_mask_margin', 'solder_paste_margin']);
  for (const c of kids(l)) {
    const h = head(c)!;
    const layer = str(kid(c, 'layer')?.[1]) ?? '';
    if (h === 'pad') {
      const type = str(c[2]) as Pad['type'], shape = str(c[3]) as PadShape;
      if (!['thru_hole', 'smd', 'np_thru_hole'].includes(type) || !['rect', 'circle', 'oval', 'roundrect'].includes(shape)) { fp.unsupported[`pad ${type} ${shape}`] = (fp.unsupported[`pad ${type} ${shape}`] ?? 0) + 1; continue; }
      const dr = kid(c, 'drill');
      // an oval drill "(drill oval w h)" is not supported: record it rather than guess
      if (dr && str(dr[1]) === 'oval') { fp.unsupported['oval drill'] = (fp.unsupported['oval drill'] ?? 0) + 1; continue; }
      const size = kid(c, 'size');
      fp.pads.push({ num: str(c[1]) ?? '', type, shape, at: at(kid(c, 'at')), size: [num(size?.[1], 0), num(size?.[2], 0)], drill: dr ? num(dr[1], 0) : null, layers: (kid(c, 'layers') ?? []).slice(1).filter((x): x is string => typeof x === 'string') });
      continue;
    }
    let segs: Line[] = [];
    if (h === 'fp_line') segs = [{ a: pt(kid(c, 'start')), b: pt(kid(c, 'end')), w: widthOf(c) }];
    else if (h === 'fp_circle') { const ce = pt(kid(c, 'center')), e = pt(kid(c, 'end')); segs = circleLines(ce, Math.hypot(e[0] - ce[0], e[1] - ce[1]), widthOf(c)); }
    else if (h === 'fp_arc' && kid(c, 'angle')) segs = arcLines(pt(kid(c, 'start')), pt(kid(c, 'end')), num(kid(c, 'angle')?.[1], 0), widthOf(c));
    else if (h === 'fp_arc' && kid(c, 'mid')) { // KiCad 6+: start, mid, end on the arc → draw as two chords (outline only)
      const s = pt(kid(c, 'start')), m = pt(kid(c, 'mid')), e = pt(kid(c, 'end')); segs = [{ a: s, b: m, w: widthOf(c) }, { a: m, b: e, w: widthOf(c) }];
    } else if (h === 'fp_rect') {
      const s = pt(kid(c, 'start')), e = pt(kid(c, 'end')), w = widthOf(c);
      segs = [{ a: s, b: [e[0], s[1]], w }, { a: [e[0], s[1]], b: e, w }, { a: e, b: [s[0], e[1]], w }, { a: [s[0], e[1]], b: s, w }];
    } else if (!skip.has(h)) { fp.unsupported[h] = (fp.unsupported[h] ?? 0) + 1; continue; }
    if (layer === 'F.CrtYd') for (const s of segs) crt.push(s.a, s.b);
    else if (layer === 'F.SilkS') fp.silk.push(...segs);
    else if (layer === 'F.Fab') fp.fab.push(...segs);
  }
  if (crt.length) fp.courtyard = [Math.min(...crt.map(p => p[0])), Math.min(...crt.map(p => p[1])), Math.max(...crt.map(p => p[0])), Math.max(...crt.map(p => p[1]))];
  else { // no courtyard drawn: pads plus 0.25 mm (KiCad's default courtyard margin for THT)
    const xs = fp.pads.flatMap(p => [p.at[0] - p.size[0] / 2, p.at[0] + p.size[0] / 2]), ys = fp.pads.flatMap(p => [p.at[1] - p.size[1] / 2, p.at[1] + p.size[1] / 2]);
    fp.courtyard = [Math.min(...xs) - 0.25, Math.min(...ys) - 0.25, Math.max(...xs) + 0.25, Math.max(...ys) + 0.25];
  }
  return fp;
}

export const parseFootprint = (text: string) => readFootprint(parseSexpr(text));

// The bundled library. import.meta.glob is resolved by Vite (and by Vitest) at build time.
const RAW = import.meta.glob('./kicad/*.kicad_mod', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export const LIBRARY: Record<string, Footprint> = Object.fromEntries(Object.values(RAW).map(text => { const f = parseFootprint(text); return [f.name, f]; }));
/** "LED_THT:LED_D5.0mm" style id for exports */
export function libId(name: string): string {
  const lib = name.startsWith('LED_') ? 'LED_THT' : name.startsWith('R_Axial') ? 'Resistor_THT' : name.startsWith('PinHeader') ? 'Connector_PinHeader_2.54mm' : 'CircuitLab';
  return `${lib}:${name}`;
}
export const footprint = (name: string): Footprint => { const f = LIBRARY[name]; if (!f) throw new Error('Unknown footprint ' + name); return f; };
