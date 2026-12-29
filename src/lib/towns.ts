import type { LatLng } from './geo';

export type Town = { name: string; location: LatLng };

/** Town centres (rounded). A seller who is not on the farm picks the nearest one. */
export const TOWNS: readonly Town[] = [
  { name: 'Andrijevica', location: { lat: 42.735, lng: 19.79 } },
  { name: 'Bar', location: { lat: 42.094, lng: 19.1 } },
  { name: 'Berane', location: { lat: 42.842, lng: 19.865 } },
  { name: 'Bijelo Polje', location: { lat: 43.038, lng: 19.747 } },
  { name: 'Budva', location: { lat: 42.286, lng: 18.84 } },
  { name: 'Cetinje', location: { lat: 42.393, lng: 18.923 } },
  { name: 'Danilovgrad', location: { lat: 42.553, lng: 19.105 } },
  { name: 'Golubovci', location: { lat: 42.335, lng: 19.231 } },
  { name: 'Herceg Novi', location: { lat: 42.453, lng: 18.537 } },
  { name: 'Kolašin', location: { lat: 42.823, lng: 19.521 } },
  { name: 'Kotor', location: { lat: 42.424, lng: 18.771 } },
  { name: 'Mojkovac', location: { lat: 42.962, lng: 19.583 } },
  { name: 'Nikšić', location: { lat: 42.773, lng: 18.944 } },
  { name: 'Plav', location: { lat: 42.597, lng: 19.945 } },
  { name: 'Pljevlja', location: { lat: 43.356, lng: 19.358 } },
  { name: 'Plužine', location: { lat: 43.153, lng: 18.84 } },
  { name: 'Podgorica', location: { lat: 42.441, lng: 19.263 } },
  { name: 'Rožaje', location: { lat: 42.839, lng: 20.167 } },
  { name: 'Šavnik', location: { lat: 42.954, lng: 19.097 } },
  { name: 'Tivat', location: { lat: 42.436, lng: 18.696 } },
  { name: 'Tuzi', location: { lat: 42.365, lng: 19.33 } },
  { name: 'Ulcinj', location: { lat: 41.929, lng: 19.209 } },
  { name: 'Žabljak', location: { lat: 43.155, lng: 19.123 } },
];
