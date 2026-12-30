import { expect, test, type Page } from '@playwright/test';
import { enterParent, installFakes } from './support/helpers';

/**
 * Levels and words in the parent area (T-023, PRD §3.4/§4): word counts, manual unlocking,
 * reordering, deleting with confirmation, and a level without words is locked on the home screen.
 */

/** Opens the home screen, passes the parent gate and opens "Nivoi i reči". */
async function openLevels(page: Page) {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  await page.getByRole('link', { name: 'Nivoi i reči' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/nivoi$/);
  await expect(page.getByTestId('parent-levels')).toBeVisible();
}

/** From the level list, opens the words of `levelId`. */
async function openLevelWords(page: Page, levelId: string) {
  await openLevels(page);
  await page.getByTestId(`parent-level-${levelId}`).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`#/roditelj/nivoi/${levelId}$`));
  await expect(page.getByTestId('parent-level-words')).toBeVisible();
  // Words are read from IndexedDB: wait until the list (or the empty message) is shown.
  await expect(page.getByText('Učitavanje…')).toHaveCount(0);
}

/** Word ids of the rows on the screen, top to bottom. */
async function rowIds(page: Page): Promise<string[]> {
  const ids = await page
    .getByTestId(/^word-row-/)
    .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-testid')!));
  return ids.map((id) => id.replace(/^word-row-/, ''));
}

/** Leaves the parent area for the home screen ("Nazad na igru" from the menu). */
async function backToGame(page: Page) {
  await page.evaluate(() => {
    window.location.hash = '#/roditelj';
  });
  await page.getByRole('button', { name: 'Nazad na igru' }).click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test.describe('parent levels and words', () => {
  test('the level list shows the 4 levels with the default word counts (6, 6, 8, 5)', async ({
    page,
  }) => {
    await openLevels(page);
    const expected = [
      ['l1', 'Zvuci auta', '6 reči'],
      ['l2', 'Slogovi i kratke reči', '6 reči'],
      ['l3', 'Reči sa slike', '8 reči'],
      ['l4', 'Dve reči', '5 reči'],
    ] as const;
    await expect(page.getByTestId(/^parent-level-l\d$/)).toHaveCount(4);
    for (const [id, name, count] of expected) {
      const card = page.getByTestId(`parent-level-${id}`);
      await expect(card.getByRole('link')).toContainText(name);
      await expect(card.getByTestId('word-count')).toHaveText(count);
    }
    // l1 is always unlocked; the others start locked.
    await expect(page.getByRole('switch', { name: 'Otključan: Zvuci auta' })).toBeChecked();
    await expect(page.getByRole('switch', { name: 'Otključan: Zvuci auta' })).toBeDisabled();
    await expect(page.getByRole('switch', { name: 'Otključan: Reči sa slike' })).not.toBeChecked();
  });

  test('unlocking l3 by hand makes level-card-l3 unlocked on the home screen', async ({ page }) => {
    await openLevels(page);
    const l3 = page.getByRole('switch', { name: 'Otključan: Reči sa slike' });
    await l3.click();
    await expect(l3).toBeChecked();

    await backToGame(page);
    await expect(page.getByTestId('level-card-l3')).toHaveAttribute('data-locked', 'false');
    await expect(page.getByTestId('level-card-l2')).toHaveAttribute('data-locked', 'true');
    // Stored: still unlocked after a reload, and it can be started.
    await page.reload();
    await expect(page.getByTestId('level-card-l3')).toHaveAttribute('data-locked', 'false');
    await page.getByTestId('level-card-l3').click();
    await expect(page).toHaveURL(/#\/staza\/l3$/);
    await expect(page.getByTestId('race-screen')).toBeVisible();
  });

  test('moving a word down changes the order and the order stays after a reload', async ({
    page,
  }) => {
    await openLevelWords(page, 'l2');
    expect(await rowIds(page)).toEqual([
      'l2-ide',
      'l2-stop',
      'l2-gas',
      'l2-bum',
      'l2-auto',
      'l2-ajde',
    ]);

    await page.getByRole('button', { name: 'Pomeri dole: ide' }).click();
    const moved = ['l2-stop', 'l2-ide', 'l2-gas', 'l2-bum', 'l2-auto', 'l2-ajde'];
    await expect.poll(() => rowIds(page)).toEqual(moved);

    // A reload ends the parent session: enter again through the gate.
    await page.reload();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await openLevelWords(page, 'l2');
    expect(await rowIds(page)).toEqual(moved);
  });

  test('deleting a word asks for confirmation; cancel keeps it, confirm removes it', async ({
    page,
  }) => {
    await openLevelWords(page, 'l3');
    const row = page.getByTestId('word-row-l3-pas');
    await expect(row).toBeVisible();

    await page.getByRole('button', { name: 'Obriši: pas' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Brisanje reči' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('„pas“');
    await dialog.getByRole('button', { name: 'Otkaži' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toBeVisible();

    await page.getByRole('button', { name: 'Obriši: pas' }).click();
    await dialog.getByRole('button', { name: 'Obriši', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toHaveCount(0);
    await expect(page.getByTestId(/^word-row-/)).toHaveCount(7);

    // Gone for good, and the level list counts one word less.
    await page.getByTestId('back').click();
    await expect(page.getByTestId('parent-level-l3').getByTestId('word-count')).toHaveText(
      '7 reči',
    );
    await page.reload();
    await openLevelWords(page, 'l3');
    await expect(page.getByTestId('word-row-l3-pas')).toHaveCount(0);
    await expect(page.getByTestId('word-row-l3-maca')).toBeVisible();
  });

  test('deleting every word of a level makes it locked and not playable on the home screen', async ({
    page,
  }) => {
    await openLevelWords(page, 'l1');
    const rows = page.getByTestId(/^word-row-/);
    await expect(rows).toHaveCount(6);
    for (let left = 6; left > 0; left--) {
      await rows
        .first()
        .getByRole('button', { name: /^Obriši: / })
        .click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Obriši', exact: true })
        .click();
      await expect(rows).toHaveCount(left - 1);
    }
    await expect(page.getByText('Ovaj nivo nema reči.', { exact: false })).toBeVisible();

    await backToGame(page);
    const card = page.getByTestId('level-card-l1');
    await expect(card).toHaveAttribute('data-locked', 'true');
    // aria-disabled: Playwright would wait for it to become enabled, so tap it anyway.
    await card.click({ force: true });
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('race-screen')).toHaveCount(0);
    // Still locked after a reload (the words stay deleted, the seed does not bring them back).
    await page.reload();
    await expect(page.getByTestId('level-card-l1')).toHaveAttribute('data-locked', 'true');
  });

  test('a tap on a word row opens its editor route; "Dodaj reč" the new-word route', async ({
    page,
  }) => {
    await openLevelWords(page, 'l2');
    await page.getByTestId('word-row-l2-auto').getByRole('link').click();
    await expect(page).toHaveURL(/#\/roditelj\/rec\/l2-auto$/);

    await page.goBack();
    await expect(page.getByTestId('parent-level-words')).toBeVisible();
    await page.getByRole('link', { name: 'Dodaj reč' }).click();
    await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l2\/nova$/);
  });
});
