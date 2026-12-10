// Expert sign-off records (supabase/migrations/20261113100000_reviews.sql). Reading is public; only a
// reviewer listed by an administrator can add one. Without a configured Supabase project there are no
// server records, and the Catalog says "Not yet reviewed" for everything.
import { authConfigured } from '../config/flags';
import { client } from './auth';

export interface Review { kind: string; id: string; version: string; verdict: 'approved' | 'changes-requested'; notes: string; reviewer: string; expertise: string; at: string }
export const reviewKey = (kind: string, id: string) => `${kind}:${id}`;

export async function latestReviews(): Promise<Map<string, Review> | null> {
  if (!authConfigured()) return null;
  const c = await client();
  const { data, error } = await c.from('latest_reviews').select('item_kind,item_id,item_version,verdict,notes,reviewer,expertise,created_at').limit(1000);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map(r => [reviewKey(r.item_kind, r.item_id), { kind: r.item_kind, id: r.item_id, version: r.item_version, verdict: r.verdict, notes: r.notes, reviewer: r.reviewer, expertise: r.expertise, at: r.created_at }]));
}

export async function isReviewer(userId: string): Promise<boolean> {
  if (!authConfigured()) return false;
  const c = await client();
  const { data } = await c.from('reviewers').select('user_id').eq('user_id', userId).maybeSingle();
  return !!data;
}

export async function signOff(userId: string, kind: string, id: string, version: string, verdict: Review['verdict'], notes: string): Promise<void> {
  const c = await client();
  const { error } = await c.from('content_reviews').insert({ item_kind: kind, item_id: id, item_version: version, reviewer_id: userId, verdict, notes: notes.slice(0, 4000) });
  if (error) throw new Error(error.message);
}
