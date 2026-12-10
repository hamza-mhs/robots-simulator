// CLDP/1 protocol, reference device and host session (spec 06 acceptance tests that don't need a board).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crc16, decode, encode, LineParser, MAX_LINE, parseCap } from '../src/hardware/protocol';
import { VirtualDevice, WDT_MS } from '../src/hardware/device';
import { HostSession } from '../src/hardware/session';

const caps = [parseCap('A0:in:0-1023:ldr')!, parseCap('D9:pwm:0-255:led')!, parseCap('D10:servo:0-180')!];
function rig() {
  const lines: string[] = [];
  const d = new VirtualDevice({ dev: 'UNO-TEST', board: 'uno', fw: 'a1b2c3d4', caps, read: (_p, ms) => 400 + (ms % 100) }, l => lines.push(l));
  d.boot(0);
  let seq = 0;
  const cmd = (sid: number, kv: Record<string, string>, s = ++seq) => { d.feed(encode({ type: 'CMD', seq: s, ms: 0, kv: { sid: String(sid), ...kv } })); return s; };
  const hb = (sid: number) => d.feed(encode({ type: 'HB', seq: ++seq, ms: 0, kv: { sid: String(sid) } }));
  const frames = () => lines.splice(0).map(l => { const r = decode(l); if (!r.ok) throw new Error('device sent a bad frame: ' + l); return r.frame; });
  return { d, cmd, hb, frames };
}

describe('framing', () => {
  it('CRC-16/CCITT-FALSE check value', () => expect(crc16('123456789')).toBe(0x29b1));
  it('round-trips a frame', () => {
    const l = encode({ type: 'TEL', seq: 7, ms: 1234, kv: { a0: '512' } });
    expect(l).toMatch(/^\$CL1,TEL,7,1234,a0=512\*[0-9A-F]{4}\n$/);
    expect(decode(l)).toEqual({ ok: true, frame: { type: 'TEL', seq: 7, ms: 1234, kv: { a0: '512' } } });
  });
  it.each([
    ['corrupted byte', (l: string) => l.replace('512', '513'), 'crc'],
    ['unknown version', (l: string) => { const b = l.slice(1, l.indexOf('*')).replace('CL1', 'CL9'); return `$${b}*${crc16(b).toString(16).toUpperCase().padStart(4, '0')}`; }, 'ver'],
    ['unknown type', (l: string) => { const b = l.slice(1, l.indexOf('*')).replace('TEL', 'RUN'); return `$${b}*${crc16(b).toString(16).toUpperCase().padStart(4, '0')}`; }, 'type'],
    ['too long', () => '$' + 'x'.repeat(MAX_LINE + 5), 'len'],
    ['no checksum', () => '$CL1,HB,1,1', 'syntax'],
  ])('rejects %s', (_n, f, fault) => {
    const r = decode(f(encode({ type: 'TEL', seq: 7, ms: 1234, kv: { a0: '512' } })));
    expect(r).toEqual({ ok: false, fault });
  });
  it('rejects duplicate keys, bad keys and too many fields', () => {
    const frame = (b: string) => `$${b}*${crc16(b).toString(16).toUpperCase().padStart(4, '0')}`;
    expect(decode(frame('CL1,CMD,1,1,op=set,op=arm')).ok).toBe(false);
    expect(decode(frame('CL1,CMD,1,1,__proto__=1')).ok).toBe(false);
    expect(decode(frame('CL1,CMD,1,1,' + Array.from({ length: 13 }, (_, i) => `k${i}=1`).join(','))).ok).toBe(false);
  });
  it('a megabyte of garbage never grows the buffer past one line, and the next frame still gets through', () => {
    const p = new LineParser();
    for (let i = 0; i < 1000; i++) expect(p.push('x'.repeat(1000)).length).toBe(0);
    expect(p.pending).toBeLessThanOrEqual(MAX_LINE);
    const out = p.push('\n' + encode({ type: 'HB', seq: 1, ms: 1, kv: {} }));
    expect(out).toHaveLength(1);
    expect(decode(out[0]).ok).toBe(true);
  });
  it('resynchronises on "$" after noise on the same line', () => {
    const out = new LineParser().push('noise%%' + encode({ type: 'HB', seq: 2, ms: 2, kv: {} }));
    expect(decode(out[0]).ok).toBe(true);
  });
  it('parses declared capabilities', () => {
    expect(parseCap('D9:pwm:0-255:led')).toEqual({ pin: 'D9', mode: 'pwm', min: 0, max: 255, what: 'led' });
    expect(parseCap('D10:servo')).toMatchObject({ min: 0, max: 180 });
    expect(parseCap('X1:pwm')).toBeNull();
  });
});

