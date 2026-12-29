import { asText, makeJpeg, SCAN, toBase64 } from '@/test-jpeg';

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
