// The Uno firmware (firmware/circuitlab_uno, compiled for the PC against Arduino stubs) and the TypeScript
// reference device must answer every input with byte-identical frames and identical pin states.
// Needs g++; skipped (and said so) where there is none.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { crc16, encode, parseCap, type PinCap } from '../src/hardware/protocol';
import { VirtualDevice } from '../src/hardware/device';
import { confirmDevice, UNO_STARTER } from '../src/hardware/manifests';
import { decode } from '../src/hardware/protocol';

const FW = join(__dirname, '..', 'firmware');
const ino = readFileSync(join(FW, 'circuitlab_uno', 'circuitlab_uno.ino'), 'utf8');
const fwVersion = /#define FW_VERSION "([^"]+)"/.exec(ino)![1];
const fwCaps: PinCap[] = [...ino.matchAll(/\{"([AD]\d+)", cldp::(IN|PWM|SERVO|DIGITAL), (\d+), (\d+), "(\w*)"\}/g)]
  .map(m => parseCap(`${m[1]}:${m[2].toLowerCase()}:${m[3]}-${m[4]}${m[5] ? ':' + m[5] : ''}`)!);
const pinNo = (p: string) => p[0] === 'A' ? 14 + Number(p.slice(1)) : Number(p.slice(1));

const hasGpp = spawnSync('g++', ['--version']).status === 0;
let bin = '';
beforeAll(() => {
  if (!hasGpp) return;
  bin = join(mkdtempSync(join(tmpdir(), 'cldp-')), 'harness');
  execFileSync('g++', ['-std=c++11', '-Wall', '-Wextra', '-Werror', '-O1', '-Istubs', '-include', 'Arduino.h',
    '-x', 'c++', '../circuitlab_uno/circuitlab_uno.ino', '-x', 'none', 'harness.cpp', '-o', bin], { cwd: join(FW, 'test') });
}, 60_000);

const runC = (script: string[]) => execFileSync(bin, { input: script.join('\n') + '\n', maxBuffer: 1 << 26 }).toString();

/** The same script through the TS device, mirroring the harness and the sketch's loop() exactly. */
function runTs(script: string[]): string {
  let out = '', ms = 0;
  const pin: Record<number, string> = {};
  const dev = new VirtualDevice({ dev: 'UNO-EEFFC0', board: 'uno', fw: fwVersion, caps: fwCaps, read: (p, t) => (Number(p.slice(1)) * 100 + t) % 1024 }, l => { out += l; });
  const pins = () => {
    for (const c of fwCaps) {
      if (c.mode === 'pwm') { const v = dev.out[c.pin]; pin[pinNo(c.pin)] = v <= 0 ? 'low' : v >= 255 ? 'high' : 'pwm:' + v; }
      if (c.mode === 'digital') pin[pinNo(c.pin)] = dev.out[c.pin] ? 'high' : 'low';
      if (c.mode === 'servo') { const d = dev.servo[c.pin]; pin[pinNo(c.pin)] = d === null || d === undefined ? 'low' : 'servo:' + d; }
    }
  };
  let rx = '';
  const loop = () => { const take = rx.slice(0, 64); rx = rx.slice(take.length); dev.feed(take); dev.tick(ms); };
  const run = () => { do loop(); while (rx.length); };
  for (const l of script) {
    const c = l[0], arg = l.slice(2);
    if (c === 'B') { ms = Number(arg); dev.boot(ms); }
    else if (c === 'F') { rx += arg + '\n'; run(); }
    else if (c === 'P') { rx += arg; run(); }
    else if (c === 'T') { ms = Number(arg); run(); }
    else if (c === 'S') {
      pins();
      out += `#S armed=${dev.armed ? 1 : 0} bound=${dev.bound}` + Object.keys(pin).map(Number).sort((a, b) => a - b).map(p => ` p${p}=${pin[p]}`).join('') + ' wdt=1\n';
    }
  }
  return out;
}

function firstDiff(a: string, b: string) {
  const x = a.split('\n'), y = b.split('\n');
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return `line ${i + 1}\n  C++: ${x[i]}\n  TS:  ${y[i]}`;
  return '';
}

