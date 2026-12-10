// PCB foundation: footprints from real KiCad library files, the board model, and rule checks that must
// classify known-good and known-bad boards exactly (spec 09 Phase 5 exit gate).
import { describe, expect, it } from 'vitest';
import { LIBRARY, parseFootprint } from '../src/pcb/footprints';
import { cloneBoard, ledBoardGood, ledSchematic, placedPads, routeLed, type Board } from '../src/pcb/board';
import { boardStatus, drc, type RuleCode } from '../src/pcb/drc';
import { gap } from '../src/pcb/geom';
import { parseSexpr, SexprError } from '../src/pcb/sexpr';
import { buildNetlist } from '../src/engine/netlist';
import { LED_BREADBOARD } from '../src/pcb/board';

const codes = (b: Board) => [...new Set(drc(b).map(v => v.code))].sort();

describe('KiCad footprints (bundled library files)', () => {
  it('reads exact pad geometry', () => {
    const r = LIBRARY['R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal'];
    expect(r.pads.map(p => [p.num, p.at[0], p.at[1], p.size[0], p.drill])).toEqual([['1', 0, 0, 1.6, 0.8], ['2', 10.16, 0, 1.6, 0.8]]);
    const led = LIBRARY['LED_D5.0mm'];
    expect(led.pads[0]).toMatchObject({ num: '1', shape: 'rect', size: [1.8, 1.8], drill: 0.9 }); // square pad 1 = cathode
    expect(led.courtyard).toEqual([-1.95, -3.25, 4.5, 3.25]);
    const j = LIBRARY['PinHeader_1x02_P2.54mm_Vertical'];
    expect(j.pads.map(p => [p.at[1], p.drill])).toEqual([[0, 1], [2.54, 1]]);
  });
  it('draws arcs: the LED outline has its flat (cathode) side on the left, at pad 1', () => {
    const xs = LIBRARY['LED_D5.0mm'].silk.flatMap(l => [l.a[0], l.b[0]]);
    expect(Math.min(...xs)).toBeCloseTo(-1.29, 2);  // the flat
    expect(Math.max(...xs)).toBeCloseTo(4.27, 1);   // round side: centre 1.27 + radius 3.0
  });
  it('reads the KiCad 6+ "footprint" form and reports what it cannot use', () => {
    const f = parseFootprint(`(footprint "X" (layer "F.Cu") (pad "1" thru_hole circle (at 0 0) (size 1.6 1.6) (drill 0.8) (layers "*.Cu" "*.Mask"))
      (pad "2" thru_hole custom (at 2 0) (size 1 1) (drill 0.5) (layers "*.Cu")) (fp_poly (pts (xy 0 0) (xy 1 0) (xy 1 1)) (layer "F.SilkS")) (zone))`);
    expect(f.pads).toHaveLength(1);
    expect(f.unsupported).toEqual({ 'pad thru_hole custom': 1, fp_poly: 1, zone: 1 });
  });
  it('the S-expression reader refuses hostile input fast', () => {
    expect(() => parseSexpr('('.repeat(1000) + ')'.repeat(1000))).toThrow(SexprError);
    expect(() => parseSexpr('(a "unterminated)')).toThrow(/Unterminated/);
    expect(() => parseSexpr('(a))')).toThrow(/Unbalanced/);
    expect(() => parseSexpr('(a)(b)')).toThrow(/More than one/);
    expect(() => parseSexpr('(x ' + 'a '.repeat(700_000) + ')')).toThrow(/Too many/);
  });
});

describe('the lesson board shares the breadboard\'s nets', () => {
  it('net names and members come from the breadboard netlist (Uno pins → J1)', () => {
    const nl = buildNetlist(LED_BREADBOARD());
    expect(nl.nets.map(n => n.name)).toEqual(['GND', 'D9', 'N1']);
    const s = ledSchematic(nl);
    const pins = (net: string) => s.flatMap(p => p.pins.filter(x => x.net === net).map(x => `${p.ref}.${x.name}`)).sort();
    expect(pins('D9')).toEqual(['J1.D9', 'R1.1']);
    expect(pins('N1')).toEqual(['D1.A', 'R1.2']);
    expect(pins('GND')).toEqual(['D1.K', 'J1.GND']);
  });
});

