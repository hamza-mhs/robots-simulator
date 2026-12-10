// CircuitLab hardware relay: lets a phone watch, or (if the desktop allows) control, a board that is
// plugged into a desktop browser. It is a dumb, strict switchboard:
//
//   - the desktop ("host") opens a room and gets a 6-digit code, valid once, for 60 s;
//   - a phone ("guest") presents the code; the code is spent at that moment, whatever happens next;
//   - the person at the desktop sees the guest's name and accepts as "view" or "control", or rejects;
//   - guests only ever reach their own room's host; viewers cannot send commands; one controller at a time;
//   - messages are small JSON (≤ 1 KB), rate-limited per connection, and idle connections expire;
//   - only listed web origins may connect.
//
// The relay never talks to hardware and never decides what is safe. The desktop does: it checks every
// guest command against the board's declared pins, never accepts ARM from a guest, and stops the outputs
// if the controller's heartbeat stops (see src/hardware/ShareControl.tsx).
//
// Run:  RELAY_ORIGINS=https://your.app.example node server/relay/relay.mjs   (PORT defaults to 8787)
// Put it behind TLS (wss://) in production; browsers on https pages refuse plain ws://.
import { WebSocketServer } from 'ws';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const LIMITS = {
  maxBytes: 1024,
  codeTtlMs: 60_000,
  idleMs: 120_000,
  msgsPerSec: 40,        // per connection; telemetry from the host is 10–20/s
  burst: 80,
  joinFailsPerMin: 5,    // per IP: wrong or expired codes
  maxRooms: 500,
  maxGuests: 4,
};

/**
 * @param {{ port?: number, origins: string[], now?: () => number, log?: (s: string) => void }} opts
 */
