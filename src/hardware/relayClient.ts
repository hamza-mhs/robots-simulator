// Browser side of the relay (server/relay/relay.mjs). Only used when VITE_RELAY_URL is set at build
// time; without it the app never opens a socket to anything for hardware.
export const RELAY_URL = (import.meta.env.VITE_RELAY_URL as string | undefined) ?? '';
export const relayConfigured = () => /^wss?:\/\//.test(RELAY_URL);

type Msg = { t: string; [k: string]: unknown };
export type GuestRole = 'pending' | 'view' | 'control';
export interface GuestInfo { gid: number; name: string; role: GuestRole; lastHb: number }
/** What the desktop shares with guests, about 10 times a second. */
export interface SharedState { dev: string; sim: boolean; armed: boolean; a0: number | null; led: number; servo: number | null }
export const GUEST_HB_MS = 400, CONTROLLER_LOST_MS = 1200;

function open(url: string, onMsg: (m: Msg) => void, onClose: (why: string) => void): WebSocket {
  const ws = new WebSocket(url);
  ws.onmessage = e => { try { const m = JSON.parse(String(e.data)); if (m && typeof m.t === 'string') onMsg(m); } catch { /* ignore */ } };
  ws.onclose = e => onClose(e.code === 1008 ? 'refused' : e.code === 1001 ? 'idle' : 'closed');
  return ws;
}

export class RelayHost {
  code = ''; codeExp = 0;
  guests = new Map<number, GuestInfo>();
  private ws: WebSocket;
  private ev: { change: () => void; cmd: (g: GuestInfo, op: string, pin?: string, val?: number) => void; closed: (why: string) => void };
  constructor(ev: RelayHost['ev']) {
    this.ev = ev;
    this.ws = open(RELAY_URL, m => this.on(m), why => ev.closed(why));
    this.ws.onopen = () => this.send({ t: 'host' });
  }
  private send(m: object) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  private on(m: Msg) {
    if (m.t === 'room') { this.code = String(m.code); this.codeExp = Date.now() + Number(m.ttl); }
    else if (m.t === 'code-expired') { this.code = ''; }
    else if (m.t === 'request') { this.code = ''; this.guests.set(Number(m.gid), { gid: Number(m.gid), name: String(m.name), role: 'pending', lastHb: Date.now() }); }
    else if (m.t === 'left') this.guests.delete(Number(m.gid));
    else if (m.t === 'hb') { const g = this.guests.get(Number(m.gid)); if (g) g.lastHb = Date.now(); return; }
    else if (m.t === 'cmd') {
      const g = this.guests.get(Number(m.gid));
      if (g && g.role === 'control') this.ev.cmd(g, String(m.op), typeof m.pin === 'string' ? m.pin : undefined, typeof m.val === 'number' ? m.val : undefined);
      return;
    }
    this.ev.change();
  }
  newCode() { this.send({ t: 'code' }); }
  accept(gid: number, role: 'view' | 'control') { const g = this.guests.get(gid); if (g) { g.role = role; g.lastHb = Date.now(); this.send({ t: 'accept', gid, role }); this.ev.change(); } }
  setRole(gid: number, role: 'view' | 'control') { const g = this.guests.get(gid); if (g) { g.role = role; this.send({ t: 'role', gid, role }); this.ev.change(); } }
  reject(gid: number) { this.guests.delete(gid); this.send({ t: 'reject', gid }); this.ev.change(); }
  kick(gid: number) { this.guests.delete(gid); this.send({ t: 'kick', gid }); this.ev.change(); }
  share(s: SharedState) { if ([...this.guests.values()].some(g => g.role !== 'pending')) this.send({ t: 'state', data: s }); }
  close() { this.ws.close(); }
}

export class RelayGuest {
  role: GuestRole | 'connecting' | 'ended' = 'connecting';
  state: SharedState | null = null;
  stateAt = 0;
  private ws: WebSocket;
  private hb: ReturnType<typeof setInterval> | null = null;
  private ev: { change: () => void; ended: (why: string) => void };
  constructor(code: string, name: string, ev: RelayGuest['ev']) {
    this.ev = ev;
    this.ws = open(RELAY_URL, m => this.on(m), why => { this.stopHb(); if (this.role !== 'ended') { this.role = 'ended'; ev.ended(why); } });
    this.ws.onopen = () => this.send({ t: 'join', code, name });
  }
  private send(m: object) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  private stopHb() { if (this.hb) { clearInterval(this.hb); this.hb = null; } }
  private on(m: Msg) {
    if (m.t === 'pending') this.role = 'pending';
    else if (m.t === 'joined') { this.role = m.role === 'control' ? 'control' : 'view'; if (!this.hb) this.hb = setInterval(() => this.send({ t: 'hb' }), GUEST_HB_MS); }
    else if (m.t === 'state') { this.state = m.data as SharedState; this.stateAt = Date.now(); }
    else if (m.t === 'rejected' || m.t === 'closed') { this.role = 'ended'; this.stopHb(); this.ev.ended(String(m.why ?? 'ended')); return; }
    else if (m.t === 'error') {
      if (m.code === 'bad-code') { this.role = 'ended'; this.ev.ended('That code is wrong, used or expired. Ask for a new one.'); return; }
      if (m.code === 'slow-down') { this.role = 'ended'; this.ev.ended('Too many wrong codes. Wait a minute and try again.'); return; }
    }
    this.ev.change();
  }
  cmd(op: 'set' | 'servo' | 'stop', pin?: string, val?: number) { this.send({ t: 'cmd', op, pin, val }); }
  close() { this.stopHb(); this.role = 'ended'; this.ws.close(); }
}