// ---- scripts ---------------------------------------------------------------------------------
const frame = (body: string) => `$${body}*${crc16(body).toString(16).toUpperCase().padStart(4, '0')}`;
const cmd = (sid: string | number, seq: number, kv: Record<string, string>) => encode({ type: 'CMD', seq, ms: 0, kv: { sid: String(sid), ...kv } }).trim();

const SCENARIO = [
  'B 0', 'S', 'T 50',
  'F ' + cmd(7, 1, { op: 'set', pin: 'D6', val: '100' }),          // unarmed
  'F ' + cmd(7, 2, { op: 'arm' }), 'S',
  'F ' + cmd(7, 3, { op: 'set', pin: 'D6', val: '100' }), 'S',
  'F ' + cmd(7, 4, { op: 'servo', pin: 'D9', deg: '90' }), 'S',
  'F ' + cmd(7, 5, { op: 'servo', pin: 'D9', deg: '10' }),          // below 15
  'F ' + cmd(7, 6, { op: 'set', pin: 'D9', val: '10' }),            // servo pin, wrong op
  'F ' + cmd(7, 7, { op: 'set', pin: 'A0', val: '1' }),
  'F ' + cmd(7, 7, { op: 'set', pin: 'D6', val: '1' }),             // replay
  'F ' + cmd(8, 1, { op: 'stop' }),                                 // other session
  'T 300', 'F ' + encode({ type: 'HB', seq: 9, ms: 0, kv: { sid: '7' } }).trim(), 'T 700', 'S',
  'T 1000', 'S',                                                    // watchdog fired at 1000 (> 500 ms since 300)
  'F ' + cmd(7, 8, { op: 'set', pin: 'D6', val: '255' }),           // unarmed again
  'F ' + cmd(7, 9, { op: 'arm' }), 'F ' + cmd(7, 10, { op: 'set', pin: 'D6', val: '255' }), 'S',
  'F ' + cmd(7, 11, { op: 'stop' }), 'S',
  'F ' + cmd(7, 12, { op: 'hello' }),
  'F ' + cmd(7, 13, { op: 'run', code: 'x' }),
  'F ' + frame('CL1,CMD,99,0,sid=7,op=arm').toLowerCase(),
  'F ' + frame('CL2,CMD,99,0,sid=7,op=arm'), 'F ' + frame('CL1,RUN,99,0,sid=7'), 'F ' + frame('CL1,CMD,99'),
  'F ' + frame('CL1,CMD,99,0,sid=7,op=arm,op=stop'), 'F ' + frame('CL1,CMD,99,0,sid=0,op=arm'), 'F ' + frame('CL1,CMD,99,0,sid=99999,op=arm'),
  'F ' + frame('CL1,CMD,100,0,sid=007,op=arm'), 'F ' + frame('CL1,CMD,4294967296,0,sid=7,op=arm'), 'F ' + frame('CL1,CMD,101,0,sid=7,op=set,pin=D6,val=00255'),
  'F ' + frame('CL1,CMD,102,0,sid=7,op=set,pin=D6,val=0255'), 'S',
  'F ' + frame('CL1,CMD,103,0,sid=7,op=arm') + '\r',
  'F ' + frame('CL1,CMD,104,0,sid=7,' + Array.from({ length: 13 }, (_, i) => `k${i}=1`).join(',')),
  'F ' + frame('CL1,CMD,105,0,sid=7,op=set,pin=D6,val=1,'),
  'F ' + 'x'.repeat(400), 'P ' + frame('CL1,CMD,106,0,sid=7,op=stop').slice(0, 10), 'F ' + frame('CL1,CMD,107,0,sid=7,op=stop').slice(10),
  'F noise' + frame('CL1,CMD,108,0,sid=7,op=stop'),
  'F ' + frame('CL1,HELLO,1,0,dev=x'), 'F ' + frame('CL1,CMD,109,0,op=stop'), 'F ' + frame('CL1,HB,1,0'),
  'T 5000', 'S',
];

