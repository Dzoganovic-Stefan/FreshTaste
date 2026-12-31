// JPEG helpers for pictures that leave the phone. Pure functions on bytes, no native modules.

const ASCII = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const KEEP = [ASCII('JFIF\0'), ASCII('ICC_PROFILE\0'), ASCII('Adobe')];

export const isJpeg = (b: Uint8Array) =>
  b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

const startsWith = (b: Uint8Array, at: number, prefix: number[]) =>
  prefix.every((v, i) => b[at + i] === v);

/** Marker segments that can carry personal data (EXIF with GPS, XMP, comments, ...). */
function isDroppable(b: Uint8Array, marker: number, dataAt: number): boolean {
  const app = marker >= 0xe0 && marker <= 0xef;
  if (!app && marker !== 0xfe) return false; // only APPn and COM
  return !KEEP.some((k) => startsWith(b, dataAt, k));
}

/**
 * After a start-of-scan header comes entropy-coded picture data. It is not made of segments: inside it
 * a 0xFF byte is followed by 0x00 (a stuffed byte) or by a restart marker FFD0-FFD7, and both belong
 * to the data. Any other 0xFF + marker ends the scan. Returns where the scan ends.
 */
function skipScan(b: Uint8Array, from: number): number {
  let i = from;
  while (i < b.length) {
    if (b[i] === 0xff) {
      const next = b[i + 1];
      if (next === undefined) return b.length;
      if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
        i += 2;
        continue;
      }
      if (next === 0xff) {
        i++; // fill byte: FF FF D3 is a legal restart marker, so look at the next pair
        continue;
      }
      return i; // a real marker: the scan is over
    }
    i++;
  }
  return b.length;
}

/**
 * Walks every segment of the file, also those BETWEEN the scans of a progressive picture, until the
 * end-of-image marker (EOI). Returns the position just after EOI, or the length of the file when it
 * has no EOI. Everything after that position is not part of the picture.
 */
function walk(b: Uint8Array, onSegment: (marker: number, start: number, end: number) => void) {
  if (!isJpeg(b)) throw new Error('not a JPEG');
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('broken JPEG');
    while (b[i] === 0xff && i < b.length) i++; // fill bytes
    const marker = b[i++];
    if (marker === 0xd9) return i; // EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      onSegment(marker, i - 2, i); // markers without a length
      continue;
    }
    const len = (b[i] << 8) | b[i + 1];
    if (len < 2 || i + len > b.length) throw new Error('broken JPEG');
    const end = i + len;
    onSegment(marker, i - 2, end);
    i = marker === 0xda ? skipScan(b, end) : end; // after a scan header: the picture data
  }
  return b.length;
}

/**
 * True when the file still holds EXIF / XMP / comment segments (anything that could hold GPS), or any
 * bytes after the end of the picture (a trailer can hold a second picture with its own EXIF).
 */
export function hasMetadata(b: Uint8Array): boolean {
  let found = false;
  const end = walk(b, (marker, start) => {
    if (isDroppable(b, marker, start + 4)) found = true;
  });
  return found || end < b.length;
}

/**
 * Copy of the JPEG without EXIF (GPS, camera, time), XMP and comments, and without anything after the
 * end of the picture. The colour profile is kept.
 */
export function stripJpegMetadata(b: Uint8Array): Uint8Array {
  const drop: [number, number][] = [];
  const end = walk(b, (marker, start, stop) => {
    if (isDroppable(b, marker, start + 4)) drop.push([start, stop]);
  });
  if (drop.length === 0 && end === b.length) return b;
  const out = new Uint8Array(end - drop.reduce((n, [s, e]) => n + (e - s), 0));
  let at = 0;
  let from = 0;
  for (const [s, e] of drop) {
    out.set(b.subarray(from, s), at);
    at += s - from;
    from = e;
  }
  out.set(b.subarray(from, end), at);
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 text → bytes (own decoder: no atob/Buffer needed on every platform). */
export function base64ToBytes(input: string): Uint8Array {
  const s = input.replace(/^data:[^,]*,/, '').replace(/[\s=]+/g, '');
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let acc = 0;
  let bits = 0;
  let n = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error('invalid base64');
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (acc >> bits) & 0xff;
    }
  }
  return out.subarray(0, n);
}

/** Exactly-sized ArrayBuffer for uploads (a view can point into a larger buffer). */
export function toArrayBuffer(b: Uint8Array): ArrayBuffer {
  return b.byteOffset === 0 && b.byteLength === b.buffer.byteLength
    ? (b.buffer as ArrayBuffer)
    : (b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
}
