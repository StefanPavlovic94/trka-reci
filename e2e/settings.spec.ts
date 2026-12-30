import { expect, test, type Page } from '@playwright/test';
import type { FakeWindow } from './support/fakes';
import {
  enterParent,
  installFakes,
  spokenTexts,
  startLevel,
  waitForListening,
} from './support/helpers';

/**
 * Settings screen (T-027, PRD §3.4, architecture §9.5/§10): changes are stored in localStorage
 * (`trka.settings`) and the `settings` signal, so the home screen and the next race use them right
 * away (and after a reload).
 */

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

/** Home → hold + PIN → Podešavanja. */
async function openSettings(page: Page, pin = '1234'): Promise<void> {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page, pin);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  await page.getByRole('link', { name: 'Podešavanja' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/podesavanja$/);
  await expect(page.getByTestId('parent-settings')).toBeVisible();
}

async function save(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sačuvaj' }).click();
  await expect(page.getByText('Podešavanja su sačuvana.')).toBeVisible();
}

/** Settings → back arrow → "Nazad na igru" → home screen. */
async function backToGame(page: Page): Promise<void> {
  await page.getByTestId('back').click();
  await expect(page.getByTestId('parent-home')).toBeVisible();
  await page.getByRole('button', { name: 'Nazad na igru' }).click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

const homeCarNumber = (page: Page) => page.getByTestId('home-car').getByTestId('car-number');

/** Taps the thumb for each of the 5 flags, then waits for the finish. */
async function finishWithThumb(page: Page): Promise<void> {
  const root = page.getByTestId('race-screen');
  for (let n = 1; n <= 5; n++) {
    await expect(root).toHaveAttribute('data-flag-index', String(n - 1));
    await expect(root).not.toHaveAttribute('data-phase', /idle|advancing/);
    await page.getByTestId('parent-confirm').click();
    await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
  }
  await expect(root).toHaveAttribute('data-phase', 'finished');
}

test('car number 12 → the car on the home screen and on the track shows 12, also after a reload', async ({
  page,
}) => {
  await openSettings(page);
  await expect(page.getByLabel('Broj na autu')).toHaveValue('7');
  await page.getByLabel('Broj na autu').fill('12');
  await save(page);
  await backToGame(page);

  await expect(homeCarNumber(page)).toHaveText('12');
  await startLevel(page, 'l1');
  await expect(page.getByTestId('race-car').getByTestId('car-number')).toHaveText('12');

  await page.goto('./#/');
  await page.reload();
  await expect(homeCarNumber(page)).toHaveText('12');
  await startLevel(page, 'l1');
  await expect(page.getByTestId('race-car').getByTestId('car-number')).toHaveText('12');
});

test("PIN changed to '4321' (entered twice) → '1234' no longer opens the parent area, '4321' does", async ({
  page,
}) => {
  await openSettings(page);
  await page.getByLabel('Novi PIN', { exact: true }).fill('4321');
  await page.getByLabel('Ponovite novi PIN').fill('4321');
  await page.getByRole('button', { name: 'Promeni PIN' }).click();
  await expect(page.getByText('PIN je promenjen.')).toBeVisible();
  await backToGame(page);

  await enterParent(page, '1234');
  await expect(page.getByTestId('pin-entry')).toHaveAttribute('data-wrong', 'true');
  await expect(page.getByTestId('pin-pad')).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByTestId('parent-home')).toHaveCount(0);
  await page.getByTestId('pin-cancel').click();

  await enterParent(page, '4321');
  await expect(page).toHaveURL(/#\/roditelj$/);
  await expect(page.getByTestId('parent-home')).toBeVisible();

  // Stored: still the new PIN after a reload.
  await page.goto('./#/');
  await page.reload();
  await enterParent(page, '4321');
  await expect(page.getByTestId('parent-home')).toBeVisible();
});

test('PIN entries that do not match or are not 4–6 digits show a message and keep the PIN', async ({
  page,
}) => {
  await openSettings(page);
  const pin = page.getByLabel('Novi PIN', { exact: true });
  const repeat = page.getByLabel('Ponovite novi PIN');
  const change = page.getByRole('button', { name: 'Promeni PIN' });

  await pin.fill('4321');
  await repeat.fill('4322');
  await change.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Dva unosa PIN-a se ne poklapaju. PIN nije promenjen.',
  );

  await pin.fill('123');
  await repeat.fill('123');
  await change.click();
  await expect(page.getByRole('alert')).toHaveText(
    'PIN mora imati od 4 do 6 cifara (samo brojevi). PIN nije promenjen.',
  );
  await expect(page.getByText('PIN je promenjen.')).toHaveCount(0);

  await backToGame(page);
  await enterParent(page, '1234');
  await expect(page.getByTestId('parent-home')).toBeVisible();
});

