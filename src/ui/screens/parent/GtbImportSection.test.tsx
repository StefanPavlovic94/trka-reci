import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { resetState, wordCounts } from '../../../app/state';
import { createTestServices, withServices, type TestServices } from '../../../app/testServices';
import { seedDefaults } from '../../../storage/seed';
import { MISSING_IMAGE_EMOJI } from '../../components/WordImage';
import { GtbImportSection } from './GtbImportSection';
// The e2e example file (architecture §12.2), loaded as text.
import PRIMER from '../../../../e2e/fixtures/primer.gtb?raw';

let services: TestServices;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  services = createTestServices();
  await seedDefaults(services.repo);
  // The http image of primer.gtb ("kapa") is not reachable.
  fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  resetState();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderSection = () => render(withServices(<GtbImportSection />, services));
const fileInput = () => screen.getByLabelText('Izaberi .gtb fajl') as HTMLInputElement;
const levelSelect = () => screen.getByLabelText('Nivo') as HTMLSelectElement;
const easyCheckbox = () => screen.getByLabelText('Uvezi i lake kartice') as HTMLInputElement;
const importButton = () => screen.getByRole('button', { name: 'Uvezi' }) as HTMLButtonElement;
const status = () => screen.getByRole('status').textContent;
const alerts = () => screen.queryAllByRole('alert').map((a) => a.textContent);
const texts = async (levelId: 'l1' | 'l3') =>
  (await services.repo.listWords(levelId)).map((w) => w.text);

async function choose(file: File) {
  const el = fileInput();
  Object.defineProperty(el, 'files', { value: [file], configurable: true });
  await act(async () => {
    fireEvent.change(el);
  });
}

const gtbFile = (content = PRIMER, name = 'primer.gtb') =>
  new File([content], name, { type: 'application/octet-stream' });

async function runImport() {
  await act(async () => {
    fireEvent.click(importButton());
  });
  await waitFor(() => expect(screen.queryByTestId('gtb-busy')).toBeNull());
}

