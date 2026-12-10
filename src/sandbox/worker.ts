// Entry point of the isolated sketch runtime. Bundled into a string at build time
// (vite.config.ts → virtual:sketch-runtime) and started as a blob Worker *inside* an opaque-origin
// sandboxed iframe, so learner code has no access to the app's storage, cookies, DOM or network.
import { handle, type ToRuntime } from './protocol';

const slots = new Map();
const post = (m: unknown) => (self as unknown as { postMessage: (m: unknown) => void }).postMessage(m);
self.onmessage = (e: MessageEvent<ToRuntime>) => {
  try { for (const r of handle(slots, e.data)) post(r); }
  catch (err) { post({ type: 'crash', msg: String((err as Error)?.message ?? err).slice(0, 300) }); }
};
post({ type: 'ready', v: 1 });
