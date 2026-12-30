// Fake ImageResizer for unit tests (architecture §6): no canvas; records the files and returns a
// small JPEG blob per call (or rejects with `fail: true`).
import type { ImageResizer } from '../ports';

export class FakeImageResizer implements ImageResizer {
  /** Files passed to resize(), in order. */
  readonly files: Blob[] = [];
  /** Blobs returned by resize(), in order. */
  readonly results: Blob[] = [];
  /** When true, resize() rejects (an unreadable picture). */
  fail: boolean;

  constructor(options: { fail?: boolean } = {}) {
    this.fail = options.fail ?? false;
  }

  async resize(file: Blob): Promise<Blob> {
    this.files.push(file);
    if (this.fail) throw new Error('Image could not be decoded');
    const blob = new Blob([`resized ${this.results.length + 1}`], { type: 'image/jpeg' });
    this.results.push(blob);
    return blob;
  }
}
