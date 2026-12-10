// Row-level security, tested on a real Postgres (PGlite, in-process). Two users; every cross-user
// read and write must fail, and save_document must enforce the expected revision.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
let db: PGlite;
// Minimal stand-in for Supabase's auth schema and roles.
const SHIM = `
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
insert into auth.users values ('${A}'), ('${B}');
`;
const as = async <T,>(uid: string | null, sql: string, params: unknown[] = []) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'};`);
  try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec('reset role;'); }
};
const save = (uid: string, id: string | null, data: object, rev: number) =>
  as<{ id: string; revision: number; status: string }>(uid, 'select * from public.save_document($1, $2, $3, $4, $5)', [id, 'circuit', 'Robot', JSON.stringify(data), rev]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SHIM);
  await db.exec(readFileSync('supabase/migrations/20261113000000_workspace.sql', 'utf8'));
}, 60_000);

describe('documents RLS + save_document', () => {
  let docA = '';
  it('owner creates and reads their document', async () => {
    const [r] = await save(A, null, { parts: [], code: 'a1' }, 0);
    expect(r.status).toBe('created'); docA = r.id;
    expect(await as(A, 'select id from public.documents')).toHaveLength(1);
  });
  it('another user cannot see, update, delete or overwrite it', async () => {
    expect(await as(B, 'select id from public.documents')).toHaveLength(0);
    await expect(as(B, 'update public.documents set title = $1 where id = $2', ['pwned', docA])).rejects.toThrow();
    await as(B, 'delete from public.documents where id = $1', [docA]);
    await expect(save(B, docA, { parts: [], code: 'evil' }, 1)).rejects.toThrow(/not found/);
    const [row] = await as<{ title: string; data: { code: string } }>(A, 'select title, data from public.documents where id = $1', [docA]);
    expect(row.title).toBe('Robot'); expect(row.data.code).toBe('a1');
  });
  it('the owner cannot bypass the revision check with a direct UPDATE or INSERT', async () => {
    await expect(as(A, 'update public.documents set data = $1 where id = $2', ['{"parts":[],"code":"x"}', docA])).rejects.toThrow();
    await expect(as(A, `insert into public.documents (owner_id, kind, title, data) values ($1, 'circuit', 'x', '{}')`, [A])).rejects.toThrow();
  });
  it('save at the expected revision bumps it; a stale save becomes a conflict copy', async () => {
    const [s1] = await save(A, docA, { parts: [], code: 'a2' }, 1);
    expect(s1).toMatchObject({ status: 'saved', revision: 2 });
    const [s2] = await save(A, docA, { parts: [], code: 'stale' }, 1);
    expect(s2.status).toBe('conflict');
    const rows = await as<{ id: string; data: { code: string }; conflict_of: string | null }>(A, 'select id, data, conflict_of from public.documents order by created_at');
    expect(rows).toHaveLength(2);
    expect(rows.find(r => r.id === docA)!.data.code).toBe('a2');
    expect(rows.find(r => r.id === s2.id)!.conflict_of).toBe(docA);
  });
  it('anonymous callers can do nothing', async () => {
    await expect(as(null, 'select id from public.documents')).rejects.toThrow();
    await expect(as(null, 'select * from public.save_document(null, $1, $2, $3, 0)', ['circuit', 'x', '{}'])).rejects.toThrow();
  });
});

describe('progress RLS', () => {
  it('each user reads and writes only their own row', async () => {
    await as(A, `insert into public.progress (user_id, data) values ($1, '{"schema":2,"lessons":{}}')`, [A]);
    await expect(as(A, `insert into public.progress (user_id, data) values ($1, '{"schema":2,"lessons":{}}')`, [B])).rejects.toThrow();
    expect(await as(B, 'select user_id from public.progress')).toHaveLength(0);
    expect(await as(A, 'select user_id from public.progress')).toHaveLength(1);
  });
  it('rejects progress that is not schema 2', async () => {
    await expect(as(B, `insert into public.progress (user_id, data) values ($1, '{"schema":1}')`, [B])).rejects.toThrow();
  });
});
