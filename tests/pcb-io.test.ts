// KiCad board import/export and fabrication files. Our own round-trip checks, plus an independent check
// with third-party parsers (kiutils for .kicad_pcb, pygerber for Gerber) when Python has them.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ledBoardGood, placedPads } from '../src/pcb/board';
import { drc } from '../src/pcb/drc';
import { fabricationFiles } from '../src/pcb/gerber';
import { fromKicadPcb, ORIGIN, roundTrip, toKicadPcb } from '../src/pcb/kicadPcb';

describe('.kicad_pcb export ↔ import', () => {
  it('round-trips the lesson board exactly, with nothing lost', () => {
    const b = ledBoardGood();
    const { board, lost } = roundTrip(b);
    expect(lost).toEqual({});
    expect(board.w).toBe(b.w); expect(board.h).toBe(b.h);
    expect(board.components.map(c => [c.ref, c.x, c.y, c.rot])).toEqual(b.components.map(c => [c.ref, c.x, c.y, c.rot]));
    expect(board.tracks).toEqual(b.tracks);
    // the same pads end up in the same places with the same nets
    const key = (bb: typeof b) => placedPads(bb).map(p => `${p.ref}.${p.pad.num}@${p.c[0].toFixed(3)},${p.c[1].toFixed(3)}:${p.net}:${p.angle % 360}`).sort();
    expect(key(board)).toEqual(key(b));
    expect(drc(board)).toEqual([]);
  });
  it('reports what it cannot import, and keeps the original file untouched', () => {
    const text = toKicadPcb(ledBoardGood()).replace(/\)\s*$/, `
  (zone (net 1) (net_name "GND") (layer "B.Cu") (polygon (pts (xy 100 100) (xy 130 100) (xy 130 120))))
  (zone (net 1) (net_name "GND") (layer "F.Cu") (polygon (pts (xy 100 100) (xy 130 100) (xy 130 120))))
  (gr_text "hello" (at 110 110) (layer "F.SilkS"))
  (arc (start 101 101) (mid 102 102) (end 103 101) (width 0.25) (layer "F.Cu") (net 1))
  (footprint "X:Y" (layer "B.Cu") (at 110 110) (pad "1" thru_hole circle (at 0 0) (size 1.6 1.6) (drill 0.8) (layers "*.Cu")))
  (dimension (type aligned) (layer "Dwgs.User"))
)`);
    const r = fromKicadPcb(text, 'mine.kicad_pcb');
    expect(r.lost).toEqual({ 'copper zone (fill)': 2, gr_text: 1, 'curved track': 1, 'footprint on the bottom side': 1, dimension: 1 });
    expect(r.board.imported!.original).toBe(text);
    expect(r.board.components).toHaveLength(3);
  });
  it('reads a KiCad 5 style file (module, unquoted names, 4-line outline)', () => {
    const text = `(kicad_pcb (version 20171130) (host pcbnew 5.1.9)
  (net 0 "") (net 1 GND) (net 2 SIG)
  (module Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal (layer F.Cu) (at 105 105 90)
    (fp_text reference R7 (at 5.08 -2.37 90) (layer F.SilkS))
    (fp_text value 1k (at 5.08 2.37 90) (layer F.Fab))
    (pad 1 thru_hole circle (at 0 0 90) (size 1.6 1.6) (drill 0.8) (layers *.Cu *.Mask) (net 2 SIG))
    (pad 2 thru_hole oval (at 10.16 0 90) (size 1.6 1.6) (drill 0.8) (layers *.Cu *.Mask) (net 1 GND)))
  (gr_line (start 100 100) (end 120 100) (layer Edge.Cuts) (width 0.05))
  (gr_line (start 120 100) (end 120 120) (layer Edge.Cuts) (width 0.05))
  (gr_line (start 120 120) (end 100 120) (layer Edge.Cuts) (width 0.05))
  (gr_line (start 100 120) (end 100 100) (layer Edge.Cuts) (width 0.05))
  (segment (start 105 105) (end 105 110) (width 0.25) (layer B.Cu) (net 2))
)`;
    const { board, lost } = fromKicadPcb(text);
    expect(lost).toEqual({});
    expect([board.w, board.h]).toEqual([20, 20]);
    expect(board.components[0]).toMatchObject({ ref: 'R7', value: '1k', x: 5, y: 5, rot: 90 });
    const pads = placedPads(board);
    expect(pads.map(p => [p.pad.num, +p.c[0].toFixed(3), +p.c[1].toFixed(3), p.net])).toEqual([['1', 5, 5, 'SIG'], ['2', 5, -5.16, 'GND']]); // rotated 90° CCW: pad 2 goes up
    expect(drc(board).map(v => v.code)).toContain('edge'); // pad 2 is off the board: the import shows it rather than fixing it
  });
  it('refuses files that are not boards, or are hostile', () => {
    expect(() => fromKicadPcb('(module x)')).toThrow(/not a KiCad board/);
    expect(() => fromKicadPcb('(kicad_pcb ' + '('.repeat(500))).toThrow();
    expect(() => fromKicadPcb('x'.repeat(9 * 1024 * 1024))).toThrow(/limit/);
  });
});

