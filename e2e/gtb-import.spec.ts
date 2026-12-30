import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  enterParent,
  installFakes,
  say,
  spokenTexts,
  startLevel,
  waitForListening,
} from './support/helpers';

/**
 * Import from "Govorni trener" (T-036, PRD §3.4, §7, §8 "uvoz .gtb primera", architecture §12.2):
 * e2e/fixtures/primer.gtb (3 speech cards: sunce, riba, kapa; 2 easy: krava, ovca) is imported into a
 * level from the BackupScreen. New words go to the end of the level with their pictures, recording
 * and pass phrases; words that already exist are skipped; an http picture that cannot be loaded gives
 * 🖼️ and is counted; an invalid file changes nothing; an imported recording is played on the track.
 */

const PRIMER_PATH = 'e2e/fixtures/primer.gtb';
const KAPA_URL = 'http://example.com/govorni-trener/kapa.png';
const report = (imported: number, skipped: number, missing: number) =>
  `Uvezeno: ${imported}, preskočeno (već postoji): ${skipped}, bez slike/snimka: ${missing}.`;

/** Goes to a parent route inside the running app (the parent session stays). */
async function goParent(page: Page, hash: string) {
  await page.evaluate((h) => {
    window.location.hash = h;
  }, hash);
}

async function openLevelWords(page: Page, levelId: string) {
  await goParent(page, `#/roditelj/nivoi/${levelId}`);
  await expect(page.getByTestId('parent-level-words')).toBeVisible();
  await expect(page.getByText('Učitavanje…')).toHaveCount(0);
}

