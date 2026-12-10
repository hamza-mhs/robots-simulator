// Line transports for a HostSession: a real board over Web Serial, or the reference device running in
// the page ("Simulated board"). Both hand the session the same CLDP/1 text.
import { VirtualDevice } from './device';
import type { BoardManifest } from './manifests';

export interface Link {
  readonly kind: 'serial' | 'sim';
  write(line: string): void;
  onData: (chunk: string) => void;
  onClose: (why: string) => void;
  close(): Promise<void>;
}

// ---- Web Serial (Chrome/Edge on desktop; not in Safari, Firefox or on phones as of 2026) ------------
// Minimal typing: lib.dom does not include Web Serial.
interface SerialPortLike {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}
interface SerialLike extends EventTarget { requestPort(o?: object): Promise<SerialPortLike> }
const serialApi = () => (navigator as Navigator & { serial?: SerialLike }).serial;

export type SerialSupport = { ok: true } | { ok: false; why: string };
export function serialSupport(): SerialSupport {
  if (typeof navigator === 'undefined') return { ok: false, why: 'No browser.' };
  if (!window.isSecureContext) return { ok: false, why: 'USB access needs a secure page (https:// or localhost).' };
  if (!serialApi()) return { ok: false, why: 'This browser can\'t talk to USB serial devices. Use Chrome or Edge on a computer; Safari, Firefox and phone browsers don\'t support Web Serial.' };
  if (window.self !== window.top) return { ok: false, why: 'USB access isn\'t allowed inside an embedded frame. Open CircuitLab in its own tab.' };
  return { ok: true };
}

/** Must be called from a click: the browser only shows its port picker in response to a user gesture. */
export async function openSerial(baudRate: number): Promise<Link> {
  const api = serialApi();
  if (!api) throw new Error('Web Serial is not available.');
  const port = await api.requestPort({}); // throws NotFoundError if the user cancels the picker
  await port.open({ baudRate });
  const enc = new TextEncoder();
  const writer = port.writable!.getWriter();
  const reader = port.readable!.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
  let closed = false;
  const link: Link = {
    kind: 'serial',
    write: line => { if (!closed) void writer.write(enc.encode(line)).catch(() => {}); },
    onData: () => {}, onClose: () => {},
    close: async () => {
      if (closed) return; closed = true;
      api.removeEventListener('disconnect', onDisc);
      try { await reader.cancel(); } catch { /* already gone */ }
      try { writer.releaseLock(); } catch { /* */ }
      try { await port.close(); } catch { /* unplugged */ }
    },
  };
  // the spec fires 'disconnect' at the port and it bubbles to navigator.serial, so target is the port
  const onDisc = (e: Event) => { if ((e.target as unknown) === port) { void link.close(); link.onClose('The board was unplugged.'); } };
  api.addEventListener('disconnect', onDisc);
  void (async () => {
    try {
      for (;;) { const { value, done } = await reader.read(); if (done) break; if (value) link.onData(value); }
    } catch { /* device lost */ }
    if (!closed) { await link.close(); link.onClose('The connection to the board was lost.'); }
  })();
  return link;
}

// ---- Simulated board -----------------------------------------------------------------------------
export interface SimBoard extends Link {
  dev: VirtualDevice;
  env: { lux: number };
  /** simulate the USB cable being pulled: the device stops hearing the host but keeps running */
  cut(): void;
}
export function openSim(m: BoardManifest, onBoot = 600): SimBoard {
  const env = { lux: 100 };
  let cut = false, closed = false, booted = false;
  const t0 = performance.now();
  const sim: SimBoard = {
    kind: 'sim', env,
    dev: null as unknown as VirtualDevice,
    write: line => { if (!cut && !closed && booted) setTimeout(() => sim.dev.feed(line), 2); },
    onData: () => {}, onClose: () => {},
    cut: () => { cut = true; },
    close: async () => { closed = true; clearInterval(timer); },
  };
  sim.dev = new VirtualDevice(
    { dev: 'SIM-000001', board: m.board, fw: m.fwPrefix + '0-sim', caps: m.caps, read: (pin) => Math.max(0, Math.min(1023, m.model(pin, env) + Math.round((Math.random() - 0.5) * 3))) },
    line => { if (!cut && !closed) setTimeout(() => sim.onData(line), 2); },
  );
  // like a real Uno, it resets when the port opens and says hello after its bootloader
  const bootAt = setTimeout(() => { booted = true; sim.dev.boot(Math.round(performance.now() - t0)); }, onBoot);
  const timer = setInterval(() => { if (!closed && booted) sim.dev.tick(Math.round(performance.now() - t0)); }, 10);
  const close = sim.close;
  sim.close = async () => { clearTimeout(bootAt); await close(); };
  return sim;
}
