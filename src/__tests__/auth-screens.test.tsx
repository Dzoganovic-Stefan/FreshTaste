import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';

import AccountScreen from '@/app/(tabs)/account';
import CartScreen from '@/app/(tabs)/cart';
import AuthCallbackScreen from '@/app/auth/callback';
import LoginScreen from '@/app/login';
import { sampleCatalog } from '@/data/catalog';
import { CatalogProvider } from '@/data/catalog-provider';
import { AuthProvider, useAuth } from '@/state/auth';
import { StoreProvider } from '@/state/store';
import { buyer, fakeClient, seller } from '@/test-supabase';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => false,
  },
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('@/test-focus').useFocusEffect(effect),
  useLocalSearchParams: jest.fn(() => ({})),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useLocalSearchParams).mockReturnValue({});
});

describe('login screen', () => {
  it('explains that login needs Supabase keys in sample mode', async () => {
    await renderApp(<LoginScreen />);
    expect(screen.getByText(/Prijava radi kad je aplikacija povezana sa bazom/)).toBeTruthy();
  });

  it('login mode: email only, never creates an account', async () => {
    const { client, auth } = fakeClient();
    jest.mocked(useLocalSearchParams).mockReturnValue({ next: '/cart' });
    await renderApp(<LoginScreen />, undefined, { client });
    expect(screen.queryByLabelText('Ime')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Email'), 'mila@primjer.me');
    await fireEvent.press(screen.getByRole('button', { name: 'Pošalji link' }));
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'mila@primjer.me',
      options: expect.objectContaining({
        shouldCreateUser: false,
        emailRedirectTo: expect.stringContaining('next=%2Fcart'),
      }),
    });
    expect(await screen.findByText('Provjeri email')).toBeTruthy();
  });

  it('register mode: needs name, role and email, then saves the chosen role', async () => {
    const { client, auth } = fakeClient();
    jest.mocked(useLocalSearchParams).mockReturnValue({ mode: 'register' });
    await renderApp(<LoginScreen />, undefined, { client });
    const send = () => fireEvent.press(screen.getByRole('button', { name: 'Pošalji link' }));

    await fireEvent.changeText(screen.getByLabelText('Email'), 'nije-email');
    await send();
    expect(screen.getByText('Upiši ispravan email.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Email'), 'marko@primjer.me');
    await send();
    expect(screen.getByText('Upiši ime.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Ime'), 'Marko');
    await send();
    expect(screen.getByText('Izaberi ulogu.')).toBeTruthy();
    expect(auth.signInWithOtp).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('Uloga: Prodavac'));
    await send();
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'marko@primjer.me',
      options: expect.objectContaining({
        shouldCreateUser: true,
        data: { role: 'seller', display_name: 'Marko' },
      }),
    });
  });

  it('shows the server error (unknown account) and stays on the form', async () => {
    const { client } = fakeClient({
      auth: {
        signInWithOtp: jest.fn(async () => ({
          error: { message: 'Signups not allowed for otp', code: 'otp_disabled' },
        })),
      },
    });
    await renderApp(<LoginScreen />, undefined, { client });
    await fireEvent.changeText(screen.getByLabelText('Email'), 'niko@primjer.me');
    await fireEvent.press(screen.getByRole('button', { name: 'Pošalji link' }));
    expect(await screen.findByText('Nema naloga sa tim emailom. Registruj se.')).toBeTruthy();
    expect(screen.queryByText('Provjeri email')).toBeNull();
  });

  it('accepts the 6-digit code from the email, with a resend countdown', async () => {
    const { client, auth } = fakeClient();
    await renderApp(<LoginScreen />, undefined, { client });
    await fireEvent.changeText(screen.getByLabelText('Email'), 'mila@primjer.me');
    await fireEvent.press(screen.getByRole('button', { name: 'Pošalji link' }));
    await screen.findByText('Provjeri email');
    expect(screen.getByRole('button', { name: /Pošalji ponovo \(60 s\)/ })).toBeTruthy();
    const confirm = () => screen.getByRole('button', { name: /Potvrdi kod|Provjeravam/ });
    expect(confirm().props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Kod iz emaila'), '12ab3456x');
    expect(screen.getByLabelText('Kod iz emaila').props.value).toBe('123456');
    await fireEvent.press(confirm());
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'mila@primjer.me',
      token: '123456',
      type: 'email',
    });
  });

  it('leaves for the requested screen once signed in', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ next: '/cart' });
    await renderApp(<LoginScreen />, undefined, { client: fakeClient().client, ...buyer });
    expect(router.replace).toHaveBeenCalledWith('/cart');
  });
});

