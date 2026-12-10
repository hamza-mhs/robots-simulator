/**
 * Phone remote ↔ simulation bus. Messages ride on the Vite dev server's websocket (see `clRemoteRelay` in vite.config.ts),
 * so it works when the app runs from `npm run remote` and a phone on the same Wi-Fi opens #/remote.
 * The single-file build has no server, so `remoteAvailable()` is false there.
 */
export type RemoteMsg =
  | { kind: 'drive'; v: number; w: number }
  | { kind: 'act'; id: string }
  | { kind: 'head'; pan: number; tilt: number; manual: boolean }
  | { kind: 'laser'; arm?: boolean; fire?: boolean }
  | { kind: 'toggle'; id: string; on: boolean }
  | { kind: 'hello' }
  | { kind: 'telemetry'; robot: string; x: number; z: number; hdg: number; status: string; lines: string[] };
type Env = RemoteMsg & { from: 'phone' | 'sim' };

export const remote = {
  v: 0, w: 0, driveAt: -1e9, last: -1e9,
  pulses: {} as Record<string, number>,
  head: { pan: 0, tilt: 0, manual: false, at: -1e9 },
  arm: false, fire: 0,
  toggles: {} as Record<string, boolean>,
  /** true while the phone has sent anything in the last 2.5 s */
  connected: () => performance.now() - remote.last < 2500,
  /** joystick values, zeroed if the phone stopped sending (finger lifted, screen locked, Wi-Fi drop) */
  drive: () => (performance.now() - remote.driveAt < 600 ? { v: remote.v, w: remote.w } : { v: 0, w: 0 }),
};
const listeners = new Set<(m: Env) => void>();
export const remoteAvailable = () => !!import.meta.hot;
export function remoteSend(msg: RemoteMsg, from: 'phone' | 'sim') { import.meta.hot?.send('cl:remote', { ...msg, from }); }
export function onRemote(f: (m: Env) => void) { listeners.add(f); return () => { listeners.delete(f); }; }

if (import.meta.hot) {
  import.meta.hot.on('cl:remote', (m: Env) => {
    listeners.forEach(f => f(m));
    if (m.from !== 'phone') return;
    remote.last = performance.now();
    switch (m.kind) {
      case 'drive': remote.v = Math.max(-1, Math.min(1, m.v)); remote.w = Math.max(-1, Math.min(1, m.w)); remote.driveAt = performance.now(); break;
      case 'act': remote.pulses[m.id] = (remote.pulses[m.id] ?? 0) + 1; break;
      case 'head': remote.head = { pan: m.pan, tilt: m.tilt, manual: m.manual, at: performance.now() }; break;
      case 'laser': if (m.arm !== undefined) remote.arm = m.arm; if (m.fire) remote.fire++; break;
      case 'toggle': remote.toggles[m.id] = m.on; break;
    }
  });
}
