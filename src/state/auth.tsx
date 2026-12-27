import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { getSupabase } from '@/lib/supabase';
import type { Role } from '@/lib/auth';

export type AuthUser = { id: string; email: string };
export type Profile = { id: string; role: Role; displayName: string };

type AuthState = { ready: boolean; user: AuthUser | null; profile: Profile | null };

type AuthValue = AuthState & {
  /** The Supabase client, or null when keys are missing (sample-data mode). */
  client: SupabaseClient | null;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

/**
 * Keeps the Supabase session and the user's profile (role, name). Never blocks the app:
 * browsing works signed out. Pass `initial` to skip the session lookup (tests).
 */
export function AuthProvider({
  children,
  client = getSupabase(),
  initial,
}: {
  children: React.ReactNode;
  client?: SupabaseClient | null;
  initial?: { user: AuthUser | null; profile: Profile | null };
}) {
  const [state, setState] = useState<AuthState>(
    initial ? { ready: true, ...initial } : { ready: !client, user: null, profile: null },
  );

  useEffect(() => {
    if (!client || initial) return;
    let cancelled = false;
    let lastUserId: string | null | undefined;
    const apply = async (session: Session | null) => {
      if (!session) {
        lastUserId = null;
        if (!cancelled) setState({ ready: true, user: null, profile: null });
        return;
      }
      const user = { id: session.user.id, email: session.user.email ?? '' };
      lastUserId = user.id;
      const { data } = await client
        .from('profiles')
        .select('id, role, display_name')
        .eq('id', user.id)
        .maybeSingle();
      if (cancelled || lastUserId !== user.id) return;
      setState({
        ready: true,
        user,
        profile: data
          ? { id: data.id, role: data.role as Role, displayName: data.display_name }
          : null,
      });
    };
    // INITIAL_SESSION fires right after subscribing. Do not call supabase directly inside the
    // callback (it can deadlock the client), hence the timeout.
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return;
      setTimeout(() => void apply(session), 0);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, [client, initial]);

  // On phones, refresh tokens only while the app is in the foreground (Supabase recommendation).
  useEffect(() => {
    if (!client || initial || Platform.OS === 'web') return;
    client.auth.startAutoRefresh();
    const sub = AppState.addEventListener('change', (s) =>
      s === 'active' ? client.auth.startAutoRefresh() : client.auth.stopAutoRefresh(),
    );
    return () => {
      sub.remove();
      client.auth.stopAutoRefresh();
    };
  }, [client, initial]);

  const signOut = useCallback(async () => {
    await client?.auth.signOut({ scope: 'local' });
    setState({ ready: true, user: null, profile: null });
  }, [client]);

  const value = useMemo(() => ({ ...state, client, signOut }), [state, client, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}
