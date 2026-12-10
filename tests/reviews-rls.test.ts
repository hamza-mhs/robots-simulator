// Review sign-off rules, on a real Postgres (PGlite): public read, reviewers-only append in their own
// name, no self-promotion, no edits or deletes through the API.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const R = '00000000-0000-0000-0000-0000000000a1', S = '00000000-0000-0000-0000-0000000000b2';
let db: PGlite;
const SHIM = `
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
insert into auth.users values ('${R}'), ('${S}');
`;
const as = async <T,>(uid: string | null, sql: string, params: unknown[] = []) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'};`);
  try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec('reset role;'); }
};
const review = (uid: string, reviewer: string, verdict = 'approved', item = 'motor-pid') =>
  as(uid, `insert into public.content_reviews (item_kind, item_id, item_version, reviewer_id, verdict, notes) values ('lab', $1, '1', $2, $3, 'ok')`, [item, reviewer, verdict]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SHIM);
  await db.exec(readFileSync('supabase/migrations/20261113000000_workspace.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261113100000_reviews.sql', 'utf8'));
  // an administrator (no RLS: the table owner) lists R as a reviewer
  await db.query(`insert into public.reviewers (user_id, name, expertise) values ($1, 'Dr R', 'control systems')`, [R]);
}, 60_000);

describe('content review sign-off', () => {
  it('a listed reviewer can sign off in their own name', async () => {
    await review(R, R);
    expect(await as(null, 'select item_id, verdict, reviewer from public.latest_reviews')).toEqual([{ item_id: 'motor-pid', verdict: 'approved', reviewer: 'Dr R' }]);
  });
  it('a signed-in user who is not a reviewer cannot sign off', async () => {
    await expect(review(S, S)).rejects.toThrow(/row-level security/);
  });
  it('nobody can sign off in someone else\'s name', async () => {
    await expect(review(S, R)).rejects.toThrow(/row-level security/);
  });
  it('anonymous visitors can read reviews but not write them', async () => {
    expect((await as(null, 'select * from public.content_reviews')).length).toBe(1);
    await expect(review(null as unknown as string, R)).rejects.toThrow();
  });
  it('users cannot make themselves reviewers', async () => {
    await expect(as(S, `insert into public.reviewers (user_id, name) values ($1, 'Me')`, [S])).rejects.toThrow(/permission denied|row-level security/);
  });
  it('reviews cannot be edited or deleted through the API, even by their author', async () => {
    await as(R, `update public.content_reviews set verdict = 'changes-requested'`).catch(() => {});
    await as(R, `delete from public.content_reviews`).catch(() => {});
    expect(await as(null, 'select verdict from public.content_reviews')).toEqual([{ verdict: 'approved' }]);
  });
  it('the latest review of an item wins', async () => {
    await new Promise(r => setTimeout(r, 5));
    await review(R, R, 'changes-requested');
    expect((await as(null, `select verdict from public.latest_reviews where item_id = 'motor-pid'`))[0]).toEqual({ verdict: 'changes-requested' });
  });
  it('the reviewer\'s name is recorded from the reviewers list, not chosen by the caller', async () => {
    await expect(as(R, `insert into public.content_reviews (item_kind, item_id, item_version, reviewer_id, reviewer_name, verdict) values ('lab', 'tilt-filter', '1', $1, 'Somebody Famous', 'approved')`, [R])).resolves.toBeDefined();
    expect((await as(null, `select reviewer from public.latest_reviews where item_id = 'tilt-filter'`))[0]).toEqual({ reviewer: 'Dr R' });
  });
  it('if a reviewer deletes their account, their reviews stay readable under their name', async () => {
    await db.query('delete from auth.users where id = $1', [R]);
    const rows = await as(null, `select reviewer, verdict from public.latest_reviews where item_id = 'motor-pid'`);
    expect(rows).toEqual([{ reviewer: 'Dr R', verdict: 'changes-requested' }]);
  });
  it('rejects malformed items', async () => {
    await db.query(`insert into auth.users values ($1) on conflict do nothing`, [R]);
    await db.query(`insert into public.reviewers (user_id, name) values ($1, 'Dr R') on conflict do nothing`, [R]);
    await expect(review(R, R, 'approved', 'Bad Id!')).rejects.toThrow(/check constraint/);
    await expect(review(R, R, 'maybe')).rejects.toThrow(/check constraint/);
  });
});
