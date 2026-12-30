import { checkoutFingerprint, cleanNotes } from './checkout';

const cart = [
  { productId: 'p1', qty: 2 },
  { productId: 'p2', qty: 1 },
];

describe('cleanNotes', () => {
  it('trims, drops empty ones and notes of farms that are not in the cart', () => {
    expect(
      cleanNotes({ f1: '  Dolazimo u 11  ', f2: '   ', f3: 'za farmu koje nema', f4: undefined }, [
        'f1',
        'f2',
        'f4',
      ]),
    ).toEqual({ f1: 'Dolazimo u 11' });
  });

  it('gives an empty object when there are no notes', () => {
    expect(cleanNotes(undefined, ['f1'])).toEqual({});
    expect(cleanNotes({}, ['f1'])).toEqual({});
  });
});

describe('checkoutFingerprint and messages', () => {
  it('has no place for a message: the same cart and dates give the same text', () => {
    // the function takes no notes at all, so a message cannot change the request key
    expect(checkoutFingerprint.length).toBe(2);
    expect(checkoutFingerprint(cart, { f1: '2026-12-11' })).toBe(
      checkoutFingerprint([...cart].reverse(), { f1: '2026-12-11' }),
    );
  });
});
