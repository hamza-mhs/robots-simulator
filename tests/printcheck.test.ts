// Phase 3 exit: "export checks pass". Every printed part of the target robots exports as closed,
// millimetre-scaled shells that fit a common bed, with no foreign geometry; the checker itself is
// tested on known-good and known-bad meshes.
import './support/fakeCanvas';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resolve } from '../src/studio/core';
import { PROJECTS } from '../src/studio/projects/index';
import { analyse, partTriangles, printableMeshes, toBinaryStl } from '../src/studio/printcheck';

const tris = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; return new Float32Array(n.getAttribute('position').array); };

describe('the checker', () => {
  it('passes a closed box and reports its size and volume', () => {
    const r = analyse(tris(new THREE.BoxGeometry(20, 10, 5)));
    expect(r).toMatchObject({ ok: true, openShells: 0, shells: 1 });
    expect(r.volume).toBeCloseTo(1000, 3);
    expect(r.size).toEqual([20, 10, 5]);
  });
  it('fails an open cylinder (zero-thickness wall)', () => expect(analyse(tris(new THREE.CylinderGeometry(10, 10, 20, 16, 1, true))).ok).toBe(false));
  it('fails a part too big for the bed', () => expect(analyse(tris(new THREE.BoxGeometry(300, 10, 10))).problems.join()).toMatch(/bed/));
  it('does not count two closed boxes touching as a hole', () => {
    const a = new THREE.BoxGeometry(10, 10, 10), b = new THREE.BoxGeometry(10, 10, 10).translate(10, 0, 0);
    const t = new Float32Array([...tris(a), ...tris(b)]);
    expect(analyse(t).openShells).toBe(0);
  });
  it('binary STL has the right size and triangle count', () => {
    const t = tris(new THREE.BoxGeometry(1, 1, 1)), buf = toBinaryStl(t);
    expect(buf.byteLength).toBe(84 + 50 * 12);
    expect(new DataView(buf).getUint32(80, true)).toBe(12);
  });
});

for (const id of ['arm', 'hexapod', 'mars-rover']) {
  describe(`${id}: printed parts are printable`, () => {
    const p = PROJECTS.find(x => x.id === id)!;
    const b = p.build();
    const printed = Object.entries(p.parts).filter(([k, v]) => v.printed && resolve(b.asm, k).length);
    it('has printed parts', () => expect(printed.length).toBeGreaterThan(3));
    for (const [k, v] of printed) {
      it(`${v.name}: closed, mm-scaled, fits the bed, nothing else baked in`, () => {
        const obj = resolve(b.asm, k)[0].obj;
        const meshes = printableMeshes(obj, k);
        expect(meshes.every(m => { let o: THREE.Object3D | null = m; while (o && o !== obj) { if (o.userData.bomKey && o.userData.bomKey !== k) return false; o = o.parent; } return true; })).toBe(true);
        const r = analyse(partTriangles(obj, k));
        expect(r.problems, `${k}: ${r.problems.join('; ')}`).toEqual([]);
        expect(Math.max(...r.size)).toBeGreaterThan(3); // millimetres, not metres
      });
    }
  });
}

describe('dimensions the firmware depends on', () => {
  it('hexapod femur pivot-to-pivot is the firmware\'s FEMUR (50 mm), with horn screw holes inside the part', () => {
    const p = PROJECTS.find(x => x.id === 'hexapod')!;
    const code = p.code.lines.map(l => l.t).join('\n');
    const FEMUR = +code.match(/FEMUR = (\d+)/)![1];
    const r = analyse(partTriangles(resolve(p.build().asm, 'femur')[0].obj, 'femur'));
    // ends of radius 10.5 around pivots FEMUR apart, plus the 0.4 mm edge bevel each side
    expect(Math.abs(Math.max(...r.size) - (FEMUR + 2 * 10.5 + 2 * 0.4))).toBeLessThan(0.05);
  });
});