describe('GtbImportSection', () => {
  it('shows the file input, the level select (l3 by default), the easy-cards checkbox and Uvezi', () => {
    renderSection();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Uvoz iz Govornog trenera');
    expect(fileInput().type).toBe('file');
    expect(fileInput().accept).toContain('.gtb');
    expect(screen.getByTestId('gtb-file').textContent).toBe('Fajl nije izabran.');
    expect([...levelSelect().options].map((o) => [o.value, o.textContent])).toEqual([
      ['l1', '1. Zvuci auta'],
      ['l2', '2. Slogovi i kratke reči'],
      ['l3', '3. Reči sa slike'],
      ['l4', '4. Dve reči'],
    ]);
    expect(levelSelect().value).toBe('l3');
    expect(easyCheckbox().checked).toBe(false);
    // Nothing to import before a file is chosen.
    expect(importButton().disabled).toBe(true);
    expect(status()).toBe('');
  });

  it('imports the speech cards to the end of the chosen level and shows the report', async () => {
    renderSection();
    const before = await texts('l3');
    await choose(gtbFile());
    expect(screen.getByTestId('gtb-file').textContent).toBe('Izabran fajl: „primer.gtb“');
    // Choosing alone changes nothing.
    expect(await texts('l3')).toEqual(before);
    expect(importButton().disabled).toBe(false);

    await runImport();
    expect(status()).toBe('Uvezeno: 3, preskočeno (već postoji): 0, bez slike/snimka: 1.');
    expect(alerts()).toEqual([]);
    expect(await texts('l3')).toEqual([...before, 'sunce', 'riba', 'kapa']);
    const kapa = (await services.repo.listWords('l3')).at(-1)!;
    expect(kapa.image).toEqual({ kind: 'emoji', emoji: MISSING_IMAGE_EMOJI });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://example.com/govorni-trener/kapa.png',
      expect.objectContaining({ credentials: 'omit' }),
    );
    // The home screen's word counts are refreshed.
    expect(wordCounts.value.l3).toBe(before.length + 3);
  });

  it('with "Uvezi i lake kartice" adds the easy cards too; a second import skips everything', async () => {
    renderSection();
    const before = await texts('l3');
    await choose(gtbFile());
    fireEvent.click(easyCheckbox());
    expect(easyCheckbox().checked).toBe(true);
    await runImport();
    expect(status()).toBe('Uvezeno: 5, preskočeno (već postoji): 0, bez slike/snimka: 1.');
    expect(await texts('l3')).toEqual([...before, 'sunce', 'riba', 'kapa', 'krava', 'ovca']);

    await runImport();
    expect(status()).toBe('Uvezeno: 0, preskočeno (već postoji): 5, bez slike/snimka: 0.');
    expect(await texts('l3')).toHaveLength(before.length + 5);
  });

  it('imports into the level chosen in the select', async () => {
    renderSection();
    const l1 = await texts('l1');
    const l3 = await texts('l3');
    fireEvent.change(levelSelect(), { target: { value: 'l1' } });
    await choose(gtbFile());
    await runImport();
    expect(await texts('l1')).toEqual([...l1, 'sunce', 'riba', 'kapa']);
    expect(await texts('l3')).toEqual(l3);
    expect(wordCounts.value.l1).toBe(l1.length + 3);
  });

  it('an invalid file shows the parser message and changes nothing', async () => {
    renderSection();
    const before = await services.repo.exportAll();
    await choose(gtbFile(JSON.stringify({ ...JSON.parse(PRIMER), format: 'gtb-xml' })));
    await runImport();
    expect(alerts()).toEqual([
      'Nepodržan format fajla. Očekuje se izvoz kartica iz Govornog trenera.',
    ]);
    expect(status()).toBe('');
    expect(await services.repo.exportAll()).toEqual(before);

    await choose(gtbFile('{"app":'));
    // Choosing another file clears the old message.
    expect(alerts()).toEqual([]);
    await runImport();
    expect(alerts()).toEqual(['Fajl nije ispravan JSON.']);
    expect(await services.repo.exportAll()).toEqual(before);
  });

  it('a failed write shows a message; the level stays as it was', async () => {
    renderSection();
    const before = await texts('l3');
    vi.spyOn(services.repo, 'importWords').mockRejectedValue(new Error('QuotaExceededError'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await choose(gtbFile());
    await runImport();
    expect(alerts()).toEqual(['Uvoz nije uspeo. Podaci nisu promenjeni.']);
    expect(status()).toBe('');
    expect(await texts('l3')).toEqual(before);
  });

  it('a file that cannot be read shows a message', async () => {
    renderSection();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = gtbFile();
    vi.spyOn(broken, 'text').mockRejectedValue(new Error('NotReadableError'));
    await choose(broken);
    await runImport();
    expect(alerts()).toEqual(['Fajl nije moguće pročitati.']);
  });

  it('disables the controls while importing', async () => {
    renderSection();
    let release: (() => void) | undefined;
    const original = services.repo.importWords.bind(services.repo);
    vi.spyOn(services.repo, 'importWords').mockImplementation(async (words, media) => {
      await new Promise<void>((resolve) => (release = resolve));
      return original(words, media);
    });
    await choose(gtbFile());
    await act(async () => {
      fireEvent.click(importButton());
    });
    await waitFor(() => expect(screen.getByTestId('gtb-busy').textContent).toBe('Uvozim kartice…'));
    expect(importButton().disabled).toBe(true);
    expect(levelSelect().disabled).toBe(true);
    expect(easyCheckbox().disabled).toBe(true);
    expect(fileInput().disabled).toBe(true);
    // The write starts only after the media are prepared.
    await waitFor(() => expect(release).toBeDefined());
    await act(async () => release!());
    await waitFor(() => expect(screen.queryByTestId('gtb-busy')).toBeNull());
    expect(status()).toContain('Uvezeno: 3');
  });
});
