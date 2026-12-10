// Which Arduino pins a part is wired to, and which lines of the sketch talk to those pins. Used to answer
// "how does the code drive THIS part?": select the LED on the bench, and the editor lights up the lines
// that use its pin, with a plain summary of what those lines do.
import { isUno, stripOf, unoName } from '../engine/board';
import type { Part } from '../engine/parts';

const POWER = new Set(['uno:GND', 'uno:5V', 'uno:3V3', 'tp', 'tn', 'bp', 'bn']);
/** Parts that carry a signal straight through for this purpose (a series resistor between pin and LED). */
const PASS = new Set(['wire', 'resistor']);

/** Arduino pin names (D2…D13, A0…A5) reachable from a part through wires and series resistors. */
export function partPins(part: Part, parts: Part[]): string[] {
  if (part.kind === 'uno' || part.kind === 'wire' || part.kind === 'battery') return [];
  const start = part.pins.map(stripOf).filter(s => !POWER.has(s));
  const seen = new Set(start), queue = [...start], found = new Set<string>();
  const unoPins = new Map<string, string>(); // strip → arduino pin name
  for (const p of parts) for (const h of p.pins) if (isUno(h)) { const n = unoName(h); if (/^(D\d+|A\d)$/.test(n)) unoPins.set(stripOf(h), n); }
  while (queue.length) {
    const s = queue.shift()!;
    const pin = unoPins.get(s);
    if (pin) found.add(pin);
    for (const p of parts) {
      if (!PASS.has(p.kind) || p.id === part.id) continue;
      const ss = p.pins.map(stripOf);
      if (!ss.includes(s)) continue;
      for (const t of ss) if (!seen.has(t) && !POWER.has(t)) { seen.add(t); queue.push(t); }
    }
  }
  return [...found].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

const pinNumber = (name: string) => (name.startsWith('A') ? 14 + Number(name.slice(1)) : Number(name.slice(1)));
const CALLS = ['pinMode', 'digitalWrite', 'digitalRead', 'analogWrite', 'analogRead', 'tone', 'noTone', 'pulseIn', 'attach'];

export interface CodeLink { pins: string[]; lines: number[]; uses: { line: number; call: string; text: string }[]; names: string[] }

/** Lines of `src` that refer to any of `pins`, by number (13, A0) or by a constant/#define naming it. */
export function codeFor(pins: string[], src: string): CodeLink {
  const lines = src.split('\n');
  const nums = new Set(pins.map(pinNumber));
  const literal = (tok: string) => (/^A[0-5]$/.test(tok) ? 14 + Number(tok.slice(1)) : /^\d+$/.test(tok) ? Number(tok) : NaN);
  // constants that hold one of the pins: const int LED = 13;  #define BTN 2  byte led = A0;
  const names = new Set<string>();
  for (const l of lines) {
    const m = /(?:#define\s+(\w+)\s+(A?\d+)\b)|(?:\b(?:const\s+)?(?:int|byte|uint8_t|short|long)\s+(\w+)\s*=\s*(A?\d+)\s*;)/.exec(l.replace(/\/\/.*$/, ''));
    if (!m) continue;
    const name = m[1] ?? m[3], val = literal(m[2] ?? m[4]);
    if (nums.has(val)) names.add(name);
  }
  const out: CodeLink = { pins, lines: [], uses: [], names: [...names] };
  if (!pins.length) return out;
  lines.forEach((raw, i) => {
    const l = raw.replace(/\/\/.*$/, '');
    let hit = false;
    for (const nm of names) if (new RegExp(`\\b${nm}\\b`).test(l)) hit = true;
    const callRe = new RegExp(`\\b(${CALLS.join('|')})\\s*\\(\\s*([\\w]+)`, 'g');
    let m: RegExpExecArray | null;
    while ((m = callRe.exec(l))) {
      const arg = m[2];
      if (names.has(arg) || nums.has(literal(arg))) { hit = true; out.uses.push({ line: i + 1, call: m[1], text: raw.trim() }); }
    }
    if (hit) out.lines.push(i + 1);
  });
  return out;
}

const SAY: Record<string, string> = {
  pinMode: 'sets the pin up as an input or output',
  digitalWrite: 'switches the pin HIGH (5 V) or LOW (0 V)',
  digitalRead: 'reads the pin as HIGH or LOW',
  analogWrite: 'sends PWM: a fast on/off whose average sets brightness or speed',
  analogRead: 'measures the voltage as a number from 0 to 1023',
  tone: 'plays a square-wave note on the pin',
  noTone: 'stops the note',
  pulseIn: 'times how long the pin stays HIGH',
  attach: 'connects the Servo library to the pin',
};
export const sayCall = (c: string) => SAY[c] ?? '';