describe('rule checks classify known boards', () => {
  it('the reference layout is clean: status "rule-checked"', () => {
    expect(drc(ledBoardGood())).toEqual([]);
    expect(boardStatus(drc(ledBoardGood()))).toBe('rule-checked');
  });
  it('a clean variant with a via is also clean', () => {
    const b = ledBoardGood();
    const k = placedPads(b).find(p => p.ref === 'D1' && p.pad.num === '1')!.c;
    // GND leaves the LED on top, drops through a via to the bottom
    b.tracks = b.tracks.filter(t => t.net !== 'GND');
    const j2 = placedPads(b).find(p => p.ref === 'J1' && p.pad.num === '2')!.c;
    b.tracks.push({ net: 'GND', layer: 'F.Cu', a: k, b: [k[0], 14], w: 0.5 }, { net: 'GND', layer: 'B.Cu', a: [k[0], 14], b: [j2[0], 14], w: 0.5 }, { net: 'GND', layer: 'B.Cu', a: [j2[0], 14], b: j2, w: 0.5 });
    b.vias.push({ net: 'GND', at: [k[0], 14], size: 0.8, drill: 0.4 });
    expect(drc(b)).toEqual([]);
  });

  const bad: [string, (b: Board) => void, RuleCode[]][] = [
    ['thin track', b => { b.tracks[1].w = 0.15; }, ['width']],
    ['track squeezed past other pads', b => { b.tracks.filter(t => t.net === 'GND').forEach(t => { for (const p of [t.a, t.b]) if (p[1] === 14) p[1] = 9.9; }); }, ['clearance']],
    ['track run straight through other pads', b => { b.tracks.filter(t => t.net === 'GND').forEach(t => { for (const p of [t.a, t.b]) if (p[1] === 14) p[1] = 8.73; }); }, ['short']],
    ['a net left unrouted', b => { b.tracks.splice(1, 1); }, ['unrouted']],
    ['board cut too small', b => { b.w = 26.8; }, ['edge']],
    ['parts overlapping', b => { const d = b.components.find(c => c.ref === 'D1')!; d.x -= 1; b.tracks = routeLed(b); }, ['courtyard']],
    ['via hole below the fab minimum', b => { b.vias.push({ net: 'GND', at: [20, 14], size: 0.6, drill: 0.25 }); b.tracks.push({ net: 'GND', layer: 'B.Cu', a: [20, 14], b: [20, 14], w: 0.5 }); }, ['drill']],
    ['via ring too thin', b => { b.vias.push({ net: 'GND', at: [20, 14], size: 0.55, drill: 0.4 }); }, ['annular']],
    ['3 mm LED footprint for a 5 mm LED', b => { b.components.find(c => c.ref === 'D1')!.footprint = 'LED_D3.0mm'; }, ['body']],
    ['LED turned round in the same two holes (pin 1 on the wrong side)', b => { const d = b.components.find(c => c.ref === 'D1')!; d.rot = 0; d.x = 23; }, ['short', 'unrouted']],
  ];
  it.each(bad)('%s', (_n, defect, expected) => {
    const b = cloneBoard(ledBoardGood());
    defect(b);
    expect(codes(b)).toEqual([...expected].sort());
    expect(boardStatus(drc(b))).toBe('preview');
  });

  it('flags a footprint with no pad for a schematic pin', () => {
    const b = ledBoardGood();
    const fpOf = (n: string) => n === 'LED_D5.0mm' ? { ...LIBRARY[n], pads: LIBRARY[n].pads.map(p => ({ ...p, num: p.num === '1' ? 'K' : 'A' })) } : LIBRARY[n];
    expect(drc(b, fpOf).map(v => v.code)).toContain('pins');
  });
  it('flags a hole smaller than the part\'s lead', () => {
    const b = ledBoardGood();
    b.parts.find(p => p.ref === 'R1')!.lead = 0.8;
    expect(codes(b)).toEqual(['lead']);
  });
  it('a vertical resistor footprint is fine for the same resistor (body stands up)', () => {
    const b = ledBoardGood();
    b.components.find(c => c.ref === 'R1')!.footprint = 'R_Axial_DIN0207_L6.3mm_D2.5mm_P2.54mm_Vertical';
    expect(codes(b)).not.toContain('body');
  });
});

describe('geometry', () => {
  it('distances between pads, tracks and rectangles', () => {
    expect(gap({ kind: 'stadium', a: [0, 0], b: [10, 0], r: 0.25 }, { kind: 'stadium', a: [0, 1], b: [10, 1], r: 0.25 })).toBeCloseTo(0.5);
    expect(gap({ kind: 'stadium', a: [0, 0], b: [10, 0], r: 0.25 }, { kind: 'stadium', a: [5, -5], b: [5, 5], r: 0.25 })).toBeLessThan(0);
    const sq = { kind: 'poly' as const, pts: [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][] };
    expect(gap(sq, { kind: 'stadium', a: [3, 0.5], b: [3, 0.5], r: 1 })).toBeCloseTo(1);
    expect(gap(sq, { kind: 'stadium', a: [0.5, 0.5], b: [0.5, 0.5], r: 0.1 })).toBeLessThan(0);
  });
});

import { assistRoute, ratsnest } from '../src/pcb/route';
describe('editor helpers', () => {
  it('ratsnest lists exactly the connections still missing', () => {
    const b = ledBoardGood(); b.tracks = [];
    expect(ratsnest(b).map(r => r.net).sort()).toEqual(['D9', 'GND', 'N1']);
    expect(ratsnest(ledBoardGood())).toEqual([]);
  });
  it('the assisted router finishes the lesson layout without breaking a rule', () => {
    const b = ledBoardGood(); b.tracks = [];
    for (const net of ['D9', 'N1', 'GND']) { const t = assistRoute(b, net); expect(t, net).not.toBeNull(); b.tracks.push(...t!); }
    expect(drc(b)).toEqual([]);
  });
  it('refuses rather than making a short when no simple route exists', () => {
    const b = ledBoardGood(); b.tracks = [];
    // a wall of GND copper on both layers between R1 and D1 blocks N1's straight and one-bend routes
    for (const layer of ['F.Cu', 'B.Cu'] as const) b.tracks.push({ net: 'GND', layer, a: [21, 1], b: [21, 19], w: 0.5 });
    expect(assistRoute(b, 'N1')).toBeNull();
  });
});

import { ledBoardBroken, ledBoardStart } from '../src/pcb/board';
describe('lesson boards', () => {
  it('the repair exercise has exactly its three planted mistakes', () => {
    expect(codes(ledBoardBroken())).toEqual(['clearance', 'short', 'unrouted', 'width']);
  });
  it('the starting board has every part off the board and nothing routed', () => {
    const b = ledBoardStart();
    expect(b.tracks).toEqual([]);
    expect(codes(b)).toContain('edge');
    expect(codes(b)).not.toContain('courtyard');
  });
});
