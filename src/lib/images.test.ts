import { asText, makeJpeg, toBase64 } from '@/test-jpeg';
import { publicUrl, sellerClient } from '@/test-seller';

import {
  checkPickedImage,
  ImageError,
  MAX_UPLOAD_BYTES,
  prepareImage,
  removeFarmImage,
  resizeTo,
  storagePathFromUrl,
  uploadFarmImage,
} from './images';

const mockSave = jest.fn();
const mockResize = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: jest.fn(() => {
      const ctx = {
        resize: (s: unknown) => (mockResize(s), ctx),
        renderAsync: async () => ({ saveAsync: mockSave }),
      };
      return ctx;
    }),
  },
}));

const photo = { uri: 'file:///a.jpg', width: 4000, height: 3000, mimeType: 'image/jpeg' };
const saved = (bytes: Uint8Array) => ({ uri: 'file:///out.jpg', base64: toBase64(bytes) });

beforeEach(() => jest.clearAllMocks());

describe('checkPickedImage', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'image/heic'])('accepts %s', (mimeType) => {
    expect(() => checkPickedImage({ ...photo, mimeType })).not.toThrow();
  });

  it.each(['image/gif', 'image/svg+xml', 'application/pdf', 'video/mp4'])(
    'refuses %s',
    (mimeType) => {
      expect(() => checkPickedImage({ ...photo, mimeType })).toThrow(
        'Dozvoljene su samo JPG, PNG i WebP',
      );
    },
  );

  it('judges by the file name when the type is unknown, and lets data URLs through', () => {
    expect(() => checkPickedImage({ ...photo, mimeType: null, fileName: 'a.gif' })).toThrow(
      ImageError,
    );
    expect(() =>
      checkPickedImage({ ...photo, mimeType: null, uri: 'file:///a.PNG' }),
    ).not.toThrow();
    expect(() =>
      checkPickedImage({ ...photo, mimeType: null, uri: 'data:image/png;base64,AAAA' }),
    ).not.toThrow();
    expect(() =>
      checkPickedImage({ ...photo, mimeType: null, uri: 'blob:http://x/abc-def' }),
    ).not.toThrow();
  });

  it('refuses a huge source file before doing any work', () => {
    expect(() => checkPickedImage({ ...photo, fileSize: 40 * 1024 * 1024 })).toThrow('prevelika');
  });
});

describe('resizeTo', () => {
  it('shrinks the longer side and never enlarges', () => {
    expect(resizeTo({ width: 4000, height: 3000 }, 1280)).toEqual({ width: 1280 });
    expect(resizeTo({ width: 3000, height: 4000 }, 1280)).toEqual({ height: 1280 });
    expect(resizeTo({ width: 800, height: 600 }, 1280)).toBeNull();
  });
});

