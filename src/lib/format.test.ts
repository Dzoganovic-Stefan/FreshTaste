import { centsToInput, formatEur, formatKm, parseEurToCents } from './format';

const norm = (s: string) => s.replace(/\s/g, ' ');

describe('formatEur', () => {
  it('formats cents as euros', () => {
    expect(norm(formatEur(450))).toBe('4,50 €');
    expect(norm(formatEur(0))).toBe('0,00 €');
  });
  it('rejects fractional cents', () => {
    expect(() => formatEur(4.5)).toThrow();
  });
});

describe('formatKm', () => {
  it('uses metres under 1 km', () => {
    expect(formatKm(0.8)).toBe('800 m');
  });
  it('uses one decimal with comma for km', () => {
    expect(formatKm(2.44)).toBe('2,4 km');
  });
  it('rejects negative distance', () => {
    expect(() => formatKm(-1)).toThrow();
  });
});

describe('parseEurToCents', () => {
  it.each([
    ['9,50', 950],
    ['9.5', 950],
    ['12', 1200],
    [' 0,01 ', 1],
    ['10000', 1_000_000],
    ['1 200,5', 120050],
  ])('"%s" → %d', (input, cents) => {
    expect(parseEurToCents(input)).toBe(cents);
  });

  it.each(['', 'abc', '0', '0,00', '-5', '9,999', '9,5,0', '10000,01', '100000'])(
    'refuses "%s"',
    (input) => {
      expect(parseEurToCents(input)).toBeNull();
    },
  );

  it('round-trips with centsToInput', () => {
    for (const c of [1, 50, 950, 1200, 120050]) expect(parseEurToCents(centsToInput(c))).toBe(c);
    expect(centsToInput(950)).toBe('9,50');
  });
});
