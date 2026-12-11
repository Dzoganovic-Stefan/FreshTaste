import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { DEFAULT_LOCATION } from '@/data/catalog';

import type { LatLng } from './geo';

export type BuyerLocation = { coords: LatLng; label: string; fromDevice: boolean };

const fallback: BuyerLocation = { coords: DEFAULT_LOCATION, label: 'Podgorica', fromDevice: false };

/**
 * Buyer location from the phone (when-in-use permission), falling back to Podgorica
 * when permission is denied or location fails. Manual city choice comes with the account step.
 */
export function useBuyerLocation(): BuyerLocation {
  const [loc, setLoc] = useState<BuyerLocation>(fallback);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { granted } = await Location.requestForegroundPermissionsAsync();
        if (!granted) return;
        const pos =
          (await Location.getLastKnownPositionAsync()) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (!cancelled && pos) {
          setLoc({
            coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
            label: 'Tvoja lokacija',
            fromDevice: true,
          });
        }
      } catch {
        // keep fallback
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return loc;
}
