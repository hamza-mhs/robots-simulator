// Account section of My workspace. With no Supabase project configured it says so plainly; there is
// never a fake "signed in" state.
import { useEffect, useState } from 'react';
import { authConfigured } from '../config/flags';
import { deleteAccount, exportAccount, importToAccount, initAuth, previewImport, signInWithGoogle, signOut, useAuth } from './auth';

type Preview = Awaited<ReturnType<typeof previewImport>>;

export default function AccountPanel() {
  if (!authConfigured()) {
    return (
      <section className="me-sec">
        <h2>Account</h2>
        <p className="me-empty">Accounts aren't switched on for this copy of CircuitLab, so everything stays in this browser. Use <b>Export my data</b> below to keep a copy.</p>
        {import.meta.env.DEV && <p className="muted small">Developer: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable Google sign-in (docs/SUPABASE.md).</p>}
      </section>
    );
  }
  return <Configured />;
}

function Configured() {
  const a = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => { if (a.status === 'loading') void initAuth(); }, [a.status]);
  const run = async (k: string, f: () => Promise<unknown>, success?: string) => {
    setBusy(k); setErr(null); setOk(null);
    try { await f(); if (success) setOk(success); } catch (e) { setErr((e as Error).message || 'Something went wrong. Please try again.'); }
    setBusy(null);
  };

  return (
    <section className="me-sec">
      <h2>Account</h2>
      {a.status === 'loading' && <p className="muted">Checking sign-in…</p>}
      {a.status === 'signed-out' && (
        <>
          <p className="me-empty">Sign in to keep your progress and circuits in your account and use them on other devices. Without signing in, everything stays in this browser.</p>
          {a.error && <p className="lab-fb bad">Sign-in didn't complete: {a.error} <button className="link" onClick={() => run('in', signInWithGoogle)}>Try again</button></p>}
          <button className="primary big" disabled={!!busy} onClick={() => run('in', signInWithGoogle)}>Continue with Google</button>
        </>
      )}
      {a.status === 'signed-in' && (
        <>
          <p>Signed in as <b>{a.user.email ?? a.user.user_metadata?.full_name ?? 'your Google account'}</b></p>
          <div className="me-import">
            {!preview ? (
              <button disabled={!!busy} onClick={() => run('pv', async () => setPreview(await previewImport()))}>Copy this browser's work to my account…</button>
            ) : (
              <div className="lab-fb info">
                <b>This will copy, and never delete:</b>
                <ul>
                  <li>{preview.added} lesson{preview.added === 1 ? '' : 's'} not yet in your account{preview.legacy ? ` (${preview.legacy} marked as earlier completion, without evidence)` : ''}</li>
                  <li>{preview.upgraded} lesson{preview.upgraded === 1 ? '' : 's'} you finished here but not there</li>
                  <li>{preview.evidence} new evidence record{preview.evidence === 1 ? '' : 's'}</li>
                  <li>{preview.circuits} circuit{preview.circuits === 1 ? '' : 's'} (your account has {preview.remoteDocs})</li>
                </ul>
                <div className="lab-actions">
                  <button className="primary" disabled={!!busy} onClick={() => run('im', async () => { await importToAccount(a.user.id); setPreview(null); }, 'Copied to your account.')}>Copy now</button>
                  <button className="ghost" onClick={() => setPreview(null)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
          <div className="lab-actions">
            <button disabled={!!busy} onClick={() => run('ex', exportAccount)}>Export account data</button>
            <button className="ghost" disabled={!!busy} onClick={() => run('out', signOut)}>Sign out</button>
            <button className="ghost danger" disabled={!!busy} onClick={() => { if (confirm('Delete your CircuitLab account and everything stored in it? Work saved in this browser stays here. This can\'t be undone.')) void run('del', deleteAccount, 'Account deleted.'); }}>Delete account</button>
          </div>
        </>
      )}
      <div role="status" aria-live="polite">
        {busy && <p className="muted small">Working…</p>}
        {ok && <p className="lab-fb ok">{ok}</p>}
        {err && <p className="lab-fb bad">{err}</p>}
      </div>
    </section>
  );
}
