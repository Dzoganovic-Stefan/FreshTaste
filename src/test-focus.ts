import { useEffect } from 'react';

/** Stand-in for expo-router's useFocusEffect in tests: a rendered screen counts as focused. */
export function useFocusEffect(effect: () => void | (() => void)) {
  useEffect(effect, [effect]);
}
