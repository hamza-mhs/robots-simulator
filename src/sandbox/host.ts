// Page side of sketch isolation.
//
// One hidden <iframe sandbox="allow-scripts"> with a srcdoc document has an *opaque* origin: it
// cannot read this app's localStorage, IndexedDB or cookies, cannot touch the parent DOM, and its
// Content-Security-Policy forbids every network request. Inside it, the sketch runtime runs in a
// blob Worker, so a sketch that never returns can be killed (watchdog) without freezing the page.
// The page talks to it only through postMessage, checks every message's source, and sanitises
// every value before use (protocol.ts).
import { checkSketch, pinDriven, type CompileResult, type McuView, type PinEvent } from '../engine/mcu';
import type { Part } from '../engine/parts';
import type { Damage, McuPins, SolveResult } from '../engine/solver';
import { sanitizeSnapshot, type FromRuntime, type ToRuntime } from './protocol';

export const HANG_MS = 1500;

const BOOT = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'; img-src 'none'; style-src 'none'; form-action 'none'; base-uri 'none'">
<script>
(function () {
  var runtime = null, w = null, pending = 0, since = 0, inline = null;
  function toParent(m) { parent.postMessage(m, '*'); }
  function start() {
    pending = 0;
    try {
      var url = URL.createObjectURL(new Blob([runtime], { type: 'text/javascript' }));
      w = new Worker(url);
      w.onmessage = function (e) { var t = e.data && e.data.type; if (t === 'state' || t === 'loaded') pending = Math.max(0, pending - 1); toParent(e.data); };
      w.onerror = function (e) { e.preventDefault(); toParent({ type: 'crash', msg: String(e.message || 'runtime error').slice(0, 300) }); };
    } catch (err) {
      // No workers in this browser's sandbox: run in this isolated document instead (no watchdog).
      w = null;
      var shim = { postMessage: toParent, onmessage: null };
      new Function('self', runtime)(shim);
      inline = shim;
    }
  }
  addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var m = e.data;
    if (m && m.type === 'boot' && typeof m.runtime === 'string' && runtime === null) { runtime = m.runtime; start(); return; }
    if (!m || (m.type !== 'frame' && m.type !== 'load' && m.type !== 'reset' && m.type !== 'dispose')) return;
    if (w) { if (m.type !== 'dispose') { if (pending === 0) since = performance.now(); pending++; } w.postMessage(m); }
    else if (inline && inline.onmessage) inline.onmessage({ data: m });
  });
  setInterval(function () {
    if (w && pending > 0 && performance.now() - since > ${HANG_MS}) { w.terminate(); w = null; toParent({ type: 'hung' }); start(); }
  }, 250);
})();
</script>`;

class Host {
  private frame: HTMLIFrameElement | null = null;
  private ready = false;
  private queue: ToRuntime[] = [];
  readonly proxies = new Map<number, McuProxy>();
  private ensure() {
    if (this.frame || typeof document === 'undefined') return;
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('aria-hidden', 'true');
    f.title = 'Sketch runtime';
    f.tabIndex = -1;
    f.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
    f.srcdoc = BOOT;
    // the runtime's code (~150 kB) loads only when a board first needs it
    const runtime = import('virtual:sketch-runtime').then(m => m.default);
    f.addEventListener('load', () => { void runtime.then(code => f.contentWindow?.postMessage({ type: 'boot', runtime: code }, '*')); });
    window.addEventListener('message', this.onMessage);
    document.body.appendChild(f);
    this.frame = f;
  }
  private onMessage = (e: MessageEvent) => {
    if (!this.frame || e.source !== this.frame.contentWindow) return; // only our runtime
    const m = e.data as FromRuntime;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ready') {
      this.ready = true;
      const q = this.queue; this.queue = [];
      q.forEach(x => this.post(x));
      // a restarted runtime has lost every program: ask live boards to upload again
      this.proxies.forEach(p => p.runtimeRestarted());
      return;
    }
    if (m.type === 'hung') { this.ready = false; this.proxies.forEach(p => p.hung()); return; }
    if (m.type === 'crash') { this.proxies.forEach(p => p.crashed(String(m.msg ?? ''))); return; }
    if ((m.type === 'state' || m.type === 'loaded') && typeof m.id === 'number') this.proxies.get(m.id)?.receive(m);
  };
  private post(m: ToRuntime) { this.frame?.contentWindow?.postMessage(m, '*'); }
  send(m: ToRuntime) {
    this.ensure();
    if (this.ready) this.post(m);
    else if (m.type !== 'frame') { this.queue.push(m); if (this.queue.length > 50) this.queue.shift(); }
  }
}
let host: Host | null = null;
const getHost = () => (host ??= new Host());

let nextId = 1;

/** The running board as the page sees it. Same surface as Mcu, but the sketch runs isolated. */
export class McuProxy implements McuView {
  readonly id = nextId++;
  pins: McuPins = { mode: {}, out: {}, servo: {} };
  serial: string[] = [];
  pinLog: Record<number, PinEvent[]> = {};
  reads: Record<number, number> = {};
  tone: Record<number, number> = {};
  txFlash = 0;
  loaded = false;
  running = false;
  error: { msg: string; line?: number } | null = null;
  loopCount = 0;
  t = 0;
  private src = '';
  private seq = 0;
  private minSeq = 0;
  private inflight = false;
  private sentAt = 0;
  private partsSent: Part[] | null = null;
  private parts: Part[] = [];
  private pressed = new Set<string>();
  private damage: Record<string, Damage> = {};

  constructor() { getHost().proxies.set(this.id, this); }
  /** (Re)connect after a dispose, e.g. React StrictMode's mount → unmount → mount in development. */
  attach() {
    if (getHost().proxies.get(this.id) === this) return;
    getHost().proxies.set(this.id, this);
    this.partsSent = null; this.inflight = false;
    if (this.loaded && !this.error && this.src) getHost().send({ type: 'load', v: 1, id: this.id, src: this.src });
  }
  dispose() { getHost().send({ type: 'dispose', v: 1, id: this.id }); getHost().proxies.delete(this.id); }

  private clear() {
    this.pins = { mode: {}, out: {}, servo: {} };
    this.serial = []; this.pinLog = {}; this.reads = {}; this.tone = {}; this.loopCount = 0; this.error = null;
    this.minSeq = this.seq + 1; this.inflight = false;
  }
  load(src: string): CompileResult {
    this.clear();
    const c = checkSketch(src); // parse + guard only; nothing runs on the page
    if (!c.ok) { this.error = { msg: c.error!, line: c.line }; this.loaded = false; this.running = false; return c; }
    this.src = src; this.loaded = true; this.running = true; this.partsSent = null;
    getHost().send({ type: 'load', v: 1, id: this.id, src });
    return c;
  }
  reset() {
    this.clear(); this.running = this.loaded;
    getHost().send({ type: 'reset', v: 1, id: this.id });
  }
  isDriven(n: number) { return pinDriven(n, this.pins.mode, this.parts, this.pressed, this.damage); }

  /** Send the circuit inputs for the next `steps` × `dt` window. Pins in this object are what the circuit uses meanwhile. */
  frame(t0: number, steps: number, dt: number, res: SolveResult | null, parts: Part[], pressed: Set<string>, damage: Record<string, Damage>, powered: boolean) {
    this.parts = parts; this.pressed = pressed; this.damage = damage;
    if (!this.loaded || this.error) return;
    const now = performance.now();
    if (this.inflight && now - this.sentAt < 500) return; // runtime busy: skip a frame, the sketch catches up next time
    const partV: Record<string, number> = {};
    for (const p of parts) if (p.kind === 'sonar') partV[p.id] = res?.parts[p.id]?.v ?? 0;
    const msg: ToRuntime = {
      type: 'frame', v: 1, id: this.id, seq: ++this.seq, t0, dt, steps, powered,
      pinV: Array.from({ length: 20 }, (_, n) => res?.mcu?.pinV[n] ?? null),
      partV, pressed: [...pressed], damage: Object.keys(damage).filter(k => damage[k]),
    };
    if (parts !== this.partsSent) { msg.parts = parts; this.partsSent = parts; }
    this.inflight = true; this.sentAt = now;
    getHost().send(msg);
  }

  receive(m: FromRuntime) {
    if (m.type === 'loaded') {
      if (!m.ok) { this.error = { msg: String(m.error ?? 'The sketch could not start.').slice(0, 600), line: typeof m.line === 'number' ? m.line : undefined }; this.loaded = false; this.running = false; }
      return;
    }
    if (m.type !== 'state') return;
    if (m.seq >= 0 && m.seq === this.seq) this.inflight = false;
    if (m.seq < this.minSeq) return; // from before the last upload/reset
    const s = sanitizeSnapshot(m.s);
    if (!s) return;
    this.pins = s.pins; this.reads = s.reads; this.tone = s.tone; this.txFlash = s.txFlash;
    this.running = s.running; this.loopCount = s.loopCount; this.t = s.t;
    if (s.error && !this.error) this.error = s.error;
    if (s.serial) this.serial = s.serial;
    if (s.pinLog) this.pinLog = s.pinLog;
  }
  hung() {
    if (!this.loaded) return;
    this.inflight = false;
    this.error = { msg: `The sketch stopped responding for ${HANG_MS / 1000} s, so it was stopped. A function that calls itself over and over, or a huge calculation with no delay(), can do this. Fix it and upload again.` };
    this.running = false;
  }
  crashed(msg: string) { if (this.loaded && !this.error) { this.error = { msg: 'The sketch runtime failed: ' + msg.slice(0, 200) }; this.running = false; } }
  runtimeRestarted() { this.partsSent = null; if (this.loaded && !this.error && this.src) getHost().send({ type: 'load', v: 1, id: this.id, src: this.src }); }
}