describe('fabrication files', () => {
  const files = fabricationFiles(ledBoardGood());
  const get = (s: string) => files.find(f => f.name.endsWith(s))!.text;
  it('writes every layer a two-layer board needs, in mm', () => {
    expect(files.map(f => f.name.replace(/^LED_indicator-/, ''))).toEqual(['F_Cu.gtl', 'B_Cu.gbl', 'F_Mask.gts', 'B_Mask.gbs', 'F_Silkscreen.gto', 'Edge_Cuts.gm1', 'PTH.drl']);
    for (const f of files.filter(f => !f.name.endsWith('.drl'))) { expect(f.text).toContain('%MOMM*%'); expect(f.text.trim().endsWith('M02*')).toBe(true); }
    expect(get('PTH.drl')).toContain('METRIC');
  });
  it('every drill hit sits on a copper pad flash on both layers (own parser)', () => {
    const hits = [...get('PTH.drl').matchAll(/^X([\d.]+)Y([\d.]+)$/gm)].map(m => [+m[1], +m[2]]);
    expect(hits).toHaveLength(6);
    for (const layer of ['F_Cu.gtl', 'B_Cu.gbl']) {
      const flashes = [...get(layer).matchAll(/^X(-?\d+)Y(-?\d+)D03\*$/gm)].map(m => [+m[1] / 1e6, +m[2] / 1e6]);
      for (const [x, y] of hits) expect(flashes.some(([fx, fy]) => Math.abs(fx - x) < 0.001 && Math.abs(fy - y) < 0.001), `${layer} ${x},${y}`).toBe(true);
    }
  });
});

const py = spawnSync('python3', ['-I', '-c', 'import kiutils, pygerber, PIL']).status === 0;
describe.skipIf(!py)('independent check with kiutils and pygerber', () => {
  it('a third-party KiCad parser reads our board; a third-party Gerber renderer confirms outline size and drill alignment', () => {
    const b = ledBoardGood();
    const dir = mkdtempSync(join(tmpdir(), 'pcb-'));
    writeFileSync(join(dir, 'board.kicad_pcb'), toKicadPcb(b));
    for (const f of fabricationFiles(b)) writeFileSync(join(dir, f.name), f.text);
    const r = spawnSync('python3', ['-I', join(__dirname, 'support', 'pcb_check.py'), dir, b.name], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.kicad.nets).toEqual(['D9', 'GND', 'N1']);
    expect(out.kicad.segments).toBe(5);
    expect(ORIGIN).toEqual([100, 100]);
    expect(out.kicad.footprints).toEqual([
      ['D1', 'LED_THT:LED_D5.0mm', 125.54, 108.73, 180, 2],
      ['J1', 'Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical', 104, 108.73, 0, 2],
      ['R1', 'Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal', 109, 108.73, 0, 2],
    ]);
    expect(out.kicad.pad_nets).toEqual(['1:D9', '1:D9', '1:GND', '2:GND', '2:N1', '2:N1']);
    // outline: 30 × 20 mm drawn with a 0.1 mm line, so the image is 0.1 mm bigger, centred on 0..30 / 0..20
    expect(out.edge.w).toBeCloseTo(b.w + 0.1, 3); expect(out.edge.h).toBeCloseTo(b.h + 0.1, 3);
    expect(out.edge.min_x).toBeCloseTo(-0.05, 3); expect(out.edge.min_y).toBeCloseTo(-0.05, 3);
    expect(out.holes).toBe(6);
    expect(out['F_Cu.gtl'].misaligned).toEqual([]);
    expect(out['B_Cu.gbl'].misaligned).toEqual([]);
    // copper stays inside the outline
    const [x0, y0, x1, y1] = out['F_Cu.gtl'].bbox;
    expect(x0).toBeGreaterThan(0); expect(y0).toBeGreaterThan(0); expect(x1).toBeLessThan(b.w); expect(y1).toBeLessThan(b.h);
  }, 60_000);
  it('the check itself catches a drill file shifted by 0.5 mm', () => {
    const b = ledBoardGood();
    const dir = mkdtempSync(join(tmpdir(), 'pcb-'));
    writeFileSync(join(dir, 'board.kicad_pcb'), toKicadPcb(b));
    for (const f of fabricationFiles(b)) writeFileSync(join(dir, f.name), f.name.endsWith('.drl') ? f.text.replace(/^X([\d.]+)/gm, (_m, x) => 'X' + (+x + 0.5).toFixed(3)) : f.text);
    const out = JSON.parse(spawnSync('python3', ['-I', join(__dirname, 'support', 'pcb_check.py'), dir, b.name], { encoding: 'utf8' }).stdout);
    expect(out['F_Cu.gtl'].misaligned.length).toBeGreaterThan(0);
  }, 60_000);
});
describe('independent PCB check ran', () => {
  it.skipIf(py)('python3 with kiutils + pygerber not found: third-party export checks were NOT run here', () => expect(py).toBe(false));
});

// A real board made in KiCad, not by us. Not bundled (licence and size): point KICAD_REAL_BOARD at any
// .kicad_pcb to run it, e.g. demos/kit-dev-coldfire-xilinx_5213 from the KiCad source tree.
import { readFileSync } from 'node:fs';
describe.skipIf(!process.env.KICAD_REAL_BOARD)('a real KiCad board', () => {
  it('imports within limits, keeps the original, and lists every kind of thing it could not use', () => {
    const text = readFileSync(process.env.KICAD_REAL_BOARD!, 'utf8');
    const t0 = performance.now();
    const r = fromKicadPcb(text, 'real.kicad_pcb');
    const ms = performance.now() - t0;
    console.log(JSON.stringify({ ms: Math.round(ms), w: r.board.w, h: r.board.h, parts: r.board.components.length, tracks: r.board.tracks.length, vias: r.board.vias.length, lost: r.lost, notes: r.notes }));
    expect(r.board.imported!.original).toBe(text);
    expect(r.board.components.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(10_000);
    const t1 = performance.now(); const v = drc(r.board); const dms = performance.now() - t1;
    console.log(JSON.stringify({ drcMs: Math.round(dms), violations: v.length, byCode: v.reduce((a, x) => ({ ...a, [x.code]: (a[x.code] ?? 0) + 1 }), {} as Record<string, number>) }));
    expect(dms).toBeLessThan(20_000);
  }, 60_000);
});
