import { fakeClient } from '@/test-supabase';

import {
  authErrorMessage,
  exchangeLoginCode,
  isValidEmail,
  redirectUrl,
  safeNext,
  sendLoginLink,
  verifyEmailCode,
} from './auth';

describe('safeNext', () => {
  it('keeps the known screens', () => {
    expect(safeNext('/cart')).toBe('/cart');
    expect(safeNext(['/orders'])).toBe('/orders');
    expect(safeNext('%2Fcart')).toBe('/cart'); // one extra layer of encoding is tolerated
    expect(safeNext('%2F%2Fevil.example')).toBe('/account');
    expect(safeNext('%E0%A4%A')).toBe('/account');
  });
  it('turns anything else into /account (no open redirect)', () => {
    expect(safeNext('https://evil.example')).toBe('/account');
    expect(safeNext('//evil.example')).toBe('/account');
    expect(safeNext('/farm/1')).toBe('/account');
    expect(safeNext(undefined)).toBe('/account');
  });
});

it('puts the destination in the magic-link redirect', () => {
  const url = redirectUrl('/cart');
  expect(url).toContain('auth/callback');
  expect(url).toContain('next=%2Fcart');
  expect(redirectUrl('https://evil.example')).toContain('next=%2Faccount');
});

it('validates emails loosely', () => {
  expect(isValidEmail(' mila@primjer.me ')).toBe(true);
  expect(isValidEmail('mila@')).toBe(false);
  expect(isValidEmail('mila primjer.me')).toBe(false);
});

describe('sendLoginLink', () => {
  it('register: creates the account with role and name', async () => {
    const { client, auth } = fakeClient();
    await sendLoginLink(client, {
      email: '  Mila@Primjer.me ',
      mode: 'register',
      name: ' Mila ',
      role: 'seller',
      next: '/cart',
    });
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'mila@primjer.me',
      options: {
        emailRedirectTo: expect.stringContaining('auth/callback'),
        shouldCreateUser: true,
        data: { role: 'seller', display_name: 'Mila' },
      },
    });
  });

  it('login: never creates an account and sends no role', async () => {
    const { client, auth } = fakeClient();
    await sendLoginLink(client, { email: 'mila@primjer.me', mode: 'login', next: '/account' });
    const arg = (auth.signInWithOtp.mock.calls as unknown[][])[0][0] as {
      options: Record<string, unknown>;
    };
    expect(arg.options.shouldCreateUser).toBe(false);
    expect(arg.options).not.toHaveProperty('data');
  });

  it('register needs a name and a role', async () => {
    const { client, auth } = fakeClient();
    await expect(
      sendLoginLink(client, {
        email: 'a@b.me',
        mode: 'register',
        name: '',
        role: 'buyer',
        next: '/',
      }),
    ).rejects.toThrow('Upiši ime i izaberi ulogu.');
    await expect(
      sendLoginLink(client, { email: 'a@b.me', mode: 'register', name: 'A', next: '/' }),
    ).rejects.toThrow('Upiši ime i izaberi ulogu.');
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('explains an unknown account in Serbian', async () => {
    const { client } = fakeClient({
      auth: {
        signInWithOtp: jest.fn(async () => ({
          error: { message: 'Signups not allowed for otp', code: 'otp_disabled', status: 422 },
        })),
      },
    });
    await expect(
      sendLoginLink(client, { email: 'x@y.me', mode: 'login', next: '/' }),
    ).rejects.toThrow('Nema naloga sa tim emailom. Registruj se.');
  });
});

it('verifies the 6-digit code as an email OTP', async () => {
  const { client, auth } = fakeClient();
  await verifyEmailCode(client, ' Mila@Primjer.me', ' 123456 ');
  expect(auth.verifyOtp).toHaveBeenCalledWith({
    email: 'mila@primjer.me',
    token: '123456',
    type: 'email',
  });
});

it('exchanges the link code for a session', async () => {
  const { client, auth } = fakeClient();
  await exchangeLoginCode(client, 'abc');
  expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
});

it.each([
  [{ message: 'x', status: 429 }, 'Previše pokušaja'],
  [{ message: 'Email rate limit exceeded' }, 'Previše pokušaja'],
  [{ message: 'Token has expired or is invalid', code: 'otp_expired' }, 'istekao'],
  [{ message: 'PKCE code verifier not found in storage' }, 'drugom uređaju'],
  [{ message: 'Invalid API key' }, 'Supabase ključ'],
  [
    { message: 'Email address "a@b.c" is invalid', code: 'email_address_invalid' },
    'ispravan email',
  ],
  [{ message: 'boom' }, 'Prijava nije uspjela'],
])('maps %j to a Serbian message', (err, part) => {
  expect(authErrorMessage(err)).toContain(part);
});
