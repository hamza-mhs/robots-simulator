// Arduino sketch runtime.
//
// Real Arduino code is C++. We don't compile C++ in the browser; we transpile the common
// Arduino subset to JavaScript, line by line (so error line numbers still match your code):
//   • types in declarations → `let`      (int x = 5;  →  let x = __i(5);  keeps integer maths)
//   • function definitions  → `function` (void blink(int n) { → function* blink(n) {)
//   • delay(ms)             → `yield`    so the sketch pauses while the circuit keeps simulating
//   • #define / enum        → const
// Supported: pinMode, digitalWrite/Read, analogWrite/Read, delay, delayMicroseconds, millis, micros,
// map, constrain, min, max, abs, random, tone/noTone, Serial.begin/print/println/available(0).
// Plus the Servo library (attach/write/writeMicroseconds/read/detach).
// Not supported (yet): your own classes/structs, pointers, Wire/I²C, interrupts.

import { parse } from 'acorn';
import { guardSketch, safeKey } from './sketchGuard';
import { PWM_PINS, pinName, stripOf } from './board';
import type { Part } from './parts';
import { joined, type Damage, type McuPins, type SolveResult } from './solver';

const TYPES = [
  'unsigned long long', 'unsigned long', 'unsigned int', 'unsigned char', 'unsigned short', 'long long', 'long',
  'int', 'short', 'char', 'byte', 'bool', 'boolean', 'float', 'double', 'String', 'word', 'size_t',
  'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'unsigned',
];
const INT_TYPES = /^(unsigned|long|int|short|byte|word|size_t|u?int\d+_t|char)/;

export interface CompileResult { ok: boolean; js?: string; error?: string; line?: number }

