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
