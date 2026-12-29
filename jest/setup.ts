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

// In-memory AsyncStorage so cart/session persistence never touches a device.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// expo-linking needs the native manifest to build URLs; tests get a freshtaste:// URL instead.
jest.mock('expo-linking', () => ({
  createURL: (path: string) => `freshtaste://${path}`,
}));

// expo-crypto has no native module in tests; give the order request keys real unique UUIDs.
jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID(),
}));
