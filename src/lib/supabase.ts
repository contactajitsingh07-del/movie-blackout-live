import { createClient } from '@supabase/supabase-js';
import { env } from './env';

export const supabase = createClient(env.supabaseUrl || 'http://localhost:54321', env.supabaseKey || 'missing-key', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'mbl-auth',
  },
  realtime: { params: { eventsPerSecond: 20 } },
});

/** Players get an anonymous Supabase session; it survives refreshes. */
export async function ensurePlayerSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  const { data: anon, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  return anon.session!;
}
