// 3MF export of printed parts: units stated, vertices shared, and an independent reader (trimesh)
// agrees the part is watertight with the same volume and size as our own checker.
import './support/fakeCanvas';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { resolve } from '../src/studio/core';
import { PROJECTS } from '../src/studio/projects/index';
import { analyse, partShells, partTriangles, threeMfFiles } from '../src/studio/printcheck';

const parts = ['arm', 'hexapod', 'mars-rover'].flatMap(id => { const p = PROJECTS.find(x => x.id === id)!; const b = p.build(); return Object.entries(p.parts).filter(([k, v]) => v.printed && resolve(b.asm, k).length).map(([k, v]) => ({ id, k, name: v.name, tri: partTriangles(resolve(b.asm, k)[0].obj, k), shells: partShells(resolve(b.asm, k)[0].obj, k) })); });

describe('3MF files', () => {
  it('state millimetres and share vertices', () => {
    const f = threeMfFiles(parts[0].tri, 'x');
    const m = f['3D/3dmodel.model'];
    expect(m).toContain('unit="millimeter"');
    const nv = (m.match(/<vertex /g) ?? []).length, nt = (m.match(/<triangle /g) ?? []).length;
    expect(nt).toBeGreaterThan(10);
    expect(nv).toBeLessThan(nt); // a closed mesh has about half as many vertices as triangles
    expect(Object.keys(f).sort()).toEqual(['3D/3dmodel.model', '[Content_Types].xml', '_rels/.rels']);
  });
});

const py = spawnSync('python3', ['-I', '-c', 'import trimesh, lxml, networkx']).status === 0;
describe.skipIf(!py)('3MF read back by trimesh (independent)', () => {
  it.each(parts.map(p => [`${p.id} ${p.name}`, p] as const))('%s: watertight, same volume and size', async (_n, p) => {
    const z = new JSZip();
    for (const [f, t] of Object.entries(threeMfFiles(p.shells, p.name))) z.file(f, t);
    const file = join(mkdtempSync(join(tmpdir(), '3mf-')), `${p.k}.3mf`);
    writeFileSync(file, await z.generateAsync({ type: 'nodebuffer' }));
    const r = spawnSync('python3', ['-I', join(__dirname, 'support', 'threemf_check.py'), file], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const out = JSON.parse(r.stdout), own = analyse(p.tri);
    expect(out.all_watertight).toBe(true);
    expect(Math.abs(out.volume - own.volume) / own.volume).toBeLessThan(0.005);
    const ext = [...out.extents].sort((a: number, b: number) => a - b), size = [...own.size].sort((a, b) => a - b);
    ext.forEach((e: number, i: number) => expect(Math.abs(e - size[i])).toBeLessThan(0.05));
  }, 60_000);
});
describe('3MF independent check ran', () => {
  it.skipIf(py)('python3 with trimesh not found: 3MF files were NOT checked by an independent reader here', () => expect(py).toBe(false));
});
