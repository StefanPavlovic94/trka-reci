import { expect, test, type Page } from '@playwright/test';
import {
  enterParent,
  installFakes,
  say,
  spokenTexts,
  startLevel,
  waitForListening,
} from './support/helpers';

/**
 * The parent's recording (T-026, PRD §3.4, §3.1, §8 "dodavanje reči sa snimkom"): a new word is recorded
 * with Chromium's fake microphone (~1 s), saved, marked in the word list and played back; on the track
 * Kiki plays the recording instead of the speech synthesis; after "Obriši snimak" the synthesis is back.
 */

const WORD = 'zum';

/** Records what every <audio> the app plays does (play() outcome, `ended`, `error`). */
async function watchAudio(page: Page) {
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
}

const audioEvents = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __audioEvents: string[] }).__audioEvents]);

async function openLevelWords(page: Page, levelId: string) {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  await page.getByRole('link', { name: 'Nivoi i reči' }).click();
  await page.getByTestId(`parent-level-${levelId}`).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`#/roditelj/nivoi/${levelId}$`));
  await expect(page.getByText('Učitavanje…')).toHaveCount(0);
}

async function backToGame(page: Page) {
  await page.evaluate(() => {
    window.location.hash = '#/roditelj';
  });
  await page.getByRole('button', { name: 'Nazad na igru' }).click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

/** Same letters without repeats ("zuuum" → "zum"): the synthesis stretches level 1 words. */
const collapse = (s: string) => s.replace(/(\p{L})\1+/gu, '$1');

test('a new word with a recording is saved, marked, played, and used on the track instead of the synthesis', async ({
  page,
}) => {
  // Real-time parts: ~1 s recording, 7 plays of it, the parent gate held 3 times.
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (msg) => {
    // The browser's own /favicon.ico probe (outside the app's base path) is not an app error.
    if (msg.type() === 'error' && !msg.location().url.endsWith('/favicon.ico')) {
      errors.push(`${msg.text()} @ ${msg.location().url}`);
    }
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await installFakes(page);
  await watchAudio(page);

  // Parent: a new word in level 1, recorded for ~1 s.
  await openLevelWords(page, 'l1');
  await page.getByRole('link', { name: 'Dodaj reč' }).click();
  await expect(page.getByRole('heading', { name: 'Nova reč' })).toBeVisible();
  await page.getByLabel('Tekst reči').fill(WORD);
  const state = page.getByTestId('recording-state');
  await expect(state).toHaveAttribute('data-recording', 'none');

  await page.getByRole('button', { name: 'Snimi', exact: true }).click();
  await expect(page.getByTestId('recording-now')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sačuvaj' })).toBeDisabled();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(state).toHaveAttribute('data-recording', 'new');
  await expect(page.getByTestId('recording-now')).toHaveCount(0);

  // Pusti plays it to the end without an error.
  await page.getByRole('button', { name: 'Pusti', exact: true }).click();
  await expect.poll(() => audioEvents(page)).toEqual(['playing', 'ended']);
  await expect(page.getByTestId('recording-playing')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('button', { name: 'Sačuvaj' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l1$/);

  // The word list marks the recording.
  const row = page.getByTestId(/^word-row-/).filter({ hasText: WORD });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('has-recording')).toBeVisible();
  await expect(row.getByTestId('has-recording')).toHaveAttribute('aria-label', 'ima snimak');

  // Stored with its blob: still playable after reopening the editor.
  await row.getByRole('link').click();
  await expect(state).toHaveAttribute('data-recording', 'stored');
  await page.getByRole('button', { name: 'Pusti', exact: true }).click();
  await expect.poll(() => audioEvents(page)).toEqual(['playing', 'ended', 'playing', 'ended']);
  await page.getByTestId('back').click();
  await expect(page.getByText('Učitavanje…')).toHaveCount(0);

  // Leave only the new word in level 1.
  const rows = page.getByTestId(/^word-row-/);
  await expect(rows).toHaveCount(7);
  for (const [i, text] of ['brrrm', 'bi-bip', 'uuu', 'aaa', 'iii', 'tu-tu'].entries()) {
    await page.getByRole('button', { name: `Obriši: ${text}`, exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Obriši', exact: true })
      .click();
    await expect(rows).toHaveCount(6 - i);
  }
  await backToGame(page);

  // The track: Kiki plays the recording, never the synthesis of the word, and the race goes on.
  await startLevel(page, 'l1');
  for (let n = 1; n <= 5; n++) {
    await waitForListening(page);
    expect(await say(page, WORD)).toBeGreaterThan(0);
    await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
  }
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'finished');
  const spoken = await spokenTexts(page);
  expect(spoken.filter((s) => collapse(s).includes(WORD))).toEqual([]);
  // Two plays in the editor + one per flag, each to the end.
  const played = await audioEvents(page);
  expect(played.filter((e) => e === 'ended')).toHaveLength(7);
  expect(played.filter((e) => e !== 'playing' && e !== 'ended')).toEqual([]);
  expect(errors).toEqual([]);

  // Obriši snimak: the mark disappears and the track uses the synthesis again.
  await page.getByTestId('go-home').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await page.getByRole('link', { name: 'Nivoi i reči' }).click();
  await page.getByTestId('parent-level-l1').getByRole('link').click();
  await expect(page.getByText('Učitavanje…')).toHaveCount(0);
  await row.getByRole('link').click();
  await page.getByRole('button', { name: 'Obriši snimak' }).click();
  await expect(state).toHaveAttribute('data-recording', 'none');
  await page.getByRole('button', { name: 'Sačuvaj' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l1$/);
  await expect(row.getByTestId('has-recording')).toHaveCount(0);
  await backToGame(page);

  const spokenBefore = (await spokenTexts(page)).length;
  await startLevel(page, 'l1');
  await waitForListening(page);
  const spokenNow = (await spokenTexts(page)).slice(spokenBefore);
  expect(spokenNow.some((s) => collapse(s) === WORD)).toBe(true);
  expect((await audioEvents(page)).filter((e) => e === 'playing')).toHaveLength(7);
});

test('a denied microphone shows a message in Serbian and the editor keeps working', async ({
  page,
}) => {
  await installFakes(page, { micDenied: true });
  await openLevelWords(page, 'l3');
  await page.getByRole('link', { name: 'Dodaj reč' }).click();
  await expect(page.getByRole('heading', { name: 'Nova reč' })).toBeVisible();
  await page.getByLabel('Tekst reči').fill('kamion');

  await page.getByRole('button', { name: 'Snimi', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Mikrofon nije dozvoljen. Dozvolite pristup mikrofonu u podešavanjima browsera, pa pokušajte ponovo.',
  );
  await expect(page.getByTestId('recording-now')).toHaveCount(0);
  await expect(page.getByTestId('recording-state')).toHaveAttribute('data-recording', 'none');

  // The word is still saved (without a recording).
  await page.getByRole('button', { name: 'Sačuvaj' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l3$/);
  const row = page.getByTestId(/^word-row-/).filter({ hasText: 'kamion' });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('has-recording')).toHaveCount(0);
});
