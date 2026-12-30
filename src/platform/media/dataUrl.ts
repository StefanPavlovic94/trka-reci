// Blob ↔ data URL (architecture §3, §12): backups (.trka.json) and .gtb imports carry pictures and
// recordings as data URL strings, while the repository stores Blobs. Works without FileReader (also
// in Node), so the conversion is the same in the app and in unit tests.

/** MIME type used for a Blob without a type. */
export const DEFAULT_MIME_TYPE = 'application/octet-stream';

/** Bytes per `String.fromCharCode` call (keeps the argument list well below engine limits). */
const CHUNK = 0x8000;

/** `blob` as a base64 data URL: `data:<blob.type>;base64,<bytes>` (type defaults to octet-stream). */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return `data:${blob.type || DEFAULT_MIME_TYPE};base64,${btoa(binary)}`;
}

const DATA_URL = /^data:([^,]*?)(;base64)?,(.*)$/is;

/** Percent-decodes `data` into octets (`%XX` → one byte, any other character → its UTF-8 bytes). */
function percentDecode(data: string): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < data.length;) {
    const hex = data[i] === '%' ? data.slice(i + 1, i + 3) : '';
    if (/^[0-9a-f]{2}$/i.test(hex)) {
      out.push(parseInt(hex, 16));
      i += 3;
    } else {
      const cp = data.codePointAt(i)!;
      const ch = String.fromCodePoint(cp);
      out.push(...encoder.encode(ch));
      i += ch.length;
    }
  }
  return new Uint8Array(out);
}

/**
 * The Blob of a data URL (base64 or percent-encoded). The MIME type is the one of the URL
 * (`text/plain;charset=US-ASCII` when empty, as in RFC 2397). Throws on anything that is not a
 * valid data URL (e.g. broken base64).
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = DATA_URL.exec(dataUrl.trim());
  if (!match) throw new Error('Not a data URL');
  const [, header, base64, data] = match;
  const type = header.trim() || 'text/plain;charset=US-ASCII';
  let bytes: Uint8Array<ArrayBuffer>;
  if (base64) {
    let binary: string;
    try {
      binary = atob(decodeURIComponent(data));
    } catch {
      throw new Error('Invalid base64 in data URL');
    }
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } else {
    bytes = percentDecode(data);
  }
  return new Blob([bytes], { type });
}
