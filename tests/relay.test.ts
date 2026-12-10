// The relay (server/relay/relay.mjs) over real WebSockets on localhost.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
// @ts-expect-error plain JS module without types
import { createRelay, LIMITS } from '../server/relay/relay.mjs';

const ORIGIN = 'https://app.test';
let relay: { port: number; close(): Promise<void>; rooms(): number };
let clock = 1_000_000;
beforeEach(async () => {
  clock = 1_000_000;
  relay = createRelay({ port: 0, origins: [ORIGIN], now: () => clock });
  await new Promise(r => (relay as unknown as { wss: { once(e: string, f: () => void): void } }).wss.once('listening', r));
});
afterEach(async () => { await relay.close(); });

type Msg = Record<string, unknown> & { t: string };
function client(origin = ORIGIN) {
  const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`, { origin });
  const inbox: Msg[] = [];
  const waiters: ((m: Msg) => void)[] = [];
  let closed: number | null = null;
  ws.on('message', d => { const m = JSON.parse(d.toString()); const w = waiters.shift(); if (w) w(m); else inbox.push(m); });
  ws.on('close', code => { closed = code; });
  ws.on('error', () => {});
  return {
    ws,
    open: () => new Promise<void>((res, rej) => { ws.once('open', () => res()); ws.once('unexpected-response', (_r, res2) => rej(new Error('HTTP ' + res2.statusCode))); ws.once('error', rej); }),
    send: (m: object) => ws.send(JSON.stringify(m)),
    next: (ms = 1000) => new Promise<Msg>((res, rej) => { const m = inbox.shift(); if (m) return res(m); const to = setTimeout(() => rej(new Error('no message')), ms); waiters.push(x => { clearTimeout(to); res(x); }); }),
    quiet: (ms = 150) => new Promise<Msg | null>(res => { setTimeout(() => res(inbox.shift() ?? null), ms); }),
    get closed() { return closed; },
    closedSoon: () => new Promise<number>(res => { if (closed !== null) res(closed); else ws.once('close', c => res(c)); }),
  };
}
async function pair(role: 'view' | 'control' = 'control') {
  const host = client(); await host.open();
  host.send({ t: 'host' });
  const room = await host.next();
  const guest = client(); await guest.open();
  guest.send({ t: 'join', code: room.code, name: 'Ali phone' });
  expect(await guest.next()).toEqual({ t: 'pending' });
  const req = await host.next();
  expect(req).toMatchObject({ t: 'request', name: 'Ali phone' });
  host.send({ t: 'accept', gid: req.gid, role });
  expect(await guest.next()).toEqual({ t: 'joined', role });
  return { host, guest, gid: req.gid as number, code: room.code as string };
}

describe('relay', () => {
  it('refuses web origins that are not listed', async () => {
    await expect(client('https://evil.test').open()).rejects.toThrow(/403/);
  });
  it('pairs with a 6-digit code that the desktop must accept', async () => {
    const { code } = await pair();
    expect(code).toMatch(/^\d{6}$/);
  });
  it('a code works once', async () => {
    const { code } = await pair();
    const g2 = client(); await g2.open();
    g2.send({ t: 'join', code, name: 'Other' });
    expect(await g2.next()).toEqual({ t: 'error', code: 'bad-code' });
    expect(await g2.closedSoon()).toBe(1008);
  });
  it('a code expires after 60 s', async () => {
    const host = client(); await host.open(); host.send({ t: 'host' });
    const { code } = await host.next();
    clock += LIMITS.codeTtlMs + 1;
    const g = client(); await g.open();
    g.send({ t: 'join', code, name: 'Late' });
    expect(await g.next()).toEqual({ t: 'error', code: 'bad-code' });
  });
  it('guessing codes is slowed down per address', async () => {
    for (let i = 0; i < LIMITS.joinFailsPerMin; i++) { const g = client(); await g.open(); g.send({ t: 'join', code: '000000', name: 'x' }); await g.next(); }
    const g = client(); await g.open(); g.send({ t: 'join', code: '000000', name: 'x' });
    expect(await g.next()).toEqual({ t: 'error', code: 'slow-down' });
  });
  it('a rejected guest is told and disconnected; the spent code does not come back', async () => {
    const host = client(); await host.open(); host.send({ t: 'host' });
    const { code } = await host.next();
    const g = client(); await g.open(); g.send({ t: 'join', code, name: 'Stranger' }); await g.next();
    const req = await host.next();
    host.send({ t: 'reject', gid: req.gid });
    expect((await g.next()).t).toBe('rejected');
    await g.closedSoon();
    const g2 = client(); await g2.open(); g2.send({ t: 'join', code, name: 'Again' });
    expect(await g2.next()).toMatchObject({ code: 'bad-code' });
  });
  it('a pending guest can do nothing until accepted', async () => {
    const host = client(); await host.open(); host.send({ t: 'host' });
    const { code } = await host.next();
    const g = client(); await g.open(); g.send({ t: 'join', code, name: 'Wait' }); await g.next();
    await host.next();
    g.send({ t: 'cmd', op: 'set', pin: 'D6', val: 255 });
    expect(await g.next()).toEqual({ t: 'error', code: 'pending' });
    expect(await host.quiet()).toBeNull();
  });
  it('viewers receive state but cannot send commands', async () => {
    const { host, guest } = await pair('view');
    host.send({ t: 'state', data: { a0: 512 } });
    expect(await guest.next()).toEqual({ t: 'state', data: { a0: 512 } });
    guest.send({ t: 'cmd', op: 'set', pin: 'D6', val: 255 });
    expect(await guest.next()).toEqual({ t: 'error', code: 'view-only' });
    expect(await host.quiet()).toBeNull();
  });
  it('a controller\'s commands and heartbeats reach only its own desktop, tagged with its id', async () => {
    const a = await pair('control'), b = await pair('control');
    a.guest.send({ t: 'cmd', op: 'set', pin: 'D6', val: 128 });
    expect(await a.host.next()).toEqual({ t: 'cmd', gid: a.gid, op: 'set', pin: 'D6', val: 128 });
    a.guest.send({ t: 'hb' });
    expect(await a.host.next()).toEqual({ t: 'hb', gid: a.gid });
    expect(await b.host.quiet()).toBeNull();
  });
  it('rejects malformed commands before they reach the desktop', async () => {
    const { host, guest } = await pair('control');
    for (const bad of [{ t: 'cmd', op: 'set', pin: 'D6', val: -1 }, { t: 'cmd', op: 'set', pin: 'D6', val: 1.5 }, { t: 'cmd', op: 'set', pin: 'D6', val: '1' }, { t: 'cmd', op: 'x'.repeat(30) }]) {
      guest.send(bad);
      expect(await guest.next()).toMatchObject({ t: 'error', code: 'shape' });
    }
    expect(await host.quiet()).toBeNull();
  });
  it('only one controller at a time', async () => {
    const { host, code: _c } = await pair('control');
    host.send({ t: 'code' });
    const { code } = await host.next();
    const g2 = client(); await g2.open(); g2.send({ t: 'join', code, name: 'Second' }); await g2.next();
    const req = await host.next();
    host.send({ t: 'accept', gid: req.gid, role: 'control' });
    expect(await host.next()).toEqual({ t: 'error', code: 'one-controller' });
  });
  it('drops oversized messages by closing the connection', async () => {
    const { guest } = await pair('control');
    guest.ws.send(JSON.stringify({ t: 'cmd', op: 'set', pad: 'x'.repeat(LIMITS.maxBytes + 10) }));
    expect(await guest.closedSoon()).toBe(1009);
  });
  it('rate-limits a flooding client', async () => {
    const { guest } = await pair('control');
    for (let i = 0; i < LIMITS.burst + 5; i++) guest.send({ t: 'hb' }); // clock does not move: no refill
    const msgs: Msg[] = [];
    for (;;) { const m = await guest.quiet(100); if (!m) break; msgs.push(m); }
    expect(msgs.filter(m => m.code === 'rate').length).toBeGreaterThan(0);
  });
  it('when the desktop leaves, guests are told and disconnected', async () => {
    const { host, guest } = await pair('view');
    host.ws.close();
    expect((await guest.next()).t).toBe('closed');
    await guest.closedSoon();
    expect(relay.rooms()).toBe(0);
  });
  it('when a guest leaves, the desktop is told', async () => {
    const { host, guest, gid } = await pair('control');
    guest.ws.close();
    expect(await host.next()).toEqual({ t: 'left', gid });
  });
  it('idle connections expire', async () => {
    const { guest } = await pair('view');
    clock += LIMITS.idleMs + 1;
    expect(await guest.closedSoon()).toBe(1001);
  }, 5000);
});
