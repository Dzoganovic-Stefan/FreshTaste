import type { Session, SupabaseClient } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';

import { getSupabase } from '@/lib/supabase';
import type { Role } from '@/lib/auth';

export type AuthUser = { id: string; email: string };
export type Profile = { id: string; role: Role; displayName: string };

type AuthState = {
  ready: boolean;
  user: AuthUser | null;
  profile: Profile | null;
  /** The signed-in user's profile could not be loaded (e.g. no connection), so the role is unknown. */
  profileError: boolean;
};

const signedOut: AuthState = { ready: true, user: null, profile: null, profileError: false };

type AuthValue = AuthState & {
  /** The Supabase client, or null when keys are missing (sample-data mode). */
  client: SupabaseClient | null;
  signOut: () => Promise<void>;
  /** Try again after `profileError`. */
  reloadProfile: () => Promise<void>;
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
    initial ? { ...signedOut, ...initial } : { ...signedOut, ready: !client },
  );
  const currentUserId = useRef<string | null>(initial?.user?.id ?? null);

  const loadProfile = useCallback(
    async (user: AuthUser) => {
      if (!client) return;
      const { data, error } = await client
        .from('profiles')
        .select('id, role, display_name')
        .eq('id', user.id)
        .maybeSingle();
      if (currentUserId.current !== user.id) return; // signed out or switched account meanwhile
      setState((s) => {
        // A failed refresh keeps the profile already loaded for this user.
        const known = s.user?.id === user.id ? s.profile : null;
        const profile = data
          ? { id: data.id, role: data.role as Role, displayName: data.display_name }
          : error
            ? known
            : null;
        return { ready: true, user, profile, profileError: !!error && !profile };
      });
    },
    [client],
  );

  useEffect(() => {
    if (!client || initial) return;
    let cancelled = false;
    const apply = async (session: Session | null) => {
      if (cancelled) return;
      if (!session) {
        currentUserId.current = null;
        setState(signedOut);
        return;
      }
      const user = { id: session.user.id, email: session.user.email ?? '' };
      currentUserId.current = user.id;
      await loadProfile(user);
    };
    // INITIAL_SESSION fires right after subscribing. Do not call supabase directly inside the
    // callback (it can deadlock the client), hence the timeout.
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return;
      setTimeout(() => void apply(session), 0);
    });
    return () => {
      cancelled = true;
      currentUserId.current = null;
      data.subscription.unsubscribe();
    };
  }, [client, initial, loadProfile]);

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
    currentUserId.current = null;
    setState(signedOut);
  }, [client]);

  const { user } = state;
  const reloadProfile = useCallback(async () => {
    if (user) await loadProfile(user);
  }, [user, loadProfile]);

  const value = useMemo(
    () => ({ ...state, client, signOut, reloadProfile }),
    [state, client, signOut, reloadProfile],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}
