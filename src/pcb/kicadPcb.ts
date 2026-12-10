// KiCad board files (.kicad_pcb): a documented subset, written in the KiCad 7 format (version 20221018)
// and read back from KiCad 5–8 files.
//
// Supported both ways: nets; through-hole and SMD footprints on the top side with rect / circle / oval /
// roundrect pads and round drills; straight tracks; through vias; a rectangular board outline on
// Edge.Cuts. Everything else in an imported file (zones, arcs, text, dimensions, bottom-side parts,
// other outline shapes …) is counted and reported, never silently dropped, and the original file is
// kept unchanged so it can be downloaded again.
import { cloneBoard, DEFAULT_RULES, fpFor, type Board, type Component, type Layer, type PartSpec } from './board';
import { libId, readFootprint, type Footprint } from './footprints';
import { at, head, kid, kids, num, parseSexpr, Q, str, writeSexpr, type SList, type WNode } from './sexpr';

/** KiCad puts boards on a page; ours starts here so the file opens on an A4 sheet. */
export const ORIGIN: [number, number] = [100, 100];
const X = (x: number) => x + ORIGIN[0], Y = (y: number) => y + ORIGIN[1];

export function toKicadPcb(b: Board): string {
  const fpOf = fpFor(b);
  const nets = [...new Set(b.parts.flatMap(p => p.pins.map(x => x.net)).concat(b.tracks.map(t => t.net), b.vias.map(v => v.net)).filter(Boolean))].sort();
  const nid = (n: string) => nets.indexOf(n) + 1;
  const netNode = (n: string): WNode[] => (n ? ['net', nid(n), new Q(n)] : ['net', 0, new Q('')]);
  const line = (a: [number, number], c: [number, number], w: number, layer: string): WNode => ['fp_line', ['start', a[0], a[1]], ['end', c[0], c[1]], ['stroke', ['width', w], ['type', 'solid']], ['layer', new Q(layer)]];
  const footprints: WNode[] = b.components.map(c => fpNode(c, fpOf(c.footprint)));
  function fpNode(c: Component, fp: Footprint): WNode {
    const spec = b.parts.find(p => p.ref === c.ref);
    const [x0, y0, x1, y1] = fp.courtyard;
    return ['footprint', new Q(libId(fp.name)), ['layer', new Q('F.Cu')], ['at', X(c.x), Y(c.y), c.rot],
      ['fp_text', 'reference', new Q(c.ref), ['at', 0, y0 - 1, c.rot], ['layer', new Q('F.SilkS')], ['effects', ['font', ['size', 1, 1], ['thickness', 0.15]]]],
      ['fp_text', 'value', new Q(c.value), ['at', 0, y1 + 1, c.rot], ['layer', new Q('F.Fab')], ['effects', ['font', ['size', 1, 1], ['thickness', 0.15]]]],
      ...fp.silk.map(l => line(l.a, l.b, l.w, 'F.SilkS')),
      line([x0, y0], [x1, y0], 0.05, 'F.CrtYd'), line([x1, y0], [x1, y1], 0.05, 'F.CrtYd'), line([x1, y1], [x0, y1], 0.05, 'F.CrtYd'), line([x0, y1], [x0, y0], 0.05, 'F.CrtYd'),
      // pad rotation in a board file is absolute (footprint + pad), as KiCad writes it
      ...fp.pads.map(p => ['pad', new Q(p.num), p.type, p.shape, ['at', p.at[0], p.at[1], (c.rot + p.at[2]) % 360], ['size', p.size[0], p.size[1]],
        ...(p.drill !== null ? [['drill', p.drill]] : []), ['layers', ...p.layers.map(l => new Q(l))],
        ...(p.shape === 'roundrect' ? [['roundrect_rratio', 0.25]] : []),
        netNode(spec?.pins.find(x => x.num === p.num)?.net ?? '')] as WNode)];
  }
  const doc: WNode = ['kicad_pcb', ['version', 20221018], ['generator', 'circuitlab'],
    ['general', ['thickness', 1.6]], ['paper', new Q('A4')],
    ['layers', [0, new Q('F.Cu'), 'signal'], [31, new Q('B.Cu'), 'signal'], [36, new Q('B.SilkS'), 'user', new Q('B.Silkscreen')], [37, new Q('F.SilkS'), 'user', new Q('F.Silkscreen')],
      [38, new Q('B.Mask'), 'user'], [39, new Q('F.Mask'), 'user'], [44, new Q('Edge.Cuts'), 'user'], [46, new Q('B.CrtYd'), 'user', new Q('B.Courtyard')], [47, new Q('F.CrtYd'), 'user', new Q('F.Courtyard')], [49, new Q('F.Fab'), 'user']],
    ['setup', ['pad_to_mask_clearance', 0]],
    ['net', 0, new Q('')], ...nets.map((n, i) => ['net', i + 1, new Q(n)] as WNode),
    ...footprints,
    ['gr_rect', ['start', X(0), Y(0)], ['end', X(b.w), Y(b.h)], ['stroke', ['width', 0.1], ['type', 'default']], ['fill', 'none'], ['layer', new Q('Edge.Cuts')]],
    ...b.tracks.map(t => ['segment', ['start', X(t.a[0]), Y(t.a[1])], ['end', X(t.b[0]), Y(t.b[1])], ['width', t.w], ['layer', new Q(t.layer)], ['net', nid(t.net)]] as WNode),
    ...b.vias.map(v => ['via', ['at', X(v.at[0]), Y(v.at[1])], ['size', v.size], ['drill', v.drill], ['layers', new Q('F.Cu'), new Q('B.Cu')], ['net', nid(v.net)]] as WNode),
  ];
  return writeSexpr(doc) + '\n';
}

