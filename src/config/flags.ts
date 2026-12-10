// Feature flags (spec 07). Everything not yet built honestly stays off: no assistant, no prompt-to-
// build, no billing, and no mock payment success. Flip only with the server-side work in place.
export const FLAGS = { assistant: false, prompt_build: false, billing: false } as const;

/** Sign-in exists only when a Supabase project is configured at build time (see docs/SUPABASE.md). */
export const AUTH = {
  url: (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '',
  anonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '',
};
export const authConfigured = () => !!(AUTH.url && AUTH.anonKey);
