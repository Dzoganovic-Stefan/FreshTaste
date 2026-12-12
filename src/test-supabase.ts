import type { SupabaseClient } from '@supabase/supabase-js';

type Result = { data: unknown; error: { message: string; code?: string } | null };

/** Fake Supabase client for tests. Override pieces per test; nothing here touches the network. */
export function fakeClient(
  opts: { orders?: Result; profile?: Result; rpc?: Result; auth?: Record<string, unknown> } = {},
) {
  const ok = { error: null };
  const auth = {
    signInWithOtp: jest.fn(async () => ok),
    verifyOtp: jest.fn(async () => ok),
    exchangeCodeForSession: jest.fn(async () => ok),
    signOut: jest.fn(async () => ok),
    onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    startAutoRefresh: jest.fn(),
    stopAutoRefresh: jest.fn(),
    ...opts.auth,
  };
  const rpc = jest.fn(async () => opts.rpc ?? { data: [], error: null });
  const query = (result: Result) => {
    const q = {
      select: () => q,
      order: () => q,
      eq: () => q,
      maybeSingle: async () => result,
      returns: async () => result,
    };
    return q;
  };
  const from = jest.fn((table: string) =>
    table === 'profiles'
      ? query(opts.profile ?? { data: null, error: null })
      : query(opts.orders ?? { data: [], error: null }),
  );
  return { client: { auth, rpc, from } as unknown as SupabaseClient, auth, rpc, from };
}

export const buyer = {
  user: { id: 'u-buyer', email: 'kupac@primjer.me' },
  profile: { id: 'u-buyer', role: 'buyer' as const, displayName: 'Mila Kupac' },
};
export const seller = {
  user: { id: 'u-seller', email: 'prodavac@primjer.me' },
  profile: { id: 'u-seller', role: 'seller' as const, displayName: 'Marko Farmer' },
};