function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function fuzz(seed: number, n: number): string[] {
  const r = rng(seed), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const seqs: Record<number, number> = {};
  let ms = 0;
  const out = ['B 0'];
  const CH = 'abcXYZ0123456789,=*$:.-_/ ';
  for (let i = 0; i < n; i++) {
    const k = r();
    if (k < 0.18) { ms += pick([0, 10, 60, 100, 250, 480, 520, 1200]); out.push('T ' + ms); continue; }
    if (k < 0.24) { out.push('S'); continue; }
    const sid = r() < 0.6 ? 1 : pick([2, 3, 4, 5, 6]); // mostly one controller, with intruders
    if (k < 0.36) { out.push('F ' + encode({ type: 'HB', seq: 1, ms: 0, kv: { sid: String(sid) } }).trim()); continue; }
    if (k < 0.44) { out.push((r() < 0.5 ? 'F ' : 'P ') + Array.from({ length: Math.floor(r() * 220) }, () => pick([...CH])).join('')); continue; }
    const s0 = seqs[sid] ?? 0;
    const seq = r() < 0.12 ? Math.max(1, s0 - Math.floor(r() * 3)) : (seqs[sid] = s0 + 1 + Math.floor(r() * 2));
    const op = pick(['arm', 'arm', 'set', 'set', 'servo', 'servo', 'stop', 'disarm', 'hello', 'jump']);
    const kv: Record<string, string> = { op };
    if (op === 'set' || op === 'servo') { kv.pin = op === 'servo' ? pick(['D9', 'D9', 'D9', 'D6']) : pick(['D6', 'D6', 'D6', 'D9', 'A0', 'D13']); kv[op === 'set' ? 'val' : 'deg'] = pick(['0', '1', '15', '90', '128', '165', '166', '255', '256', '9999', '-1', 'x', '']); }
    let line = cmd(sid, seq, kv);
    if (r() < 0.1) { const at = 1 + Math.floor(r() * (line.length - 1)); line = line.slice(0, at) + pick([...CH]) + line.slice(at + 1); }
    out.push('F ' + line);
  }
  out.push('S');
  return out;
}

describe.skipIf(!hasGpp)('firmware ↔ reference device', () => {
  it('the firmware declares exactly what the Uno starter manifest expects', () => {
    expect(fwCaps).toHaveLength(3);
    expect(confirmDevice(UNO_STARTER, { dev: 'UNO-EEFFC0', board: 'uno', fw: fwVersion, proto: '1' }, fwCaps)).toEqual({ ok: true, problems: [] });
  });
  it('boots safe, with the watchdog on and every frame valid', () => {
    const c = runC(['B 0', 'S']);
    expect(c).toContain('#S armed=0 bound=0 p6=low p9=low wdt=1');
    for (const l of c.split('\n').filter(l => l.startsWith('$'))) expect(decode(l).ok).toBe(true);
  });
  it('makes a board id when the EEPROM is blank', () => {
    expect(runC(['E', 'B 0'])).toMatch(/dev=UNO-[0-9A-F]{6},/);
  });
  it('scenario: arm, outputs, faults, replay, other session, watchdog, malformed lines', () => {
    const c = runC(SCENARIO), t = runTs(SCENARIO);
    expect(firstDiff(c, t)).toBe('');
    expect(c).toContain('code=wdt');
    expect(c).toMatch(/#S armed=1 bound=7 p6=pwm:100 p9=low/);
    expect(c).toMatch(/#S armed=1 bound=7 p6=pwm:100 p9=servo:90/);
  });
  it.each([1, 2, 3, 4, 5])('random script %i (600 steps) gives identical output', seed => {
    const s = fuzz(seed, 600);
    const c = runC(s), t = runTs(s);
    expect(firstDiff(c, t)).toBe('');
    expect(c.length).toBeGreaterThan(1000);
  });
  it('the random scripts reach every outcome (so "identical" means something)', () => {
    const all = [1, 2, 3, 4, 5].map(s => runC(fuzz(s, 600))).join('');
    for (const code of ['crc', 'syntax', 'replay', 'session', 'unarmed', 'pin', 'range', 'op', 'wdt']) expect(all, code).toContain(`code=${code}`);
    expect(all).toMatch(/p6=pwm:\d+/);
    expect(all).toMatch(/p9=servo:\d+/);
    expect((all.match(/,ACK,/g) ?? []).length).toBeGreaterThan(200);
  });
});

describe('firmware tests ran', () => {
  it.skipIf(hasGpp)('g++ not found: firmware conformance was NOT checked on this machine', () => expect(hasGpp).toBe(false));
});
