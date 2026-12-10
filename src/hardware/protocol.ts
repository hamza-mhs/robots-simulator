// CircuitLab Device Protocol, version 1 (spec 06 "Device protocol proposal").
//
//   $CL1,<TYPE>,<seq>,<ms>[,key=value]*<CRC>\n
//
// Plain text so a 2 KB Arduino can build and parse it without libraries; NMEA-like framing so a
// partial or corrupted line is simply dropped. CRC is CRC-16/CCITT-FALSE over everything between '$'
// and '*', as 4 upper-case hex digits. Lines are at most MAX_LINE characters.
//
// TYPEs: HELLO, CAP (device → host); TEL, ACK, FAULT (device → host); HB (both ways); CMD (host → device).
// Commands name an allowed operation on a declared pin, never arbitrary code. Every CMD carries the
// host's session id; the device accepts commands only from the session that armed it, only with a
// strictly increasing seq, and drives actuators only while armed and fed heartbeats.

export const VERSION = 'CL1';
export const MAX_LINE = 160;
export const TYPES = ['HELLO', 'CAP', 'TEL', 'HB', 'CMD', 'ACK', 'FAULT'] as const;
export type FrameType = (typeof TYPES)[number];
export interface Frame { type: FrameType; seq: number; ms: number; kv: Record<string, string> }

export const FAULTS = {
  crc: 'bad checksum', len: 'line too long', ver: 'unknown protocol version', type: 'unknown message type', syntax: 'malformed message',
  replay: 'repeated or old sequence number', session: 'another session holds this device', unarmed: 'actuators are not armed',
  pin: 'pin not declared for this operation', range: 'value out of the declared range', op: 'unknown operation', wdt: 'heartbeat lost: outputs made safe',
} as const;
export type FaultCode = keyof typeof FAULTS;

export function crc16(s: string): number {
  let c = 0xffff;
  for (let i = 0; i < s.length; i++) {
    c ^= (s.charCodeAt(i) & 0xff) << 8;
    for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}
const hex4 = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
const KEY = /^[a-z][a-z0-9_]{0,7}$/;
const VAL = /^[A-Za-z0-9._:\-/]{0,24}$/;

export function encode(f: Frame): string {
  const body = [VERSION, f.type, String(f.seq >>> 0), String(Math.max(0, Math.floor(f.ms)) >>> 0), ...Object.entries(f.kv).map(([k, v]) => {
    if (!KEY.test(k) || !VAL.test(String(v))) throw new Error(`invalid field ${k}=${v}`);
    return `${k}=${v}`;
  })].join(',');
  const line = `$${body}*${hex4(crc16(body))}\n`;
  if (line.length > MAX_LINE + 1) throw new Error('frame too long');
  return line;
}

export type Decoded = { ok: true; frame: Frame } | { ok: false; fault: FaultCode };
export function decode(line: string): Decoded {
  const l = line.replace(/\r?\n?$/, ''); // one trailing CR is tolerated (CRLF terminals)
  if (l.length > MAX_LINE) return { ok: false, fault: 'len' };
  const m = /^\$([^*]{1,200})\*([0-9A-F]{4})$/.exec(l);
  if (!m) return { ok: false, fault: 'syntax' };
  if (crc16(m[1]) !== parseInt(m[2], 16)) return { ok: false, fault: 'crc' };
  const parts = m[1].split(',');
  if (parts[0] !== VERSION) return { ok: false, fault: 'ver' };
  if (!(TYPES as readonly string[]).includes(parts[1])) return { ok: false, fault: 'type' };
  if (!/^\d{1,10}$/.test(parts[2] ?? '') || !/^\d{1,10}$/.test(parts[3] ?? '')) return { ok: false, fault: 'syntax' };
  const seq = Number(parts[2]), ms = Number(parts[3]);
  if (seq > 0xffffffff || ms > 0xffffffff) return { ok: false, fault: 'syntax' };
  const kv: Record<string, string> = Object.create(null);
  for (const p of parts.slice(4)) {
    const i = p.indexOf('=');
    if (i < 1) return { ok: false, fault: 'syntax' };
    const k = p.slice(0, i), v = p.slice(i + 1);
    if (!KEY.test(k) || !VAL.test(v) || k in kv) return { ok: false, fault: 'syntax' };
    kv[k] = v;
  }
  if (Object.keys(kv).length > 12) return { ok: false, fault: 'syntax' };
  return { ok: true, frame: { type: parts[1] as FrameType, seq, ms, kv } };
}

/**
 * Splits a byte stream into lines without ever holding more than MAX_LINE + a little: an over-long
 * line is discarded up to its newline (spec 06: "malformed messages cannot exhaust memory").
 */
export class LineParser {
  private buf = '';
  private skipping = false;
  dropped = 0;
  push(chunk: string): string[] {
    const out: string[] = [];
    for (const ch of chunk) {
      if (ch === '\n') {
        if (!this.skipping && this.buf.length) out.push(this.buf);
        else if (this.skipping) this.dropped++;
        this.buf = ''; this.skipping = false;
      } else if (!this.skipping) {
        if (ch === '$') this.buf = '';             // a new frame starts: drop any garbage before it
        this.buf += ch;
        if (this.buf.length > MAX_LINE) { this.buf = ''; this.skipping = true; }
      }
    }
    return out;
  }
  get pending() { return this.buf.length; }
}

/** Declared device capabilities, parsed from CAP frames: "D9:pwm:0-255", "D10:servo:0-180", "A0:ldr". */
export interface PinCap { pin: string; mode: 'in' | 'pwm' | 'servo' | 'digital'; min: number; max: number; what?: string }
export function parseCap(v: string): PinCap | null {
  const m = /^([AD]\d{1,2}):(in|pwm|servo|digital)(?::(\d{1,4})-(\d{1,4}))?(?::([a-z0-9_]{1,10}))?$/.exec(v);
  if (!m) return null;
  const mode = m[2] as PinCap['mode'];
  const dflt = mode === 'pwm' ? [0, 255] : mode === 'servo' ? [0, 180] : mode === 'digital' ? [0, 1] : [0, 1023];
  return { pin: m[1], mode, min: m[3] ? +m[3] : dflt[0], max: m[4] ? +m[4] : dflt[1], what: m[5] };
}
