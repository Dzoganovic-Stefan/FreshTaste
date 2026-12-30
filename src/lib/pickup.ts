import type { PickupWindow } from '@/data/types';

const dayNames = ['ned', 'pon', 'uto', 'sri', 'čet', 'pet', 'sub'];

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Next `count` pickup dates for a farm's weekly window, starting today.
 * Today counts only if the window hasn't closed yet (at least 1 hour left).
 */
export function nextPickupDates(window: PickupWindow, now: Date, count = 3): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < count && i < 21; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    if (!window.days.includes(d.getDay())) continue;
    if (i === 0 && now.getHours() >= window.toHour - 1) continue;
    out.push(iso(d));
  }
  return out;
}

/** "2026-12-12" → "sub 12.12." */
export function formatPickupDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${dayNames[date.getDay()]} ${d}.${m}.`;
}

/** Day names for chips, Monday first (values are JS weekdays: 0 = Sunday). */
export const WEEK_DAYS: { day: number; short: string }[] = [
  { day: 1, short: 'Pon' },
  { day: 2, short: 'Uto' },
  { day: 3, short: 'Sri' },
  { day: 4, short: 'Čet' },
  { day: 5, short: 'Pet' },
  { day: 6, short: 'Sub' },
  { day: 0, short: 'Ned' },
];

/** Weekly window → display label: "Pon–Sub 9–18", "Uto, Čet, Sub 8–13", "Svaki dan 8–20". */
export function pickupLabel(w: PickupWindow): string {
  const on = WEEK_DAYS.filter((d) => w.days.includes(d.day));
  const hours = `${w.fromHour}–${w.toHour}`;
  if (on.length === 7) return `Svaki dan ${hours}`;
  // runs of consecutive days (Monday first); a run of 3 or more is written as "Pon–Sri"
  const parts: string[] = [];
  let i = 0;
  while (i < on.length) {
    let j = i;
    while (j + 1 < on.length && WEEK_DAYS.indexOf(on[j + 1]) === WEEK_DAYS.indexOf(on[j]) + 1) j++;
    if (j - i >= 2) parts.push(`${on[i].short}–${on[j].short}`);
    else for (let k = i; k <= j; k++) parts.push(on[k].short);
    i = j + 1;
  }
  return `${parts.join(', ')} ${hours}`;
}
