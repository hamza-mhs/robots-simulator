// Isolated sketch runtime, tested headless with the exact code the worker runs (protocol.handle):
// behaviour through the frame protocol, deterministic replay, bounded runaway code, and a page that
// refuses whatever a hostile runtime sends back. The browser boundary itself (opaque origin, no
// storage/DOM/network, watchdog) is checked by .scratch/isolation.cjs (see docs/PHASE2.md).
import { describe, expect, it } from 'vitest';
import { P } from '../src/content/types';
import { blinkPeriod, type McuView } from '../src/engine/mcu';
import { runHeadless } from '../src/sandbox/headless';
import { handle, sanitizeSnapshot } from '../src/sandbox/protocol';

const uno = () => P('uno', [], {}, 'uno');
const ledOn13 = () => [P('wire', ['uno:D13', 'a:5']), P('resistor', ['b:5', 'b:9'], { ohms: 220 }), P('led', ['c:9', 'c:10'], { color: 'green' }, 'led'), P('wire', ['a:10', 'uno:GND1'])];
const button = () => [P('button', ['d:20', 'd:24'], {}, 'btn'), P('wire', ['a:20', 'uno:D2']), P('wire', ['a:24', 'uno:GND2'])];
const BLINK = 'void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); delay(500); digitalWrite(13, LOW); delay(500); }\n';
const BUTTON = (mode: string) => `void setup() { pinMode(2, ${mode}); pinMode(13, OUTPUT); Serial.begin(9600); }
void loop() { int b = digitalRead(2); digitalWrite(13, b == LOW ? HIGH : LOW); Serial.println(b); delay(50); }\n`;
const view = (r: ReturnType<typeof runHeadless>): McuView => ({ ...r.snap!, serial: r.serial, pinLog: r.pinLog!, isDriven: () => true });

describe('sketch behaviour through the isolated-runtime protocol', () => {
  it('blink keeps exact virtual timing (1000 ms period) and lights the LED', () => {
    const r = runHeadless({ parts: [uno(), ...ledOn13()], code: BLINK, seconds: 4.2, sampleEvery: 4 });
    expect(r.loadError).toBeUndefined();
    expect(blinkPeriod(view(r), 13)).toBeCloseTo(1000, 0);
    const lit = r.samples.map(s => (s.res.parts.led?.bright ?? 0) > 0.05);
    expect(lit.some(Boolean) && lit.some(x => !x)).toBe(true);
  });
  it('a held button reads LOW with the pull-up and drives the LED; outputs lag by at most one frame', () => {
    const r = runHeadless({ parts: [uno(), ...ledOn13(), ...button()], code: BUTTON('INPUT_PULLUP'), seconds: 2, events: [{ t: 0.6, press: 'btn' }, { t: 1.4, release: 'btn' }], sampleEvery: 1 });
    const at = (t: number) => r.samples.find(s => s.t >= t)!;
    expect(at(1.0).res.parts.led.bright).toBeGreaterThan(0.05);
    expect(at(0.4).res.parts.led.bright).toBeLessThan(0.01);
    expect(at(1.9).res.parts.led.bright).toBeLessThan(0.01);
    const firstOn = r.samples.find(s => s.res.parts.led.bright > 0.05)!.t;
    expect(firstOn - 0.6).toBeLessThan(0.05 + 0.016 * 2 + 0.002); // loop delay(50) + up to two frames
  });
});

