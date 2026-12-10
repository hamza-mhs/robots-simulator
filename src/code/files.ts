// The files of a circuit project, generated from the circuit and its sketch (Files tab and project zip).
import { SPECS, fmtOhm, type Part } from '../engine/parts';
import { stripName, stripOf } from '../engine/board';
import { partLabel } from '../bench3d/labels';

const csv = (rows: (string | number)[][]) => rows.map(r => r.map(c => { const s = String(c); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n') + '\n';
function value(p: Part): string {
  if (p.kind === 'resistor') return fmtOhm(+p.props.ohms);
  if (p.kind === 'cap') return `${p.props.uF} µF`;
  if (p.kind === 'led') return String(p.props.color);
  if (p.kind === 'ic') return String(p.props.chip);
  if (p.kind === 'battery') return `${p.props.volts} V`;
  if (p.kind === 'servo') return String(p.props.model);
  return '';
}
/** The project's files, generated from the circuit and the sketch. */
export function projectFiles(title: string, code: string, parts: Part[]): Record<string, string> {
  const bom = new Map<string, { n: number; name: string; v: string }>();
  for (const p of parts) { if (p.kind === 'wire') continue; const k = SPECS[p.kind].name + '|' + value(p); const e = bom.get(k); if (e) e.n++; else bom.set(k, { n: 1, name: SPECS[p.kind].name, v: value(p) }); }
  const wires = parts.filter(p => p.kind === 'wire').length;
  const wiring: (string | number)[][] = [['part', 'pin', 'hole', 'connects to']];
  for (const p of parts) p.pins.forEach((h, i) => wiring.push([p.id + ' (' + partLabel(p) + ')', SPECS[p.kind].pinNames?.[i] ?? String(i + 1), h, stripName(stripOf(h))]));
  return {
    'sketch.ino': code,
    'parts.csv': csv([['qty', 'part', 'value'], ...[...bom.values()].map(b => [b.n, b.name, b.v]), [wires, 'Jumper wire', '']]),
    'wiring.csv': csv(wiring),
    'README.md': `# ${title}\n\nBuilt in CircuitLab.\n\n## Files\n- **sketch.ino**: open it in the Arduino IDE (File → Open), choose *Arduino Uno* and its port, then press Upload.\n- **parts.csv**: what to buy or pull from your kit.\n- **wiring.csv**: every leg of every part, the breadboard hole it goes in, and what that hole connects to.\n\nThe simulator models these parts' behaviour; check real values against your parts' datasheets.\n`,
  };
}
