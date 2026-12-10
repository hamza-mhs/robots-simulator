// Google sign-in through Supabase Auth (OAuth 2.0 authorisation-code flow with PKCE).
// Loaded only when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are set; otherwise nothing here runs
// and the SDK is never downloaded. Google's ID token is verified by Supabase's server, which keys
// the identity on Google's stable subject, not on the email text (spec 07).
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { AUTH, authConfigured } from '../config/flags';
import { getProgress, importPreview, mergeProgress, replaceProgress, type ProgressV2 } from '../ui/progress';
import { listDocs } from '../workspace/drafts';

export type AuthState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'signed-out'; error?: string }
  | { status: 'signed-in'; user: User };

const RETURN_KEY = 'circuitlab-auth-return';
const CLOUD_MAP_KEY = 'circuitlab-cloud-docs'; // local doc id → account doc id, to avoid uploading twice

let state: AuthState = authConfigured() ? { status: 'loading' } : { status: 'off' };
const subs = new Set<() => void>();
let lastError: string | undefined; // kept until the next sign-in attempt, so a cancelled return is explained
const setState = (s: AuthState) => { state = s.status === 'signed-out' && !s.error && lastError ? { ...s, error: lastError } : s; subs.forEach(f => f()); };
export const useAuth = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => state);

let clientP: Promise<SupabaseClient> | null = null;
export function client(): Promise<SupabaseClient> {
  if (!authConfigured()) return Promise.reject(new Error('Sign-in is not configured.'));
  clientP ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const c = createClient(AUTH.url, AUTH.anonKey, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'circuitlab-auth' },
    });
    c.auth.onAuthStateChange((_e, session: Session | null) => setState(session ? { status: 'signed-in', user: session.user } : { status: 'signed-out' }));
    return c;
  });
  return clientP;
}

let initP: Promise<void> | null = null;
/** Call at start-up (idempotent). Finishes an OAuth return (?code=…) and restores the session. */
export function initAuth(): Promise<void> { initP ??= doInit(); return initP; }
async function doInit() {
  if (!authConfigured()) return;
  const url = new URL(window.location.href);
  const returning = url.searchParams.has('code') || url.searchParams.has('error');
  try {
    const c = await client();
    const { data, error } = await c.auth.getSession();
    if (url.searchParams.has('error')) { lastError = url.searchParams.get('error_description') ?? 'Sign-in was cancelled or failed.'; setState({ status: 'signed-out' }); }
    else if (error) setState({ status: 'signed-out', error: error.message });
    else setState(data.session ? { status: 'signed-in', user: data.session.user } : { status: 'signed-out' });
  } catch (e) {
    setState({ status: 'signed-out', error: (e as Error).message });
  }
  if (returning) {
    // strip the one-time code from the address bar, then go back to where sign-in started
    let back = '#/me';
    try { back = sessionStorage.getItem(RETURN_KEY) || back; sessionStorage.removeItem(RETURN_KEY); } catch { /* ignore */ }
    history.replaceState(null, '', url.pathname + back);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
}

export async function signInWithGoogle() {
  lastError = undefined;
  try { sessionStorage.setItem(RETURN_KEY, window.location.hash || '#/me'); } catch { /* ignore */ }
  const c = await client();
  const { error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + window.location.pathname } });
  if (error) { lastError = error.message; setState({ status: 'signed-out' }); }
}
export async function signOut() { const c = await client(); await c.auth.signOut(); }

// ── account data ──
export async function fetchRemote(): Promise<{ progress: ProgressV2; docs: number }> {
  const c = await client();
  const p = await c.from('progress').select('data').maybeSingle();
  if (p.error) throw p.error;
  const d = await c.from('documents').select('id', { count: 'exact', head: true });
  if (d.error) throw d.error;
  return { progress: (p.data?.data as ProgressV2) ?? { schema: 2, lessons: {} }, docs: d.count ?? 0 };
}

export async function previewImport() {
  const remote = await fetchRemote();
  const local = getProgress();
  const map = cloudMap();
  const localDocs = await listDocs().catch(() => []);
  return { ...importPreview(local, remote.progress), circuits: localDocs.filter(d => !map[d.id]).length, remoteDocs: remote.docs };
}

/** Copy this browser's progress and circuits into the account. Never deletes anything. */
export async function importToAccount(userId: string) {
  const c = await client();
  const remote = await fetchRemote();
  const merged = mergeProgress(getProgress(), remote.progress);
  const up = await c.from('progress').upsert({ user_id: userId, data: merged, updated_at: new Date().toISOString() });
  if (up.error) throw up.error;
  replaceProgress(merged);
  const map = cloudMap();
  for (const d of await listDocs().catch(() => [])) {
    if (map[d.id]) continue;
    const r = await c.rpc('save_document', { p_id: null, p_kind: d.kind, p_title: d.title, p_data: d.data, p_expected_revision: 0 });
    if (r.error) throw r.error;
    map[d.id] = (r.data as { id: string }[])[0].id;
    saveCloudMap(map);
  }
}

export async function exportAccount() {
  const c = await client();
  const [p, d, u] = await Promise.all([c.from('progress').select('*'), c.from('documents').select('*'), c.auth.getUser()]);
  const blob = new Blob([JSON.stringify({ app: 'CircuitLab', exportedAt: new Date().toISOString(), user: { id: u.data.user?.id, email: u.data.user?.email }, progress: p.data, documents: d.data }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'circuitlab-account-export.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function deleteAccount() {
  const c = await client();
  const r = await c.functions.invoke('delete-account', { method: 'POST' });
  if (r.error) throw new Error('Could not delete the account. Nothing was removed; please try again.');
  try { localStorage.removeItem(CLOUD_MAP_KEY); } catch { /* ignore */ }
  await c.auth.signOut();
}

function cloudMap(): Record<string, string> { try { return JSON.parse(localStorage.getItem(CLOUD_MAP_KEY) || '{}'); } catch { return {}; } }
function saveCloudMap(m: Record<string, string>) { try { localStorage.setItem(CLOUD_MAP_KEY, JSON.stringify(m)); } catch { /* ignore */ } }
