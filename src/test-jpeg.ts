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

export function makeJpeg(
  opts: { exif?: boolean; xmp?: boolean; comment?: boolean; icc?: boolean; padTo?: number } = {},
): Uint8Array {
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
  parts.push(seg(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0])); // 1x1 baseline frame
  parts.push(seg(0xda, [1, 1, 0, 0, 0x3f, 0]), SCAN, [0xff, 0xd9]);
  const bytes = new Uint8Array(parts.flat());
  if (!opts.padTo || bytes.length >= opts.padTo) return bytes;
  // pad inside a comment-free way: append harmless data after EOI
  const out = new Uint8Array(opts.padTo);
  out.set(bytes);
  return out;
}

export function toBase64(b: Uint8Array): string {
  return Buffer.from(b).toString('base64');
}

export const asText = (b: Uint8Array) => Buffer.from(b).toString('latin1');
