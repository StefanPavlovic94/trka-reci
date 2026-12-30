// Picture of a word from a file or the camera (architecture §1.1, §3): the parent's photo is drawn
// onto a canvas no larger than MAX_IMAGE_SIZE px on its longer side and stored as JPEG, so IndexedDB
// and backups stay small. Browser APIs are injected (`ImageResizeDeps`) so the scaling is tested with
// a mock canvas; `browserImageResizeDeps()` uses createImageBitmap (or an <img> fallback) and <canvas>.
import type { ImageResizer } from '../ports';

/** Longer side of a stored picture, in px. */
export const MAX_IMAGE_SIZE = 512;
/** Output format of a stored picture. */
export const IMAGE_MIME_TYPE = 'image/jpeg';
/** JPEG quality of a stored picture. */
export const JPEG_QUALITY = 0.85;

export interface Size {
  width: number;
  height: number;
}

/**
 * `size` scaled down to fit `max` × `max`, keeping the aspect ratio (rounded, at least 1 px).
 * A picture that already fits is not enlarged.
 */
export function fitWithin({ width, height }: Size, max = MAX_IMAGE_SIZE): Size {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** A decoded picture ready to be drawn; `close()` frees it. */
export interface DecodedImage extends Size {
  source: CanvasImageSource;
  close(): void;
}

/** The part of a 2D context the resize uses. */
export type ResizeContext = Pick<
  CanvasRenderingContext2D,
  'drawImage' | 'fillRect' | 'fillStyle' | 'imageSmoothingEnabled' | 'imageSmoothingQuality'
>;

/** The part of a canvas the resize uses (an HTMLCanvasElement fits). */
export interface ResizeCanvas {
  width: number;
  height: number;
  getContext(contextId: '2d'): ResizeContext | null;
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

export interface ImageResizeDeps {
  /** Decodes an image file; rejects when it is not a picture the browser can read. */
  decode(file: Blob): Promise<DecodedImage>;
  /** A new canvas of `width` × `height` px. */
  createCanvas(width: number, height: number): ResizeCanvas;
}

/**
 * `file` (any picture the browser can decode) as a JPEG Blob of at most MAX_IMAGE_SIZE px on the
 * longer side, quality JPEG_QUALITY. Transparent areas become white. Rejects when the file cannot
 * be decoded or encoded.
 */
export async function resizeImage(
  file: Blob,
  deps: ImageResizeDeps = browserImageResizeDeps(),
): Promise<Blob> {
  const image = await deps.decode(file);
  try {
    if (!(image.width > 0 && image.height > 0)) throw new Error('Image has no size');
    const { width, height } = fitWithin(image);
    const canvas = deps.createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is not available');
    // JPEG has no transparency: without a background transparent pixels would turn black.
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, IMAGE_MIME_TYPE, JPEG_QUALITY),
    );
    if (!blob) throw new Error('Canvas could not encode the image');
    return blob;
  } finally {
    image.close();
  }
}

/** Decodes through an <img> element (browsers without createImageBitmap, or formats it rejects such as SVG). */
function decodeWithImageElement(file: Blob, doc: Document): Promise<DecodedImage> {
  const url = URL.createObjectURL(file);
  const img = doc.createElement('img');
  return new Promise<DecodedImage>((resolve, reject) => {
    img.onload = () =>
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        close: () => URL.revokeObjectURL(url),
      });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image could not be decoded'));
    };
    img.src = url;
  });
}

/** Browser implementation: createImageBitmap (EXIF orientation applied) with an <img> fallback, <canvas>. */
export function browserImageResizeDeps(win: Window = window): ImageResizeDeps {
  return {
    async decode(file) {
      if (typeof win.createImageBitmap === 'function') {
        try {
          const bitmap = await win.createImageBitmap(file);
          return {
            source: bitmap,
            width: bitmap.width,
            height: bitmap.height,
            close: () => bitmap.close(),
          };
        } catch {
          // Fall through to <img> (e.g. SVG files in Chrome).
        }
      }
      return decodeWithImageElement(file, win.document);
    },
    createCanvas(width, height) {
      const canvas = win.document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    },
  };
}

/** `ImageResizer` port (AppServices.imageResizer) backed by `resizeImage`. */
export function createImageResizer(deps?: ImageResizeDeps): ImageResizer {
  return { resize: (file) => resizeImage(file, deps) };
}
