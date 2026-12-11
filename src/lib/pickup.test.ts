import { formatPickupDate, nextPickupDates } from './pickup';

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
