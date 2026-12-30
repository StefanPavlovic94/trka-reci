import { describe, expect, it } from 'vitest';
import { DEFAULT_MIME_TYPE, blobToDataUrl, dataUrlToBlob } from './dataUrl';

const bytesOf = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

/** Every byte value 0..255, a few times over (also crosses the 32 KiB chunk boundary). */
function allBytes(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = (i * 7 + 3) % 256;
  return out;
}

describe('blobToDataUrl / dataUrlToBlob', () => {
  it('are inverse: the same MIME type and the same bytes', async () => {
    for (const [type, bytes] of [
      ['image/jpeg', allBytes(256)],
      ['image/png', allBytes(70_000)],
      ['audio/webm;codecs=opus', allBytes(1000)],
      ['text/plain', new TextEncoder().encode('Dete Test — ćšđžč')],
      ['image/gif', new Uint8Array(0)],
    ] as const) {
      const blob = new Blob([bytes], { type });
      const url = await blobToDataUrl(blob);
      expect(url.startsWith(`data:${type};base64,`)).toBe(true);
      const back = dataUrlToBlob(url);
      expect(back.type).toBe(type);
      expect(await bytesOf(back)).toEqual([...bytes]);
      // …and the other way round.
      expect(await blobToDataUrl(back)).toBe(url);
    }
  });

  it('encodes standard base64', async () => {
    const blob = new Blob([new Uint8Array([0, 1, 2, 250, 255])], { type: 'image/png' });
    expect(await blobToDataUrl(blob)).toBe('data:image/png;base64,AAEC+v8=');
  });

  it('a Blob without a type becomes application/octet-stream', async () => {
    const url = await blobToDataUrl(new Blob([new Uint8Array([1, 2, 3])]));
    expect(url).toBe(`data:${DEFAULT_MIME_TYPE};base64,AQID`);
    expect(dataUrlToBlob(url).type).toBe(DEFAULT_MIME_TYPE);
  });

  it('reads percent-encoded (non-base64) data URLs, e.g. an inline SVG', async () => {
    const blob = dataUrlToBlob('data:image/svg+xml;charset=utf-8,%3Csvg%3E%C4%87%3C/svg%3E č');
    expect(blob.type).toBe('image/svg+xml;charset=utf-8');
    expect(await blob.text()).toBe('<svg>ć</svg> č');
    expect(await bytesOf(dataUrlToBlob('data:,%FF%00'))).toEqual([255, 0]);
    expect(dataUrlToBlob('data:,hello').type).toBe('text/plain;charset=us-ascii');
  });

  it('accepts surrounding whitespace and an upper-case base64 marker', async () => {
    const blob = dataUrlToBlob('  data:image/png;BASE64,AQID \n');
    expect(blob.type).toBe('image/png');
    expect(await bytesOf(blob)).toEqual([1, 2, 3]);
  });

  it('throws for something that is not a data URL or has broken base64', () => {
    expect(() => dataUrlToBlob('https://example.org/a.png')).toThrow();
    expect(() => dataUrlToBlob('data:image/png;base64')).toThrow();
    expect(() => dataUrlToBlob('data:image/png;base64,@@@')).toThrow();
  });
});