describe('reference device', () => {
  it('says hello and declares its pins on boot', () => {
    const { frames } = rig();
    const f = frames();
    expect(f.map(x => x.type)).toEqual(['HELLO', 'CAP']);
    expect(f[0].kv).toMatchObject({ dev: 'UNO-TEST', board: 'uno', proto: '1' });
    expect(f[1].kv).toMatchObject({ n: '3', p1: 'D9:pwm:0-255:led' });
  });
  it('refuses outputs until armed, then obeys declared pins and ranges only', () => {
    const { d, cmd, frames } = rig(); frames();
    cmd(1, { op: 'set', pin: 'D9', val: '100' }); expect(frames()[0].kv.code).toBe('unarmed');
    cmd(1, { op: 'arm' }); expect(frames()[0].type).toBe('ACK');
    cmd(1, { op: 'set', pin: 'D9', val: '100' }); expect(frames()[0].type).toBe('ACK'); expect(d.out.D9).toBe(100);
    cmd(1, { op: 'set', pin: 'D9', val: '300' }); expect(frames()[0].kv.code).toBe('range');
    cmd(1, { op: 'set', pin: 'D13', val: '1' }); expect(frames()[0].kv.code).toBe('pin');
    cmd(1, { op: 'set', pin: 'A0', val: '1' }); expect(frames()[0].kv.code).toBe('pin');
    cmd(1, { op: 'servo', pin: 'D10', deg: '90' }); expect(d.servo.D10).toBe(90);
    cmd(1, { op: 'run', code: 'x' }); expect(frames().pop()!.kv.code).toBe('op');
    expect(d.out.D9).toBe(100);
  });
  it('rejects a replayed command', () => {
    const { d, cmd, frames } = rig(); frames();
    cmd(1, { op: 'arm' }); const s = cmd(1, { op: 'set', pin: 'D9', val: '50' }); frames();
    cmd(1, { op: 'set', pin: 'D9', val: '200' }, s);
    expect(frames()[0].kv).toMatchObject({ code: 'replay' });
    expect(d.out.D9).toBe(50);
  });
  it('session A cannot control a device armed by session B', () => {
    const { d, cmd, frames } = rig(); frames();
    cmd(2, { op: 'arm' }); cmd(2, { op: 'set', pin: 'D9', val: '10' }); frames();
    cmd(1, { op: 'set', pin: 'D9', val: '255' }); cmd(1, { op: 'stop' }); cmd(1, { op: 'arm' });
    expect(frames().map(f => f.kv.code)).toEqual(['session', 'session', 'session']);
    expect(d.out.D9).toBe(10); expect(d.bound).toBe(2);
  });
  it('an old ARM replayed after another session used the device is still refused', () => {
    const { d, cmd, frames } = rig(); frames();
    const a = cmd(1, { op: 'arm' }); cmd(1, { op: 'stop' });
    cmd(2, { op: 'arm' }); cmd(2, { op: 'stop' }); frames();
    cmd(1, { op: 'arm' }, a);
    expect(frames()[0].kv.code).toBe('replay'); expect(d.armed).toBe(false);
  });
  it('heartbeats keep it armed; losing them makes outputs safe and needs an explicit re-arm', () => {
    const { d, cmd, hb, frames } = rig(); frames();
    cmd(1, { op: 'arm' }); cmd(1, { op: 'set', pin: 'D9', val: '200' }); cmd(1, { op: 'servo', pin: 'D10', deg: '45' }); frames();
    for (let t = 100; t <= 2000; t += 100) { hb(1); d.tick(t); }
    expect(d.armed).toBe(true); expect(d.out.D9).toBe(200);
    d.tick(2000 + WDT_MS + 1);
    expect(d.armed).toBe(false); expect(d.out.D9).toBe(0); expect(d.servo.D10).toBeNull();
    expect(frames().some(f => f.type === 'FAULT' && f.kv.code === 'wdt')).toBe(true);
    cmd(1, { op: 'set', pin: 'D9', val: '200' }); expect(frames().pop()!.kv.code).toBe('unarmed');
  });
  it('heartbeats from another session do not keep it armed', () => {
    const { d, cmd, hb } = rig();
    cmd(1, { op: 'arm' });
    for (let t = 100; t <= 1000; t += 100) { hb(2); d.tick(t); }
    expect(d.armed).toBe(false);
  });
  it('streams telemetry at 10 Hz and its own heartbeat', () => {
    const { d, frames } = rig(); frames();
    for (let t = 0; t <= 1000; t += 10) d.tick(t);
    const f = frames();
    expect(f.filter(x => x.type === 'TEL').length).toBe(10); // 100, 200 … 1000 ms after boot
    expect(f.find(x => x.type === 'TEL')!.kv.a0).toMatch(/^\d+$/);
    expect(f.filter(x => x.type === 'HB').length).toBe(1);
  });
  it('answers damaged input with a fault, without changing outputs', () => {
    const { d, cmd, frames } = rig(); frames();
    cmd(1, { op: 'arm' }); frames();
    d.feed('$CL1,CMD,99,0,sid=1,op=set,pin=D9,val=255*0000\n');
    expect(frames()[0].kv.code).toBe('crc'); expect(d.out.D9).toBe(0);
  });
});

