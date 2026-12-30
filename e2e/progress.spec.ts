import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_WORDS } from '../src/core/content/defaultContent';
import type { StatBucket, Word } from '../src/core/model';
import { stretchForTts } from '../src/core/text/normalize';
import {
  enterParent,
  installFakes,
  say,
  spokenTexts,
  startLevel,
  waitForListening,
} from './support/helpers';

/**
 * Progress screen (T-032, PRD §3.4, ADR-0010): "Danas" / "Ukupno" statistics per word after a real
 * race, earlier days from IndexedDB, clearing with a confirmation and "—" for a word without success.
 */

const L1_WORDS = DEFAULT_WORDS.filter((w) => w.levelId === 'l1');

/** The l1 word whose (stretched) text the car said last. */
async function currentWord(page: Page): Promise<Word> {
  const spoken = await spokenTexts(page);
  for (let i = spoken.length - 1; i >= 0; i--) {
    const word = L1_WORDS.find((w) => spoken[i] === stretchForTts(w.text) || spoken[i] === w.text);
    if (word) return word;
  }
  throw new Error(`no l1 word spoken yet: ${JSON.stringify(spoken)}`);
}

/** All statistics rows from IndexedDB (`trka-reci` → `stats`). */
async function readStats(page: Page): Promise<StatBucket[]> {
  return page.evaluate(
    () =>
      new Promise<StatBucket[]>((resolve, reject) => {
        const open = indexedDB.open('trka-reci');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('stats', 'readonly').objectStore('stats').getAll();
          req.onsuccess = () => {
            db.close();
            resolve(req.result as StatBucket[]);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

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

/** Local days of the browser: today and yesterday as 'YYYY-MM-DD', 'dd.mm.yyyy.' and an ISO time. */
interface Day {
  key: string;
  shown: string;
  iso: string;
}
async function days(page: Page): Promise<{ today: Day; yesterday: Day }> {
  return page.evaluate(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const day = (offset: number) => {
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() + offset);
      return {
        key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
        shown: `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.`,
        iso: d.toISOString(),
      };
    };
    return { today: day(0), yesterday: day(-1) };
  });
}

/** From the home screen: parent gate → "Napredak"; resolves once the table is read. */
async function openProgress(page: Page) {
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  await page.getByRole('link', { name: 'Napredak' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/napredak$/);
  await expect(page.getByTestId('parent-progress')).toBeVisible();
  await expect(page.getByTestId('stats-row-l1-brrrm')).toBeVisible();
}

/** Expects the cells [shown, recognized, confirmed, last success] of a word's row. */
async function expectRow(page: Page, wordId: string, values: [number, number, number, string]) {
  const row = page.getByTestId(`stats-row-${wordId}`);
  await expect(row.locator('td')).toHaveText(values.map(String));
}

const choose = (page: Page, name: 'Danas' | 'Ukupno') =>
  page.getByRole('group', { name: 'Prikaz statistike' }).getByRole('button', { name }).click();

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test('after one race (3 recognized, 2 confirmed) "Danas" shows the counts and today as the last success', async ({
  page,
}) => {
  await startLevel(page, 'l1');
  const expected = new Map<string, { shown: number; recognized: number; confirmed: number }>();
  for (let n = 1; n <= 5; n++) {
    await waitForListening(page);
    const word = await currentWord(page);
    const row = expected.get(word.id) ?? { shown: 0, recognized: 0, confirmed: 0 };
    row.shown += 1;
    if (n <= 3) {
      expect(await say(page, word.text)).toBeGreaterThan(0);
      row.recognized += 1;
    } else {
      await page.getByTestId('parent-confirm').click();
      row.confirmed += 1;
    }
    expected.set(word.id, row);
    await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
  }
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'finished');
  // The controller writes the statistics in the background; wait until all 5 flags are stored.
  await expect
    .poll(async () => (await readStats(page)).reduce((sum, b) => sum + b.shown, 0))
    .toBe(5);
  await page.getByTestId('go-home').click();

  await openProgress(page);
  const { today } = await days(page);
  await expect(page.getByRole('button', { name: 'Danas' })).toHaveAttribute('aria-pressed', 'true');
  for (const [wordId, s] of expected) {
    await expectRow(page, wordId, [s.shown, s.recognized, s.confirmed, today.shown]);
  }
  const totals = [...expected.values()].reduce(
    (sum, s) => ({
      recognized: sum.recognized + s.recognized,
      confirmed: sum.confirmed + s.confirmed,
    }),
    { recognized: 0, confirmed: 0 },
  );
  expect(totals).toEqual({ recognized: 3, confirmed: 2 });

  // l1 has 6 words and a race picks 5 different ones: the sixth has no success → "—".
  const notPlayed = L1_WORDS.filter((w) => !expected.has(w.id));
  expect(notPlayed).toHaveLength(1);
  await expectRow(page, notPlayed[0].id, [0, 0, 0, '—']);
  // Words of the other levels too.
  await expectRow(page, 'l3-mama', [0, 0, 0, '—']);
});

test('"Ukupno" adds earlier days (a bucket from yesterday stored in IndexedDB)', async ({
  page,
}) => {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  const { today, yesterday } = await days(page);
  await putStats(page, [
    {
      wordId: 'l1-uuu',
      date: yesterday.key,
      shown: 4,
      recognized: 2,
      confirmed: 1,
      lastSuccessAt: yesterday.iso,
    },
    {
      wordId: 'l1-uuu',
      date: today.key,
      shown: 1,
      recognized: 1,
      confirmed: 0,
      lastSuccessAt: today.iso,
    },
    {
      wordId: 'l2-ide',
      date: yesterday.key,
      shown: 2,
      recognized: 0,
      confirmed: 1,
      lastSuccessAt: yesterday.iso,
    },
    // Shown, but never a success.
    {
      wordId: 'l2-gas',
      date: yesterday.key,
      shown: 3,
      recognized: 0,
      confirmed: 0,
      lastSuccessAt: null,
    },
  ]);

  await openProgress(page);
  await expectRow(page, 'l1-uuu', [1, 1, 0, today.shown]);
  await expectRow(page, 'l2-ide', [0, 0, 0, '—']);
  await expectRow(page, 'l2-gas', [0, 0, 0, '—']);

  await choose(page, 'Ukupno');
  await expect(page.getByRole('button', { name: 'Ukupno' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectRow(page, 'l1-uuu', [5, 3, 1, today.shown]);
  await expectRow(page, 'l2-ide', [2, 0, 1, yesterday.shown]);
  await expectRow(page, 'l2-gas', [3, 0, 0, '—']);

  await choose(page, 'Danas');
  await expectRow(page, 'l1-uuu', [1, 1, 0, today.shown]);
});

test('"Obriši statistiku" asks first: "Otkaži" keeps everything, confirming leaves zeros', async ({
  page,
}) => {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  const { today, yesterday } = await days(page);
  await putStats(page, [
    {
      wordId: 'l1-aaa',
      date: today.key,
      shown: 2,
      recognized: 1,
      confirmed: 1,
      lastSuccessAt: today.iso,
    },
    {
      wordId: 'l3-voda',
      date: yesterday.key,
      shown: 1,
      recognized: 1,
      confirmed: 0,
      lastSuccessAt: yesterday.iso,
    },
  ]);
  await openProgress(page);
  await expectRow(page, 'l1-aaa', [2, 1, 1, today.shown]);

  // Cancel: nothing is deleted.
  await page.getByRole('button', { name: 'Obriši statistiku' }).click();
  const dialog = page.getByTestId('confirm-clear-stats');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('role', 'alertdialog');
  await dialog.getByRole('button', { name: 'Otkaži' }).click();
  await expect(dialog).toHaveCount(0);
  await expectRow(page, 'l1-aaa', [2, 1, 1, today.shown]);
  expect(await readStats(page)).toHaveLength(2);

  // Confirm: the statistics are gone, the table shows zeros (today and total).
  await page.getByRole('button', { name: 'Obriši statistiku' }).click();
  await dialog.getByRole('button', { name: 'Obriši' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Statistika je obrisana.');
  await expectRow(page, 'l1-aaa', [0, 0, 0, '—']);
  await choose(page, 'Ukupno');
  await expectRow(page, 'l1-aaa', [0, 0, 0, '—']);
  await expectRow(page, 'l3-voda', [0, 0, 0, '—']);
  expect(await readStats(page)).toEqual([]);

  // Still empty after a reload (it is really deleted in IndexedDB); the words stay.
  await page.reload();
  await openProgress(page);
  await choose(page, 'Ukupno');
  await expectRow(page, 'l3-voda', [0, 0, 0, '—']);
  await expect(page.getByTestId(/^stats-row-/)).toHaveCount(25);
});
