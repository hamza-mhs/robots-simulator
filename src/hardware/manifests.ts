// What the app expects a connected board to be: the firmware it runs, the pins it declares, the parts
// and the wiring. The board's HELLO/CAP must match before ARM is offered. This is identification, not
// attestation: a board reports its own firmware string, and the app cannot prove what is flashed.
import { ldrOhms } from '../engine/parts';
import type { DeviceInfo } from './session';
import { parseCap, type PinCap } from './protocol';

export interface BoardManifest {
  id: string;
  name: string;
  board: string;
  /** HELLO fw must start with this */
  fwPrefix: string;
  /** firmware source in the download pack / repo */
  firmware: string;
  baud: number;
  caps: PinCap[];
  parts: { ref: string; part: string; value?: string }[];
  /** connections, as net names: "5V", "GND", "A0", "D6"… */
  wiring: { from: string; to: string; note?: string }[];
  /** the simulated reading of an input pin, used by "Simulated board" and to compare with the real one */
  model: (pin: string, env: { lux: number }) => number;
  modelNote: string;
  safety: string[];
}

const caps = (...c: string[]) => c.map(s => { const p = parseCap(s); if (!p) throw new Error('bad cap ' + s); return p; });

export const UNO_STARTER: BoardManifest = {
  id: 'uno-starter',
  name: 'Uno sensor starter',
  board: 'uno',
  fwPrefix: 'cl-uno-1.',
  firmware: 'firmware/circuitlab_uno/circuitlab_uno.ino',
  baud: 115200,
  caps: caps('A0:in:0-1023:ldr', 'D6:pwm:0-255:led', 'D9:servo:15-165:servo'),
  parts: [
    { ref: 'U1', part: 'Arduino Uno R3 (or compatible)' },
    { ref: 'LDR1', part: 'Light-dependent resistor, GL55-series', value: '≈10 kΩ at 10 lx' },
    { ref: 'R1', part: 'Resistor', value: '10 kΩ' },
    { ref: 'D1', part: 'LED, 5 mm' },
    { ref: 'R2', part: 'Resistor', value: '220 Ω' },
    { ref: 'M1', part: 'Micro servo, SG90 class' },
  ],
  wiring: [
    { from: '5V', to: 'LDR1.1' }, { from: 'LDR1.2', to: 'A0' }, { from: 'A0', to: 'R1.1' }, { from: 'R1.2', to: 'GND' },
    { from: 'D6', to: 'R2.1' }, { from: 'R2.2', to: 'D1.anode' }, { from: 'D1.cathode', to: 'GND' },
    { from: 'D9', to: 'M1.signal' }, { from: '5V', to: 'M1.V+', note: 'small servo only; USB is fused at 500 mA' }, { from: 'GND', to: 'M1.GND' },
  ],
  model: (pin, { lux }) => {
    if (pin !== 'A0') return 0;
    const v = 5 * 10_000 / (ldrOhms(lux) + 10_000);
    return Math.max(0, Math.min(1023, Math.round(v / 5 * 1023)));
  },
  modelNote: 'Same LDR curve as the "Light sensor" lab: R ≈ 10 kΩ × (lux / 10)^−0.75. Real LDRs vary by ±50 % or more, so expect your board to differ: that difference is the point of comparing.',
  safety: [
    'The servo draws its current from the Uno\'s 5 V pin. Use one small servo only; anything bigger needs its own supply with the grounds joined.',
    'Outputs only move after you press ARM, and stop when you press STOP, close the tab, or the cable is pulled (the board makes itself safe 0.5 s after the app goes quiet).',
    'Servo angles are limited to 15–165° so the horn does not stall against the end stops.',
  ],
};

export const MANIFESTS = [UNO_STARTER];

/** Does the board that answered match the manifest? Every mismatch is listed; ARM stays off until there are none. */
export function confirmDevice(m: BoardManifest, info: DeviceInfo, got: PinCap[]): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  if (info.proto !== '1') problems.push(`It speaks protocol version ${info.proto}; this app speaks version 1.`);
  if (info.board !== m.board) problems.push(`It says it is a "${info.board}" board; the ${m.name} needs "${m.board}".`);
  if (!info.fw.startsWith(m.fwPrefix)) problems.push(`Its firmware is "${info.fw}"; expected ${m.fwPrefix}x (${m.firmware}).`);
  const key = (c: PinCap) => `${c.pin} ${c.mode} ${c.min}-${c.max}`;
  for (const c of m.caps) {
    const g = got.find(x => x.pin === c.pin);
    if (!g) problems.push(`It doesn't declare ${c.pin} (${c.what ?? c.mode}).`);
    else if (key(g) !== key(c)) problems.push(`${c.pin}: it declares ${g.mode} ${g.min}–${g.max}; expected ${c.mode} ${c.min}–${c.max}.`);
  }
  for (const g of got) if (!m.caps.some(c => c.pin === g.pin)) problems.push(`It declares ${g.pin}, which this setup doesn't use.`);
  return { ok: problems.length === 0, problems };
}
