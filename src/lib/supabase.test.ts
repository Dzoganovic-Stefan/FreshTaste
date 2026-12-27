import { parseSupabaseConfig } from './supabase';

const key = 'sb_publishable_abc';

it('accepts a hosted project URL and trims the trailing slash', () => {
  expect(parseSupabaseConfig('https://wuxqhsvzymstgjuloofy.supabase.co/', key)).toEqual({
    url: 'https://wuxqhsvzymstgjuloofy.supabase.co',
    anonKey: key,
  });
});

it('accepts the local CLI stack', () => {
  expect(parseSupabaseConfig('http://127.0.0.1:54321', key)?.url).toBe('http://127.0.0.1:54321');
});

it.each([
  ['placeholder URL', 'TVOJ_URL', key],
  ['empty URL', '', key],
  ['missing URL', undefined, key],
  ['empty key', 'https://abc.supabase.co', ''],
  ['missing key', 'https://abc.supabase.co', undefined],
  ['non-Supabase host', 'https://example.com', key],
  ['plain http on a real host', 'http://abc.supabase.co', key],
])('is not configured with %s', (_name, url, anonKey) => {
  expect(parseSupabaseConfig(url, anonKey)).toBeNull();
});