test("child name 'Dete Test' → the spoken praise contains it; without a name it does not", async ({
  page,
}) => {
  await openSettings(page);
  await expect(page.getByText('Koristi se samo u pohvali')).toBeVisible();
  await page.getByLabel('Ime deteta (nije obavezno)').fill('Dete Test');
  await save(page);
  await backToGame(page);

  await startLevel(page, 'l1');
  await waitForListening(page);
  await page.getByTestId('parent-confirm').click();
  await expect.poll(async () => (await spokenTexts(page)).join('|')).toContain('Bravo, Dete Test!');

  // Remove the name again: the praise has no name.
  await openSettings(page);
  await page.getByLabel('Ime deteta (nije obavezno)').fill('');
  await save(page);
  await backToGame(page);

  // The fake keeps every text of this document: look only at what the second race said.
  const before = (await spokenTexts(page)).length;
  await startLevel(page, 'l1');
  await waitForListening(page);
  await page.getByTestId('parent-confirm').click();
  await expect.poll(async () => (await spokenTexts(page)).slice(before)).toContain('Bravo!');
  const second = (await spokenTexts(page)).slice(before);
  expect(second.some((t) => t.includes('Dete Test'))).toBe(false);
});

test('the car name is used in the praise at the finish', async ({ page }) => {
  await openSettings(page);
  await page.getByLabel('Ime auta').fill('Bobi');
  await save(page);
  await backToGame(page);
  await expect(page.getByRole('button', { name: 'Bobi, garaža' })).toBeVisible();

  await startLevel(page, 'l1');
  await finishWithThumb(page);
  await expect
    .poll(async () => (await spokenTexts(page)).at(-1))
    .toBe('Bravo! Bobi je stigao na cilj!');
});

test('microphone off, sensitivity and attempts are stored; the track uses them (micEnabled=false → confirmOnly)', async ({
  page,
}) => {
  await openSettings(page);
  const attempts = page.getByLabel('Broj pokušaja pre nego što auto ipak krene');
  await expect(attempts.locator('option')).toHaveText(['1', '2', '3', '4', '5']);
  await attempts.selectOption('1');
  await page.getByRole('radio', { name: 'Strogo' }).check();
  await page.getByRole('switch', { name: 'Koristi mikrofon' }).uncheck();
  await save(page);
  await backToGame(page);

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('trka.settings')!));
  expect(stored).toMatchObject({ maxAttempts: 1, sensitivity: 'strict', micEnabled: false });

  await startLevel(page, 'l1');
  const root = page.getByTestId('race-screen');
  await expect(root).toHaveAttribute('data-input-mode', 'confirmOnly');
  await expect(root).toHaveAttribute('data-phase', 'waitingConfirm');
  expect(await page.evaluate(() => (window as unknown as FakeWindow).__fakeSpeech.startCount)).toBe(
    0,
  );

  // After a reload the form shows the stored values; turning the microphone back on with 1 attempt:
  // one silence and the car moves on.
  await openSettings(page);
  await expect(attempts).toHaveValue('1');
  await expect(page.getByRole('radio', { name: 'Strogo' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Koristi mikrofon' })).not.toBeChecked();
  await page.getByRole('switch', { name: 'Koristi mikrofon' }).check();
  await save(page);
  await backToGame(page);

  await startLevel(page, 'l1');
  await expect(root).toHaveAttribute('data-input-mode', 'mic');
  await waitForListening(page);
  // Silence (8 s × time scale): with maxAttempts=1 the car repeats slowly and moves on to flag 1.
  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'true');
  await expect(root).toHaveAttribute('data-attempt', '1');
});
