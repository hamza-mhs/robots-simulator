// Reference device for CLDP/1: the same state machine as firmware/circuitlab_uno (checked against the
// compiled C++ by tests/firmware-conformance.test.ts). Used by the tests and by "Simulated board" mode.
//
// Rules, in order, for each CMD:
//   1. a CMD from a session other than the one that armed the device → FAULT session
//   2. seq must be greater than the last one accepted from that session (4 most recent sessions kept) → else FAULT replay
//   3. op=hello is always allowed; arm binds the session; set/servo need ARMED → else FAULT unarmed
//   4. pin must be declared for that op, value inside its declared range → else FAULT pin / range
// While armed, no HB from the bound session for WDT_MS → outputs safe, disarmed, FAULT wdt.
import { decode, encode, LineParser, type Frame, type PinCap } from './protocol';

export const WDT_MS = 500, TEL_MS = 100, HB_MS = 1000;

export interface DeviceConfig { dev: string; board: string; fw: string; caps: PinCap[]; read: (pin: string, ms: number) => number }

export class VirtualDevice {
  private parser = new LineParser();
  private seq = 0;
  private now = 0;
  armed = false;
  bound = 0;            // session id that armed the device (0 = none)
  /** last accepted seq for the 4 most recent sessions (oldest evicted): replay protection across sessions */
  seen: { sid: number; seq: number }[] = [];
  private lastHb = 0; private lastTel = 0; private lastOwnHb = 0;
  out: Record<string, number> = {};   // pwm / digital values
  servo: Record<string, number | null> = {}; // degrees, null = detached (no pulses)
  private cfg: DeviceConfig; private send: (line: string) => void;
  constructor(cfg: DeviceConfig, send: (line: string) => void) { this.cfg = cfg; this.send = send; }

  private emit(type: Frame['type'], kv: Record<string, string> = {}) { this.send(encode({ type, seq: ++this.seq, ms: this.now, kv })); }
  private fault(code: string, of?: number) { this.emit('FAULT', of !== undefined ? { code, of: String(of) } : { code }); }
  private safe() { for (const c of this.cfg.caps) { if (c.mode === 'pwm' || c.mode === 'digital') this.out[c.pin] = 0; if (c.mode === 'servo') this.servo[c.pin] = null; } }

  boot(ms = 0) {
    this.now = ms; this.safe(); this.armed = false; this.bound = 0;
    this.hello();
  }
  private hello() {
    this.emit('HELLO', { dev: this.cfg.dev, board: this.cfg.board, fw: this.cfg.fw, proto: '1' });
    this.emit('CAP', Object.fromEntries([['n', String(this.cfg.caps.length)], ...this.cfg.caps.map((c, i) => [`p${i}`, `${c.pin}:${c.mode}:${c.min}-${c.max}${c.what ? ':' + c.what : ''}`])]));
  }

  /** Bytes from the host. */
  feed(chunk: string) {
    for (const line of this.parser.push(chunk)) {
      const d = decode(line);
      if (!d.ok) { this.fault(d.fault); continue; }
      const f = d.frame;
      const sid = /^\d{1,5}$/.test(f.kv.sid ?? '') ? Number(f.kv.sid) : 0; // digits only: firmware parses it the same way
      if (f.type === 'HB') { if (this.armed && sid === this.bound) this.lastHb = this.now; continue; }
      if (f.type !== 'CMD') continue; // devices ignore other device-type frames
      if (!(sid >= 1 && sid <= 65535 && Number.isInteger(sid))) { this.fault('syntax', f.seq); continue; }
      if (this.armed && sid !== this.bound) { this.fault('session', f.seq); continue; }
      const s = this.seen.find(x => x.sid === sid);
      if (s && f.seq <= s.seq) { this.fault('replay', f.seq); continue; }
      if (s) { s.seq = f.seq; this.seen.splice(this.seen.indexOf(s), 1); this.seen.push(s); }
      else { this.seen.push({ sid, seq: f.seq }); if (this.seen.length > 4) this.seen.shift(); }
      this.command(f, sid);
    }
  }
  private command(f: Frame, sid: number) {
    const op = f.kv.op, ack = () => this.emit('ACK', { of: String(f.seq), ok: '1' });
    if (op === 'hello') { ack(); this.hello(); return; }
    if (op === 'arm') { this.armed = true; this.bound = sid; this.lastHb = this.now; ack(); return; }
    if (op === 'disarm' || op === 'stop') { this.safe(); this.armed = false; this.bound = 0; ack(); return; }
    if (op !== 'set' && op !== 'servo') { this.fault('op', f.seq); return; }
    if (!this.armed) { this.fault('unarmed', f.seq); return; }
    const cap = this.cfg.caps.find(c => c.pin === f.kv.pin && (op === 'servo' ? c.mode === 'servo' : c.mode === 'pwm' || c.mode === 'digital'));
    if (!cap) { this.fault('pin', f.seq); return; }
    const raw = op === 'servo' ? f.kv.deg : f.kv.val;
    if (!/^\d{1,4}$/.test(raw ?? '')) { this.fault('range', f.seq); return; }
    const v = Number(raw);
    if (v < cap.min || v > cap.max) { this.fault('range', f.seq); return; }
    if (op === 'servo') this.servo[cap.pin] = v; else this.out[cap.pin] = v;
    ack();
  }

  /** Advance device time: watchdog, telemetry, own heartbeat. */
  tick(ms: number) {
    this.now = ms;
    if (this.armed && ms - this.lastHb > WDT_MS) { this.safe(); this.armed = false; this.bound = 0; this.fault('wdt'); }
    if (ms - this.lastTel >= TEL_MS) {
      this.lastTel = ms;
      const ins = this.cfg.caps.filter(c => c.mode === 'in');
      if (ins.length) this.emit('TEL', Object.fromEntries(ins.map(c => [c.pin.toLowerCase(), String(Math.round(this.cfg.read(c.pin, ms)))])));
    }
    if (ms - this.lastOwnHb >= HB_MS) { this.lastOwnHb = ms; this.emit('HB', { armed: this.armed ? '1' : '0' }); }
  }
}
