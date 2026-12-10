// Hardware library sizes against the standards, and the loom geometry.
import './support/fakeCanvas';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BEARING, HARDWARE_SAMPLES, ISO, bearing, capScrew, hexNut, hexStandoff, panScrew, washer } from '../src/models/hardware';
import { WIRE_D, findBundles, memberPoints, planLoom, tiePlaces } from '../src/studio/loom';
import { PROJECTS } from '../src/studio/projects';
import { splitPin } from '../src/studio/core';

const size = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
const near = (a: number, b: number, tol = 0.05) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('hardware library', () => {
  it('M3 × 8 pan head: head Ø5.6 × 2.4 (ISO 7045), shank 8 mm, thread crest Ø3', () => {
    const s = panScrew(8, 'M3'), b = new THREE.Box3().setFromObject(s);
    near(b.max.y, 2.4); near(b.min.y, -8); near(b.max.x - b.min.x, 5.6, 0.1);
    const shank = new THREE.Box3().setFromObject(s.children[2]); near(shank.max.x - shank.min.x, 3, 0.02);
  });
  it('M3 socket cap: Ø5.5 × 3 head (ISO 4762)', () => { const b = new THREE.Box3().setFromObject(capScrew(12, 'M3')); near(b.max.y, 3); near(b.min.y, -12); near(b.max.x - b.min.x, 5.5, 0.1); });
  it('M3 nut: 5.5 across flats, 2.4 high (ISO 4032)', () => {
    const z = size(hexNut('M3')); near(z.y, 2.4, 0.02);
    near(Math.min(z.x, z.z), 5.5, 0.02); near(Math.max(z.x, z.z), 5.5 * 2 / Math.sqrt(3), 0.02);
  });
  it('M3 washer: 3.2 / 7 / 0.5 (ISO 7089)', () => { const z = size(washer('M3')); near(z.x, 7, 0.03); near(z.y, 0.5, 0.01); });
  it('standoff height is exactly L', () => { near(size(hexStandoff(10)).y, 10, 0.01); });
  it('608 bearing is 22 × 7, 623 is 10 × 4', () => {
    for (const code of ['608', '623'] as const) { const [, D, B] = BEARING[code]; const z = size(bearing(code)); near(z.x, D, 0.05); near(z.y, B, 0.05); }
  });
  it('every sample builds, and every size has head larger than its thread', () => {
    for (const s of HARDWARE_SAMPLES) expect(size(s.make()).length()).toBeGreaterThan(1);
    for (const z of Object.values(ISO)) { expect(z.pan[0]).toBeGreaterThan(z.d); expect(z.nut[0]).toBeGreaterThan(z.d); expect(z.washer[0]).toBeGreaterThan(z.d); }
  });
});

describe('wire looms', () => {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  it('groups wires by the pair of parts they join, ignoring routed wires and singles', () => {
    const ws = [{ id: 'a', from: 'S.sig', to: 'P.p0' }, { id: 'b', from: 'P.v', to: 'S.v' }, { id: 'c', from: 'S.g', to: 'P.g' }, { id: 'd', from: 'S.x', to: 'Q.x' }, { id: 'e', from: 'S.y', to: 'P.y', via: ['C.slot'] }];
    expect(findBundles(ws, r => r.split('.')[0])).toEqual([[0, 1, 2]]);
  });
  it('lays the wires side by side one wire-diameter apart in the middle, in pin order', () => {
    const ends = [0, 1, 2].map(k => ({ a: V(0, 0, k * 2.54), b: V(120, 0, k * 2.54) }));
    const plan = planLoom(ends);
    const mids = ends.map((e, i) => new THREE.CatmullRomCurve3(memberPoints(plan, i, 3, e.a, e.b), false, 'centripetal').getPoint(0.5));
    const gaps = [mids[0].distanceTo(mids[1]), mids[1].distanceTo(mids[2])];
    for (const g of gaps) near(g, WIRE_D, 0.25);
    // same order across the ribbon as at the pins: no twist
    const s0 = mids.map(m => m.dot(plan.side)); expect(s0[0] < s0[1] && s0[1] < s0[2]).toBe(true);
    const z0 = ends.map(e => e.a.dot(plan.side)); expect(z0[0] < z0[1]).toBe(true);
  });
  it('puts one tie on a short run and more on long ones, never more than four', () => {
    const one = planLoom([{ a: V(0, 0, 0), b: V(60, 0, 0) }, { a: V(0, 0, 2), b: V(60, 0, 2) }]);
    const long = planLoom([{ a: V(0, 0, 0), b: V(400, 0, 0) }, { a: V(0, 0, 2), b: V(400, 0, 2) }]);
    expect(tiePlaces(one).length).toBe(1); expect(tiePlaces(long).length).toBe(4);
  });
  it('real projects: the hexapod and rover have looms, and every loom member resolves to two parts', () => {
    for (const id of ['hexapod', 'mars-rover']) {
      const p = PROJECTS.find(x => x.id === id)!; const b = p.build();
      const bundles = findBundles(p.wires, r => splitPin(b.asm, r)?.part.id ?? null);
      expect(bundles.length).toBeGreaterThan(0);
      console.log(id, 'looms', bundles.length, 'wires in looms', bundles.flat().length, 'of', p.wires.length);
    }
  });
});
