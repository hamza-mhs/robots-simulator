// Printed parts must not occupy the same space in the assembled robots, at rest and while running.
// (Phase 3 left this unchecked; the first run found 24 clashes, each fixed in the model: see docs/CLOSEOUT.md.)
import './support/fakeCanvas';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resolve } from '../src/studio/core';
import { PROJECTS } from '../src/studio/projects/index';
import { clashes, overlap, solidOf, type Solid } from '../src/studio/interference';

const boxSolid = (name: string, x: number, y = 0, z = 0, s = 10): Solid => {
  const g = new THREE.BoxGeometry(s, s, s).translate(x, y, z).toNonIndexed();
  const tri = new Float32Array(g.getAttribute('position').array);
  return { name, tri, box: [x - s / 2, y - s / 2, z - s / 2, x + s / 2, y + s / 2, z + s / 2] };
};
describe('the overlap estimate', () => {
  it('measures the shared volume of two overlapping boxes', () => expect(overlap(boxSolid('a', 0), boxSolid('b', 4)).volume).toBeCloseTo(6 * 10 * 10, -1)); // a: −5…5, b: −1…9 → 6 mm of overlap
  it('finds nothing for boxes that only touch, or are apart', () => {
    expect(overlap(boxSolid('a', 0), boxSolid('b', 10)).volume).toBe(0);
    expect(overlap(boxSolid('a', 0), boxSolid('b', 25)).volume).toBe(0);
  });
  it('finds a box inside a box', () => expect(overlap(boxSolid('a', 0, 0, 0, 20), boxSolid('b', 0, 0, 0, 6)).volume).toBeCloseTo(216, -1));
});

function solids(id: string) {
  const p = PROJECTS.find(x => x.id === id)!; const b = p.build();
  const all = () => Object.entries(p.parts).filter(([, v]) => v.printed).flatMap(([k, v]) => resolve(b.asm, k).map((bp, i) => solidOf(b.asm.root, bp.obj, k, `${v.name}#${i}`)));
  return { b, all };
}
for (const id of ['arm', 'hexapod', 'mars-rover']) {
  describe(`${id}: no two printed parts overlap`, () => {
    it('at rest', () => { const { all } = solids(id); expect(clashes(all(), 20)).toEqual([]); }, 60_000);
    it('while running (3 moments, default controls)', () => {
      const { b, all } = solids(id);
      const params = Object.fromEntries((b.run.controls ?? []).map(c => [c.id, c.value]));
      let t = 0; const found: string[] = [];
      for (const until of [0.7, 1.5, 2.6]) {
        while (t < until) { b.run.frame({ t, dt: 1 / 60, params }); t += 1 / 60; }
        for (const c of clashes(all(), 20)) found.push(`t=${until}s ${c.a} × ${c.b}: ${c.volume} mm³`);
      }
      expect(found).toEqual([]);
    }, 120_000);
  });
}
