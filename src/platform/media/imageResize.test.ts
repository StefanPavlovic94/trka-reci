import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  browserImageResizeDeps,
  createImageResizer,
  IMAGE_MIME_TYPE,
  JPEG_QUALITY,
  MAX_IMAGE_SIZE,
  fitWithin,
  resizeImage,
  type ImageResizeDeps,
  type ResizeCanvas,
} from './imageResize';

/** Mock canvas: records its size, the drawing calls and the encoding parameters. */
function mockDeps(source: { width: number; height: number }, opts: { encodeFails?: boolean } = {}) {
  const closed = vi.fn();
  const image = { tag: 'decoded' } as unknown as CanvasImageSource;
  const drawImage = vi.fn();
  const fillRect = vi.fn();
  const ctx = {
    drawImage,
    fillRect,
    fillStyle: '' as string | CanvasGradient | CanvasPattern,
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low' as ImageSmoothingQuality,
  };
  const canvases: (ResizeCanvas & { encodedAs?: [string?, number?] })[] = [];
  const deps: ImageResizeDeps = {
    decode: vi.fn(async () => ({ source: image, ...source, close: closed })),
    createCanvas: (width, height) => {
      const canvas: ResizeCanvas & { encodedAs?: [string?, number?] } = {
        width,
        height,
        getContext: () => ctx,
        toBlob(callback, type, quality) {
          canvas.encodedAs = [type, quality];
          callback(opts.encodeFails ? null : new Blob(['jpeg'], { type: type ?? 'image/png' }));
        },
      };
      canvases.push(canvas);
      return canvas;
    },
  };
  return { deps, ctx, canvases, image, closed };
}

describe('fitWithin', () => {
  it('scales the longer side down to 512 px and keeps the aspect ratio', () => {
    expect(fitWithin({ width: 2000, height: 1000 })).toEqual({ width: 512, height: 256 });
    expect(fitWithin({ width: 1000, height: 2000 })).toEqual({ width: 256, height: 512 });
    expect(fitWithin({ width: 4032, height: 3024 })).toEqual({ width: 512, height: 384 });
    expect(fitWithin({ width: 600, height: 600 })).toEqual({ width: 512, height: 512 });
  });

  it('does not enlarge a smaller picture', () => {
    expect(fitWithin({ width: 300, height: 200 })).toEqual({ width: 300, height: 200 });
    expect(fitWithin({ width: 512, height: 100 })).toEqual({ width: 512, height: 100 });
  });

  it('never gives a side below 1 px', () => {
    expect(fitWithin({ width: 10_000, height: 3 })).toEqual({ width: 512, height: 1 });
  });
});

describe('resizeImage (mock canvas)', () => {
  it('draws 2000×1000 onto a 512×256 canvas and encodes JPEG with quality 0.85', async () => {
    const { deps, ctx, canvases, image, closed } = mockDeps({ width: 2000, height: 1000 });
    const file = new Blob(['png'], { type: 'image/png' });
    const out = await resizeImage(file, deps);

    expect(deps.decode).toHaveBeenCalledWith(file);
    expect(canvases).toHaveLength(1);
    expect(canvases[0]).toMatchObject({ width: 512, height: 256 });
    expect(canvases[0].width / canvases[0].height).toBe(2000 / 1000);
    expect(ctx.drawImage).toHaveBeenCalledWith(image, 0, 0, 512, 256);
    expect(canvases[0].encodedAs).toEqual([IMAGE_MIME_TYPE, JPEG_QUALITY]);
    expect(IMAGE_MIME_TYPE).toBe('image/jpeg');
    expect(JPEG_QUALITY).toBe(0.85);
    expect(MAX_IMAGE_SIZE).toBe(512);
    expect(out.type).toBe('image/jpeg');
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('keeps a smaller picture at its size (no upscaling)', async () => {
    const { deps, ctx, canvases } = mockDeps({ width: 320, height: 240 });
    await resizeImage(new Blob(['x']), deps);
    expect(canvases[0]).toMatchObject({ width: 320, height: 240 });
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 320, 240);
  });

  it('paints a white background first (transparent PNG → white, not black JPEG)', async () => {
    const { deps, ctx } = mockDeps({ width: 100, height: 50 });
    await resizeImage(new Blob(['x']), deps);
    expect(ctx.fillStyle).toBe('#FFFFFF');
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 100, 50);
    expect(ctx.fillRect.mock.invocationCallOrder[0]).toBeLessThan(
      ctx.drawImage.mock.invocationCallOrder[0],
    );
    expect(ctx.imageSmoothingQuality).toBe('high');
  });

  it('rejects when the file cannot be decoded', async () => {
    const { deps } = mockDeps({ width: 1, height: 1 });
    deps.decode = () => Promise.reject(new Error('not an image'));
    await expect(resizeImage(new Blob(['x']), deps)).rejects.toThrow('not an image');
  });

  it('rejects (and frees the decoded picture) when encoding fails or the picture has no size', async () => {
    const failing = mockDeps({ width: 100, height: 100 }, { encodeFails: true });
    await expect(resizeImage(new Blob(['x']), failing.deps)).rejects.toThrow();
    expect(failing.closed).toHaveBeenCalledTimes(1);

    const empty = mockDeps({ width: 0, height: 0 });
    await expect(resizeImage(new Blob(['x']), empty.deps)).rejects.toThrow();
    expect(empty.closed).toHaveBeenCalledTimes(1);
  });

  it('rejects when the canvas has no 2D context', async () => {
    const { deps } = mockDeps({ width: 100, height: 100 });
    const create = deps.createCanvas;
    deps.createCanvas = (w, h) => ({ ...create(w, h), getContext: () => null });
    await expect(resizeImage(new Blob(['x']), deps)).rejects.toThrow();
  });
});

