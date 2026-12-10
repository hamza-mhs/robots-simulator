// Host side of CLDP/1: one session with one device over any line transport (Web Serial, a simulated
// board, or a test). Handshake, device confirmation, clock offset, heartbeats while armed, explicit
// arm / stop, and local validation against the device's declared capabilities before anything is sent.
import { decode, encode, FAULTS, LineParser, parseCap, type FaultCode, type Frame, type PinCap } from './protocol';

export const HB_EVERY = 200; // ms: well inside the device's 500 ms watchdog
export interface DeviceInfo { dev: string; board: string; fw: string; proto: string }
export type SessionState = 'connecting' | 'identified' | 'armed' | 'safe' | 'closed';
export interface SessionEvents {
  state?: (s: SessionState) => void;
  info?: (i: DeviceInfo, caps: PinCap[]) => void;
  telemetry?: (hostMs: number, values: Record<string, number>, deviceMs: number) => void;
  fault?: (code: string, text: string) => void;
  log?: (dir: 'in' | 'out', line: string) => void;
}

export class HostSession {
  readonly sid = 1 + Math.floor(Math.random() * 65534);
  private seq = 0;
  private parser = new LineParser();
  private hb: ReturnType<typeof setInterval> | null = null;
  state: SessionState = 'connecting';
  info: DeviceInfo | null = null;
  caps: PinCap[] = [];
  /** host clock − device clock (ms); the minimum seen, i.e. least transport delay. */
  offset: number | null = null;
  private pending = new Map<number, (ok: boolean, code?: string) => void>();
  private write: (s: string) => void; private ev: SessionEvents; private clock: () => number;
  constructor(write: (s: string) => void, ev: SessionEvents = {}, clock: () => number = () => performance.now()) { this.write = write; this.ev = ev; this.clock = clock; }

  private set(s: SessionState) { if (this.state !== s) { this.state = s; this.ev.state?.(s); } }
  private send(type: Frame['type'], kv: Record<string, string>): number {
    const seq = ++this.seq;
    const line = encode({ type, seq, ms: Math.floor(this.clock()), kv: { sid: String(this.sid), ...kv } });
    this.ev.log?.('out', line.trim()); this.write(line);
    return seq;
  }
  private cmd(kv: Record<string, string>, timeout = 1000): Promise<void> {
    return new Promise((resolve, reject) => {
      const seq = this.send('CMD', kv);
      const t = setTimeout(() => { this.pending.delete(seq); reject(new Error('The board didn\'t answer.')); }, timeout);
      this.pending.set(seq, (ok, code) => { clearTimeout(t); this.pending.delete(seq); if (ok) resolve(); else reject(new Error(FAULTS[code as FaultCode] ?? code ?? 'refused')); });
    });
  }

  /** Bytes from the device. */
  receive(chunk: string) {
    for (const line of this.parser.push(chunk)) {
      this.ev.log?.('in', line);
      const d = decode(line);
      if (!d.ok) continue; // a damaged line is dropped; the next one resynchronises
      const f = d.frame, now = this.clock();
      const off = now - f.ms; if (this.offset === null || off < this.offset) this.offset = off;
      if (f.type === 'HELLO') {
        // also arrives when the board resets (e.g. a brown-out from a stalled servo): it has disarmed itself
        if (this.state === 'armed') { this.stopHb(); this.ev.fault?.('reset', 'The board restarted; its outputs are off. Arm again when ready.'); }
        this.info = { dev: f.kv.dev ?? '?', board: f.kv.board ?? '?', fw: f.kv.fw ?? '?', proto: f.kv.proto ?? '?' }; this.caps = [];
        if (this.state !== 'closed') this.set('connecting');
      }
      else if (f.type === 'CAP') {
        this.caps = Object.entries(f.kv).filter(([k]) => /^p\d+$/.test(k)).map(([, v]) => parseCap(v)).filter((c): c is PinCap => !!c);
        if (this.info) { if (this.state === 'connecting') this.set('identified'); this.ev.info?.(this.info, this.caps); }
      } else if (f.type === 'HB') {
        if (f.kv.armed === '0' && this.state === 'armed') { this.stopHb(); this.set('safe'); this.ev.fault?.('desync', 'The board reports it is not armed; outputs are off.'); }
      } else if (f.type === 'TEL') this.ev.telemetry?.(now, Object.fromEntries(Object.entries(f.kv).map(([k, v]) => [k.toUpperCase(), Number(v)])), f.ms);
      else if (f.type === 'ACK') this.pending.get(Number(f.kv.of))?.(true);
      else if (f.type === 'FAULT') {
        const of = Number(f.kv.of);
        if (f.kv.of !== undefined && this.pending.has(of)) this.pending.get(of)!(false, f.kv.code);
        if (f.kv.code === 'wdt') { this.stopHb(); this.set('safe'); }
        this.ev.fault?.(f.kv.code, FAULTS[f.kv.code as FaultCode] ?? f.kv.code);
      }
    }
  }

  hello() { return this.cmd({ op: 'hello' }); }
  async arm() {
    if (!this.info) throw new Error('Confirm the board first.');
    await this.cmd({ op: 'arm' });
    this.stopHb();
    this.hb = setInterval(() => this.send('HB', {}), HB_EVERY);
    this.set('armed');
  }
  /** Stop: outputs to their safe state. Sent at once; also called on disconnect and when the tab hides. */
  async stop() {
    this.stopHb();
    if (this.state === 'armed') this.set('safe');
    try { await this.cmd({ op: 'stop' }, 600); } catch { /* the device's own watchdog makes it safe anyway */ }
  }
  async output(pin: string, value: number) {
    const cap = this.caps.find(c => c.pin === pin);
    if (!cap || cap.mode === 'in') throw new Error(`${pin} isn't declared as an output.`);
    const v = Math.round(value);
    if (v < cap.min || v > cap.max) throw new Error(`${pin} accepts ${cap.min}–${cap.max}.`);
    if (this.state !== 'armed') throw new Error('Arm the outputs first.');
    await this.cmd(cap.mode === 'servo' ? { op: 'servo', pin, deg: String(v) } : { op: 'set', pin, val: String(v) });
  }
  private stopHb() { if (this.hb) { clearInterval(this.hb); this.hb = null; } }
  close() { this.stopHb(); this.pending.forEach(f => f(false, 'closed')); this.pending.clear(); this.set('closed'); }
}
