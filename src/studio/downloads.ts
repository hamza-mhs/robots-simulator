import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { partsList, resolve } from './core';
import type { ProjectDef } from './types';
import { analyse, fitReport, partShells, partTriangles, threeMfFiles, toBinaryStl, type PrintReport } from './printcheck';
import { calibrationCsv } from './calibration';

function save(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
const csv = (rows: (string | number)[][]) => rows.map(r => r.map(v => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');

async function glb(p: ProjectDef): Promise<Blob> {
  const b = p.build();
  for (const bp of b.asm.parts) { bp.obj.name = (bp.inst ?? bp.id).replace(/[#.]/g, '_'); if (bp.obj.userData.decor) bp.obj.visible = false; }
  b.asm.root.name = p.id; b.asm.root.updateMatrixWorld(true);
  const out = await new GLTFExporter().parseAsync(b.asm.root, { binary: true, onlyVisible: true });
  return new Blob([out as ArrayBuffer], { type: 'model/gltf-binary' });
}
/** STL of one printed part: only its own geometry (never screws, servos or labels attached to it), in mm. */
function stl(p: ProjectDef, key: string, b = p.build()): Blob | null {
  const part = resolve(b.asm, key)[0]; if (!part) return null;
  return new Blob([toBinaryStl(partTriangles(part.obj, key), `CircuitLab ${p.id} ${key}, units: mm`)], { type: 'model/stl' });
}
function printRows(p: ProjectDef, b = p.build()) {
  return Object.entries(p.parts).filter(([k, v]) => v.printed && resolve(b.asm, k).length)
    .map(([k, v]) => ({ key: k, name: v.name, qty: v.qty ?? 1, r: analyse(partTriangles(resolve(b.asm, k)[0].obj, k)) }));
}
const bomCsv = (p: ProjectDef) => csv([['Qty', 'Part', 'What it is', 'Why it is here', 'Print material', 'Infill', 'Print time'], ...partsList(p).map(([, v]) => [v.qty ?? 1, v.name, v.what, v.why, v.printed?.material ?? '', v.printed?.infill ?? '', v.printed?.time ?? ''])]);
const wireCsv = (p: ProjectDef) => csv([['From', 'To', 'Colour', 'Carries', 'Why', 'Avoid'], ...p.wires.map(w => [w.from, w.to, w.color, w.carries, w.why, w.avoid ?? ''])]);
const code = (p: ProjectDef) => p.code.lines.map(l => l.t).join('\n') + '\n';

export const downloadGlb = async (p: ProjectDef) => save(await glb(p), `${p.id}.glb`);
export const downloadStl = (p: ProjectDef, key: string) => { const b = stl(p, key); if (b) save(b, `${p.id}-${key}.stl`); };
/** 3MF of one printed part (units in the file; one manifold object per closed piece). */
export async function download3mf(p: ProjectDef, key: string) {
  const b = p.build(), part = resolve(b.asm, key)[0]; if (!part) return;
  const { default: JSZip } = await import('jszip');
  const z = new JSZip();
  for (const [f, t] of Object.entries(threeMfFiles(partShells(part.obj, key), `CircuitLab ${p.id} ${p.parts[key]?.name ?? key}`))) z.file(f, t);
  save(await z.generateAsync({ type: 'blob', mimeType: 'model/3mf', compression: 'DEFLATE' }), `${p.id}-${key}.3mf`);
}
/** The print checks for every printed part this project actually uses (null = not in the model). */
export function printChecks(p: ProjectDef): Record<string, PrintReport | null> {
  const b = p.build();
  return Object.fromEntries(Object.entries(p.parts).filter(([, v]) => v.printed).map(([k]) => { const part = resolve(b.asm, k)[0]; return [k, part ? analyse(partTriangles(part.obj, k)) : null]; }));
}
export const downloadBom = (p: ProjectDef) => save(new Blob([bomCsv(p)], { type: 'text/csv' }), `${p.id}-parts.csv`);
export const downloadCode = (p: ProjectDef) => save(new Blob([code(p)], { type: 'text/plain' }), p.code.file);
export const downloadText = (file: string, lines: { t: string }[]) => save(new Blob([lines.map(l => l.t).join('\n') + '\n'], { type: 'text/plain' }), file);
export async function downloadPack(p: ProjectDef, progress?: (s: string) => void) {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip();
  progress?.('3D model…'); z.file(`${p.id}.glb`, await glb(p));
  progress?.('Print files…');
  const b = p.build();
  for (const [k, v] of Object.entries(p.parts)) if (v.printed) { const s = stl(p, k, b); if (s) z.file(`stl/${k}${(v.qty ?? 1) > 1 ? `_x${v.qty}` : ''}.stl`, s); }
  z.file('stl/FIT-CHECKS.md', fitReport(printRows(p, b)));
  // the same parts as 3MF (units stated in the file), for slicers that prefer it
  for (const [k, v] of Object.entries(p.parts)) if (v.printed) {
    const part = resolve(b.asm, k)[0]; if (!part) continue;
    const inner = new JSZip();
    for (const [f, t] of Object.entries(threeMfFiles(partShells(part.obj, k), `CircuitLab ${p.id} ${v.name}`))) inner.file(f, t);
    z.file(`3mf/${k}${(v.qty ?? 1) > 1 ? `_x${v.qty}` : ''}.3mf`, await inner.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }));
  }
  const cal = calibrationCsv(p.id); if (cal) z.file('calibration.csv', cal);
  z.file('parts.csv', bomCsv(p)); z.file('wiring.csv', wireCsv(p)); z.file(p.code.file, code(p));
  for (const x of p.extra ?? []) z.file(x.file, x.lines.map(l => l.t).join('\n') + '\n');
  z.file('README.md', [`# ${p.name}`, '', p.tagline, '', '## How it works', ...p.howItWorks.map(h => '- ' + h), '', '## Build steps', ...p.steps.map((s, i) => `${i + 1}. **${s.title}**: ${s.say}${s.careful ? ` (Careful: ${s.careful})` : ''}`), '', p.honest ? '## What the simulator simplifies\n' + p.honest : ''].join('\n'));
  progress?.('Compressing…');
  save(await z.generateAsync({ type: 'blob', compression: 'DEFLATE' }), `${p.id}-pack.zip`);
}
