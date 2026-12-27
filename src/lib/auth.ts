import type { SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';

export type Role = 'buyer' | 'seller';
export const roleLabel: Record<Role, string> = { buyer: 'Kupac', seller: 'Prodavac' };

/** Screens a login may return to. Anything else (e.g. a crafted ?next=https://evil) becomes /account. */
const NEXT_ALLOWED = ['/', '/cart', '/account', '/orders'] as const;
export type NextPath = (typeof NEXT_ALLOWED)[number];

export function safeNext(next?: string | string[]): NextPath {
  const raw = Array.isArray(next) ? next[0] : next;
  let n = raw;
  try {
    if (raw?.startsWith('%2F')) n = decodeURIComponent(raw); // survives one extra layer of encoding
  } catch {
    // malformed escape: falls through to /account
  }
  return NEXT_ALLOWED.find((p) => p === n) ?? '/account';
}

/** Where the magic link sends the user: Expo Go (exp://…), a built app (freshtaste://…) or the web URL. */
export function redirectUrl(next: string): string {
  // Built by hand: createURL({ queryParams }) encodes the value twice on web.
  return `${Linking.createURL('auth/callback')}?next=${encodeURIComponent(safeNext(next))}`;
}

export const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

type AuthErrorLike = { message: string; status?: number; code?: string };

/** Supabase auth errors → short Serbian messages for the screen. */
export function authErrorMessage(e: AuthErrorLike): string {
  const m = e.message.toLowerCase();
  if (e.code === 'otp_disabled' || m.includes('signups not allowed')) {
    return 'Nema naloga sa tim emailom. Registruj se.';
  }
  if (e.code === 'over_email_send_rate_limit' || e.status === 429 || m.includes('rate limit')) {
    return 'Previše pokušaja. Pričekaj malo pa pokušaj ponovo.';
  }
  if (m.includes('code verifier')) {
    return 'Link je otvoren na drugom uređaju ili pregledaču nego što je tražen. Otvori ga tamo gdje si se prijavljivao ili unesi kod iz emaila.';
  }
  if (m.includes('api key')) {
    return 'Aplikacija nema ispravan Supabase ključ. Provjeri .env i pokreni je ponovo.';
  }
  if (e.code === 'email_address_invalid') return 'Upiši ispravan email.';
  if (e.code === 'otp_expired' || m.includes('expired') || m.includes('invalid')) {
    return 'Kod ili link nije ispravan ili je istekao. Zatraži novi.';
  }
  return 'Prijava nije uspjela. Provjeri vezu i pokušaj ponovo.';
}

export type LinkRequest = {
  email: string;
  mode: 'login' | 'register';
  /** Required for register. Stored once in profiles (via the sign-up trigger) and never changed. */
  name?: string;
  role?: Role;
  next: string;
};

/**
 * Sends the magic link (and 6-digit code) by email. Login never creates an account;
 * register creates it with the chosen role and name.
 */
export async function sendLoginLink(client: SupabaseClient, req: LinkRequest): Promise<void> {
  const register = req.mode === 'register';
  if (register && (!req.name?.trim() || !req.role)) {
    throw new Error('Upiši ime i izaberi ulogu.');
  }
  const { error } = await client.auth.signInWithOtp({
    email: req.email.trim().toLowerCase(),
    options: {
      emailRedirectTo: redirectUrl(req.next),
      shouldCreateUser: register,
      ...(register ? { data: { role: req.role, display_name: req.name!.trim() } } : {}),
    },
  });
  if (error) throw new Error(authErrorMessage(error));
}

/** Signs in with the 6-digit code from the same email. */
export async function verifyEmailCode(
  client: SupabaseClient,
  email: string,
  code: string,
): Promise<void> {
  const { error } = await client.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code.trim(),
    type: 'email',
  });
  if (error) throw new Error(authErrorMessage(error));
}

/** Magic link landing: trades the one-time `code` from the URL for a session. */
export async function exchangeLoginCode(client: SupabaseClient, code: string): Promise<void> {
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) throw new Error(authErrorMessage(error));
}