describe('browserImageResizeDeps', () => {
  afterEach(() => vi.restoreAllMocks());

  /** Fake window: `createImageBitmap` as given; <img> loads (or fails) asynchronously. */
  function fakeWindow(createImageBitmap?: (file: Blob) => Promise<unknown>, imgFails = false) {
    const imgs: Record<string, unknown>[] = [];
    const document = {
      createElement(tag: string) {
        if (tag === 'canvas') return { tag, width: 0, height: 0 };
        const img: Record<string, unknown> = { tag, naturalWidth: 640, naturalHeight: 480 };
        Object.defineProperty(img, 'src', {
          set(value: string) {
            img.url = value;
            setTimeout(() =>
              imgFails ? (img.onerror as () => void)() : (img.onload as () => void)(),
            );
          },
        });
        imgs.push(img);
        return img;
      },
    };
    return { win: { createImageBitmap, document } as unknown as Window, imgs };
  }

  it('decodes with createImageBitmap and closes the bitmap', async () => {
    const close = vi.fn();
    const bitmap = { width: 2000, height: 1000, close };
    const { win } = fakeWindow(async () => bitmap);
    const decoded = await browserImageResizeDeps(win).decode(new Blob(['x']));
    expect(decoded).toMatchObject({ source: bitmap, width: 2000, height: 1000 });
    decoded.close();
    expect(close).toHaveBeenCalled();
  });

  it('falls back to an <img> when createImageBitmap is missing or rejects; revokes its URL', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/1');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    for (const bitmap of [undefined, () => Promise.reject(new Error('svg'))]) {
      const { win, imgs } = fakeWindow(bitmap);
      const decoded = await browserImageResizeDeps(win).decode(new Blob(['<svg/>']));
      expect(decoded).toMatchObject({ source: imgs[0], width: 640, height: 480 });
      expect(imgs[0].url).toBe('blob:test/1');
      decoded.close();
    }
    expect(create).toHaveBeenCalledTimes(2);
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it('rejects (and revokes) when the <img> cannot load the file', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/2');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const { win } = fakeWindow(undefined, true);
    await expect(browserImageResizeDeps(win).decode(new Blob(['x']))).rejects.toThrow();
    expect(revoke).toHaveBeenCalledWith('blob:test/2');
  });

  it('creates a canvas of the requested size', () => {
    const { win } = fakeWindow();
    expect(browserImageResizeDeps(win).createCanvas(512, 256)).toMatchObject({
      width: 512,
      height: 256,
    });
  });
});

describe('createImageResizer', () => {
  it('resizes through the given dependencies', async () => {
    const { deps, canvases } = mockDeps({ width: 2000, height: 1000 });
    const out = await createImageResizer(deps).resize(new Blob(['x']));
    expect(out.type).toBe('image/jpeg');
    expect(canvases[0]).toMatchObject({ width: 512, height: 256 });
  });
});
