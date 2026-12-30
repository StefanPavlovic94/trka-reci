import { describe, expect, it, vi } from 'vitest';
import type { GtbWordDraft } from '../../../core/gtb/gtbFormat';
import type { Word } from '../../../core/model';
import { MemoryRepository } from '../../../storage/memoryRepository';
import { seedDefaults } from '../../../storage/seed';
import { MISSING_IMAGE_EMOJI } from '../../components/WordImage';
import {
  importGtb,
  loadMediaBlob,
  planGtbImport,
  prepareGtbImport,
  type FetchFn,
} from './gtbImport';
// The e2e example file (architecture §12.2), loaded as text.
import PRIMER from '../../../../e2e/fixtures/primer.gtb?raw';

const SVG_URL = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"/>')}`;
const WAV_URL = `data:audio/wav;base64,${btoa('RIFF....WAVE')}`;
const NOW = Date.parse('2026-12-30T10:00:00.000Z');

const draft = (text: string, extra: Partial<GtbWordDraft> = {}): GtbWordDraft => ({
  text,
  passPhrases: [],
  source: 'speech',
  ...extra,
});

const ids = () => {
  let n = 0;
  return () => `id-${++n}`;
};

/** A fetch that answers every URL with `body` / `status` / `type`. */
const fetchWith =
  (body: string, { status = 200, type = 'image/png' } = {}): FetchFn =>
  async () =>
    new Response(new Blob([body], { type }), { status });

const failingFetch: FetchFn = async () => {
  throw new TypeError('Failed to fetch');
};

describe('planGtbImport', () => {
  it('skips drafts whose normalized text exists in the level or earlier in the file', () => {
    const existing = [{ text: 'Kuća' }, { text: 'pas' }];
    const plan = planGtbImport(
      [draft('kuca'), draft('sunce'), draft(' PAS!'), draft('Sunce'), draft('riba')],
      existing,
    );
    expect(plan.drafts.map((d) => d.text)).toEqual(['sunce', 'riba']);
    expect(plan.skipped).toBe(3);
  });

  it('keeps everything when nothing matches', () => {
    expect(planGtbImport([draft('a'), draft('b')], [])).toEqual({
      drafts: [draft('a'), draft('b')],
      skipped: 0,
    });
  });
});

describe('loadMediaBlob', () => {
  it('decodes a data URL with its MIME type', async () => {
    const blob = await loadMediaBlob(SVG_URL, 'image');
    expect(blob?.type).toBe('image/svg+xml');
    expect(await blob?.text()).toContain('<svg');
  });

  it('rejects a broken data URL or one of the wrong type', async () => {
    expect(await loadMediaBlob('data:image/png;base64,***', 'image')).toBeNull();
    expect(await loadMediaBlob(WAV_URL, 'image')).toBeNull();
    expect(await loadMediaBlob(SVG_URL, 'audio')).toBeNull();
    expect(await loadMediaBlob('data:image/png;base64,', 'image')).toBeNull();
  });

  it('downloads an http(s) URL without cookies and with an abort signal', async () => {
    const fetchFn = vi.fn(fetchWith('png'));
    const blob = await loadMediaBlob('https://example.com/a.png', 'image', { fetchFn });
    expect(await blob?.text()).toBe('png');
    expect(fetchFn).toHaveBeenCalledWith('https://example.com/a.png', {
      credentials: 'omit',
      signal: expect.any(AbortSignal),
    });
  });

  it('accepts audio, video/webm and untyped downloads for a recording', async () => {
    const url = 'http://example.com/a';
    for (const type of ['audio/mpeg', 'video/webm', '', 'application/octet-stream']) {
      expect(
        await loadMediaBlob(url, 'audio', { fetchFn: fetchWith('x', { type }) }),
      ).not.toBeNull();
    }
  });

  it('returns null on a network error, a non-2xx status, an empty body or a wrong type', async () => {
    const url = 'http://example.com/a.png';
    expect(await loadMediaBlob(url, 'image', { fetchFn: failingFetch })).toBeNull();
    expect(
      await loadMediaBlob(url, 'image', { fetchFn: fetchWith('nf', { status: 404 }) }),
    ).toBeNull();
    expect(await loadMediaBlob(url, 'image', { fetchFn: fetchWith('') })).toBeNull();
    expect(
      await loadMediaBlob(url, 'image', { fetchFn: fetchWith('<html>', { type: 'text/html' }) }),
    ).toBeNull();
  });

  it('gives up after the timeout', async () => {
    const hanging: FetchFn = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
      });
    expect(
      await loadMediaBlob('http://example.com/slow.png', 'image', {
        fetchFn: hanging,
        timeoutMs: 5,
      }),
    ).toBeNull();
  });
});

