import { expect, test, type Page } from '@playwright/test';

/**
 * Storage (T-012): words, progress and garage live in IndexedDB `trka-reci`, settings in
 * localStorage `trka.settings`; the home screen shows what is stored, also after a reload.
 */

async function openHome(page: Page) {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

/** Runs one request against a store of the app database inside the page. */
function idb<T>(
  page: Page,
  store: 'words' | 'meta' | 'stats' | 'media',
  op:
    | { type: 'getAll' }
    | { type: 'get'; key: string }
    | { type: 'put'; key?: string; value: unknown }
    | { type: 'delete'; key: string },
): Promise<T> {
  return page.evaluate(
    ([storeName, operation]) =>
      new Promise<T>((resolve, reject) => {
        const open = indexedDB.open('trka-reci');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(
            storeName,
            operation.type === 'getAll' || operation.type === 'get' ? 'readonly' : 'readwrite',
          );
          const os = tx.objectStore(storeName);
          const req =
            operation.type === 'getAll'
              ? os.getAll()
              : operation.type === 'get'
                ? os.get(operation.key)
                : operation.type === 'delete'
                  ? os.delete(operation.key)
                  : operation.key === undefined
                    ? os.put(operation.value)
                    : os.put(operation.value, operation.key);
          let result: T;
          req.onsuccess = () => (result = req.result as T);
          tx.oncomplete = () => {
            db.close();
            resolve(result);
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    [store, op] as const,
  );
}

test.describe('storage', () => {
  test('first start seeds IndexedDB; after a reload l1 is still unlocked', async ({ page }) => {
    await openHome(page);
    await expect(page.getByTestId('level-card-l1')).toHaveAttribute('data-locked', 'false');

    const words = await idb<{ id: string }[]>(page, 'words', { type: 'getAll' });
    expect(words).toHaveLength(25);
    expect(await idb(page, 'meta', { type: 'get', key: 'progress' })).toEqual({
      unlockedLevelIds: ['l1'],
      completedRaces: 0,
    });
    expect(await idb(page, 'meta', { type: 'get', key: 'garage' })).toEqual({
      earnedRewardIds: [],
      stripe: null,
      sticker: null,
      horn: 'horn-basic',
    });
    expect(await idb(page, 'meta', { type: 'get', key: 'seeded' })).toEqual({ version: 1 });

    await page.reload();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('level-card-l1')).toHaveAttribute('data-locked', 'false');
    for (const id of ['l2', 'l3', 'l4']) {
      await expect(page.getByTestId(`level-card-${id}`)).toHaveAttribute('data-locked', 'true');
    }
    // The seed did not run again.
    expect(await idb<unknown[]>(page, 'words', { type: 'getAll' })).toHaveLength(25);
  });

  test('the home screen shows the progress stored in IndexedDB', async ({ page }) => {
    await openHome(page);
    await idb(page, 'meta', {
      type: 'put',
      key: 'progress',
      value: { unlockedLevelIds: ['l1', 'l2'], completedRaces: 1 },
    });
    await page.reload();
    await expect(page.getByTestId('level-card-l2')).toHaveAttribute('data-locked', 'false');
    await expect(page.getByTestId('level-card-l3')).toHaveAttribute('data-locked', 'true');
  });

  test('deleted default words stay deleted; a level without words is locked', async ({ page }) => {
    await openHome(page);
    const words = await idb<{ id: string; levelId: string }[]>(page, 'words', { type: 'getAll' });
    for (const w of words.filter((x) => x.levelId === 'l1')) {
      await idb(page, 'words', { type: 'delete', key: w.id });
    }
    await page.reload();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('level-card-l1')).toHaveAttribute('data-locked', 'true');
    expect(await idb<unknown[]>(page, 'words', { type: 'getAll' })).toHaveLength(19);
  });

  test('settings come from localStorage trka.settings; broken data falls back to defaults', async ({
    page,
  }) => {
    await openHome(page);
    await expect(page.getByTestId('car-number')).toHaveText('7');
    await page.evaluate(() =>
      localStorage.setItem('trka.settings', JSON.stringify({ carName: 'Bobi', carNumber: 12 })),
    );
    await page.reload();
    await expect(page.getByTestId('car-number')).toHaveText('12');
    await expect(page.getByTestId('home-car')).toHaveAttribute('aria-label', 'Bobi, garaža');

    await page.evaluate(() => localStorage.setItem('trka.settings', '{not json'));
    await page.reload();
    await expect(page.getByTestId('car-number')).toHaveText('7');
    await expect(page.getByTestId('home-car')).toHaveAttribute('aria-label', 'Kiki, garaža');
  });
});