describe('account screen', () => {
  it('signed out: offers login and registration (browsing needs no account)', async () => {
    await renderApp(<AccountScreen />, undefined, { client: fakeClient().client });
    expect(screen.getByText(/bez naloga/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Registruj se' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/login',
      params: { mode: 'register', next: '/account' },
    });
  });

  it('signed in: shows name, email, role and signs out', async () => {
    const { client, auth } = fakeClient();
    await renderApp(<AccountScreen />, undefined, { client, ...buyer });
    expect(screen.getByText('Mila Kupac')).toBeTruthy();
    expect(screen.getByText('kupac@primjer.me')).toBeTruthy();
    expect(screen.getByText('Kupac')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Odjavi se' }));
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(await screen.findByRole('button', { name: 'Prijavi se' })).toBeTruthy();
  });

  it('seller sees the role label and the farm orders button (not "Moje narudžbe")', async () => {
    await renderApp(<AccountScreen />, undefined, { client: fakeClient().client, ...seller });
    expect(screen.getByText('Prodavac')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Moja farma' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Moji proizvodi' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Narudžbe farme' }));
    expect(router.push).toHaveBeenCalledWith('/seller/orders');
    expect(screen.queryByRole('button', { name: /Moje narudžbe/ })).toBeNull();
    expect(screen.queryByText(/narednim koracima/)).toBeNull();
  });

  it('sample mode: no login, orders still reachable', async () => {
    await renderApp(<AccountScreen />);
    expect(screen.getByText(/Probni režim/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Moje narudžbe/ })).toBeTruthy();
  });
});

describe('auth callback', () => {
  it('exchanges the code and continues to the requested screen', async () => {
    const { client, auth } = fakeClient();
    jest.mocked(useLocalSearchParams).mockReturnValue({ code: 'abc', next: '/cart' });
    await renderApp(<AuthCallbackScreen />, undefined, { client });
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
    await act(async () => {});
    expect(router.replace).toHaveBeenCalledWith('/cart');
  });

  it('shows an error when the link is invalid, and offers to try again', async () => {
    const { client } = fakeClient({
      auth: {
        exchangeCodeForSession: jest.fn(async () => ({
          error: { message: 'invalid flow state, no valid flow state found' },
        })),
      },
    });
    jest.mocked(useLocalSearchParams).mockReturnValue({ code: 'bad', next: '/cart' });
    await renderApp(<AuthCallbackScreen />, undefined, { client });
    expect(await screen.findByText('Prijava nije uspjela')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Nazad na prijavu' }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/login', params: { next: '/cart' } });
  });

  it('never redirects outside the app', async () => {
    const { client } = fakeClient();
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ code: 'abc', next: 'https://evil.example' });
    await renderApp(<AuthCallbackScreen />, undefined, { client });
    await act(async () => {});
    expect(router.replace).toHaveBeenCalledWith('/account');
  });
});

describe('AuthProvider session', () => {
  function Who() {
    const { ready, user, profile } = useAuth();
    return (
      <Text>{!ready ? 'učitavam' : user ? `${user.email} · ${profile?.role}` : 'odjavljen'}</Text>
    );
  }

  it('a failed profile load shows an error with a retry, instead of an unknown role', async () => {
    let emit!: (event: string, session: unknown) => void;
    const result: Parameters<typeof fakeClient>[0] = {
      profile: { data: null, error: { message: 'Network request failed' } },
      auth: {
        onAuthStateChange: jest.fn((cb: typeof emit) => {
          emit = cb;
          return { data: { subscription: { unsubscribe: jest.fn() } } };
        }),
      },
    };
    const { client } = fakeClient(result);
    jest.useFakeTimers();
    try {
      await render(
        <AuthProvider client={client}>
          <CatalogProvider initialCatalog={sampleCatalog}>
            <StoreProvider initialCart={[{ productId: sampleCatalog.products[0].id, qty: 1 }]}>
              <AccountScreen />
              <CartScreen />
            </StoreProvider>
          </CatalogProvider>
        </AuthProvider>,
      );
      await act(async () => {
        emit('INITIAL_SESSION', { user: { id: 'u1', email: 'marko@primjer.me' } });
        await jest.runAllTimersAsync();
      });
      expect(screen.getAllByText(/Ne mogu da učitam tvoj profil/)).toHaveLength(2);
      const retry = screen.getAllByRole('button', { name: 'Učitaj profil' });
      expect(retry).toHaveLength(2); // account and cart: ordering is blocked while the role is unknown

      result.profile = { data: { id: 'u1', role: 'seller', display_name: 'Marko' }, error: null };
      await fireEvent.press(retry[0]);
      await act(async () => {
        await jest.runAllTimersAsync();
      });
      expect(screen.queryByText(/Ne mogu da učitam tvoj profil/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Prodavci ne mogu naručivati' })).toBeTruthy();

      // A later failed refresh keeps the profile that is already known.
      result.profile = { data: null, error: { message: 'Network request failed' } };
      await act(async () => {
        emit('SIGNED_IN', { user: { id: 'u1', email: 'marko@primjer.me' } });
        await jest.runAllTimersAsync();
      });
      expect(screen.getByText('Prodavac')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('loads the profile of the signed-in user, and clears it on sign-out', async () => {
    let emit!: (event: string, session: unknown) => void;
    const { client } = fakeClient({
      profile: { data: { id: 'u1', role: 'seller', display_name: 'Marko' }, error: null },
      auth: {
        onAuthStateChange: jest.fn((cb: typeof emit) => {
          emit = cb;
          return { data: { subscription: { unsubscribe: jest.fn() } } };
        }),
      },
    });
    jest.useFakeTimers();
    try {
      await render(
        <AuthProvider client={client}>
          <Who />
        </AuthProvider>,
      );
      expect(screen.getByText('učitavam')).toBeTruthy();
      await act(async () => {
        emit('INITIAL_SESSION', { user: { id: 'u1', email: 'marko@primjer.me' } });
        await jest.runAllTimersAsync();
      });
      expect(screen.getByText('marko@primjer.me · seller')).toBeTruthy();
      await act(async () => {
        emit('SIGNED_OUT', null);
        await jest.runAllTimersAsync();
      });
      expect(screen.getByText('odjavljen')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});