// ---- import -------------------------------------------------------------------------------------
export interface ImportResult { board: Board; lost: Record<string, number>; notes: string[] }

export function fromKicadPcb(text: string, fileName = 'board.kicad_pcb'): ImportResult {
  const root = parseSexpr(text);
  if (head(root) !== 'kicad_pcb') throw new Error('This is not a KiCad board file (it should start with "(kicad_pcb").');
  const lost: Record<string, number> = {};
  const lose = (k: string, n = 1) => { lost[k] = (lost[k] ?? 0) + n; };
  const notes: string[] = [];
  const version = num(kid(root, 'version')?.[1], 0);
  if (version > 20241229) notes.push(`File format ${version} is newer than this reader was written for; anything unrecognised is listed below.`);

  const netName = new Map<number, string>();
  for (const n of kids(root, 'net')) netName.set(num(n[1], 0), str(n[2]) ?? '');
  const netOf = (l: SList): string => { const n = kid(l, 'net'); if (!n) return ''; return str(n[2]) ?? netName.get(num(n[1], 0)) ?? ''; };

  // outline: a gr_rect, or four axis-aligned gr_lines, on Edge.Cuts
  const edge = [...kids(root, 'gr_rect'), ...kids(root, 'gr_line'), ...kids(root, 'gr_arc'), ...kids(root, 'gr_circle'), ...kids(root, 'gr_poly')].filter(g => str(kid(g, 'layer')?.[1]) === 'Edge.Cuts');
  let ox = 0, oy = 0, w = 0, h = 0;
  const rect = edge.find(g => head(g) === 'gr_rect');
  const lines = edge.filter(g => head(g) === 'gr_line');
  if (rect && edge.length === 1) {
    const s = kid(rect, 'start')!, e = kid(rect, 'end')!;
    ox = Math.min(num(s[1]), num(e[1])); oy = Math.min(num(s[2]), num(e[2])); w = Math.abs(num(e[1]) - num(s[1])); h = Math.abs(num(e[2]) - num(s[2]));
  } else if (lines.length === 4 && edge.length === 4 && lines.every(l => { const s = kid(l, 'start')!, e = kid(l, 'end')!; return num(s[1]) === num(e[1]) || num(s[2]) === num(e[2]); })) {
    const xs = lines.flatMap(l => [num(kid(l, 'start')![1]), num(kid(l, 'end')![1])]), ys = lines.flatMap(l => [num(kid(l, 'start')![2]), num(kid(l, 'end')![2])]);
    ox = Math.min(...xs); oy = Math.min(...ys); w = Math.max(...xs) - ox; h = Math.max(...ys) - oy;
  } else {
    if (edge.length) lose('board outline that is not a rectangle (shown as its bounding box)');
    else notes.push('No board outline on Edge.Cuts: using the area the parts and tracks cover, plus 1 mm.');
  }

  const local: Record<string, Footprint> = {};
  const components: Component[] = [];
  const parts: PartSpec[] = [];
  const fps = [...kids(root, 'footprint'), ...kids(root, 'module')];
  for (const f of fps) {
    const side = str(kid(f, 'layer')?.[1]);
    if (side !== 'F.Cu') { lose('footprint on the bottom side'); continue; }
    const [fx, fy, fr] = at(kid(f, 'at'));
    // pad angles in a board file are absolute: make them relative to the footprint again
    const rel = f.map(c => (Array.isArray(c) && head(c) === 'pad' ? c.map(d => (Array.isArray(d) && head(d) === 'at' ? Object.assign(['at', d[1], d[2], String(num(d[3], 0) - fr)], {}) : d)) : c)) as SList;
    const fp = readFootprint(rel);
    const name = (fp.name.includes(':') ? fp.name.split(':')[1] : fp.name) + (local[fp.name] ? '#' + components.length : '');
    fp.name = name;
    for (const [k, n] of Object.entries(fp.unsupported)) lose(`${k} (inside footprints)`, n);
    const ref = refOf(f) || `U${components.length + 1}`;
    local[name] = fp;
    components.push({ ref, value: valueOf(f), footprint: name, x: fx, y: fy, rot: ((fr % 360) + 360) % 360 });
    const padNets = kids(f, 'pad').map(p => ({ num: str(p[1]) ?? '', net: netOf(p) }));
    parts.push({ ref, kind: 'imported', value: valueOf(f), body: 'unknown (imported)', bodyLen: 0, bodyDia: 0, lead: 0, source: fileName, pins: padNets.filter(p => p.num).map(p => ({ num: p.num, name: p.num, net: p.net })) });
  }
  const tracks = kids(root, 'segment').map(s => ({ net: netOf(s), layer: (str(kid(s, 'layer')?.[1]) ?? 'F.Cu') as Layer, a: [num(kid(s, 'start')![1]), num(kid(s, 'start')![2])] as [number, number], b: [num(kid(s, 'end')![1]), num(kid(s, 'end')![2])] as [number, number], w: num(kid(s, 'width')?.[1], 0.25) }));
  const inner = tracks.filter(t => t.layer !== 'F.Cu' && t.layer !== 'B.Cu');
  if (inner.length) lose('track on an inner layer', inner.length);
  const vias = kids(root, 'via').filter(v => { const ls = (kid(v, 'layers') ?? []).slice(1).map(String); const thru = ls.includes('F.Cu') && ls.includes('B.Cu'); if (!thru) lose('blind or buried via'); return thru; })
    .map(v => ({ net: netOf(v), at: [num(kid(v, 'at')![1]), num(kid(v, 'at')![2])] as [number, number], size: num(kid(v, 'size')?.[1], 0.8), drill: num(kid(v, 'drill')?.[1], 0.4) }));

  const known = new Set(['version', 'generator', 'generator_version', 'general', 'paper', 'title_block', 'layers', 'setup', 'net', 'footprint', 'module', 'segment', 'via', 'net_class', 'page', 'host', 'embedded_fonts']);
  for (const c of kids(root)) {
    const k = head(c)!;
    if (known.has(k)) continue;
    if (edge.includes(c)) continue;
    lose(k === 'zone' ? 'copper zone (fill)' : k === 'arc' ? 'curved track' : k);
  }

  const board: Board = {
    format: 'circuitlab-board', version: 1, name: fileName.replace(/\.kicad_pcb$/i, ''), w, h, rules: { ...DEFAULT_RULES }, parts, components,
    tracks: tracks.filter(t => t.layer === 'F.Cu' || t.layer === 'B.Cu'), vias, local,
    imported: { from: fileName, lost, original: text },
  };
  if (!w || !h) { // no usable outline: fit everything
    const xs = [...components.map(c => c.x), ...board.tracks.flatMap(t => [t.a[0], t.b[0]]), ...vias.map(v => v.at[0])];
    const ys = [...components.map(c => c.y), ...board.tracks.flatMap(t => [t.a[1], t.b[1]]), ...vias.map(v => v.at[1])];
    ox = Math.min(...xs) - 5; oy = Math.min(...ys) - 5; board.w = Math.max(...xs) - ox + 5; board.h = Math.max(...ys) - oy + 5;
  }
  // move to our origin (top-left of the outline)
  for (const c of components) { c.x = r4(c.x - ox); c.y = r4(c.y - oy); }
  for (const t of board.tracks) { t.a = [r4(t.a[0] - ox), r4(t.a[1] - oy)]; t.b = [r4(t.b[0] - ox), r4(t.b[1] - oy)]; }
  for (const v of vias) v.at = [r4(v.at[0] - ox), r4(v.at[1] - oy)];
  board.w = r4(board.w); board.h = r4(board.h);
  return { board, lost, notes };
}
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
function refOf(f: SList): string {
  for (const t of kids(f, 'fp_text')) if (t[1] === 'reference') return str(t[2]) ?? '';
  for (const p of kids(f, 'property')) if (p[1] === 'Reference') return str(p[2]) ?? '';
  return '';
}
function valueOf(f: SList): string {
  for (const t of kids(f, 'fp_text')) if (t[1] === 'value') return str(t[2]) ?? '';
  for (const p of kids(f, 'property')) if (p[1] === 'Value') return str(p[2]) ?? '';
  return '';
}

/** For tests and the UI: a board exported and read back should be the same board. */
export const roundTrip = (b: Board) => fromKicadPcb(toKicadPcb(cloneBoard(b)), b.name + '.kicad_pcb');
