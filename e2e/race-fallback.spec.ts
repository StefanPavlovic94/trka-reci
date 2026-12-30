import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_WORDS } from '../src/core/content/defaultContent';
import { TIMING } from '../src/core/race/raceMachine';
import { DEFAULT_SETTINGS } from '../src/core/settings/settings';
import { stretchForTts } from '../src/core/text/normalize';
import { NORMAL_RATE, SLOW_RATE } from '../src/platform/speech/speechSynth';
import { E2E_TIME_SCALE, type FakeWindow } from './support/fakes';
import { installFakes, say, startLevel, waitForListening } from './support/helpers';

/**
 * Failed attempts (T-021, PRD §3.2 point 5 and §8): after 8 s of silence or an unrecognized final
 * result the car says the word again; after `settings.maxAttempts` attempts it says it slowly once
 * more and moves on anyway (softer engine) — with no sign of a mistake: no red X, no error text or
 * class, no confetti and no praise.
 */

interface Timeline {
  /** Distinct consecutive `flagIndex:attempt:phase` triples of the race screen. */
  steps: string[];
  /** Whether a confetti element has appeared at any moment. */
  confettiSeen: boolean;
  /** Descriptions of anything that looked like an error indicator (should stay empty). */
  errorSigns: string[];
}

/**
 * Before the app loads: records the race screen's steps, whether confetti ever appeared and every
 * error-like element (red X glyph, error text, `error` class, alert role), on every DOM mutation.
 */
async function recordTimeline(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __timeline: Timeline };
    w.__timeline = { steps: [], confettiSeen: false, errorSigns: [] };
    const X_GLYPHS = ['X', 'x', '×', '✕', '✖', '✗', '✘', '❌', '❎'];
    const ERROR_TEXT = /greška|greske|grešk|error|pogrešno|netačno|❌|✖|✗|✘/i;
    const note = (sign: string) => {
      if (!w.__timeline.errorSigns.includes(sign)) w.__timeline.errorSigns.push(sign);
    };
    const record = () => {
      const root = document.querySelector('[data-testid="race-screen"]');
      if (root) {
        const step = ['data-flag-index', 'data-attempt', 'data-phase']
          .map((a) => root.getAttribute(a))
          .join(':');
        if (w.__timeline.steps.at(-1) !== step) w.__timeline.steps.push(step);
      }
      if (document.querySelector('[data-testid="confetti"]')) w.__timeline.confettiSeen = true;
      for (const el of document.querySelectorAll('[class*="error" i], [role="alert"]')) {
        note(`error element <${el.tagName.toLowerCase()} class="${el.getAttribute('class')}">`);
      }
      const text = document.body.innerText ?? '';
      if (ERROR_TEXT.test(text)) note(`error text: ${text}`);
      for (const el of document.body.querySelectorAll('*')) {
        if (el.children.length === 0 && X_GLYPHS.includes((el.textContent ?? '').trim())) {
          note(`X glyph in <${el.tagName.toLowerCase()}>`);
        }
      }
    };
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(record).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    });
  });
}

const timeline = (page: Page) =>
  page.evaluate(() => (window as unknown as { __timeline: Timeline }).__timeline);

/** What the car said so far (warm-up `''` from the home screen left out), with the rates. */
async function utterances(page: Page): Promise<{ text: string; rate: number }[]> {
  const { spoken, rates } = await page.evaluate(() => {
    const fake = (window as unknown as FakeWindow).__fakeSpeech;
    return { spoken: [...fake.spoken], rates: [...fake.rates] };
  });
  return spoken.map((text, i) => ({ text, rate: rates[i]! })).filter((u) => u.text !== '');
}

/** Attempts (in order, without repeats) the timeline shows for flag `flagIndex`. */
function attemptsOf(t: Timeline, flagIndex: number): number[] {
  const attempts: number[] = [];
  for (const step of t.steps) {
    const [flag, attempt] = step.split(':');
    if (Number(flag) !== flagIndex) continue;
    const n = Number(attempt);
    if (attempts.at(-1) !== n) attempts.push(n);
  }
  return attempts;
}

/** Phases (in order, without repeats) the timeline shows for flag `flagIndex`. */
function phasesOf(t: Timeline, flagIndex: number): string[] {
  const phases: string[] = [];
  for (const step of t.steps) {
    const [flag, , phase] = step.split(':');
    if (Number(flag) !== flagIndex || phase === 'idle') continue;
    if (phases.at(-1) !== phase) phases.push(phase!);
  }
  return phases;
}

