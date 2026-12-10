import * as THREE from 'three';
import type { Asm, BuildPart } from '../models/assembly';
import type { PartInfo, ProjectDef, WireDef } from './types';
import { HW } from '../models/mount';

export const WIRE_HEX: Record<WireDef['color'], number> = { red: 0xe0483d, black: 0x2b2b30, yellow: 0xf2c94c, blue: 0x3f7fe0, green: 0x45b05a, orange: 0xf08a24, white: 0xe6e6e6, purple: 0x9a5be0, brown: 0x7a4a2c, grey: 0x8c8c94 };
export const WIRE_CSS = (c: WireDef['color']) => '#' + WIRE_HEX[c].toString(16).padStart(6, '0');

const glob = (pat: string) => new RegExp('^' + pat.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^]*') + '$');

/** Parts matching a reference: exact instance name, BOM key, or a glob over instance names ("servo.*.coxa"). */
export function resolve(asm: Asm, ref: string): BuildPart[] {
  const byInst = asm.parts.filter(p => p.inst === ref);
  if (byInst.length) return byInst;
  const byKey = asm.parts.filter(p => p.key === ref);
  if (byKey.length) return byKey;
  if (ref.includes('*')) { const re = glob(ref); return asm.parts.filter(p => p.inst && re.test(p.inst)); }
  return [];
}

/** "<part>.<pin>" → the part and the pin name (pin names may contain dots? no: split at the LAST dot that leaves a registered pin). */
export function splitPin(asm: Asm, ref: string): { part: BuildPart; pin: string } | null {
  const segs = ref.split('.');
  for (let k = segs.length - 1; k >= 1; k--) {
    const partRef = segs.slice(0, k).join('.'), pin = segs.slice(k).join('.');
    const parts = resolve(asm, partRef);
    for (const p of parts) {
      let found: THREE.Object3D | null = null;
      p.obj.traverse(o => { if (!found && o.userData.pins?.[pin]) found = o; });
      if (found) return { part: p, pin };
    }
  }
  return null;
}
export function pinWorld(asm: Asm, ref: string, out = new THREE.Vector3()): THREE.Vector3 | null {
  const sp = splitPin(asm, ref); if (!sp) return null;
  let holder: THREE.Object3D | null = null;
  sp.part.obj.traverse(o => { if (!holder && o.userData.pins?.[sp.pin]) holder = o; });
  if (!holder) return null;
  const h = holder as THREE.Object3D;
  return out.copy(h.userData.pins[sp.pin] as THREE.Vector3).applyMatrix4(h.matrixWorld);
}

/** Which parts are visible and which step introduced each one. */
export function stepOfParts(p: ProjectDef, asm: Asm): Map<BuildPart, number> {
  const m = new Map<BuildPart, number>();
  p.steps.forEach((s, i) => (s.add ?? []).forEach(ref => resolve(asm, ref).forEach(bp => { if (!m.has(bp)) m.set(bp, i); })));
  // fasteners, sockets and small parts that belong to a board ("esp32.screw0", "pcaA.standoff1") arrive with it
  const byInst = new Map(asm.parts.filter(bp => bp.inst).map(bp => [bp.inst!, bp]));
  for (const bp of asm.parts) {
    if (m.has(bp) || !bp.inst) continue;
    const segs = bp.inst.split('.');
    for (let k = segs.length - 1; k >= 1; k--) { const o = byInst.get(segs.slice(0, k).join('.')); if (o && m.has(o)) { m.set(bp, m.get(o)!); break; } }
  }
  return m;
}
export function stepOfWires(p: ProjectDef): Map<string, number> {
  const m = new Map<string, number>();
  p.steps.forEach((s, i) => (s.wires ?? []).forEach(w => { if (!m.has(w)) m.set(w, i); }));
  return m;
}
export const powerStep = (p: ProjectDef) => p.steps.findIndex(s => s.power);

export interface Reading { id: string; name: string; volts: number; amps: number; capA: number; on: boolean; live: boolean }
/** Current per rail = sum of the typical currents of the powered parts on it (an estimate, and labelled as one). */
export function readings(p: ProjectDef, asm: Asm, stepIdx: number, run: boolean, load = 1): Reading[] {
  const ps = powerStep(p);
  const on = true; void ps;
  const present = run ? new Set(asm.parts) : new Set([...stepOfParts(p, asm)].filter(([, s]) => s <= stepIdx).map(([bp]) => bp));
  const amps: Record<string, number> = {};
  for (const bp of present) {
    const info = p.parts[bp.key]; if (!info?.rail) continue;
    const a = run ? (info.runAmps ?? info.amps ?? 0) * (info.cat === 'motor' ? load : 1) : info.amps ?? 0;
    amps[info.rail] = (amps[info.rail] ?? 0) + a;
  }
  // a rail fed by another rail adds its draw to the parent (regulators: power in ≈ power out / 0.85)
  const r = p.rails.map(x => ({ ...x, amps: amps[x.id] ?? 0 }));
  for (let pass = 0; pass < 3; pass++) for (const x of r) {
    const parent = r.find(y => y.id === x.from); if (!parent) continue;
    const own = amps[parent.id] ?? 0;
    const children = r.filter(c => c.from === parent.id).reduce((a, c) => a + c.amps * c.volts / Math.max(1, parent.volts) / 0.85, 0);
    parent.amps = own + children;
  }
  const live = run || (ps >= 0 && stepIdx >= ps);
  return r.map(x => ({ id: x.id, name: x.name, volts: x.volts, amps: on ? x.amps : 0, capA: x.capA, on, live }));
}

export function displayName(p: ProjectDef, bp: BuildPart): string {
  return (bp.inst && p.nameOf?.(bp.inst, bp.key)) || p.parts[bp.key]?.name || bp.key;
}
export function pinLabel(ref: string) { const k = ref.lastIndexOf('.'); return ref.slice(k + 1).replace(/_2$/, '').replace(/^CH/, 'ch '); }

/** How many instances of each part key a project's model contains (built once, cached). */
const countCache = new Map<string, Map<string, number>>();
export function partCounts(p: ProjectDef): Map<string, number> {
  let m = countCache.get(p.id);
  if (!m) { m = new Map(); for (const bp of p.build().asm.parts) m.set(bp.key, (m.get(bp.key) ?? 0) + 1); countCache.set(p.id, m); }
  return m;
}
/** The parts list: every authored part, plus the shared hardware (screws, standoffs, carriers…) this model actually uses, with counts. */
export function partsList(p: ProjectDef): [string, PartInfo & { qty: number }][] {
  const n = partCounts(p);
  return Object.entries(p.parts).filter(([k, v]) => (n.get(k) ?? 0) > 0 || (!(k in HW) && v.printed == null && n.size === 0)).map(([k, v]) => [k, { ...v, qty: v.qty ?? (n.get(k) || 1) }]);
}
