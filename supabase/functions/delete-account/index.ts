// Edge function: delete the signed-in user's account and, through ON DELETE CASCADE, all their rows.
// The service-role key exists only in the function's server environment, never in the client.
// Deploy: supabase functions deploy delete-account
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').includes(origin) ? origin : 'null',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
});

Deno.serve(async req => {
  const h = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response(null, { headers: h });
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405, headers: h });
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return new Response('not signed in', { status: 401, headers: h });
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  // Verify the caller's token server-side and take the user id from it, never from the request body.
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) return new Response('invalid session', { status: 401, headers: h });
  const { error: delErr } = await admin.auth.admin.deleteUser(data.user.id);
  if (delErr) return new Response('could not delete account', { status: 500, headers: h });
  return new Response(JSON.stringify({ deleted: true }), { headers: { ...h, 'content-type': 'application/json' } });
});