/** Totals of the statistics rows in IndexedDB (`trka-reci` → `stats`). */
async function statTotals(
  page: Page,
): Promise<{ shown: number; recognized: number; confirmed: number }> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('trka-reci');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('stats', 'readonly').objectStore('stats').getAll();
          req.onsuccess = () => {
            db.close();
            const rows = req.result as { shown: number; recognized: number; confirmed: number }[];
            const sum = (k: 'shown' | 'recognized' | 'confirmed') =>
              rows.reduce((n, r) => n + (r[k] ?? 0), 0);
            resolve({
              shown: sum('shown'),
              recognized: sum('recognized'),
              confirmed: sum('confirmed'),
            });
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

const PRAISE = /Bravo|Super|Tako je/;
/** Level 1 words; the synthesis stretches them (stretchTts), e.g. "bum" → "buuum". */
const L1_WORDS = DEFAULT_WORDS.filter((w) => w.levelId === 'l1');
const MAX = DEFAULT_SETTINGS.maxAttempts;

/** Speech of flag `n` (1-based): `MAX` normal utterances of the same word, then one slow one. */
function expectFallbackSpeech(said: { text: string; rate: number }[], attempts: number): string {
  const word = said[0]!.text;
  expect(said.slice(0, attempts + 1)).toEqual([
    ...Array.from({ length: attempts }, () => ({ text: word, rate: NORMAL_RATE })),
    { text: word, rate: SLOW_RATE },
  ]);
  return word;
}

async function expectNoErrorSigns(page: Page): Promise<void> {
  const t = await timeline(page);
  expect(t.errorSigns).toEqual([]);
  expect(t.confettiSeen).toBe(false);
  await expect(page.locator('[class*="error" i], [role="alert"]')).toHaveCount(0);
  await expect(page.getByTestId('confetti')).toHaveCount(0);
}

/**
 * Tests that answer with `say` run the game 4× slower than the default e2e scale (8 s silence →
 * 1.6 s instead of 400 ms), so a slow CI machine cannot let the silence timer expire between
 * "listening" and the test's `say` (which would count an extra failed attempt).
 */
async function roomierGameTime(page: Page): Promise<void> {
  await page.addInitScript((scale) => {
    (window as unknown as FakeWindow).__TRKA_E2E__.timeScale = scale;
  }, E2E_TIME_SCALE * 4);
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
  await recordTimeline(page);
});