// Capability errors (spec 02/04): say plainly what the simulator can't do, where, and what to use instead.
export const SUPPORTED = 'Supported: pinMode/digitalRead/digitalWrite, analogRead/analogWrite (PWM), delay/millis/micros, Serial.print, tone, pulseIn and Servo.';
const LIBS: [RegExp, string][] = [
  [/^Wire\.h$/i, 'I²C (Wire) isn\'t simulated yet, so sensors and displays on SDA/SCL can\'t be used here.'],
  [/^SPI\.h$/i, 'SPI isn\'t simulated yet.'],
  [/^(LiquidCrystal(_I2C)?|U8g2lib|U8glib)\.h$/i, 'Character and graphic displays aren\'t simulated yet: print to Serial instead.'],
  [/^Adafruit_/i, 'Adafruit driver libraries aren\'t simulated.'],
  [/^(WiFi|ESP8266WiFi|WiFiClient|WebServer|ESPAsyncWebServer|HTTPClient|PubSubClient|BluetoothSerial)\.h$/i, 'Networking (Wi-Fi, Bluetooth, MQTT) isn\'t simulated.'],
  [/^SoftwareSerial\.h$/i, 'SoftwareSerial isn\'t simulated: use the hardware Serial.'],
  [/^EEPROM\.h$/i, 'EEPROM storage isn\'t simulated yet.'],
  [/^(DHT|OneWire|DallasTemperature|IRremote|NewPing|Stepper|AccelStepper|FastLED|Keypad)\.h$/i, 'That library isn\'t simulated yet.'],
];
const FEATURES: [RegExp, string][] = [
  [/\b(attachInterrupt|detachInterrupt|noInterrupts|interrupts)\s*\(/, 'Interrupts aren\'t simulated. Poll the pin in loop(), and use millis() for timing.'],
  [/\bISR\s*\(/, 'Interrupt service routines aren\'t simulated. Poll the pin in loop() instead.'],
  [/\b(PORT[B-D]|DDR[B-D]|PIN[B-D])\b/, 'Direct port registers aren\'t simulated: use digitalWrite() and digitalRead().'],
  [/\b(malloc|free|new\s+\w+\s*\[)/, 'Dynamic memory isn\'t part of the simulated Arduino subset: use fixed-size arrays.'],
];
/** First unsupported library or feature in a sketch, with its line, or null. */
export function capabilityError(src: string): { error: string; line: number } | null {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const inc = lines[i].match(/^\s*#\s*include\s*[<"]([^>"]+)[>"]/);
    if (inc) {
      const lib = inc[1].trim();
      if (/^(Arduino|Servo)\.h$/i.test(lib)) continue;
      const hit = LIBS.find(([re]) => re.test(lib));
      return { error: `#include <${lib}>: ${hit ? hit[1] : `${lib} isn't part of the simulated Arduino subset.`} ${SUPPORTED}`, line: i + 1 };
    }
    const code = lines[i].replace(/\/\/.*$/, '');
    for (const [re, msg] of FEATURES) if (re.test(code)) return { error: `${msg} ${SUPPORTED}`, line: i + 1 };
  }
  return null;
}

/** Transpile an Arduino sketch to a JS module body. Line count is preserved. */
export function transpile(src: string): CompileResult {
  const cap = capabilityError(src);
  if (cap) return { ok: false, error: cap.error, line: cap.line };
  let code = src.replace(/\r\n?/g, '\n');
  const enumTypes: string[] = [];
  // enums → consts
  code = code.replace(/enum\s+(?:class\s+)?(\w+)\s*\{([^}]*)\}\s*;/g, (m, name: string, body: string) => {
    enumTypes.push(name);
    let k = -1;
    const items = body.split(',').map(x => x.trim()).filter(Boolean).map(x => {
      const [id, val] = x.split('=').map(y => y.trim());
      k = val !== undefined ? Number(val) : k + 1;
      return `${id} = ${k}`;
    });
    const nl = (m.match(/\n/g) ?? []).length;
    return `const ${items.join(', ')};` + '\n'.repeat(nl);
  });
  const typeAlt = [...enumTypes, ...TYPES].map(t => t.replace(/ /g, '\\s+')).join('|');
  const lines = code.split('\n');

  // pass 1: find function definitions and their line ranges
  const fnDef = new RegExp(`^\\s*(?:static\\s+|inline\\s+)*(?:const\\s+)?(void|${typeAlt})\\s+(\\w+)\\s*\\(([^)]*)\\)\\s*(\\{|$)`);
  const fns: { name: string; type: string; start: number; end: number; gen: boolean }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(fnDef);
    if (!m || /;\s*$/.test(lines[i])) continue;
    let depth = 0, end = i, seen = false;
    for (let j = i; j < lines.length; j++) {
      for (const ch of lines[j].replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\/.*$/g, '')) {
        if (ch === '{') { depth++; seen = true; }
        if (ch === '}') depth--;
      }
      if (seen && depth === 0) { end = j; break; }
    }
    fns.push({ name: m[2], type: m[1], start: i, end, gen: m[2] === 'setup' || m[2] === 'loop' });
  }
  // which functions can pause (contain delay, or call one that does) → generators
  const body = (f: (typeof fns)[number]) => lines.slice(f.start + 1, f.end + 1).join('\n') + lines[f.start].replace(fnDef, '');
  for (const f of fns) if (/\bdelay(Microseconds)?\s*\(/.test(body(f))) f.gen = true;
  for (let changed = true; changed;) {
    changed = false;
    for (const f of fns) if (!f.gen && fns.some(g => g.gen && g !== f && new RegExp(`\\b${g.name}\\s*\\(`).test(body(f)))) { f.gen = changed = true; }
  }
  const gens = fns.filter(f => f.gen).map(f => f.name);

  const declRe = new RegExp(`(^|[;({]\\s*|^\\s*)(?:const\\s+|static\\s+|volatile\\s+)*(${typeAlt})\\s+(?=[A-Za-z_])`, 'g');
  const out = lines.map((ln, i) => {
    let l = ln;
    if (/^\s*#\s*include/.test(l)) return '';
    // Servo objects:  Servo s;  Servo a, b;  Servo legs[3];
    const sv = l.match(/^(\s*)Servo\s+([^;(]+);(.*)$/);
    if (sv) return sv[1] + sv[2].split(',').map(x => x.trim()).map(x => {
      const arr = x.match(/^(\w+)\s*\[\s*(\w+)\s*\]$/);
      return arr ? `let ${arr[1]} = Array.from({ length: ${arr[2]} }, () => new Servo());` : `let ${x} = new Servo();`;
    }).join(' ') + sv[3];
    const def = l.match(/^\s*#\s*define\s+(\w+)\s+(.+)$/);
    if (def) return `const ${def[1]} = ${def[2].replace(/\/\/.*$/, '')};`;
    // prototypes like `void foo(int a);`
    if (new RegExp(`^\\s*(?:void|${typeAlt})\\s+\\w+\\s*\\([^)]*\\)\\s*;\\s*$`).test(l)) return '';
    const f = fns.find(x => x.start === i);
    if (f) {
      const m = l.match(fnDef)!;
      const params = m[3].split(',').map(x => x.trim()).filter(x => x && x !== 'void')
        .map(x => x.replace(/=.*$/, '').trim().split(/[\s&*]+/).pop()).join(', ');
      l = l.replace(fnDef, `function${f.gen ? '*' : ''} ${m[2]}(${params}) ${m[4]}`);
    }
    // integer-returning functions return integers
    const owner = fns.find(x => i > x.start && i <= x.end);
    if (owner && INT_TYPES.test(owner.type)) l = l.replace(/\breturn\s+([^;]+);/g, 'return __i($1);');
    // arrays:  int pins[] = {2, 3};  int buf[8];
    l = l.replace(new RegExp(`(?:const\\s+)?(?:${typeAlt})\\s+(\\w+)\\s*\\[\\s*\\w*\\s*\\]\\s*=\\s*\\{([^}]*)\\}`, 'g'), 'let $1 = [$2]');
    l = l.replace(new RegExp(`(?:const\\s+)?(?:${typeAlt})\\s+(\\w+)\\s*\\[\\s*(\\w+)\\s*\\]\\s*;`, 'g'), 'let $1 = new Array($2).fill(0);');
    // single integer declaration with initializer: keep C integer semantics
    l = l.replace(new RegExp(`^(\\s*)(?:const\\s+|static\\s+|volatile\\s+)*(${typeAlt})\\s+(\\w+)\\s*=\\s*([^;,]+);`), (_m0, ind: string, t: string, id: string, ex: string) =>
      INT_TYPES.test(t) && !/^\s*"/.test(ex) ? `${ind}let ${id} = __i(${ex});` : `${ind}let ${id} = ${ex};`);
    l = l.replace(declRe, '$1let ');
    // casts
    l = l.replace(/\((?:unsigned\s+)?(?:int|long|byte|uint8_t|uint16_t|uint32_t|int16_t|int32_t)\)\s*([\w.]+(?:\([^()]*\))?)/g, '__i($1)');
    l = l.replace(/\((?:float|double)\)\s*/g, '');
    // pausing calls
    l = l.replace(/\bdelay\s*\(/g, 'yield __delay(').replace(/\bdelayMicroseconds\s*\(/g, 'yield __delayUs(');
    for (const g of gens) l = l.replace(new RegExp(`(?<![\\w.*]|function\\*?\\s{1,3})${g}\\s*\\(`, 'g'), `yield* ${g}(`);
    return l;
  });
  let js = out.join('\n');
  // infinite-loop guard: tick inside every loop body
  js = js.replace(/\bdo\s*\{/g, 'do { __tick();');
  js = injectLoopTicks(js);
  try {
    parse(js, { ecmaVersion: 2022, allowReturnOutsideFunction: true, sourceType: 'script' });
  } catch (e) {
    const err = e as SyntaxError & { loc?: { line: number } };
    return { ok: false, error: err.message.replace(/\s*\(\d+:\d+\)$/, ''), line: err.loc?.line };
  }
  return { ok: true, js };
}

function injectLoopTicks(js: string): string {
  // closing braces of do { ... } blocks: a `while (...);` right after one is a do-while, not a loop
  const doEnds = new Set<number>();
  for (const m of js.matchAll(/\bdo\s*\{/g)) {
    let i = m.index! + m[0].length, depth = 1;
    while (i < js.length && depth) { if (js[i] === '{') depth++; else if (js[i] === '}') depth--; i++; }
    doEnds.add(i - 1);
  }
  let out = '';
  const re = /\b(while|for)\s*\(/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(js))) {
    let k = m.index - 1;
    while (k >= 0 && /\s/.test(js[k])) k--;
    const isDoWhile = m[1] === 'while' && doEnds.has(k);
    let i = m.index + m[0].length, depth = 1;
    while (i < js.length && depth) { if (js[i] === '(') depth++; else if (js[i] === ')') depth--; i++; }
    let j = i;
    while (j < js.length && /\s/.test(js[j])) j++;
    out += js.slice(last, i);
    if (!isDoWhile && js[j] === '{') { out += js.slice(i, j + 1) + ' __tick();'; last = j + 1; }
    else if (!isDoWhile && js[j] === ';') { out += ' { __tick(); }'; last = j + 1; }
    else last = i;
    re.lastIndex = last;
  }
  return out + js.slice(last);
}

// ───────────────────────────── runtime ─────────────────────────────
export interface PinEvent { t: number; v: number }

/** What the page and lesson checks may read from a running board (the real Mcu or the isolated proxy). */
export interface McuView {
  pins: McuPins; serial: string[]; pinLog: Record<number, PinEvent[]>; reads: Record<number, number>; tone: Record<number, number>;
  txFlash: number; loaded: boolean; running: boolean; error: { msg: string; line?: number } | null; loopCount: number; t: number;
  isDriven(n: number): boolean;
}

/** Compile and guard a sketch without running it (safe on the page). */
export function checkSketch(src: string): CompileResult {
  const c = transpile(src);
  if (!c.ok) return c;
  const g = guardSketch(c.js!, Mcu.apiNames());
  return g.ok ? c : { ok: false, error: g.error, line: g.line };
}

export class Mcu {
  pins: McuPins = { mode: {}, out: {}, servo: {} };
  serial: string[] = [];
  serialCount = 0;
  private lineBuf = '';
  private gen: Generator<number, void, unknown> | null = null;
  private loopFn: (() => Generator<number, void, unknown>) | null = null;
  private setupFn: (() => Generator<number, void, unknown>) | null = null;
  private setupOrig: (() => Generator<number, void, unknown>) | null = null;
  private wakeAt = 0;
  private extraUs = 0;
  private ticks = 0;
  t = 0;
  loaded = false;
  running = false;
  error: { msg: string; line?: number } | null = null;
  pinLog: Record<number, PinEvent[]> = {};
  reads: Record<number, number> = {};
  tone: Record<number, number> = {};
  txFlash = 0;
  private res: SolveResult | null = null;
  private parts: Part[] = [];
  private pressed = new Set<string>();
  private damage: Record<string, Damage> = {};
  loopCount = 0;

  /** Names visible to a sketch (for the guard's identifier allowlist). */
  static apiNames(): string[] { return [...Object.keys(new Mcu().api()), '__k']; }

  load(src: string): CompileResult {
    const c = transpile(src);
    this.reset();
    if (!c.ok) { this.error = { msg: c.error!, line: c.line }; this.loaded = false; return c; }
    const api: Record<string, unknown> = { ...this.api(), __k: safeKey };
    const names = Object.keys(api);
    const g = guardSketch(c.js!, names);
    if (!g.ok) { this.error = { msg: g.error!, line: g.line }; this.loaded = false; return { ok: false, error: g.error, line: g.line }; }
    try {
      const factory = new Function(...names, `"use strict";\n${g.js}\nreturn { setup: typeof setup === 'function' ? setup : null, loop: typeof loop === 'function' ? loop : null };`);
      const fns = factory(...names.map(n => api[n]));
      if (!fns.setup || !fns.loop) throw new Error('A sketch needs both void setup() and void loop().');
      this.setupOrig = fns.setup; this.setupFn = fns.setup; this.loopFn = fns.loop;
      this.loaded = true; this.running = true;
      this.src = c.js!;
    } catch (e) {
      this.error = { msg: (e as Error).message, line: lineOf(e as Error) };
      this.loaded = false;
    }
    return c;
  }
  private src = '';
  /** Seeded PRNG (mulberry32). Like a real board, random() repeats the same sequence after every
   *  reset until randomSeed() is called; floating-input noise uses it too, so runs replay exactly. */
  private seed = 1;
  rand(): number {
    let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Power-cycle / reset button: pins go back to INPUT, the sketch restarts from setup(). */
  reset() {
    this.pins = { mode: {}, out: {}, servo: {} };
    this.serial = []; this.lineBuf = ''; this.gen = null; this.wakeAt = 0; this.extraUs = 0;
    this.error = null; this.pinLog = {}; this.reads = {}; this.tone = {}; this.loopCount = 0; this.seed = 1;
    this.setupFn = this.setupOrig; // a reset runs setup() again, like the real chip
    this.running = this.loaded;
  }

  /** Run the sketch up to sim time t (seconds) using the latest circuit solution for inputs. */
  tick(t: number, res: SolveResult | null, parts: Part[], pressed: Set<string>, damage: Record<string, Damage>, powered: boolean) {
    this.t = t; this.res = res; this.parts = parts; this.pressed = pressed; this.damage = damage;
    if (!this.loaded || !this.running || this.error) return;
    if (!powered) { this.reset(); this.running = true; this.wakeAt = t + 0.01; return; }
    if (t < this.wakeAt) return;
    let guard = 0;
    while (t >= this.wakeAt && guard++ < 50) {
      // resume at the exact virtual moment the delay ended (keeps millis()/blink timing exact)
      this.t = Math.max(this.wakeAt, t - 0.001);
      this.extraUs = 0; this.ticks = 0;
      try {
        if (!this.gen) {
          if (this.setupFn) { this.gen = this.setupFn(); this.setupFn = null; }
          else { this.gen = this.loopFn!(); this.loopCount++; }
        }
        const r = this.gen.next();
        if (r.done) { this.gen = null; this.wakeAt = this.t + Math.max(this.extraUs, 4) / 1e6; continue; }
        this.wakeAt = this.t + Math.max(0, r.value) / 1000 + this.extraUs / 1e6;
      } catch (e) {
        this.error = { msg: (e as Error).message, line: lineOf(e as Error) };
        this.running = false;
        break;
      }
    }
    this.t = t;
  }

  private now() { return this.t * 1000 + this.extraUs / 1000; }

  private setOut(pin: number, v: number) {
    if (this.pins.out[pin] === v) return;
    this.pins.out[pin] = v;
    (this.pinLog[pin] ??= []).push({ t: this.t + this.extraUs / 1e6, v });
    if (this.pinLog[pin].length > 40) this.pinLog[pin].shift();
  }

  private pinNum(p: unknown): number {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 19) throw new Error(`Pin ${String(p)} doesn't exist on an Uno (use 0–13 or A0–A5).`);
    return n;
  }

  /** Is this pin's net connected to anything that sets its voltage? (Otherwise it floats.) */
  isDriven(n: number): boolean { return pinDriven(n, this.pins.mode, this.parts, this.pressed, this.damage); }

  private volts(n: number): number | null {
    if (this.damage['uno:' + pinName(n)]) return null;
    const v = this.res?.mcu?.pinV[n];
    if (v === undefined || v === null || !this.isDriven(n)) return null;
    return v;
  }

  private api(): Record<string, unknown> {
    const self = this;
    const HIGH = 1, LOW = 0;
    const print = (x: unknown, fmt?: number) => {
      let s = typeof x === 'number' && fmt === 16 ? x.toString(16).toUpperCase() : typeof x === 'number' && fmt === 2 ? x.toString(2)
        : typeof x === 'number' && !Number.isInteger(x) ? x.toFixed(fmt ?? 2) : String(x);
      if (typeof x === 'boolean') s = x ? '1' : '0';
      self.lineBuf += s; self.txFlash = self.t;
    };
    const flush = () => { self.serial.push(self.lineBuf); self.lineBuf = ''; self.serialCount++; if (self.serial.length > 200) self.serial.shift(); };
    return {
      HIGH, LOW, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, LED_BUILTIN: 13,
      A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, DEC: 10, HEX: 16, BIN: 2,
      __i: (x: number) => (typeof x === 'number' ? Math.trunc(x) : x),
      __delay: (ms: number) => Math.max(0, Number(ms) || 0),
      __delayUs: (us: number) => { self.extraUs += Number(us) || 0; return 0; },
      __tick: () => {
        self.extraUs += 0.5;
        if (++self.ticks > 2_000_000) throw new Error('A loop ran 2,000,000 times without delay(): this looks like an infinite loop. Inputs only change between steps, so busy-waiting on digitalRead() never ends here. Use millis() or a state machine.');
      },
      pinMode: (p: number, m: number) => {
        const n = self.pinNum(p);
        self.pins.mode[n] = m === 1 ? 'out' : m === 2 ? 'pullup' : 'in';
        if (m === 1 && self.pins.out[n] === undefined) self.setOut(n, 0);
      },
      digitalWrite: (p: number, v: number) => {
        const n = self.pinNum(p);
        // On a real AVR, writing HIGH to an INPUT pin turns its pull-up on.
        if (self.pins.mode[n] !== 'out') { self.pins.mode[n] = v ? 'pullup' : 'in'; return; }
        self.setOut(n, v ? 255 : 0);
        delete self.tone[n];
      },
      digitalRead: (p: number) => {
        const n = self.pinNum(p);
        if (self.pins.mode[n] === 'out') return (self.pins.out[n] ?? 0) >= 128 ? 1 : 0;
        const v = self.volts(n);
        const r = v === null ? (self.rand() < 0.5 ? 1 : 0) : v >= 3.0 ? 1 : v <= 1.5 ? 0 : (self.rand() < 0.5 ? 1 : 0);
        self.reads[n] = r;
        return r;
      },
      analogRead: (p: number) => {
        let n = self.pinNum(p);
        if (n < 6) n += 14; // analogRead(0) means A0
        if (n < 14) throw new Error(`analogRead(${p}): only A0–A5 have the ADC.`);
        const v = self.volts(n);
        const r = v === null ? Math.round(300 + self.rand() * 420) : Math.max(0, Math.min(1023, Math.round((v / 5) * 1023)));
        self.reads[n] = r;
        return r;
      },
      analogWrite: (p: number, v: number) => {
        const n = self.pinNum(p);
        let d = Math.max(0, Math.min(255, Math.trunc(Number(v) || 0)));
        if (!PWM_PINS.includes(n)) d = d >= 128 ? 255 : 0; // non-PWM pin: just HIGH or LOW
        self.pins.mode[n] = 'out';
        self.setOut(n, d);
      },
      tone: (p: number, f: number) => { const n = self.pinNum(p); self.pins.mode[n] = 'out'; self.tone[n] = f; self.setOut(n, PWM_PINS.includes(n) ? 128 : 255); },
      noTone: (p: number) => { const n = self.pinNum(p); delete self.tone[n]; self.setOut(n, 0); },
      pulseIn: (p: number, level: number, timeout = 1000000) => {
        const n = self.pinNum(p);
        const pinStrip = 'uno:' + pinName(n);
        // Is an HC-SR04 ECHO wired to this pin, powered, and was its TRIG pulsed by an output pin just now?
        for (const s of self.parts.filter(q => q.kind === 'sonar')) {
          const S = s.pins.map(stripOf);
          if (!joined(self.parts, S[2], pinStrip, ['wire', 'resistor'])) continue;
          const powered = (self.res?.parts[s.id]?.v ?? 0) > 4.5;
          const trigPin = Object.keys(self.pins.mode).map(Number).find(k => self.pins.mode[k] === 'out' && joined(self.parts, S[1], 'uno:' + pinName(k), ['wire', 'resistor']));
          const recent = trigPin !== undefined && (self.pinLog[trigPin] ?? []).some(e => e.v >= 128 && self.t + self.extraUs / 1e6 - e.t < 0.05);
          if (!powered || !recent || level !== 1) break;
          const cm = Math.max(2, +s.props.cm);
          if (cm > 400) { self.extraUs += Math.min(timeout, 38000); return 0; } // nothing in range: the module times out
          const us = Math.round(cm * 58.3 * (1 + (self.rand() - 0.5) * 0.01));
          if (us > timeout) { self.extraUs += timeout; return 0; }
          self.extraUs += us + 450;
          return us;
        }
        self.extraUs += timeout; // nothing ever pulses: the call blocks for the whole timeout, like the real one
        return 0;
      },
      millis: () => Math.floor(self.now()),
      micros: () => Math.floor(self.now() * 1000),
      map: (x: number, a: number, b: number, c: number, d: number) => Math.trunc(((x - a) * (d - c)) / (b - a) + c),
      constrain: (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
      min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, pow: Math.pow, sin: Math.sin, cos: Math.cos,
      atan2: Math.atan2, round: Math.round, floor: Math.floor, ceil: Math.ceil, PI: Math.PI, HALF_PI: Math.PI / 2, TWO_PI: Math.PI * 2,
      acos: Math.acos, asin: Math.asin, atan: Math.atan, tan: Math.tan, log: Math.log, exp: Math.exp, sq: (x: number) => x * x,
      degrees: (r: number) => (r * 180) / Math.PI, radians: (d: number) => (d * Math.PI) / 180,
      bitRead: (x: number, n: number) => (x >> n) & 1, bitSet: (x: number, n: number) => x | (1 << n),
      bitClear: (x: number, n: number) => x & ~(1 << n), bitWrite: (x: number, n: number, b: number) => (b ? x | (1 << n) : x & ~(1 << n)),
      random: (a: number, b?: number) => (b === undefined ? Math.floor(self.rand() * a) : a + Math.floor(self.rand() * (b - a))),
      randomSeed: (x: number) => { self.seed = (Number(x) >>> 0) || 1; },
      Servo: class {
        pin = -1;
        us = 1500;
        attach(p: number, mn = 544, mx = 2400) { this.pin = self.pinNum(p); this.min = mn; this.max = mx; self.pins.mode[this.pin] = 'out'; this.writeMicroseconds(this.us); return 1; }
        min = 544; max = 2400;
        write(v: number) {
          // like the real library: values < 544 are angles, larger values are microseconds
          if (v < 544) { const a = Math.max(0, Math.min(180, Number(v) || 0)); this.writeMicroseconds(Math.round(this.min + ((this.max - this.min) * a) / 180)); }
          else this.writeMicroseconds(v);
        }
        writeMicroseconds(us: number) {
          this.us = Math.max(this.min, Math.min(this.max, Math.round(Number(us) || 1500)));
          if (this.pin < 0) return;
          self.pins.servo![this.pin] = this.us;
          self.setOut(this.pin, Math.max(1, Math.round((this.us / 20000) * 255))); // 50 Hz pulse train
        }
        read() { return Math.round(((this.us - this.min) * 180) / (this.max - this.min)); }
        readMicroseconds() { return this.us; }
        attached() { return this.pin >= 0; }
        detach() { if (this.pin >= 0) { delete self.pins.servo![this.pin]; self.setOut(this.pin, 0); } this.pin = -1; }
      },
      Serial: {
        begin: () => undefined,
        print: (x: unknown, f?: number) => print(x, f),
        println: (x: unknown = '', f?: number) => { print(x, f); flush(); },
        available: () => 0,
        read: () => -1,
      },
    };
  }

  pinMode(n: number) { return this.pins.mode[n] ?? 'in'; }
  get sourceLines() { return this.src.split('\n').length; }
}

/** Pure version of Mcu.isDriven, shared by the page and the isolated runtime. */
export function pinDriven(n: number, mode: McuPins['mode'], parts: Part[], pressed: Set<string>, damage: Record<string, Damage>): boolean {
  if (mode[n] === 'pullup' || mode[n] === 'out') return true;
  const start = 'uno:' + pinName(n);
  const sources = new Set(['uno:5V', 'uno:GND', 'uno:3V3']);
  for (const [k, m] of Object.entries(mode)) if (m !== 'in' && +k !== n) sources.add('uno:' + pinName(+k));
  parts.filter(p => p.kind === 'battery').forEach(b => b.pins.forEach(h => sources.add(stripOf(h))));
  const seen = new Set([start]);
  const q = [start];
  while (q.length) {
    const s = q.shift()!;
    if (sources.has(s)) return true;
    for (const p of parts) {
      if (damage[p.id]) continue;
      const conductive = ['wire', 'resistor', 'ldr', 'pot', 'fuse', 'led', 'diode', 'zener', 'buzzer', 'motor'].includes(p.kind)
        || (p.kind === 'switch' && +p.props.closed) || (p.kind === 'button' && pressed.has(p.id));
      if (!conductive) continue;
      const S = p.pins.map(stripOf);
      if (!S.includes(s)) continue;
      for (const x of S) if (!seen.has(x)) { seen.add(x); q.push(x); }
    }
  }
  return false;
}

function lineOf(e: Error): number | undefined {
  const m = e.stack?.match(/<anonymous>:(\d+):\d+/);
  return m ? Math.max(1, +m[1] - 3) : undefined; // Function() adds a 2-line header + our "use strict" line
}

/** Average period (ms) between rising edges on a pin, from the runtime's log. */
export function blinkPeriod(m: McuView, pin: number): number | null {
  const log = m.pinLog[pin] ?? [];
  const rises = log.filter((e, i) => i > 0 && e.v >= 128 && log[i - 1].v < 128).map(e => e.t);
  if (rises.length < 3) return null;
  const d = rises.slice(1).map((t, i) => t - rises[i]).slice(-4);
  return (d.reduce((a, b) => a + b, 0) / d.length) * 1000;
}

export const SKETCHES = {
  blink: `// Blink: the "hello world" of microcontrollers
void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}
`,
  empty: `void setup() {
  // runs once
}

void loop() {
  // runs forever
}
`,
};
