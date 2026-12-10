import type { Asm } from '../models/assembly';
import { splitPin } from './core';
import type { Check, ProjectDef, Rail, WireDef } from './types';

/**
 * The electrical checker. Every number is an estimate built from typical datasheet values,
 * but the rules are the ones that decide whether a real build works:
 * supply vs demand, peaks, regulator headroom and heat, part voltage ranges, logic levels,
 * GPIO current, wire thickness, ground paths and battery runtime.
 */
export interface RailState extends Rail { run: number; peak: number; idle: number; full: number; empty: number; runtimeMin?: number }

const POWER_PIN = /^(USB|CSI|ESC|FC|GND\d*|G|VCC(_2)?|VIN|VDD|VBUS|5V(_2)?|3V3|4V5|9V|12V|VBAT|BAT\+|IN|OUT|V\+|T\+|T-|IN\+|IN-|OUT\+|OUT-|\+|-|VMOT|GNDM|EXT\+|EXT-|BAT\+?|BAT-|P\d|N\d|plug|1|2)$/;
export const isGndPin = (pin: string) => /^(GND\d*(_2)?|G|-|IN-|OUT-|T-|GNDM|EXT-|BAT-|N\d+)$/.test(pin);
const AWG_A: Record<number, number> = { 30: 0.5, 28: 0.8, 26: 1.3, 24: 2, 22: 3, 20: 5, 18: 8, 16: 13, 14: 20, 12: 30, 10: 40 };
const EFF: Partial<Record<NonNullable<Rail['kind']>, number>> = { buck: 0.88, ubec: 0.85 };

export function wireKind(w: WireDef): 'power' | 'ground' | 'signal' {
  const pins = [w.from, w.to].map(r => r.slice(r.lastIndexOf('.') + 1));
  if (pins.some(isGndPin) || w.color === 'black' && (w.volts ?? 0) === 0) return 'ground';
  if (pins.every(p => POWER_PIN.test(p)) || (w.amps ?? 0) >= 0.05 || w.color === 'red') return 'power';
  return 'signal';
}

function counts(p: ProjectDef, asm?: Asm) {
  const n: Record<string, number> = {};
  if (asm) for (const bp of asm.parts) if (!bp.obj.userData.decor) n[bp.key] = (n[bp.key] ?? 0) + 1;
  for (const [k, v] of Object.entries(p.parts)) if (v.qty && !n[k]) n[k] = v.qty;
  return n;
}

export function railStates(p: ProjectDef, asm?: Asm): RailState[] {
  const n = counts(p, asm);
  const own: Record<string, { run: number; peak: number; idle: number }> = {};
  for (const [k, info] of Object.entries(p.parts)) {
    if (!info.rail) continue;
    const q = n[k] ?? 1, o = (own[info.rail] ??= { run: 0, peak: 0, idle: 0 });
    o.idle += (info.amps ?? 0) * q;
    o.run += (info.runAmps ?? info.amps ?? 0) * q;
    o.peak += (info.peakAmps ?? info.runAmps ?? info.amps ?? 0) * q;
  }
  const rs: RailState[] = p.rails.map(r => {
    const full = r.cells ? r.cells * 4.2 : r.volts, empty = r.cells ? r.cells * 3.5 : r.volts;
    return { ...r, run: own[r.id]?.run ?? 0, peak: own[r.id]?.peak ?? 0, idle: own[r.id]?.idle ?? 0, full, empty };
  });
  // children first: a regulator's load shows up on its parent (switchers: P/η, linear: same current)
  const depth = (r: RailState): number => { const par = rs.find(x => x.id === r.from); return par ? 1 + depth(par) : 0; };
  for (const r of [...rs].sort((a, b) => depth(b) - depth(a))) {
    const par = rs.find(x => x.id === r.from); if (!par) continue;
    const conv = (a: number) => r.kind === 'linear' ? a : (a * r.volts) / (EFF[r.kind ?? 'buck'] ?? 0.88) / Math.max(1, par.empty);
    par.run += conv(r.run); par.peak += conv(r.peak); par.idle += conv(r.idle);
  }
  for (const r of rs) if (r.kind === 'battery' && r.mAh && r.run > 0) r.runtimeMin = (r.mAh / 1000 / r.run) * 60 * 0.8;
  return rs;
}

const fmtA = (a: number) => (a < 0.1 ? `${(a * 1000).toFixed(0)} mA` : `${a.toFixed(2)} A`);
const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;

