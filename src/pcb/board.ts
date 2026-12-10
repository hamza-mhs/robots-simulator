// A small two-layer board model for lessons: components on exact footprints, nets from the breadboard
// netlist (shared identity, spec 05), tracks and vias. Millimetres, origin at the board's top-left,
// y down, rotation counter-clockwise like KiCad.
import { buildNetlist, type Netlist } from '../engine/netlist';
import { P } from '../content/types';
import { footprint, type Footprint, type Pad } from './footprints';
import { rot, type Pt, type Shape } from './geom';

export type Layer = 'F.Cu' | 'B.Cu';
export interface Component { ref: string; value: string; footprint: string; x: number; y: number; rot: number }
export interface Track { net: string; layer: Layer; a: Pt; b: Pt; w: number }
export interface Via { net: string; at: Pt; size: number; drill: number }
export interface Rules { clearance: number; minTrack: number; minDrill: number; minAnnular: number; edge: number }
/** What the physical part needs from its footprint (from its datasheet). */
export interface PartSpec { ref: string; kind: string; value: string; body: string; bodyLen: number; bodyDia: number; lead: number; source: string; pins: { num: string; name: string; net: string }[] }
export interface Board {
  format: 'circuitlab-board'; version: 1;
  name: string; w: number; h: number; rules: Rules;
  parts: PartSpec[];
  components: Component[];
  tracks: Track[];
  vias: Via[];
  /** footprints that came with an imported file and are not in the bundled library */
  local?: Record<string, Footprint>;
  /** set by imports: objects that could not be represented here */
  imported?: { from: string; lost: Record<string, number>; original: string };
}
export const fpFor = (b: Board) => (name: string): Footprint => b.local?.[name] ?? footprint(name);

export const DEFAULT_RULES: Rules = { clearance: 0.2, minTrack: 0.25, minDrill: 0.3, minAnnular: 0.15, edge: 0.5 };

// ---- placing pads -------------------------------------------------------------------------------
export interface PlacedPad { ref: string; pad: Pad; net: string; c: Pt; angle: number; shape: Shape }
export function padShape(c: Pt, p: Pad, angle: number): Shape {
  const [w, h] = p.size;
  if (p.shape === 'circle' || (p.shape === 'oval' && Math.abs(w - h) < 1e-9)) return { kind: 'stadium', a: c, b: c, r: Math.min(w, h) / 2 };
  if (p.shape === 'oval') {
    const half = (Math.max(w, h) - Math.min(w, h)) / 2, d = rot(w > h ? [half, 0] : [0, half], angle);
    return { kind: 'stadium', a: [c[0] - d[0], c[1] - d[1]], b: [c[0] + d[0], c[1] + d[1]], r: Math.min(w, h) / 2 };
  }
  // rect and roundrect (corner rounding ignored: slightly conservative)
  const corners: Pt[] = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  return { kind: 'poly', pts: corners.map(q => { const r = rot(q, angle); return [c[0] + r[0], c[1] + r[1]] as Pt; }) };
}
export const place = (c: Component, local: Pt): Pt => { const r = rot(local, c.rot); return [c.x + r[0], c.y + r[1]]; };
export function netOfPad(b: Board, ref: string, num: string): string {
  return b.parts.find(p => p.ref === ref)?.pins.find(p => p.num === num)?.net ?? '';
}
export function placedPads(b: Board, fpOf: (name: string) => Footprint = fpFor(b)): PlacedPad[] {
  const out: PlacedPad[] = [];
  for (const c of b.components) {
    const fp = fpOf(c.footprint);
    for (const p of fp.pads) {
      const at = place(c, [p.at[0], p.at[1]]), angle = c.rot + p.at[2];
      out.push({ ref: c.ref, pad: p, net: netOfPad(b, c.ref, p.num), c: at, angle, shape: padShape(at, p, angle) });
    }
  }
  return out;
}
/** Courtyard of a placed component as a polygon. */
export function courtyard(c: Component, fp: Footprint): Pt[] {
  const [x0, y0, x1, y1] = fp.courtyard;
  return ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Pt[]).map(p => place(c, p));
}

// ---- the lesson board: Uno D9 → 220 Ω → LED → GND, as built on the breadboard -------------------
/** The breadboard circuit the board is made from (the same one the LED lab simulates). */
export const LED_BREADBOARD = () => [
  P('uno', [], {}, 'uno'),
  P('wire', ['uno:D9', 'a:5'], {}, 'w1'),
  P('resistor', ['b:5', 'b:9'], { ohms: 220 }, 'r'),
  P('led', ['c:9', 'c:10'], { color: 'red' }, 'd'),
  P('wire', ['a:10', 'uno:GND1'], {}, 'w2'),
];

/**
 * Schematic for the board, derived from the breadboard netlist so the net names are the same ones the
 * simulator, the netlist export and this board use. The Uno is replaced by a 2-pin header J1 that a
 * jumper cable takes back to the Uno. Pin numbers follow KiCad's symbols: LED pin 1 = K, pin 2 = A.
 */