/** The "Uvoz iz Govornog trenera" section of the BackupScreen. */
async function openGtbImport(page: Page): Promise<Locator> {
  await goParent(page, '#/roditelj');
  await page.getByRole('link', { name: 'Backup i uvoz' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/backup$/);
  const section = page.getByRole('region', { name: 'Uvoz iz Govornog trenera' });
  await expect(section).toBeVisible();
  return section;
}

/** Chooses `file`, the level and the easy-cards option, clicks Uvezi and waits for the result. */
async function importGtb(
  section: Locator,
  file: string | { name: string; buffer: Buffer },
  { levelId = 'l3', easy = false } = {},
) {
  await section
    .getByLabel('Izaberi .gtb fajl')
    .setInputFiles(
      typeof file === 'string' ? file : { ...file, mimeType: 'application/octet-stream' },
    );
  await section.getByLabel('Nivo').selectOption(levelId);
  await section.getByLabel('Uvezi i lake kartice').setChecked(easy);
  await section.getByRole('button', { name: 'Uvezi', exact: true }).click();
  await expect(section.getByTestId('gtb-busy')).toHaveCount(0);
}

/** Word ids and texts of a level's list, in order. */
async function rows(page: Page, levelId: string): Promise<{ id: string; text: string }[]> {
  await openLevelWords(page, levelId);
  return page.getByTestId(/^word-row-/).evaluateAll((els) =>
    els.map((r) => ({
      id: r.getAttribute('data-testid')!.slice('word-row-'.length),
      text: r.querySelector('.parent-words__text')?.textContent?.trim() ?? '',
    })),
  );
}

/** The word count shown for `levelId` in the level list. */
async function wordCount(page: Page, levelId: string): Promise<string> {
  await goParent(page, '#/roditelj/nivoi');
  await expect(page.getByTestId('parent-levels')).toBeVisible();
  return page.getByTestId(`parent-level-${levelId}`).getByTestId('word-count').innerText();
}

/** Waits until an <img> has loaded and returns its natural width. */
async function loadedWidth(img: Locator) {
  await expect(img).toBeVisible();
  await expect
    .poll(() =>
      img.evaluate(
        (el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth,
      ),
    )
    .toBeGreaterThan(0);
}

/** Opens the editor of `word` (level `levelId`) and returns its pass-phrase chips once it is loaded. */
async function passPhrases(
  page: Page,
  levelId: string,
  word: { id: string; text: string },
): Promise<string[]> {
  await openLevelWords(page, levelId);
  await page.getByTestId(`word-row-${word.id}`).getByRole('link').click();
  await expect(page.getByTestId('word-editor')).toBeVisible();
  await expect(page.getByLabel('Tekst reči')).toHaveValue(word.text);
  return page.getByTestId('pass-phrase-chip').allTextContents();
}

/** Every request to the http picture of "kapa" is aborted (the server is unreachable). */
async function blockKapa(page: Page): Promise<string[]> {
  const aborted: string[] = [];
  await page.route('http://example.com/**', async (route) => {
    aborted.push(route.request().url());
    await route.abort('connectionrefused');
  });
  return aborted;
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
});

test('primer.gtb into l3: 3 words at the end with pictures, a recording and pass phrases', async ({
  page,
}) => {
  const aborted = await blockKapa(page);
  const before = await rows(page, 'l3');
  expect(before).toHaveLength(8);

  const section = await openGtbImport(page);
  await importGtb(section, PRIMER_PATH, { levelId: 'l3' });
  await expect(section.getByRole('status')).toHaveText(report(3, 0, 1));
  await expect(section.getByRole('alert')).toHaveCount(0);

  // At the end of the level, in the file's order (sorted by the cards' `order`).
  const after = await rows(page, 'l3');
  expect(after.slice(0, 8)).toEqual(before);
  expect(after.slice(8).map((r) => r.text)).toEqual(['sunce', 'riba', 'kapa']);
  const [sunce, riba, kapa] = after.slice(8);

  // Pictures from the data URLs, the recording of "riba".
  await loadedWidth(page.getByTestId(`word-row-${sunce.id}`).getByTestId('word-image'));
  await loadedWidth(page.getByTestId(`word-row-${riba.id}`).getByTestId('word-image'));
  await expect(page.getByTestId(`word-row-${riba.id}`).getByTestId('has-recording')).toBeVisible();
  await expect(page.getByTestId(`word-row-${sunce.id}`).getByTestId('has-recording')).toHaveCount(
    0,
  );

  // "kapa": its http picture is unreachable → the 🖼️ emoji (counted in "bez slike/snimka").
  expect(aborted).toEqual([KAPA_URL]);
  const kapaImage = page.getByTestId(`word-row-${kapa.id}`).getByTestId('word-image');
  await expect(kapaImage).toHaveAttribute('data-image-kind', 'emoji');
  await expect(kapaImage).toHaveText('🖼️');

  // Pass phrases from the file (trimmed, empty entries dropped).
  expect(await passPhrases(page, 'l3', sunce)).toEqual(['sunse', 'unce', 'sun']);
  await expect(page.getByTestId('word-picture')).toHaveAttribute('data-image-kind', 'media');
  expect(await passPhrases(page, 'l3', riba)).toEqual(['iba', 'liba']);
  await expect(page.getByTestId('recording-state')).toHaveAttribute('data-recording', 'stored');
  expect(await passPhrases(page, 'l3', kapa)).toEqual(['apa', 'kaba']);
  await expect(page.getByTestId('word-picture')).toHaveAttribute('data-image-kind', 'emoji');

  // Stored in IndexedDB: still there after a reload.
  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  expect(await rows(page, 'l3')).toEqual(after);
});

test('"Uvezi i lake kartice" adds the 2 easy cards; importing the same file again skips all 5', async ({
  page,
}) => {
  await blockKapa(page);
  const section = await openGtbImport(page);
  await importGtb(section, PRIMER_PATH, { levelId: 'l3' });
  await expect(section.getByRole('status')).toHaveText(report(3, 0, 1));

  // With the easy cards: the 3 speech words exist already, krava and ovca are added.
  await importGtb(section, PRIMER_PATH, { levelId: 'l3', easy: true });
  await expect(section.getByRole('status')).toHaveText(report(2, 3, 0));
  const after = await rows(page, 'l3');
  expect(after.map((r) => r.text).slice(8)).toEqual(['sunce', 'riba', 'kapa', 'krava', 'ovca']);
  // Easy cards have no pass phrases ("soundText" is not one).
  const krava = after[11];
  expect(await passPhrases(page, 'l3', krava)).toEqual([]);
  await expect(page.getByTestId('word-picture')).toHaveAttribute('data-image-kind', 'media');

  // The same file again: everything is skipped, nothing changes.
  const again = await openGtbImport(page);
  await importGtb(again, PRIMER_PATH, { levelId: 'l3', easy: true });
  await expect(again.getByRole('status')).toHaveText(report(0, 5, 0));
  expect(await rows(page, 'l3')).toEqual(after);
  expect(await wordCount(page, 'l3')).toBe('13 reči');
});

test('an unreachable http picture gives the 🖼️ emoji and is counted as "bez slike/snimka"', async ({
  page,
}) => {
  const aborted = await blockKapa(page);
  const primer = JSON.parse(await readFile(PRIMER_PATH, 'utf8'));
  // Only "kapa" (its picture is an http URL), into level 2.
  const onlyKapa = {
    ...primer,
    speechCards: primer.speechCards.filter((c: { word: string }) => c.word === 'kapa'),
    easyCards: [],
  };
  const section = await openGtbImport(page);
  await importGtb(
    section,
    { name: 'kapa.gtb', buffer: Buffer.from(JSON.stringify(onlyKapa)) },
    { levelId: 'l2' },
  );
  await expect(section.getByRole('status')).toHaveText(report(1, 0, 1));
  expect(aborted).toEqual([KAPA_URL]);

  const l2 = await rows(page, 'l2');
  const kapa = l2.at(-1)!;
  expect(kapa.text).toBe('kapa');
  const image = page.getByTestId(`word-row-${kapa.id}`).getByTestId('word-image');
  await expect(image).toHaveAttribute('data-image-kind', 'emoji');
  await expect(image).toHaveText('🖼️');
});

test('an invalid .gtb (wrong format) shows a clear message and the level keeps its words', async ({
  page,
}) => {
  const countBefore = await wordCount(page, 'l3');
  const before = await rows(page, 'l3');
  const primer = JSON.parse(await readFile(PRIMER_PATH, 'utf8'));

  const section = await openGtbImport(page);
  await importGtb(
    section,
    { name: 'pogresan.gtb', buffer: Buffer.from(JSON.stringify({ ...primer, format: 'gtb-xml' })) },
    { levelId: 'l3', easy: true },
  );
  await expect(section.getByRole('alert')).toHaveText(
    'Nepodržan format fajla. Očekuje se izvoz kartica iz Govornog trenera.',
  );
  await expect(section.getByRole('status')).toHaveText('');

  await importGtb(section, { name: 'pokvaren.gtb', buffer: Buffer.from('{"app": "govorni') });
  await expect(section.getByRole('alert')).toHaveText('Fajl nije ispravan JSON.');

  expect(await wordCount(page, 'l3')).toBe(countBefore);
  expect(await rows(page, 'l3')).toEqual(before);
});

test('an imported word with a recording is played on the track as the recording, not the synthesis', async ({
  page,
}) => {
  // Records what every <audio> the app plays does.
  await page.addInitScript(() => {
    const w = window as unknown as { __audioEvents: string[] };
    w.__audioEvents = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      this.addEventListener('ended', () => w.__audioEvents.push('ended'), { once: true });
      this.addEventListener('error', () => w.__audioEvents.push('error'), { once: true });
      const started = play.call(this);
      started.then(
        () => w.__audioEvents.push('playing'),
        (e: unknown) => w.__audioEvents.push(`rejected:${(e as Error).name}`),
      );
      return started;
    };
  });
  // The init script above applies from the next document on.
  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();

  // Only "riba" (with its WAV recording) into level 1, which is always unlocked.
  const primer = JSON.parse(await readFile(PRIMER_PATH, 'utf8'));
  const onlyRiba = {
    ...primer,
    speechCards: primer.speechCards.filter((c: { word: string }) => c.word === 'riba'),
    easyCards: [],
  };
  const section = await openGtbImport(page);
  await importGtb(
    section,
    { name: 'riba.gtb', buffer: Buffer.from(JSON.stringify(onlyRiba)) },
    { levelId: 'l1' },
  );
  await expect(section.getByRole('status')).toHaveText(report(1, 0, 0));

  // Leave only "riba" in level 1.
  await openLevelWords(page, 'l1');
  const wordRows = page.getByTestId(/^word-row-/);
  await expect(wordRows).toHaveCount(7);
  for (const [i, text] of ['brrrm', 'bi-bip', 'uuu', 'aaa', 'iii', 'tu-tu'].entries()) {
    await page.getByRole('button', { name: `Obriši: ${text}`, exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Obriši', exact: true })
      .click();
    await expect(wordRows).toHaveCount(6 - i);
  }
  await goParent(page, '#/roditelj');
  await page.getByRole('button', { name: 'Nazad na igru' }).click();
  await expect(page.getByTestId('home-screen')).toBeVisible();

  // The track: Kiki plays the imported recording for every flag and never synthesizes "riba".
  await startLevel(page, 'l1');
  for (let n = 1; n <= 5; n++) {
    await waitForListening(page);
    expect(await say(page, 'riba')).toBeGreaterThan(0);
    await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
  }
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'finished');
  const spoken = await spokenTexts(page);
  expect(spoken.filter((s) => s.replace(/(\p{L})\1+/gu, '$1').includes('riba'))).toEqual([]);
  const events = await page.evaluate(() => [
    ...(window as unknown as { __audioEvents: string[] }).__audioEvents,
  ]);
  expect(events.filter((e) => e === 'ended')).toHaveLength(5);
  expect(events.filter((e) => e !== 'playing' && e !== 'ended')).toEqual([]);
});
