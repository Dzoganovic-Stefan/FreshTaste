import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseConfig = { url: string; anonKey: string };

// Hosted projects (https://<ref>.supabase.co) or the local CLI stack. Placeholders such as
// "TVOJ_URL" are rejected, so a half-filled .env falls back to sample data instead of crashing.
const VALID_URL =
  /^(https:\/\/[a-z0-9-]+\.supabase\.(co|in)|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)\/?$/i;

export function parseSupabaseConfig(
  url: string | undefined,
  anonKey: string | undefined,
): SupabaseConfig | null {
  const u = url?.trim();
  const k = anonKey?.trim();
  if (!u || !k || !VALID_URL.test(u)) return null;
  return { url: u.replace(/\/$/, ''), anonKey: k };
}

/** Expo inlines EXPO_PUBLIC_* only when they are written out literally like this. */
export function getSupabaseConfig(): SupabaseConfig | null {
  return parseSupabaseConfig(
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  );
}

let client: SupabaseClient | null = null;

/** The shared client, created on first use (not at import, so the web export stays safe). Null when not configured. */
export function getSupabase(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config) return null;
  // Magic-link login uses PKCE: the link carries a one-time `code` that /auth/callback exchanges.
  // Sessions persist in AsyncStorage (localStorage on web). The URL is never parsed automatically;
  // src/app/auth/callback.tsx does it explicitly.
  client ??= createClient(config.url, config.anonKey, {
    auth: {
      storage: AsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
  return client;
}
