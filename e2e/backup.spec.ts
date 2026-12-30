import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { BackupFile } from '../src/core/backup/backupFormat';
import type { StatBucket } from '../src/core/model';
import { enterParent, installFakes } from './support/helpers';

/**
 * Backup (T-034, PRD §3.4, §8 "izvoz i ponovni uvoz backupa", architecture §12.1): a word with a photo
 * and a recording, a changed car number and statistics are exported to a .trka.json download; after the
 * word is deleted and the settings changed, importing that file brings everything back. A broken file
 * shows a clear message and changes nothing; cancelling the confirmation changes nothing.
 */

const WORD = 'zvono';

/** A 1024×512 PNG drawn on a canvas in the page (no image files in the repo). */
async function generatePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFC107';
    ctx.fillRect(0, 0, 1024, 512);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}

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

async function openBackup(page: Page) {
  await goParent(page, '#/roditelj');
  await page.getByRole('link', { name: 'Backup i uvoz' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/backup$/);
  await expect(page.getByTestId('parent-backup')).toBeVisible();
}

async function setCarNumber(page: Page, value: string) {
  await goParent(page, '#/roditelj/podesavanja');
  await expect(page.getByTestId('parent-settings')).toBeVisible();
  await page.getByLabel('Broj na autu').fill(value);
  await page.getByRole('button', { name: 'Sačuvaj' }).click();
  await expect(page.getByText('Podešavanja su sačuvana.')).toBeVisible();
}

/** Clicks "Izvezi" and returns the download's file name and parsed contents (plus its path). */
async function exportBackup(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Izvezi' }).click(),
  ]);
  const path = await download.path();
  const text = await readFile(path, 'utf8');
  return { name: download.suggestedFilename(), path, file: JSON.parse(text) as BackupFile };
}

/** Chooses `file` in the "Uvezi" input. */
async function chooseImport(page: Page, file: string | { name: string; buffer: Buffer }) {
  await page
    .getByLabel('Uvezi', { exact: true })
    .setInputFiles(typeof file === 'string' ? file : { ...file, mimeType: 'application/json' });
}

/** Status line of the "Backup" section (the screen also has the .gtb import section). */
const backupStatus = (page: Page) =>
  page.getByRole('region', { name: 'Backup', exact: true }).getByRole('status');

/** Writes statistics buckets straight into IndexedDB (as earlier races would have). */
async function putStats(page: Page, buckets: StatBucket[]): Promise<void> {
  await page.evaluate(
    (rows) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('trka-reci');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('stats', 'readwrite');
          for (const row of rows) tx.objectStore('stats').put(row);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    buckets,
  );
}

/** Today (local) as 'YYYY-MM-DD', as shown ('dd.mm.yyyy.') and as an ISO time. */
async function today(page: Page) {
  return page.evaluate(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    return {
      key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      shown: `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.`,
      iso: d.toISOString(),
    };
  });
}

/** Waits until an <img> has loaded and returns its natural size. */
async function loadedSize(img: Locator) {
  await expect(img).toBeVisible();
  await expect
    .poll(() =>
      img.evaluate(
        (el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth,
      ),
    )
    .toBeGreaterThan(0);
  return img.evaluate((el) => [
    (el as HTMLImageElement).naturalWidth,
    (el as HTMLImageElement).naturalHeight,
  ]);
}

/** Word ids of a level's list, in order. */
async function rowIds(page: Page, levelId: string): Promise<string[]> {
  await openLevelWords(page, levelId);
  return page
    .getByTestId(/^word-row-/)
    .evaluateAll((rows) =>
      rows.map((r) => r.getAttribute('data-testid')!.slice('word-row-'.length)),
    );
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
});

