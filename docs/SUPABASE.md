# Accounts: Google sign-in with Supabase

Accounts are **off by default**. With no configuration, CircuitLab runs exactly as before: everything
lives in the browser, no sign-in button appears, and the Supabase SDK is never downloaded.

## Learner code and account tokens (resolved in Phase 2)
Spec 07 forbids running learner code in the same origin as account tokens. Since Phase 2, Arduino
sketches run in a sandboxed iframe with an **opaque origin** (`sandbox="allow-scripts"`, no
`allow-same-origin`), inside a blob Worker, under a CSP with `connect-src 'none'`. Checked in a
real browser (`.scratch/isolation.cjs`, results in docs/PHASE2.md): from the runtime, the app's
`localStorage`, IndexedDB, the parent DOM and `fetch` are all blocked, and a hung sketch is killed
after 1.5 s without freezing the page. The in-page guard (`sketchGuard.ts`) stays as a second layer.

What still needs doing before a public launch: run the Google flow against a real project, deploy
the edge function, and review the Supabase project settings (redirect allow-list, email templates,
rate limits).

## Set up (about 15 minutes)
1. Create a Supabase project. Note the **Project URL** and the **anon public key**
   (Settings → API).
2. Google Cloud console → APIs & Services → Credentials → **OAuth client ID** (Web application).
   - Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
   - Configure the OAuth consent screen (app name, support email, scopes `openid email profile`).
3. Supabase → Authentication → Providers → **Google**: paste the client ID and secret. The secret
   stays in Supabase; it never reaches the browser.
4. Supabase → Authentication → URL Configuration: set **Site URL** to where CircuitLab is served
   and add the same URL (with and without a trailing slash) to **Redirect URLs**.
5. Apply the schema: `supabase db push`, or paste both files in `supabase/migrations/` into the SQL
   editor, in name order (`…_workspace.sql`, then `…_reviews.sql`).
6. Deploy account deletion:
   `supabase functions deploy delete-account` and set `ALLOWED_ORIGINS=https://your.site` in its
   secrets. It uses the service-role key that Supabase injects server-side.
7. Copy `.env.example` to `.env.local`, fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`,
   then `npm run build`.

## Expert reviewers (Library → Catalog)
Reviews are an append-only public record: who approved which version of which lesson, lab or robot.
Users cannot make themselves reviewers. To add one, after they have signed in once, run in the SQL editor:

```sql
insert into public.reviewers (user_id, name, expertise)
select id, 'Dr Jane Doe', 'power electronics' from auth.users where email = 'jane@example.edu';
```

They then see a **Sign off** link on every row of the Catalog. A sign-off counts only for the version
reviewed: when a lab's `version` goes up, its row says it needs a new review. Removing a reviewer
(or the reviewer deleting their account) keeps their past reviews, under the name recorded at the
time; it only stops new sign-offs.

## How it works
- **Flow:** OAuth 2.0 authorisation code with PKCE (`flowType: 'pkce'`, S256 challenge, checked in
  this repo by intercepting the redirect). Supabase verifies Google's ID token (signature, issuer,
  audience, expiry) server-side and keys the identity on Google's stable subject, not the email.
- **Session:** Supabase JS keeps the session in `localStorage` under `circuitlab-auth`. That is the
  token-storage trade-off spec 07 asks to be documented; learner code can't reach it (see above).
- **Data:** `profiles`, `progress` (one schema-2 JSON document per user) and `documents` (circuits,
  with a revision number). Row-level security limits every row to `auth.uid()`.
- **Saving documents:** only through `save_document(id, kind, title, data, expected_revision)`, a
  `SECURITY DEFINER` function with explicit owner checks. Clients have no direct INSERT/UPDATE grant,
  so the revision check can't be skipped. A stale save is stored as a **conflict copy**; nothing is
  overwritten (same rule as the browser's IndexedDB drafts).
- **Importing local work:** My workspace → Account → "Copy this browser's work to my account…" shows
  a preview first (lessons added, lessons upgraded, new evidence records, circuits). The merge unions
  completions, keeps every evidence record once, and keeps lessons that only came from the old v1
  store marked as `legacy-v1` (completion without evidence). It never deletes.
- **Export / delete:** export downloads progress and documents as JSON. Delete calls the
  `delete-account` edge function, which verifies the caller's token server-side and deletes the user;
  rows cascade. Work saved in the browser stays on the device.

## Tests
- `tests/rls.test.ts` runs the real migration on PGlite (Postgres in-process) with two users:
  cross-user select, update, delete and save all fail; the owner can't bypass the revision check; a
  stale save becomes a conflict copy; anonymous callers get nothing.
- `tests/progress.test.ts`: the v1 → v2 import, evidence recording and the merge rules.
- Not tested here: a live Google sign-in (needs real credentials) and the edge function (needs Deno
  and a project).