describe('prepareImage', () => {
  it('sends a JPEG of at most 1280 px without GPS data, even if the phone left EXIF in it', async () => {
    mockSave.mockResolvedValue(saved(makeJpeg({ exif: true, xmp: true })));
    const out = await prepareImage(photo);
    expect(mockResize).toHaveBeenCalledWith({ width: 1280 });
    expect(mockSave).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.8, base64: true });
    expect(asText(out.bytes)).not.toContain('Exif');
    expect(asText(out.bytes)).not.toContain('GPS');
    expect([...out.bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(out.previewUri).toBe('file:///out.jpg');
  });

  it('does not resize a small picture', async () => {
    mockSave.mockResolvedValue(saved(makeJpeg()));
    await prepareImage({ ...photo, width: 800, height: 600 });
    expect(mockResize).not.toHaveBeenCalled();
  });

  it('tries smaller steps until the file fits in 2 MB', async () => {
    mockSave
      .mockResolvedValueOnce(saved(makeJpeg({ padTo: MAX_UPLOAD_BYTES + 10 })))
      .mockResolvedValueOnce(saved(makeJpeg({ padTo: 500 })));
    const out = await prepareImage(photo);
    expect(mockSave).toHaveBeenCalledTimes(2);
    expect(mockSave).toHaveBeenLastCalledWith({ format: 'jpeg', compress: 0.7, base64: true });
    expect(mockResize).toHaveBeenLastCalledWith({ width: 1024 });
    expect(out.bytes.length).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
  });

  it('gives up with a message when it never fits', async () => {
    mockSave.mockResolvedValue(saved(makeJpeg({ padTo: MAX_UPLOAD_BYTES + 10 })));
    await expect(prepareImage(photo)).rejects.toThrow('prevelika');
    expect(mockSave).toHaveBeenCalledTimes(3);
  });

  it('refuses a wrong type without touching the picture', async () => {
    await expect(prepareImage({ ...photo, mimeType: 'image/gif' })).rejects.toThrow(
      'JPG, PNG i WebP',
    );
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('reports a picture that cannot be processed', async () => {
    mockSave.mockRejectedValue(new Error('decode failed'));
    await expect(prepareImage(photo)).rejects.toThrow('Ne mogu da obradim');
    mockSave.mockResolvedValue({ uri: 'x' }); // no base64
    await expect(prepareImage(photo)).rejects.toThrow('Ne mogu da obradim');
  });
});

describe('storage', () => {
  const farm = '11111111-1111-4111-8111-111111111111';

  it('uploads into the farm folder as JPEG and returns the public link', async () => {
    const { client, uploads, bucket } = sellerClient();
    const bytes = makeJpeg();
    const url = await uploadFarmImage(client, farm, 'logo', bytes);
    expect(uploads).toHaveLength(1);
    expect(uploads[0].path).toMatch(new RegExp(`^${farm}/logo-[a-z0-9]+\\.jpg$`));
    expect(uploads[0].options).toMatchObject({ contentType: 'image/jpeg', upsert: false });
    expect(uploads[0].body.byteLength).toBe(bytes.length);
    expect(url).toBe(publicUrl(uploads[0].path));
    expect(bucket.remove).not.toHaveBeenCalled();
  });

  it('uses a new file name every time (no overwriting)', async () => {
    const { client, uploads } = sellerClient();
    await uploadFarmImage(client, farm, 'product', makeJpeg());
    await uploadFarmImage(client, farm, 'product', makeJpeg());
    expect(uploads[0].path).not.toBe(uploads[1].path);
  });

  it('removes the file and fails when it arrived with a different size (empty upload)', async () => {
    const { client, removed } = sellerClient({}, { listSize: 0 });
    await expect(uploadFarmImage(client, farm, 'cover', makeJpeg())).rejects.toThrow(
      'nije stigla cijela',
    );
    expect(removed).toHaveLength(1);
  });

  it('does not fail just because the size check could not run', async () => {
    const { client } = sellerClient({}, { listSize: null });
    await expect(uploadFarmImage(client, farm, 'cover', makeJpeg())).resolves.toContain('/cover-');
  });

  it.each([
    ['mime type image/gif is not supported', 'JPG, PNG i WebP'],
    ['The object exceeded the maximum allowed size', 'najviše 2 MB'],
    ['new row violates row-level security policy', 'Nemaš pravo'],
    ['Failed to fetch', 'Provjeri vezu'],
  ])('explains the server refusal "%s"', async (message, part) => {
    const { client } = sellerClient({}, { uploadError: { message } });
    await expect(uploadFarmImage(client, farm, 'logo', makeJpeg())).rejects.toThrow(part);
  });

  it('never sends something that is not a small JPEG', async () => {
    const { client, uploads } = sellerClient();
    await expect(
      uploadFarmImage(client, farm, 'logo', new Uint8Array([1, 2, 3, 4])),
    ).rejects.toThrow(ImageError);
    await expect(
      uploadFarmImage(client, farm, 'logo', makeJpeg({ padTo: MAX_UPLOAD_BYTES + 1 })),
    ).rejects.toThrow(ImageError);
    expect(uploads).toHaveLength(0);
  });

  it('finds the bucket path in a public link', () => {
    expect(storagePathFromUrl(publicUrl(`${farm}/logo-a.jpg`))).toBe(`${farm}/logo-a.jpg`);
    expect(storagePathFromUrl(`${publicUrl(`${farm}/a%20b.jpg`)}?t=1`)).toBe(`${farm}/a b.jpg`);
    expect(storagePathFromUrl('https://elsewhere.example/pic.jpg')).toBeNull();
    expect(storagePathFromUrl(null)).toBeNull();
  });

  it('deletes the old file behind a link, and ignores links that are not ours', async () => {
    const { client, removed } = sellerClient();
    expect(await removeFarmImage(client, publicUrl(`${farm}/old.jpg`))).toBe(true);
    expect(removed).toEqual([[`${farm}/old.jpg`]]);
    expect(await removeFarmImage(client, 'https://elsewhere.example/pic.jpg')).toBe(false);
    expect(await removeFarmImage(client, null)).toBe(false);
    expect(removed).toHaveLength(1);
  });

  it('a failed delete does not break the screen', async () => {
    const { client } = sellerClient({}, { removeError: true });
    expect(await removeFarmImage(client, publicUrl(`${farm}/old.jpg`))).toBe(false);
  });
});
