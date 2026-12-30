/** Builds small but structurally valid JPEG files for tests. */
const seg = (marker: number, data: number[]) => [
  0xff,
  marker,
  (data.length + 2) >> 8,
  (data.length + 2) & 0xff,
  ...data,
];
const text = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

export const SCAN = [0x12, 0x34, 0xff, 0x00, 0x56, 0x78]; // entropy-coded image data

export type JpegOptions = {
  exif?: boolean;
  xmp?: boolean;
  comment?: boolean;
  icc?: boolean;
  /** Fill the picture DATA (inside the file, before the end marker) up to this many bytes. */
  padTo?: number;
  /** Progressive picture: two scans (the second one holds a restart marker and stuffed FF00 bytes). */
  progressive?: boolean;
  /** Progressive only: a comment with a location between the two scans. */
  betweenScans?: boolean;
  /** Bytes after the end marker (EOI), as text: a trailer, a second picture, anything. */
  trailer?: string;
};

export const SCAN2 = [0x9a, 0xff, 0xd3, 0xbc, 0xff, 0x00, 0x01]; // data with a restart marker (FFD3) and FF00

export function makeJpeg(opts: JpegOptions = {}): Uint8Array {
  const parts: number[][] = [
    [0xff, 0xd8],
    seg(0xe0, [...text('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]),
  ];
  if (opts.exif)
    parts.push(
      seg(0xe1, [...text('Exif\0\0'), ...text('II*\0GPSLatitude 42.44 GPSLongitude 19.26')]),
    );
  if (opts.xmp)
    parts.push(seg(0xe1, [...text('http://ns.adobe.com/xap/1.0/\0'), ...text('<x:xmpmeta/>')]));
  if (opts.icc) parts.push(seg(0xe2, [...text('ICC_PROFILE\0'), 1, 1, 9, 9, 9]));
  if (opts.comment) parts.push(seg(0xfe, text('made with a phone')));
  parts.push(seg(0xdb, [0, ...new Array(64).fill(8)])); // quantisation table
  parts.push(seg(opts.progressive ? 0xc2 : 0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0])); // 1x1 frame
  const sos = seg(0xda, [1, 1, 0, 0, 0x3f, 0]);
  parts.push(sos, SCAN);
  if (opts.progressive) {
    if (opts.betweenScans) parts.push(seg(0xfe, text('GPS 42.44 19.26 between scans')));
    parts.push(sos, SCAN2);
  }
  const tail = [0xff, 0xd9];
  const size = parts.reduce((n, p) => n + p.length, 0) + tail.length;
  if (opts.padTo && size < opts.padTo) {
    parts.push(new Array(opts.padTo - size).fill(0x55)); // plain data bytes: no 0xFF, so no marker
  }
  parts.push(tail);
  if (opts.trailer) parts.push(text(opts.trailer));
  return new Uint8Array(parts.flat());
}

export function toBase64(b: Uint8Array): string {
  return Buffer.from(b).toString('base64');
}

export const asText = (b: Uint8Array) => Buffer.from(b).toString('latin1');