export function checkProject(p: ProjectDef, asm?: Asm): { rails: RailState[]; checks: Check[] } {
  const rails = railStates(p, asm), C: Check[] = [];
  // 1. supply vs demand
  for (const r of rails) {
    if (r.run === 0 && r.peak === 0) continue;
    const lvl = r.run > r.capA ? 'fail' : r.run > 0.8 * r.capA ? 'warn' : 'ok';
    C.push({ level: lvl, title: `${r.name}: ${fmtA(r.run)} of ${fmtA(r.capA)}`, detail: lvl === 'ok' ? `Plenty of room (${pct(r.run, r.capA)} used while working).` : lvl === 'warn' ? `Close to its limit (${pct(r.run, r.capA)}). It will run warm and sag on hard moments.` : `Asks for more than it can give (${pct(r.run, r.capA)}). The voltage collapses and things reset.`, math: `Σ typical currents = ${fmtA(r.run)}; limit ${fmtA(r.capA)}` });
    const burst = r.peakA ?? r.capA * (r.kind === 'battery' ? 2 : 1.3);
    if (r.peak > r.capA) C.push({ level: r.peak > burst ? 'fail' : 'warn', title: `${r.name}: peaks of ${fmtA(r.peak)}`, detail: r.peak > burst ? 'When everything starts or stalls at once it asks for more than even its short-burst limit. Expect resets or a shut-down supply.' : 'Short bursts above the steady limit. A big capacitor near the load and short, thick wires help.', math: `Σ peak currents = ${fmtA(r.peak)}; burst limit ≈ ${fmtA(burst)}` });
  }
  // 2. regulators: headroom, max input, heat
  for (const r of rails) {
    const par = rails.find(x => x.id === r.from); if (!par) continue;
    const need = r.volts + (r.dropout ?? (r.kind === 'linear' ? 1.1 : 0.8));
    C.push({ level: par.empty >= need ? 'ok' : 'fail', title: `${r.name} from ${par.name}`, detail: par.empty >= need ? `Even a nearly-flat supply (${par.empty.toFixed(1)} V) is enough to make ${r.volts} V.` : `When the battery runs down to ${par.empty.toFixed(1)} V the regulator can't hold ${r.volts} V any more.`, math: `needs ≥ ${need.toFixed(1)} V in; gets ${par.empty.toFixed(1)}–${par.full.toFixed(1)} V` });
    if (r.vinMax && par.full > r.vinMax) C.push({ level: 'fail', title: `${r.name}: input too high`, detail: `A full battery gives ${par.full.toFixed(1)} V but it only survives ${r.vinMax} V.`, math: `${par.full.toFixed(1)} V > ${r.vinMax} V` });
    if (r.kind === 'linear') { const w = (par.full - r.volts) * r.run; if (w > 0.5) C.push({ level: w > 1.2 ? 'fail' : 'warn', title: `${r.name}: gets hot`, detail: `A linear regulator burns the extra voltage as heat: ${w.toFixed(2)} W. Above ~1 W a small one overheats.`, math: `P = (Vin − Vout) × I = (${par.full.toFixed(1)} − ${r.volts}) × ${fmtA(r.run)} = ${w.toFixed(2)} W` }); }
  }
  // 3. parts on a rail outside their voltage range
  for (const [k, info] of Object.entries(p.parts)) {
    if (!info.vin || !info.rail) continue;
    const r = rails.find(x => x.id === info.rail); if (!r) continue;
    const [lo, hi] = info.vin, top = r.full * (info.pwmMax ?? 1);
    if (top > hi + 0.05 || r.empty < lo - 0.05) C.push({ level: top > hi * 1.25 ? 'fail' : 'warn', title: `${info.name} on ${r.name}`, detail: top > hi ? `It's made for ${lo}–${hi} V and gets up to ${top.toFixed(1)} V: faster, hotter, shorter life.` : `It wants at least ${lo} V and can drop to ${r.empty.toFixed(1)} V.`, math: `rated ${lo}–${hi} V; supply ${r.empty.toFixed(1)}–${r.full.toFixed(1)} V` });
    else if (info.pwmMax) C.push({ level: 'ok', title: `${info.name}: voltage capped in code`, detail: `The battery gives up to ${r.full.toFixed(1)} V, more than its ${hi} V rating, so the code never goes above ${Math.round(info.pwmMax * 255)}/255 PWM.`, math: `${r.full.toFixed(1)} V × ${info.pwmMax} = ${top.toFixed(1)} V ≤ ${hi} V` });
    void k;
  }
  // 4. logic levels: a 5 V output pin into a 3.3 V pin that isn't 5 V tolerant
  const part = (ref: string) => { const k = ref.lastIndexOf('.'); return { ref: ref.slice(0, k), pin: ref.slice(k + 1) }; };
  const keyOf = (ref: string) => { if (!asm) return ref; const sp = splitPin(asm, ref); return sp?.part.key ?? ''; };
  let levelOk = 0;
  for (const w of p.wires) {
    if (wireKind(w) !== 'signal') continue;
    const ends = [w.from, w.to].map(e => ({ ...part(e), info: p.parts[keyOf(e)] }));
    for (const [a, b] of [[ends[0], ends[1]], [ends[1], ends[0]]]) {
      if (!a.info || !b.info) continue;
      if (a.info.logic === 5 && a.info.outs?.includes(a.pin) && b.info.logic === 3.3 && !b.info.tol5) {
        C.push({ level: w.divider ? 'ok' : 'fail', title: `${a.info.name} ${a.pin} → ${b.info.name} ${b.pin}`, detail: w.divider ? 'A 5 V signal into a 3.3 V pin, brought down by a divider. Good.' : 'A 5 V signal straight into a 3.3 V pin. It may work for a while, then the pin dies.', math: w.divider ? 'Vout = 5 V × 2k / (1k + 2k) = 3.3 V' : '5 V > 3.6 V absolute max' });
      } else if (a.info.logic && b.info.logic) levelOk++;
    }
  }
  if (levelOk) C.push({ level: 'ok', title: 'Logic levels match', detail: `${Math.round(levelOk / 2) || 1} signal wires connect parts that speak the same voltage (or a 3.3 V signal into a 5 V part that reads it fine).` });
  // 5. GPIO current and wire thickness
  for (const w of p.wires) {
    const ends = [w.from, w.to].map(e => ({ ...part(e), info: p.parts[keyOf(e)] }));
    for (const e of ends) if (e.info?.cat === 'brain' && e.info.pinMaxmA && !POWER_PIN.test(e.pin) && (w.amps ?? 0) * 1000 > e.info.pinMaxmA)
      C.push({ level: 'fail', title: `${e.info.name} ${e.pin} asked for ${fmtA(w.amps!)}`, detail: 'A signal pin can only give a little current. Use a transistor or driver.', math: `${fmtA(w.amps!)} > ${e.info.pinMaxmA} mA per pin` });
    const lim = AWG_A[w.awg ?? 26] ?? 1.3;
    if ((w.amps ?? 0) > lim) C.push({ level: (w.amps ?? 0) > lim * 2 ? 'fail' : 'warn', title: `Wire "${w.carries}" is too thin`, detail: w.awg ? `${w.awg} AWG carries about ${lim} A.` : `Jumper wires (≈26 AWG) carry about ${lim} A safely. Use thicker silicone wire here.`, math: `${fmtA(w.amps!)} > ${lim} A` });
  }
  // 6. every part that talks also shares ground
  const grounded = new Set<string>(), talks = new Set<string>();
  for (const w of p.wires) for (const e of [w.from, w.to]) { const k = keyOf(e), pin = part(e).pin; if (isGndPin(pin) || pin === 'plug') grounded.add(k); if (wireKind(w) === 'signal') talks.add(k); }
  const lonely = [...talks].filter(k => p.parts[k]?.logic && !grounded.has(k));
  C.push(lonely.length ? { level: 'warn', title: 'Missing ground wire', detail: `${lonely.map(k => p.parts[k].name).join(', ')} send signals but have no ground wire drawn. Signals only mean something when both sides share ground.` } : { level: 'ok', title: 'Shared ground', detail: 'Every part that sends or receives a signal has a ground wire back to the same 0 V.' });
  // 7. battery runtime
  for (const r of rails) if (r.runtimeMin) C.push({ level: r.runtimeMin < 5 ? 'warn' : 'ok', title: `${r.name}: about ${r.runtimeMin < 90 ? Math.round(r.runtimeMin) + ' min' : (r.runtimeMin / 60).toFixed(1) + ' h'} per charge`, detail: 'Using 80% of the capacity, at the typical working current.', math: `${r.mAh} mAh × 0.8 ÷ ${fmtA(r.run)}` });
  C.push(...(p.checks?.() ?? []));
  const order = { fail: 0, warn: 1, ok: 2 };
  C.sort((a, b) => order[a.level] - order[b.level]);
  return { rails, checks: C };
}
