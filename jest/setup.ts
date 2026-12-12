// Location permission denied by default in tests → screens use the Podgorica fallback.
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: false })),
  getLastKnownPositionAsync: jest.fn(async () => null),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));

// Tests never talk to the network: a real client must not be created. Pass a fake instead.
jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => {
    throw new Error('Tests must not create a real Supabase client; pass a fake client.');
  }),
}));