test('export, then delete the word and change the settings, then import: everything is back', async ({
  page,
}) => {
  // Real-time parts: ~1 s recording and the parent gate.
  test.setTimeout(90_000);
  const png = await generatePng(page);
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();

  // A new l3 word with a photo and a ~1 s recording.
  await openLevelWords(page, 'l3');
  await page.getByRole('link', { name: 'Dodaj reč' }).click();
  await page.getByLabel('Tekst reči').fill(WORD);
  await page
    .getByLabel('Izaberi sliku')
    .setInputFiles({ name: 'zvono.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByTestId('word-picture')).toHaveAttribute('data-image-kind', 'media');
  await page.getByRole('button', { name: 'Snimi', exact: true }).click();
  await expect(page.getByTestId('recording-now')).toBeVisible();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByTestId('recording-state')).toHaveAttribute('data-recording', 'new');
  await page.getByRole('button', { name: 'Sačuvaj' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l3$/);
  const row = page.getByTestId(/^word-row-/).filter({ hasText: WORD });
  await expect(row).toHaveCount(1);
  const wordId = (await row.getAttribute('data-testid'))!.slice('word-row-'.length);
  const l3Before = await rowIds(page, 'l3');
  expect(l3Before).toHaveLength(9);

  // Statistics of the new word and the car number.
  const day = await today(page);
  await putStats(page, [
    { wordId, date: day.key, shown: 3, recognized: 2, confirmed: 1, lastSuccessAt: day.iso },
  ]);
  await setCarNumber(page, '42');

  // Export: a .trka.json download with the photo and the recording as data URLs.
  await openBackup(page);
  const exported = await exportBackup(page);
  expect(exported.name).toMatch(/^trka-reci-\d{4}-\d{2}-\d{2}\.trka\.json$/);
  expect(exported.name).toBe(`trka-reci-${day.key}.trka.json`);
  await expect(backupStatus(page)).toHaveText(`Backup je sačuvan kao „${exported.name}“.`);
  const { file } = exported;
  expect(file.app).toBe('trka-reci');
  expect(file.format).toBe('trka-backup');
  expect(file.version).toBe(1);
  expect(file.settings.carNumber).toBe(42);
  const saved = file.words.find((w) => w.id === wordId)!;
  expect(saved.text).toBe(WORD);
  expect(saved.image.kind).toBe('dataUrl');
  expect(saved.image.kind === 'dataUrl' && saved.image.dataUrl).toMatch(
    /^data:image\/jpeg;base64,/,
  );
  expect(saved.audioDataUrl).toMatch(/^data:audio\/[\w.+-]+(;[^,]*)?;base64,./);
  expect(file.stats).toContainEqual({
    wordId,
    date: day.key,
    shown: 3,
    recognized: 2,
    confirmed: 1,
    lastSuccessAt: day.iso,
  });

  // Delete the word (its photo, recording and statistics go too) and change the settings.
  await openLevelWords(page, 'l3');
  await page.getByRole('button', { name: `Obriši: ${WORD}`, exact: true }).click();
  await page
    .getByTestId('confirm-delete')
    .getByRole('button', { name: 'Obriši', exact: true })
    .click();
  await expect(page.getByTestId(`word-row-${wordId}`)).toHaveCount(0);
  await setCarNumber(page, '5');

  // Import the exported file.
  await openBackup(page);
  await chooseImport(page, exported.path);
  const confirm = page.getByTestId('confirm-import');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Ovo će zameniti sve postojeće podatke');
  await confirm.getByRole('button', { name: 'Zameni' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(backupStatus(page)).toHaveText(/^Backup je uvezen \(\d+ reči?\)\.$/);
  await expect(page.getByRole('alert')).toHaveCount(0);

  // The word is back, in its place, with its photo and recording.
  expect(await rowIds(page, 'l3')).toEqual(l3Before);
  const restored = page.getByTestId(`word-row-${wordId}`);
  await expect(restored).toContainText(WORD);
  await expect(restored.getByTestId('has-recording')).toBeVisible();
  expect(await loadedSize(restored.getByTestId('word-image'))).toEqual([512, 256]);
  await restored.getByRole('link').click();
  await expect(page.getByTestId('recording-state')).toHaveAttribute('data-recording', 'stored');
  await expect(page.getByTestId('word-picture')).toHaveAttribute('data-image-kind', 'media');

  // The settings are back (also in the signal the home screen uses).
  await goParent(page, '#/roditelj/podesavanja');
  await expect(page.getByLabel('Broj na autu')).toHaveValue('42');

  // The statistics are back.
  await goParent(page, '#/roditelj/napredak');
  await page
    .getByRole('group', { name: 'Prikaz statistike' })
    .getByRole('button', { name: 'Ukupno' })
    .click();
  await expect(page.getByTestId(`stats-row-${wordId}`).locator('td')).toHaveText([
    '3',
    '2',
    '1',
    day.shown,
  ]);

  // Still there after a reload (written to IndexedDB and localStorage).
  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  expect(await rowIds(page, 'l3')).toEqual(l3Before);
  await goParent(page, '#/roditelj/podesavanja');
  await expect(page.getByLabel('Broj na autu')).toHaveValue('42');
});

test('a broken file shows a clear message and the words stay as they were', async ({ page }) => {
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  const before = await rowIds(page, 'l2');
  await goParent(page, '#/roditelj/nivoi');
  const counts = await page.getByTestId('word-count').allTextContents();

  await openBackup(page);
  await chooseImport(page, {
    name: 'govorni.trka.json',
    buffer: Buffer.from(JSON.stringify({ app: 'govorni-trener', format: 'gtb-json', version: 1 })),
  });
  await expect(page.getByRole('alert')).toHaveText('Ovo nije backup igre Trka reči.');
  await expect(page.getByTestId('confirm-import')).toHaveCount(0);

  await chooseImport(page, {
    name: 'pokvaren.trka.json',
    buffer: Buffer.from('{"app": "trka-reci",'),
  });
  await expect(page.getByRole('alert')).toHaveText('Fajl nije ispravan JSON.');
  await expect(page.getByTestId('confirm-import')).toHaveCount(0);

  expect(await rowIds(page, 'l2')).toEqual(before);
  await goParent(page, '#/roditelj/nivoi');
  await expect(page.getByTestId('word-count')).toHaveText(counts);
});

test('cancelling the import confirmation changes nothing', async ({ page }) => {
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  // A backup without the l2 words and with another car number.
  await openBackup(page);
  const { file } = await exportBackup(page);
  const other: BackupFile = {
    ...file,
    settings: { ...file.settings, carNumber: 99 },
    words: file.words.filter((w) => w.levelId !== 'l2'),
  };
  const before = await rowIds(page, 'l2');
  expect(before.length).toBeGreaterThan(0);

  await openBackup(page);
  await chooseImport(page, { name: 'drugi.trka.json', buffer: Buffer.from(JSON.stringify(other)) });
  const confirm = page.getByTestId('confirm-import');
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Otkaži' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(backupStatus(page)).toHaveText('Uvoz je otkazan. Podaci nisu promenjeni.');

  expect(await rowIds(page, 'l2')).toEqual(before);
  await goParent(page, '#/roditelj/podesavanja');
  await expect(page.getByLabel('Broj na autu')).toHaveValue('7');
});
