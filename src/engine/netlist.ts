// Netlist from a breadboard: which part pins share a node. The same IDs (part id + pin name) are what
// a schematic, a PCB layout or a 3D model must reconcile against (spec 05: shared identities).
//
// Breadboard strips are nodes; jumper wires join strips (zero ohms) and disappear from the netlist.
// Net names are deterministic: GND, then the Uno's named pins (+5V, +3V3, D13, A0 …), then each
// battery's + terminal (VBAT_<id>), then N1, N2 … in order of first appearance.
import { stripOf, type Hole } from './board';
import { SPECS, type Part } from './parts';

export interface NetPin { part: string; pin: string }
export interface Net { name: string; pins: NetPin[] }
export interface NetlistPart { id: string; kind: string; name: string; value: string; pins: { pin: string; net: string; hole: string }[] }
export interface Netlist { format: 'circuitlab-netlist'; version: 1; parts: NetlistPart[]; nets: Net[] }

function valueOf(p: Part): string {
  const q = p.props;
  switch (p.kind) {
    case 'resistor': return `${q.ohms} Ω`;
    case 'cap': return `${q.uF} µF ${q.vmax} V`;
    case 'battery': return `${q.volts} V`;
    case 'led': return String(q.color);
    case 'pot': return `${q.ohms} Ω`;
    case 'fuse': return `${q.amps} A`;
    case 'zener': return `${q.vz} V`;
    case 'ic': return String(q.chip);
    default: return '';
  }
}

export function buildNetlist(parts: Part[]): Netlist {
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
  const add = (x: string) => { if (!parent.has(x)) parent.set(x, x); };
  const union = (a: string, b: string) => { add(a); add(b); const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };
  for (const p of parts) for (const h of p.pins) add(stripOf(h as Hole));
  for (const p of parts) if (p.kind === 'wire' && p.pins.length === 2) union(stripOf(p.pins[0] as Hole), stripOf(p.pins[1] as Hole));

  // name each node
  const names = new Map<string, string>();
  const claim = (strip: string, name: string) => { const r = find(strip); if (!names.has(r)) names.set(r, name); };
  if (parent.has('uno:GND')) claim('uno:GND', 'GND');
  for (const p of parts) if (p.kind === 'battery') claim(stripOf(p.pins[1] as Hole), 'GND');
  for (const s of [...parent.keys()].filter(s => s.startsWith('uno:')).sort()) claim(s, s === 'uno:5V' ? '+5V' : s === 'uno:3V3' ? '+3V3' : s.slice(4));
  for (const p of parts) if (p.kind === 'battery') claim(stripOf(p.pins[0] as Hole), 'VBAT_' + p.id);
  let n = 0;
  const real = parts.filter(p => p.kind !== 'wire' && p.kind !== 'uno');
  for (const p of real) for (const h of p.pins) { const r = find(stripOf(h as Hole)); if (!names.has(r)) names.set(r, 'N' + ++n); }
  // a name used twice (two separate batteries' grounds) gets a suffix so nets stay distinct
  const used = new Map<string, number>();
  for (const [r, nm] of [...names]) { const k = used.get(nm) ?? 0; used.set(nm, k + 1); if (k) names.set(r, `${nm}_${k + 1}`); }
  const netOf = (h: string) => names.get(find(stripOf(h as Hole)))!;

  const nl: NetlistPart[] = real.map(p => ({
    id: p.id, kind: p.kind, name: SPECS[p.kind].name, value: valueOf(p),
    pins: p.pins.map((h, i) => ({ pin: SPECS[p.kind].pinNames[i] ?? String(i + 1), net: netOf(h), hole: h })),
  }));
  const nets = new Map<string, NetPin[]>();
  for (const p of nl) for (const x of p.pins) { if (!nets.has(x.net)) nets.set(x.net, []); nets.get(x.net)!.push({ part: p.id, pin: x.pin }); }
  // Uno pins used by wires appear as nets with the board as a member
  for (const s of [...parent.keys()].filter(s => s.startsWith('uno:'))) { const nm = names.get(find(s)); if (nm) { if (!nets.has(nm)) nets.set(nm, []); const pin = s === 'uno:GND' ? 'GND' : s.slice(4); if (!nets.get(nm)!.some(m => m.part === 'uno' && m.pin === pin)) nets.get(nm)!.push({ part: 'uno', pin }); } }
  const order = (a: string) => (a === 'GND' ? '0' : a.startsWith('N') ? '2' + a.slice(1).padStart(4, '0') : '1' + a);
  return { format: 'circuitlab-netlist', version: 1, parts: nl, nets: [...nets].map(([name, pins]) => ({ name, pins })).sort((a, b) => order(a.name).localeCompare(order(b.name))) };
}

/** SPICE-flavoured text for reading or importing elsewhere. Models are named, not included. */
export function toSpice(nl: Netlist, title = 'CircuitLab breadboard'): string {
  const node = (s: string) => (s === 'GND' ? '0' : s.replace(/[^A-Za-z0-9_+]/g, '_'));
  const id = (s: string) => s.replace(/[^A-Za-z0-9_]/g, '_');
  const lines = [`* ${title}`, '* Exported by CircuitLab. Part models are referenced by name only; check them before simulating.'];
  for (const p of nl.parts) {
    const n = p.pins.map(x => node(x.net));
    const v = p.value.replace(/ Ω| V| µF.*/g, m => (m === ' µF' || m.startsWith(' µF') ? 'u' : ''));
    switch (p.kind) {
      case 'resistor': lines.push(`R${id(p.id)} ${n[0]} ${n[1]} ${v}`); break;
      case 'cap': lines.push(`C${id(p.id)} ${n[0]} ${n[1]} ${p.value.split(' ')[0]}u`); break;
      case 'battery': lines.push(`V${id(p.id)} ${n[0]} ${n[1]} DC ${p.value.split(' ')[0]}`); break;
      case 'led': lines.push(`D${id(p.id)} ${n[0]} ${n[1]} LED_${p.value.toUpperCase()}`); break;
      case 'diode': lines.push(`D${id(p.id)} ${n[0]} ${n[1]} D1N4007`); break;
      case 'zener': lines.push(`D${id(p.id)} ${n[0]} ${n[1]} DZ${p.value.split(' ')[0].replace('.', 'V')}`); break;
      case 'npn': lines.push(`Q${id(p.id)} ${n[2]} ${n[1]} ${n[0]} Q2N2222`); break; // C B E
      case 'pnp': lines.push(`Q${id(p.id)} ${n[2]} ${n[1]} ${n[0]} Q2N2907`); break; // C B E
      case 'nmos': lines.push(`M${id(p.id)} ${n[1]} ${n[0]} ${n[2]} ${n[2]} IRLZ44N`); break; // D G S B
      default: lines.push(`* ${p.name} ${p.id}${p.value ? ' (' + p.value + ')' : ''}: ${p.pins.map(x => `${x.pin}=${node(x.net)}`).join(' ')} (no SPICE primitive)`);
    }
  }
  lines.push('.end');
  return lines.join('\n') + '\n';
}