describe('host session ↔ device', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  function wire() {
    let t = 0; const clock = () => t;
    let dev!: VirtualDevice;
    const events: string[] = [];
    const s = new HostSession(l => dev.feed(l), { state: x => events.push('state:' + x), fault: c => events.push('fault:' + c) }, clock);
    dev = new VirtualDevice({ dev: 'UNO-TEST', board: 'uno', fw: 'a1b2c3d4', caps, read: () => 512 }, l => queueMicrotask(() => s.receive(l)));
    const advance = async (ms: number) => { for (let i = 0; i < ms / 10; i++) { t += 10; dev.tick(t); await vi.advanceTimersByTimeAsync(10); } };
    return { s, dev, events, advance, boot: async () => { dev.boot(0); await vi.advanceTimersByTimeAsync(1); } };
  }
  it('identifies the board, arms, holds it armed with heartbeats, stops cleanly', async () => {
    const { s, dev, events, advance, boot } = wire();
    await boot();
    expect(s.state).toBe('identified'); expect(s.info).toMatchObject({ dev: 'UNO-TEST', fw: 'a1b2c3d4' }); expect(s.caps).toHaveLength(3);
    const armed = s.arm(); await advance(20); await armed;
    await advance(3000);
    expect(dev.armed).toBe(true);
    const out = s.output('D9', 128); await advance(20); await out;
    expect(dev.out.D9).toBe(128);
    const st = s.stop(); await advance(20); await st;
    expect(dev.armed).toBe(false); expect(dev.out.D9).toBe(0);
    expect(events).toContain('state:armed');
  });
  it('validates against the declared pins before sending anything', async () => {
    const { s, advance, boot } = wire(); await boot();
    const armed = s.arm(); await advance(20); await armed;
    await expect(s.output('D9', 999)).rejects.toThrow(/0–255/);
    await expect(s.output('A0', 1)).rejects.toThrow(/output/);
  });
  it('if the host goes quiet (tab closed, cable pulled), the device makes itself safe', async () => {
    const { s, dev, advance, boot } = wire(); await boot();
    const armed = s.arm(); await advance(20); await armed;
    const out = s.output('D9', 200); await advance(20); await out;
    s.close(); // heartbeats stop
    await advance(WDT_MS + 50);
    expect(dev.armed).toBe(false); expect(dev.out.D9).toBe(0);
  });
});