export function createRelay(opts) {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? (() => {});
  const origins = new Set(opts.origins);
  /** code → room (only while the code is unspent) */
  const codes = new Map();
  const rooms = new Set();
  /** ip → timestamps of failed joins */
  const fails = new Map();
  let nextId = 1;
  const conns = new Set();

  const wss = new WebSocketServer({
    port: opts.port ?? 8787,
    maxPayload: LIMITS.maxBytes,
    verifyClient: ({ origin }, cb) => (origins.has(origin) ? cb(true) : cb(false, 403, 'origin not allowed')),
  });

  const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const str = (v, max) => typeof v === 'string' && v.length <= max ? v : null;

  function closeRoom(room, why) {
    if (!rooms.delete(room)) return;
    if (room.code) codes.delete(room.code);
    for (const g of room.guests.values()) { send(g.ws, { t: 'closed', why }); g.ws.close(1000); }
    room.guests.clear();
    log(`room ${room.id} closed: ${why}`);
  }

  function newCode(room) {
    if (room.code) codes.delete(room.code);
    let c;
    do c = String(randomInt(0, 1_000_000)).padStart(6, '0'); while (codes.has(c));
    room.code = c; room.codeExp = now() + LIMITS.codeTtlMs;
    codes.set(c, room);
    return c;
  }

  wss.on('connection', (ws, req) => {
    const ip = req.socket.remoteAddress ?? '?';
    const conn = { id: nextId++, ws, role: null, room: null, guest: null, tokens: LIMITS.burst, last: now(), seen: now() };
    conns.add(conn);

    ws.on('message', (data, isBinary) => {
      // token bucket
      const t = now();
      conn.tokens = Math.min(LIMITS.burst, conn.tokens + ((t - conn.last) / 1000) * LIMITS.msgsPerSec);
      conn.last = t; conn.seen = t;
      if (conn.tokens < 1) { send(ws, { t: 'error', code: 'rate' }); if (conn.tokens < -LIMITS.burst) ws.close(1008, 'rate'); conn.tokens -= 1; return; }
      conn.tokens -= 1;
      if (isBinary) { ws.close(1003, 'text only'); return; }
      let m;
      try { m = JSON.parse(data.toString()); } catch { send(ws, { t: 'error', code: 'json' }); return; }
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') { send(ws, { t: 'error', code: 'shape' }); return; }
      handle(conn, m, ip);
    });
    ws.on('close', () => {
      conns.delete(conn);
      if (conn.role === 'host' && conn.room) closeRoom(conn.room, 'The desktop left.');
      if (conn.role === 'guest' && conn.room) {
        const r = conn.room; r.guests.delete(conn.id);
        send(r.host.ws, { t: 'left', gid: conn.id });
      }
    });
    ws.on('error', () => {});
  });

  function handle(conn, m, ip) {
    const { ws } = conn;
    // ---- host ----
    if (m.t === 'host' && !conn.role) {
      if (rooms.size >= LIMITS.maxRooms) { send(ws, { t: 'error', code: 'busy' }); ws.close(1013); return; }
      const room = { id: conn.id, host: conn, guests: new Map(), code: null, codeExp: 0 };
      rooms.add(room); conn.role = 'host'; conn.room = room;
      send(ws, { t: 'room', code: newCode(room), ttl: LIMITS.codeTtlMs });
      return;
    }
    if (conn.role === 'host') {
      const room = conn.room;
      if (m.t === 'code') { send(ws, { t: 'room', code: newCode(room), ttl: LIMITS.codeTtlMs }); return; }
      const g = typeof m.gid === 'number' ? room.guests.get(m.gid) : undefined;
      if (m.t === 'accept' && g && g.role === 'pending' && (m.role === 'view' || m.role === 'control')) {
        if (m.role === 'control' && [...room.guests.values()].some(x => x.role === 'control')) { send(ws, { t: 'error', code: 'one-controller' }); return; }
        g.role = m.role; send(g.ws, { t: 'joined', role: m.role }); return;
      }
      if ((m.t === 'reject' || m.t === 'kick') && g) { send(g.ws, { t: m.t === 'reject' ? 'rejected' : 'closed', why: 'The desktop ended your access.' }); room.guests.delete(g.id); g.ws.close(1000); return; }
      if (m.t === 'role' && g && g.role !== 'pending' && (m.role === 'view' || m.role === 'control')) {
        if (m.role === 'control' && [...room.guests.values()].some(x => x.role === 'control' && x !== g)) { send(ws, { t: 'error', code: 'one-controller' }); return; }
        g.role = m.role; send(g.ws, { t: 'joined', role: m.role }); return;
      }
      if (m.t === 'state' && m.data && typeof m.data === 'object') {
        for (const x of room.guests.values()) if (x.role === 'view' || x.role === 'control') send(x.ws, { t: 'state', data: m.data });
        return;
      }
      if (m.t === 'ping') { send(ws, { t: 'pong' }); return; }
      send(ws, { t: 'error', code: 'unknown' });
      return;
    }
    // ---- guest ----
    if (m.t === 'join' && !conn.role) {
      const recent = (fails.get(ip) ?? []).filter(x => now() - x < 60_000);
      if (recent.length >= LIMITS.joinFailsPerMin) { send(ws, { t: 'error', code: 'slow-down' }); ws.close(1008); return; }
      const code = str(m.code, 6), name = str(m.name, 24);
      const room = code ? codes.get(code) : undefined;
      if (!room || !name || !/^\d{6}$/.test(code) || now() > room.codeExp) {
        recent.push(now()); fails.set(ip, recent);
        send(ws, { t: 'error', code: 'bad-code' }); ws.close(1008); return;
      }
      codes.delete(code); room.code = null; // single use
      if (room.guests.size >= LIMITS.maxGuests) { send(ws, { t: 'error', code: 'full' }); ws.close(1013); return; }
      conn.role = 'guest'; conn.room = room;
      conn.guest = { id: conn.id, ws, role: 'pending', name };
      room.guests.set(conn.id, conn.guest);
      send(room.host.ws, { t: 'request', gid: conn.id, name: name.replace(/[^\p{L}\p{N} ._'-]/gu, '') });
      send(ws, { t: 'pending' });
      return;
    }
    if (conn.role === 'guest') {
      const g = conn.guest, room = conn.room;
      if (g.role === 'pending') { send(ws, { t: 'error', code: 'pending' }); return; }
      if (m.t === 'hb') { send(room.host.ws, { t: 'hb', gid: g.id }); return; }
      if (m.t === 'cmd') {
        if (g.role !== 'control') { send(ws, { t: 'error', code: 'view-only' }); return; }
        const op = str(m.op, 8), pin = m.pin === undefined ? undefined : str(m.pin, 4), val = m.val === undefined ? undefined : m.val;
        if (!op || (val !== undefined && !(Number.isInteger(val) && val >= 0 && val <= 9999))) { send(ws, { t: 'error', code: 'shape' }); return; }
        send(room.host.ws, { t: 'cmd', gid: g.id, op, pin, val });
        return;
      }
      send(ws, { t: 'error', code: 'unknown' });
      return;
    }
    send(ws, { t: 'error', code: 'unknown' });
  }

  // expiry sweep: unspent codes, idle connections
  const sweep = setInterval(() => {
    const t = now();
    for (const [c, room] of codes) if (t > room.codeExp) { codes.delete(c); room.code = null; send(room.host.ws, { t: 'code-expired' }); }
    for (const c of conns) if (t - c.seen > LIMITS.idleMs) c.ws.close(1001, 'idle');
  }, 1000);
  return {
    wss,
    get port() { return wss.address().port; },
    rooms: () => rooms.size,
    close: () => new Promise(res => { clearInterval(sweep); for (const c of wss.clients) c.terminate(); wss.close(() => res()); }),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const origins = (process.env.RELAY_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (!origins.length) { console.error('Set RELAY_ORIGINS to the web origin(s) allowed to connect, e.g. https://circuitlab.example'); process.exit(1); }
  const r = createRelay({ port: Number(process.env.PORT ?? 8787), origins, log: s => console.log(new Date().toISOString(), s) });
  r.wss.on('listening', () => console.log(`relay listening on :${r.port} for ${origins.join(', ')}`));
}
