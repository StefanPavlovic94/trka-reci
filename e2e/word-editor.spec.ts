import { expect, test, type Page } from '@playwright/test';
import { enterParent, installFakes } from './support/helpers';

/**
 * Word editor in the parent area (T-024, PRD §3.4): adding a word with a "dovoljno za prolaz" list
 * and an emoji, editing the text of a stored word, and Otkaži leaving the word unchanged.
 */

/** Passes the parent gate and opens the word list of `levelId`. */
async function openLevelWords(page: Page, levelId: string) {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  await page.getByRole('link', { name: 'Nivoi i reči' }).click();
  await page.getByTestId(`parent-level-${levelId}`).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`#/roditelj/nivoi/${levelId}$`));
  await expect(page.getByTestId('parent-level-words')).toBeVisible();
  await expect(page.getByText('Učitavanje…')).toHaveCount(0);
}

const rows = (page: Page) => page.getByTestId(/^word-row-/);

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test.describe('word editor', () => {
  test("adding 'kamion' with 'kamio, amion' and 🚚 to l3 puts it at the end and it stays after a reload", async ({
    page,
  }) => {
    await openLevelWords(page, 'l3');
    await expect(rows(page)).toHaveCount(8);
    await page.getByRole('link', { name: 'Dodaj reč' }).click();
    await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l3\/nova$/);
    await expect(page.getByRole('heading', { name: 'Nova reč' })).toBeVisible();

    const save = page.getByRole('button', { name: 'Sačuvaj' });
    const text = page.getByLabel('Tekst reči');
    await expect(save).toBeDisabled();
    // An empty text cannot be saved and says why.
    await text.fill('k');
    await text.fill('');
    await expect(page.getByRole('alert')).toHaveText('Unesite tekst reči.');
    await expect(save).toBeDisabled();

    await text.fill('kamion');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByLabel('Dovoljno za prolaz').fill('kamio, amion');
    await expect(page.getByTestId('pass-phrase-chip')).toHaveText(['kamio', 'amion']);
    await page.getByRole('button', { name: 'Emoji 🚚' }).click();
    await expect(page.getByTestId('word-picture')).toHaveText('🚚');
    await save.click();

    await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l3$/);
    await expect(rows(page)).toHaveCount(9);
    const last = rows(page).last();
    await expect(last).toContainText('kamion');
    await expect(last).toContainText('🚚');

    // Stored in IndexedDB: still the last word after a reload (the parent enters again).
    await page.reload();
    await openLevelWords(page, 'l3');
    await expect(rows(page)).toHaveCount(9);
    await expect(rows(page).last()).toContainText('kamion');
    await expect(page.getByTestId('word-row-l3-beba')).toBeVisible();
    // …with its list and picture.
    await rows(page).last().getByRole('link').click();
    await expect(page.getByRole('heading', { name: 'Izmena reči' })).toBeVisible();
    await expect(page.getByLabel('Tekst reči')).toHaveValue('kamion');
    await expect(page.getByLabel('Dovoljno za prolaz')).toHaveValue('kamio, amion');
    await expect(page.getByTestId('word-picture')).toHaveText('🚚');
  });

  test('editing the text of a word is saved; Otkaži does not change the word', async ({ page }) => {
    await openLevelWords(page, 'l3');
    const row = page.getByTestId('word-row-l3-maca');
    await row.getByRole('link').click();
    await expect(page).toHaveURL(/#\/roditelj\/rec\/l3-maca$/);
    const text = page.getByLabel('Tekst reči');
    await expect(text).toHaveValue('maca');
    await text.fill('mače');
    await page.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l3$/);
    await expect(row).toContainText('mače');

    // Otkaži: the change is dropped.
    await row.getByRole('link').click();
    await expect(text).toHaveValue('mače');
    await text.fill('mačka');
    await page.getByRole('button', { name: 'Emoji 🐮' }).click();
    await page.getByRole('button', { name: 'Otkaži' }).click();
    await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l3$/);
    await expect(row).toContainText('mače');
    await expect(row).toContainText('🐱');

    // The saved text stays after a reload; the position in the list did not change.
    await page.reload();
    await openLevelWords(page, 'l3');
    await expect(page.getByTestId('word-row-l3-maca')).toContainText('mače');
    await expect(rows(page).nth(4)).toHaveAttribute('data-testid', 'word-row-l3-maca');
    await page.getByTestId('word-row-l3-maca').getByRole('link').click();
    await expect(page.getByLabel('Tekst reči')).toHaveValue('mače');
    await expect(page.getByTestId('word-picture')).toHaveText('🐱');
  });
});
