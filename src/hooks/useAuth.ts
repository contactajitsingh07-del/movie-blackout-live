import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

export type AuthState = {
  loading: boolean;
  session: Session | null;
  isHost: boolean;
  userId: string | null;
  email: string | null;
};

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ loading: true, session: null, isHost: false, userId: null, email: null });

  useEffect(() => {
    let alive = true;
    const apply = (session: Session | null) => {
      if (!alive) return;
      const anonymous = Boolean(session?.user?.is_anonymous);
      setState({
        loading: false,
        session,
        isHost: Boolean(session && !anonymous),
        userId: session?.user?.id ?? null,
        email: session?.user?.email ?? null,
      });
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => apply(session));
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return state;
}
