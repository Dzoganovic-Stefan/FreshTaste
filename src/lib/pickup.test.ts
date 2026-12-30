import { formatPickupDate, nextPickupDates, pickupLabel } from './pickup';

// Thursday 10 Dec 2026, 10:00 local
const thu10am = new Date(2026, 11, 10, 10);
const saturdays = { days: [6], fromHour: 9, toHour: 14 };
const tueThuSat = { days: [2, 4, 6], fromHour: 8, toHour: 13 };

it('lists the next matching weekdays', () => {
  expect(nextPickupDates(saturdays, thu10am)).toEqual(['2026-12-12', '2026-12-19', '2026-12-26']);
});

it('includes today while the window is still open', () => {
  expect(nextPickupDates(tueThuSat, thu10am, 2)).toEqual(['2026-12-10', '2026-12-12']);
});

it('skips today when less than an hour is left', () => {
  const thu12pm = new Date(2026, 11, 10, 12);
  expect(nextPickupDates(tueThuSat, thu12pm, 2)).toEqual(['2026-12-12', '2026-12-15']);
});

it('crosses month and year ends', () => {
  const dec30 = new Date(2026, 11, 30, 15);
  expect(nextPickupDates(saturdays, dec30, 2)).toEqual(['2027-01-02', '2027-01-09']);
});

it('formats dates in Serbian short form', () => {
  expect(formatPickupDate('2026-12-12')).toBe('sub 12.12.');
});

describe('pickupLabel (same labels as the demo farms in supabase/seed.sql)', () => {
  const w = (days: number[], fromHour: number, toHour: number) => ({ days, fromHour, toHour });
  it.each([
    [w([1, 2, 3, 4, 5, 6], 9, 18), 'Pon–Sub 9–18'],
    [w([2, 4, 6], 8, 13), 'Uto, Čet, Sub 8–13'],
    [w([6], 9, 14), 'Sub 9–14'],
    [w([0, 1, 2, 3, 4, 5, 6], 8, 20), 'Svaki dan 8–20'],
    [w([5, 6, 0], 9, 15), 'Pet–Ned 9–15'],
    [w([1, 2], 7, 9), 'Pon, Uto 7–9'],
    [w([1, 2, 4, 5, 6], 8, 12), 'Pon, Uto, Čet–Sub 8–12'],
  ])('%j → %s', (window, label) => {
    expect(pickupLabel(window)).toBe(label);
  });

  it('does not depend on the order the days were picked in', () => {
    expect(pickupLabel(w([6, 1, 4], 8, 12))).toBe('Pon, Čet, Sub 8–12');
  });
});