describe('prepareGtbImport', () => {
  it('creates words at the end of the level with their media', async () => {
    const prepared = await prepareGtbImport(
      [
        draft('sunce', { imageUrl: SVG_URL, passPhrases: ['sun'] }),
        draft('riba', { imageUrl: SVG_URL, audioUrl: WAV_URL }),
        draft('ovca', { source: 'easy' }),
      ],
      { levelId: 'l3', startOrder: 8, now: NOW, newId: ids() },
    );
    expect(prepared.words).toEqual<Word[]>([
      {
        id: 'id-1',
        levelId: 'l3',
        text: 'sunce',
        passPhrases: ['sun'],
        order: 8,
        image: { kind: 'media', mediaId: 'id-2' },
      },
      {
        id: 'id-3',
        levelId: 'l3',
        text: 'riba',
        passPhrases: [],
        order: 9,
        image: { kind: 'media', mediaId: 'id-4' },
        recordingId: 'id-5',
      },
      {
        id: 'id-6',
        levelId: 'l3',
        text: 'ovca',
        passPhrases: [],
        order: 10,
        image: { kind: 'emoji', emoji: MISSING_IMAGE_EMOJI },
      },
    ]);
    expect(prepared.media.map((m) => [m.id, m.kind, m.mimeType, m.createdAt])).toEqual([
      ['id-2', 'image', 'image/svg+xml', '2026-12-30T10:00:00.000Z'],
      ['id-4', 'image', 'image/svg+xml', '2026-12-30T10:00:00.000Z'],
      ['id-5', 'audio', 'audio/wav', '2026-12-30T10:00:00.000Z'],
    ]);
    // A card without media in the file is not a failure.
    expect(prepared.missing).toBe(0);
  });

  it('a picture or recording that cannot be loaded gives 🖼️ / no recording and is counted once', async () => {
    const prepared = await prepareGtbImport(
      [
        draft('kapa', { imageUrl: 'http://example.com/kapa.png' }),
        draft('lav', { imageUrl: 'http://example.com/lav.png', audioUrl: 'http://x/lav.wav' }),
        draft('riba', { imageUrl: SVG_URL, audioUrl: 'data:audio/wav;base64,%%%' }),
      ],
      { levelId: 'l2', startOrder: 0, now: NOW, newId: ids(), fetchFn: failingFetch },
    );
    expect(prepared.words.map((w) => [w.text, w.image, w.recordingId])).toEqual([
      ['kapa', { kind: 'emoji', emoji: MISSING_IMAGE_EMOJI }, undefined],
      ['lav', { kind: 'emoji', emoji: MISSING_IMAGE_EMOJI }, undefined],
      ['riba', { kind: 'media', mediaId: 'id-4' }, undefined],
    ]);
    expect(prepared.media).toHaveLength(1);
    expect(prepared.missing).toBe(3);
  });

  it('stores an untyped download as application/octet-stream', async () => {
    const prepared = await prepareGtbImport([draft('a', { imageUrl: 'https://e.com/a' })], {
      levelId: 'l3',
      startOrder: 0,
      now: NOW,
      newId: ids(),
      fetchFn: fetchWith('img', { type: '' }),
    });
    expect(prepared.media[0].mimeType).toBe('application/octet-stream');
  });
});

describe('importGtb (primer.gtb)', () => {
  async function seeded() {
    const repo = new MemoryRepository();
    await seedDefaults(repo);
    return repo;
  }
  const options = { now: NOW, fetchFn: failingFetch };

  it('adds the 3 speech cards to the end of l3 with pictures, recording and pass phrases', async () => {
    const repo = await seeded();
    const before = await repo.listWords('l3');
    const result = await importGtb(repo, PRIMER, { ...options, levelId: 'l3', includeEasy: false });
    expect(result).toEqual({ ok: true, report: { imported: 3, skipped: 0, missing: 1 } });

    const after = await repo.listWords('l3');
    expect(after.slice(0, before.length)).toEqual(before);
    const added = after.slice(before.length);
    expect(added.map((w) => [w.text, w.order, w.passPhrases])).toEqual([
      ['sunce', 8, ['sunse', 'unce', 'sun']],
      ['riba', 9, ['iba', 'liba']],
      ['kapa', 10, ['apa', 'kaba']],
    ]);
    expect(added.map((w) => w.image.kind)).toEqual(['media', 'media', 'emoji']);
    const riba = added[1];
    expect((await repo.getMedia(riba.recordingId!))?.mimeType).toBe('audio/wav');
    expect(added[0].recordingId).toBeUndefined();
  });

  it('with the easy cards adds 5; importing the same file again skips all 5', async () => {
    const repo = await seeded();
    const first = await importGtb(repo, PRIMER, { ...options, levelId: 'l3', includeEasy: true });
    expect(first).toEqual({ ok: true, report: { imported: 5, skipped: 0, missing: 1 } });
    expect((await repo.listWords('l3')).slice(-2).map((w) => [w.text, w.passPhrases])).toEqual([
      ['krava', []],
      ['ovca', []],
    ]);
    const before = await repo.exportAll();
    const again = await importGtb(repo, PRIMER, { ...options, levelId: 'l3', includeEasy: true });
    expect(again).toEqual({ ok: true, report: { imported: 0, skipped: 5, missing: 0 } });
    expect(await repo.exportAll()).toEqual(before);
  });

  it('an invalid file returns the parser message and writes nothing', async () => {
    const repo = await seeded();
    const spy = vi.spyOn(repo, 'importWords');
    const wrongFormat = JSON.stringify({ ...JSON.parse(PRIMER), format: 'drugi' });
    const result = await importGtb(repo, wrongFormat, {
      ...options,
      levelId: 'l3',
      includeEasy: true,
    });
    expect(result).toEqual({
      ok: false,
      error: 'Nepodržan format fajla. Očekuje se izvoz kartica iz Govornog trenera.',
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('a failed write rejects and leaves the level as it was', async () => {
    const repo = await seeded();
    const before = await repo.listWords('l3');
    vi.spyOn(repo, 'importWords').mockRejectedValue(new Error('QuotaExceededError'));
    await expect(
      importGtb(repo, PRIMER, { ...options, levelId: 'l3', includeEasy: false }),
    ).rejects.toThrow('QuotaExceededError');
    expect(await repo.listWords('l3')).toEqual(before);
  });
});
