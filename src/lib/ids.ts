import * as Crypto from 'expo-crypto';

/** Random UUID (order request keys). */
export const newUuid = (): string => Crypto.randomUUID();
