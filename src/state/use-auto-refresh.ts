import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

export const REFRESH_EVERY_MS = 30_000;

/**
 * Runs `refresh` when the screen comes into view and then every 30 seconds while it stays in view
 * (a stack screen stays mounted under the screen that is pushed over it, so focus is used, not mount).
 * `refresh` must be silent: no loading state, and a failure must keep what is already shown.
 */
export function useAutoRefresh(refresh: () => void | Promise<void>, enabled = true) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      void latest.current();
      const id = setInterval(() => void latest.current(), REFRESH_EVERY_MS);
      return () => clearInterval(id);
    }, [enabled]),
  );
}
