import { formatEur, formatKm } from './format';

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
