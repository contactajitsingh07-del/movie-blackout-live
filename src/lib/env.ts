// Only public, browser-safe values may be read here. Server secrets
// (service-role key) live in api/ functions and are never prefixed VITE_.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const env = {
  supabaseUrl: url ?? '',
  supabaseKey: key ?? '',
  configured: Boolean(url && key),
  /** Public origin used for join links and QR codes. */
  publicOrigin: (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined) || (typeof window !== 'undefined' ? window.location.origin : ''),
};
