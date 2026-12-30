import { asText, makeJpeg, SCAN, SCAN2, toBase64 } from '@/test-jpeg';

import { base64ToBytes, hasMetadata, isJpeg, stripJpegMetadata, toArrayBuffer } from './jpeg';

describe('stripJpegMetadata', () => {
  it('removes EXIF with GPS, XMP and comments, and keeps the picture', () => {
    const dirty = makeJpeg({ exif: true, xmp: true, comment: true });
    expect(hasMetadata(dirty)).toBe(true);
    expect(asText(dirty)).toContain('GPSLatitude');

    const clean = stripJpegMetadata(dirty);
    expect(hasMetadata(clean)).toBe(false);
    expect(asText(clean)).not.toContain('Exif');
    expect(asText(clean)).not.toContain('GPS');
    expect(asText(clean)).not.toContain('xmpmeta');
    expect(asText(clean)).not.toContain('made with a phone');
    expect(isJpeg(clean)).toBe(true);
    expect([...clean.slice(-2)]).toEqual([0xff, 0xd9]);
    // the scan data is untouched, byte for byte
    expect(asText(clean)).toContain(asText(Uint8Array.from(SCAN)));
    expect(clean.length).toBeLessThan(dirty.length);
  });

  it('keeps the colour profile and JFIF header', () => {
    const clean = stripJpegMetadata(makeJpeg({ exif: true, icc: true }));
    expect(asText(clean)).toContain('ICC_PROFILE');
    expect(asText(clean)).toContain('JFIF');
    expect(hasMetadata(clean)).toBe(false);
  });

  it('returns a clean file as it is', () => {
    const clean = makeJpeg();
    expect(hasMetadata(clean)).toBe(false);
    expect(stripJpegMetadata(clean)).toBe(clean);
  });

  it('refuses files that are not JPEG', () => {
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(() => stripJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow();
    expect(() => hasMetadata(new Uint8Array([1, 2, 3, 4, 5]))).toThrow();
  });

  it('refuses a truncated JPEG', () => {
    expect(() => stripJpegMetadata(makeJpeg({ exif: true }).slice(0, 30))).toThrow();
  });
});

describe('stripJpegMetadata: end of the picture and progressive pictures', () => {
  const bytesOf = (a: number[]) => asText(Uint8Array.from(a));

  it('drops every byte after the end of the picture (EOI), also a hidden trailer with GPS', () => {
    const trailer = 'Exif GPSLatitude 42.44 trailer, then another picture \xff\xd8\xff\xe1 Exif';
    const dirty = makeJpeg({ trailer });
    expect(asText(dirty)).toContain('GPSLatitude');
    expect(hasMetadata(dirty)).toBe(true); // a trailer counts as unwanted data

    const clean = stripJpegMetadata(dirty);
    expect(asText(clean)).not.toContain('GPSLatitude');
    expect(asText(clean)).not.toContain('Exif');
    expect([...clean.slice(-2)]).toEqual([0xff, 0xd9]);
    expect(asText(clean)).toContain(bytesOf(SCAN)); // the picture itself is untouched
    expect(hasMetadata(clean)).toBe(false);
    expect(clean.length).toBe(makeJpeg().length); // exactly the picture, nothing more
  });

  it('cuts the trailer even when the file has no other metadata, and the same call is clean afterwards', () => {
    const clean = stripJpegMetadata(makeJpeg({ trailer: 'x'.repeat(500) }));
    expect(clean.length).toBe(makeJpeg().length);
    expect(stripJpegMetadata(clean)).toBe(clean);
  });

  it('does not take FF D9 inside a segment for the end of the picture', () => {
    // a comment whose text happens to contain the bytes FF D9, followed by real picture data
    const dirty = makeJpeg({ comment: true });
    const at = asText(dirty).indexOf('made with a phone');
    const tricky = Uint8Array.from(dirty);
    tricky[at] = 0xff;
    tricky[at + 1] = 0xd9;
    const clean = stripJpegMetadata(tricky);
    expect(asText(clean)).toContain(bytesOf(SCAN));
    expect([...clean.slice(-2)]).toEqual([0xff, 0xd9]);
    expect(hasMetadata(clean)).toBe(false);
  });

  it('keeps both scans of a progressive picture, with the restart marker and stuffed bytes', () => {
    const clean = stripJpegMetadata(makeJpeg({ progressive: true, exif: true }));
    expect(asText(clean)).toContain(bytesOf(SCAN));
    expect(asText(clean)).toContain(bytesOf(SCAN2)); // the second scan survives, FFD3 and FF00 included
    expect([...clean.slice(-2)]).toEqual([0xff, 0xd9]);
    expect(hasMetadata(clean)).toBe(false);
  });

  it('removes metadata that sits BETWEEN two scans of a progressive picture', () => {
    const dirty = makeJpeg({ progressive: true, betweenScans: true });
    expect(asText(dirty)).toContain('between scans');
    expect(hasMetadata(dirty)).toBe(true);

    const clean = stripJpegMetadata(dirty);
    expect(asText(clean)).not.toContain('between scans');
    expect(asText(clean)).not.toContain('GPS');
    expect(asText(clean)).toContain(bytesOf(SCAN));
    expect(asText(clean)).toContain(bytesOf(SCAN2));
    expect(hasMetadata(clean)).toBe(false);
    expect(clean.length).toBe(makeJpeg({ progressive: true }).length);
  });

  it('removes metadata between scans and a trailer in one picture', () => {
    const clean = stripJpegMetadata(
      makeJpeg({ progressive: true, betweenScans: true, exif: true, trailer: 'GPS trailer' }),
    );
    expect(asText(clean)).not.toMatch(/GPS|Exif|between|trailer/);
    expect(clean.length).toBe(makeJpeg({ progressive: true }).length);
  });

  it('returns a clean progressive picture as it is', () => {
    const clean = makeJpeg({ progressive: true });
    expect(hasMetadata(clean)).toBe(false);
    expect(stripJpegMetadata(clean)).toBe(clean);
  });

  it('padding made for size tests sits inside the picture and survives', () => {
    const big = makeJpeg({ padTo: 5000, exif: true });
    expect(big.length).toBe(5000);
    const clean = stripJpegMetadata(big);
    expect(clean.length).toBeGreaterThan(4900); // only the EXIF segment went
    expect([...clean.slice(-2)]).toEqual([0xff, 0xd9]);
  });

  it('accepts fill bytes (FF FF) before a restart marker inside the scan data', () => {
    // FF FF D3 is legal: the extra FF is a fill byte, D3 is a restart marker that belongs to the data
    const base = makeJpeg({ progressive: true });
    const data = Uint8Array.from([0x9a, 0xff, 0xff, 0xd3, 0xbc, 0xff, 0xff, 0xff, 0xd4, 0x01]);
    const at = asText(base).indexOf(asText(Uint8Array.from(SCAN2)));
    expect(at).toBeGreaterThan(0); // the second scan was found
    const withFill = new Uint8Array(base.length + (data.length - SCAN2.length));
    withFill.set(base.subarray(0, at));
    withFill.set(data, at);
    withFill.set(base.subarray(at + SCAN2.length), at + data.length);

    expect(() => hasMetadata(withFill)).not.toThrow();
    expect(hasMetadata(withFill)).toBe(false);
    expect(stripJpegMetadata(withFill)).toBe(withFill); // nothing to remove: returned as it is
    // a trailer after such a picture is still cut, and the scan data is untouched
    const trailing = new Uint8Array([
      ...withFill,
      ...Array.from('GPSLatitude', (c) => c.charCodeAt(0)),
    ]);
    const cut = stripJpegMetadata(trailing);
    expect(cut.length).toBe(withFill.length);
    expect(asText(cut)).toContain(asText(data));
  });

  it('a picture cut off before its end marker is kept as it is (nothing to trim)', () => {
    const cut = makeJpeg().slice(0, -2);
    expect(hasMetadata(cut)).toBe(false);
    expect(stripJpegMetadata(cut)).toBe(cut);
  });
});

describe('base64 and buffers', () => {
  it('decodes base64, with or without padding and data-URL prefix', () => {
    const bytes = makeJpeg({ exif: true });
    const b64 = toBase64(bytes);
    expect([...base64ToBytes(b64)]).toEqual([...bytes]);
    expect([...base64ToBytes(`data:image/jpeg;base64,${b64}`)]).toEqual([...bytes]);
    expect([...base64ToBytes(b64.replace(/=+$/, ''))]).toEqual([...bytes]);
    expect(() => base64ToBytes('@@@')).toThrow();
  });

  it('gives an ArrayBuffer of exactly the right size, also for a sub-view', () => {
    const whole = new Uint8Array([1, 2, 3, 4, 5]);
    expect(toArrayBuffer(whole).byteLength).toBe(5);
    const view = whole.subarray(1, 4);
    const ab = toArrayBuffer(view);
    expect([...new Uint8Array(ab)]).toEqual([2, 3, 4]);
  });
});