export function ledSchematic(nl: Netlist = buildNetlist(LED_BREADBOARD())): PartSpec[] {
  const net = (part: string, pin: string) => nl.nets.find(n => n.pins.some(p => p.part === part && p.pin === pin))?.name ?? '';
  return [
    { ref: 'J1', kind: 'header', value: 'To Uno D9 / GND', body: '2-pin header, 2.54 mm pitch', bodyLen: 5.08, bodyDia: 2.54, lead: 0.9, source: '0.64 mm square pins (0.9 mm across the corners)',
      pins: [{ num: '1', name: 'D9', net: net('uno', 'D9') }, { num: '2', name: 'GND', net: net('uno', 'GND') }] },
    { ref: 'R1', kind: 'resistor', value: '220 Ω ¼ W', body: 'axial, 6.3 mm long, 2.5 mm diameter (DIN 0207)', bodyLen: 6.3, bodyDia: 2.5, lead: 0.6, source: 'typical ¼ W metal-film datasheet: Ø 0.6 mm leads',
      pins: [{ num: '1', name: '1', net: net('r', '1') }, { num: '2', name: '2', net: net('r', '2') }] },
    { ref: 'D1', kind: 'led', value: 'Red LED, 5 mm', body: '5 mm LED, 5.8 mm flange', bodyLen: 5.8, bodyDia: 5.8, lead: 0.71, source: 'typical 5 mm LED datasheet: 0.5 mm square leads (0.71 mm across the corners), 2.54 mm spacing',
      pins: [{ num: '1', name: 'K', net: net('d', 'K (−)') }, { num: '2', name: 'A', net: net('d', 'A (+)') }] },
  ];
}

/** A correct, finished layout: the reference for tests and the lesson's "show me" answer. */
export function ledBoardGood(): Board {
  const parts = ledSchematic();
  const comps: Component[] = [
    { ref: 'J1', value: parts[0].value, footprint: 'PinHeader_1x02_P2.54mm_Vertical', x: 4, y: 8.73, rot: 0 },
    { ref: 'R1', value: parts[1].value, footprint: 'R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal', x: 9, y: 8.73, rot: 0 },
    { ref: 'D1', value: parts[2].value, footprint: 'LED_D5.0mm', x: 25.54, y: 8.73, rot: 180 },
  ];
  const b: Board = { format: 'circuitlab-board', version: 1, name: 'LED indicator', w: 30, h: 20, rules: { ...DEFAULT_RULES }, parts, components: comps, tracks: [], vias: [] };
  b.tracks = routeLed(b);
  return b;
}

/** Tracks for the lesson layout, computed from wherever the pads are (so test variants stay consistent). */
export function routeLed(b: Board, w = 0.5): Track[] {
  const pads = placedPads(b);
  const at = (ref: string, n: string) => pads.find(p => p.ref === ref && p.pad.num === n)!.c;
  const j1 = at('J1', '1'), j2 = at('J1', '2'), r1 = at('R1', '1'), r2 = at('R1', '2'), k = at('D1', '1'), a = at('D1', '2');
  const yB = 14;
  return [
    { net: netOfPad(b, 'J1', '1'), layer: 'F.Cu', a: j1, b: r1, w },
    { net: netOfPad(b, 'R1', '2'), layer: 'F.Cu', a: r2, b: a, w },
    { net: netOfPad(b, 'D1', '1'), layer: 'B.Cu', a: k, b: [k[0], yB], w },
    { net: netOfPad(b, 'D1', '1'), layer: 'B.Cu', a: [k[0], yB], b: [j2[0], yB], w },
    { net: netOfPad(b, 'D1', '1'), layer: 'B.Cu', a: [j2[0], yB], b: j2, w },
  ];
}

export const cloneBoard = (b: Board): Board => JSON.parse(JSON.stringify(b));

/** The repair exercise: three classic mistakes on an otherwise finished board. */
export function ledBoardBroken(): Board {
  const b = ledBoardGood();
  b.name = 'LED indicator (needs repair)';
  const d = b.components.find(c => c.ref === 'D1')!;
  d.rot = 0; d.x = 23;                    // LED turned round: its square pad 1 (cathode) now meets the resistor
  b.tracks[0].w = 0.15;                   // a track thinner than the fab can make
  for (const t of b.tracks) if (t.layer === 'B.Cu') for (const p of [t.a, t.b]) if (p[1] === 14) p[1] = 9.9; // GND squeezed past the pads
  return b;
}

/** The lesson starts with the parts in the tray, left of the board, with nothing routed. */
export function ledBoardStart(): Board {
  const b = ledBoardGood();
  b.tracks = [];
  const at: Record<string, [number, number, number]> = { J1: [-9, 1.5, 0], R1: [-12.5, 9.5, 0], D1: [-10.5, 17, 0] };
  b.components = b.components.map(c => ({ ...c, x: at[c.ref][0], y: at[c.ref][1], rot: at[c.ref][2] }));
  return b;
}