test(`unknown words: the car says the word ${MAX}× (attempt 1 → ${MAX}), slowly once more, then raises flag 1 without success signs`, async ({
  page,
}) => {
  expect(MAX).toBe(3);
  await roomierGameTime(page);
  await startLevel(page, 'l1');
  const root = page.getByTestId('race-screen');

  for (let attempt = 1; attempt <= MAX; attempt++) {
    await waitForListening(page);
    await expect(root).toHaveAttribute('data-flag-index', '0');
    await expect(root).toHaveAttribute('data-attempt', String(attempt));
    await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'false');
    await expectNoErrorSigns(page);
    expect(await say(page, 'xyz')).toBeGreaterThan(0);
  }

  // Slow repetition, then the car moves on anyway.
  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'true');
  await expect(root).toHaveAttribute('data-flag-index', '1');
  await expect(root).toHaveAttribute('data-attempt', '1');
  await expect(page.getByTestId('race-car')).toHaveAttribute('data-position', '1');
  // The confetti would show right when the flag rises; give it the chance to appear.
  await page.waitForTimeout(300);
  await expectNoErrorSigns(page);

  const said = await utterances(page);
  const word = expectFallbackSpeech(said, MAX);
  // No praise after the fallback; the next utterance is the next flag's word, at normal speed.
  expect(said.some((u) => PRAISE.test(u.text))).toBe(false);
  expect(said[MAX + 1]).toMatchObject({ rate: NORMAL_RATE });
  expect(said[MAX + 1]!.text).not.toBe(word);

  const t = await timeline(page);
  expect(attemptsOf(t, 0)).toEqual([1, 2, 3]);
  expect(phasesOf(t, 0)).toEqual([
    'speaking',
    'gap',
    'listening',
    'speaking',
    'gap',
    'listening',
    'speaking',
    'gap',
    'listening',
    'speakingFinal',
    'advancing',
  ]);
  expect(attemptsOf(t, 1)[0]).toBe(1);

  // The next flag counts its attempts from 1 again: 1 → 2 → 3 and the same gentle fallback.
  for (let attempt = 1; attempt <= MAX; attempt++) {
    await waitForListening(page);
    await expect(root).toHaveAttribute('data-flag-index', '1');
    await expect(root).toHaveAttribute('data-attempt', String(attempt));
    expect(await say(page, 'xyz')).toBeGreaterThan(0);
  }
  await expect(page.getByTestId('flag-2')).toHaveAttribute('data-raised', 'true');
  await expect(root).toHaveAttribute('data-flag-index', '2');
  await expect(root).toHaveAttribute('data-attempt', '1');
  expect(attemptsOf(await timeline(page), 1)).toEqual([1, 2, 3]);
  await page.waitForTimeout(300);
  await expectNoErrorSigns(page);
  // Without success: the words were shown, but nothing counts as recognized or confirmed.
  await expect.poll(() => statTotals(page)).toEqual({ shown: 3, recognized: 0, confirmed: 0 });

  // Control: a recognized word on flag 3 does show the confetti, so the recorder would have seen it.
  await waitForListening(page);
  const spoken = (await utterances(page)).at(-1)!.text;
  const flag3 = L1_WORDS.find((w) => stretchForTts(w.text) === spoken || w.text === spoken);
  expect(flag3, `l1 word for "${spoken}"`).toBeDefined();
  expect(await say(page, flag3!.text)).toBeGreaterThan(0);
  await expect(page.getByTestId('flag-3')).toHaveAttribute('data-raised', 'true');
  await expect.poll(async () => (await timeline(page)).confettiSeen).toBe(true);
  expect((await timeline(page)).errorSigns).toEqual([]);
});

test(`silence (no speech at all): after ${MAX} scaled silence timeouts the car moves on the same way`, async ({
  page,
}) => {
  await startLevel(page, 'l1');
  const root = page.getByTestId('race-screen');
  await waitForListening(page);
  const listeningSince = Date.now();

  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'true');
  const elapsed = Date.now() - listeningSince;
  // Three full silence timeouts (8 s each, scaled) passed before the car moved on.
  expect(elapsed).toBeGreaterThanOrEqual(MAX * TIMING.silenceMs * E2E_TIME_SCALE);
  await expect(root).toHaveAttribute('data-flag-index', '1');
  await expect(root).toHaveAttribute('data-attempt', '1');
  await page.waitForTimeout(300);
  await expectNoErrorSigns(page);

  const said = await utterances(page);
  expectFallbackSpeech(said, MAX);
  expect(said.some((u) => PRAISE.test(u.text))).toBe(false);
  // The microphone stays on for the whole race: opened once, not once per attempt.
  expect(await page.evaluate(() => (window as unknown as FakeWindow).__fakeSpeech.startCount)).toBe(
    1,
  );

  const t = await timeline(page);
  expect(attemptsOf(t, 0)).toEqual([1, 2, 3]);
  expect(phasesOf(t, 0)).toContain('speakingFinal');
});

test('maxAttempts=1 (localStorage): the car moves on right after the first failed attempt', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('trka.settings', JSON.stringify({ maxAttempts: 1 })),
  );
  await roomierGameTime(page);
  await startLevel(page, 'l1');
  const root = page.getByTestId('race-screen');

  await waitForListening(page);
  await expect(root).toHaveAttribute('data-attempt', '1');
  expect(await say(page, 'xyz')).toBeGreaterThan(0);

  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'true');
  await expect(root).toHaveAttribute('data-flag-index', '1');
  await expect(root).toHaveAttribute('data-attempt', '1');
  await page.waitForTimeout(300);
  await expectNoErrorSigns(page);

  const said = await utterances(page);
  expectFallbackSpeech(said, 1);
  expect(said.some((u) => PRAISE.test(u.text))).toBe(false);
  const t = await timeline(page);
  expect(attemptsOf(t, 0)).toEqual([1]);
  expect(phasesOf(t, 0)).toEqual(['speaking', 'gap', 'listening', 'speakingFinal', 'advancing']);
});