describe('deterministic replay', () => {
  it('same circuit, sketch and input events → identical serial log and pin timeline, even for a floating input', () => {
    const go = () => runHeadless({ parts: [uno(), ...ledOn13(), ...button()], code: BUTTON('INPUT') + 'void dummy() { random(10); }\n', seconds: 1.5, events: [{ t: 0.3, press: 'btn' }, { t: 0.9, release: 'btn' }] });
    const a = go(), b = go();
    expect(a.serial.length).toBeGreaterThan(20);
    expect(new Set(a.serial.slice(-10)).size).toBeGreaterThan(1); // it really floats (0s and 1s)
    expect(b.serial).toEqual(a.serial);
    expect(b.pinLog).toEqual(a.pinLog);
    expect(b.st.t).toBe(a.st.t);
  });
  it('random() repeats after a reset unless randomSeed() is called, like the real board', () => {
    const code = (seed: string) => `void setup() { Serial.begin(9600); ${seed} for (int i = 0; i < 3; i++) Serial.println(random(1000)); }\nvoid loop() { delay(1000); }\n`;
    const a = runHeadless({ parts: [uno()], code: code(''), seconds: 0.1 }).serial;
    expect(runHeadless({ parts: [uno()], code: code(''), seconds: 0.1 }).serial).toEqual(a);
    expect(runHeadless({ parts: [uno()], code: code('randomSeed(42);'), seconds: 0.1 }).serial).not.toEqual(a);
  });
});

describe('runaway code is bounded', () => {
  const run = (body: string) => runHeadless({ parts: [uno()], code: body, seconds: 0.2 });
  it('an infinite loop stops with an explanation within one frame', () => {
    const r = run('void setup() {}\nvoid loop() { while (true) { } }\n');
    expect(r.snap?.error?.msg).toMatch(/infinite loop/);
    expect(r.snap?.running).toBe(false);
  });
  it('infinite recursion stops with an error instead of crashing the runtime', () => {
    const r = run('int f(int n) { return f(n + 1); }\nvoid setup() { f(0); }\nvoid loop() {}\n');
    expect(r.snap?.error?.msg).toBeTruthy();
  });
  it('a 5-second busy-wait on millis() is caught with advice to use non-blocking timing', () => {
    const r = run('void setup() {}\nvoid loop() { unsigned long t0 = millis(); while (millis() - t0 < 5000) { } }\n');
    expect(r.snap?.error?.msg).toMatch(/millis\(\)|state machine/);
  });
  it('a frame never runs more than 100 sub-steps, whatever the page asks', () => {
    const slots = new Map();
    handle(slots, { type: 'load', v: 1, id: 7, src: 'void setup() {}\nvoid loop() { delay(1); }\n' });
    const [r] = handle(slots, { type: 'frame', v: 1, id: 7, seq: 1, t0: 0, dt: 0.001, steps: 1e9, powered: true, pinV: [], partV: {}, pressed: [], damage: [] });
    expect(r.type === 'state' && r.s.t).toBeLessThan(0.101);
  });
});

describe('the page distrusts the runtime', () => {
  it('ignores unknown protocol versions', () => {
    expect(handle(new Map(), { type: 'load', v: 2, id: 1, src: '' } as never)).toEqual([]);
  });
  it('sanitises a hostile snapshot', () => {
    const s = sanitizeSnapshot({
      pins: { mode: { 2: 'out', 99: 'out', 3: 'evil', __proto__: { x: 1 } }, out: { 2: 1e9, 5: NaN, '-1': 3 }, servo: { 9: 'x' } },
      serial: Array.from({ length: 1000 }, () => 'A'.repeat(10_000)), error: { msg: 'B'.repeat(5000), line: 'x' },
      pinLog: { 13: Array.from({ length: 500 }, (_, i) => ({ t: i, v: 999 })), 77: [] }, reads: { 14: 99999 }, loaded: 'yes',
    })!;
    expect(s.pins.mode).toEqual({ 2: 'out' });
    expect(s.pins.out).toEqual({ 2: 255, 5: 0 });
    expect(s.serial).toHaveLength(200);
    expect(s.serial![0]).toHaveLength(500);
    expect(s.error!.msg).toHaveLength(600);
    expect(s.pinLog![13]).toHaveLength(40);
    expect(s.pinLog![13][0].v).toBe(255);
    expect(s.pinLog![77]).toBeUndefined();
    expect(s.reads[14]).toBe(1023);
    expect(s.loaded).toBe(false);
    expect(sanitizeSnapshot('nope')).toBeNull();
  });
});
