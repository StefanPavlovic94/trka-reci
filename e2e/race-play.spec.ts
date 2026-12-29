import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEFAULT_WORDS } from '../src/core/content/defaultContent';
import type { Word } from '../src/core/model';
import { stretchForTts } from '../src/core/text/normalize';
import type { FakeWindow } from './support/fakes';
import { installFakes, say, spokenTexts, startLevel, waitForListening } from './support/helpers';

/**
 * The playable track (T-018): the race controller drives RaceScreen; the child's speech comes from
 * the fake recognizer (`__fakeSpeech.say`), the car's speech is recorded in `__fakeSpeech.spoken`.
 */

const PORTRAIT = { name: 'portrait', width: 412, height: 915, minCar: 0.4 } as const;
const LANDSCAPE = { name: 'landscape', width: 915, height: 412, minCar: 0.25 } as const;
const FLAGS = [1, 2, 3, 4, 5] as const;

/** Level 1 words; the synthesis stretches them (stretchTts), e.g. "bum" → "buuum". */
const L1_WORDS = DEFAULT_WORDS.filter((w) => w.levelId === 'l1');

type Box = { x: number; y: number; width: number; height: number };
type Viewport = { width: number; height: number };

function emojiOf(word: Word): string {
  return word.image.kind === 'emoji' ? word.image.emoji : '';
}

/** The l1 word whose (stretched) text was spoken last. */
async function currentWord(page: Page): Promise<Word> {
  const spoken = await spokenTexts(page);
  for (let i = spoken.length - 1; i >= 0; i--) {
    const word = L1_WORDS.find((w) => spoken[i] === stretchForTts(w.text) || spoken[i] === w.text);
    if (word) return word;
  }
  throw new Error(`no l1 word spoken yet: ${JSON.stringify(spoken)}`);
}

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  expect(b, 'element has a bounding box').not.toBeNull();
  return b!;
}

function isInside(b: Box, v: Viewport): boolean {
  return (
    b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= v.width + 0.5 && b.y + b.height <= v.height + 0.5
  );
}

/** Problems with the bubble/car layout in the listening phase (empty when everything holds). */
async function layoutProblems(page: Page, v: Viewport & { minCar: number }): Promise<string[]> {
  const bubble = await box(page.getByTestId('bubble'));
  const car = await box(page.getByTestId('car'));
  const carCenter = car.x + car.width / 2;
  const problems: string[] = [];
  if (!isInside(bubble, v))
    problems.push(`bubble not inside the viewport ${JSON.stringify(bubble)}`);
  if (bubble.y + bubble.height > car.y + 4) problems.push('bubble not above the car');
  if (bubble.x > carCenter || bubble.x + bubble.width < carCenter)
    problems.push('bubble does not overlap the car center');
  if (bubble.width < 0.7 * car.width)
    problems.push(`bubble ${bubble.width} < 0.7 × car ${car.width}`);
  if (car.width < v.minCar * v.width) problems.push(`car ${car.width} < ${v.minCar} × ${v.width}`);
  return problems;
}

/** Records every (phase, car state) pair the race screen goes through (MutationObserver). */
async function recordCarStates(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __carStates: string[] };
    w.__carStates = [];
    const record = () => {
      const phase = document
        .querySelector('[data-testid="race-screen"]')
        ?.getAttribute('data-phase');
      const car = document.querySelector('[data-testid="car"]')?.getAttribute('data-state');
      if (!phase || !car) return;
      const pair = `${phase}:${car}`;
      if (w.__carStates.at(-1) !== pair) w.__carStates.push(pair);
    };
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(record).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-phase', 'data-state'],
      });
    });
  });
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

for (const viewport of [PORTRAIT, LANDSCAPE]) {
  test(`l1: 5 recognized words raise flags 1–5 and finish the race (${viewport.name} ${viewport.width}×${viewport.height})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await recordCarStates(page);
    await startLevel(page, 'l1');
    const root = page.getByTestId('race-screen');
    const words: Word[] = [];

    for (const n of FLAGS) {
      await waitForListening(page);
      await expect(root).toHaveAttribute('data-flag-index', String(n - 1));
      await expect(root).toHaveAttribute('data-attempt', '1');
      await expect(root).toHaveAttribute('data-input-mode', 'mic');
      await expect(page.getByTestId('car')).toHaveAttribute('data-state', 'listening');

      // The bubble shows the picture of the word the car has just said — never its text.
      const word = await currentWord(page);
      words.push(word);
      const bubble = page.getByTestId('bubble');
      await expect(bubble).toBeVisible();
      await expect(page.getByTestId('bubble-image')).toHaveText(emojiOf(word));
      expect(await bubble.innerText()).not.toMatch(/\p{L}/u);

      // Big bubble fully on screen, right above the (big) car.
      await expect.poll(() => layoutProblems(page, viewport)).toEqual([]);

      await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'false');
      expect(await say(page, word.text)).toBeGreaterThan(0);
      await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
    }

    // After the 5th success the car drives through the finish (trophy: race-finish.spec.ts).
    await expect(root).toHaveAttribute('data-phase', 'finished');
    await expect(page.getByTestId('race-car')).toHaveAttribute('data-position', '6');

    // The car said the word of every flag.
    const spoken = await spokenTexts(page);
    for (const word of words) expect(spoken).toContain(stretchForTts(word.text));

    // talking while speaking, listening while waiting for the child, driving between flags.
    const states = await page.evaluate(
      () => (window as unknown as { __carStates: string[] }).__carStates,
    );
    const carStateIn = (phase: string) =>
      new Set(states.filter((s) => s.startsWith(`${phase}:`)).map((s) => s.split(':')[1]));
    expect([...carStateIn('speaking')]).toEqual(['talking']);
    expect([...carStateIn('listening')]).toEqual(['listening']);
    expect([...carStateIn('advancing')]).toEqual(['driving']);
    expect([...carStateIn('finishing')]).toEqual(['driving']);
  });
}

test('portrait 412×915: the camera follows the car — after flag N the car and flag N+1 (finish) are on screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: PORTRAIT.width, height: PORTRAIT.height });
  await startLevel(page, 'l1');

  for (const n of FLAGS) {
    await waitForListening(page);
    await say(page, (await currentWord(page)).text);
    await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
    // Raised on arrival at position N (for N = 5 the car is already heading to the finish).
    await expect(page.getByTestId('race-car')).toHaveAttribute(
      'data-position',
      n === 5 ? '6' : String(n),
    );
    const next = page.getByTestId(n === 5 ? 'finish-line' : `flag-${n + 1}`);
    await expect
      .poll(async () => ({
        car: isInside(await box(page.getByTestId('car')), PORTRAIT),
        next: isInside(await box(next), PORTRAIT),
      }))
      .toEqual({ car: true, next: true });
  }
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'finished');
});

test('a result said while the car is speaking does not raise the flag', async ({ page }) => {
  await startLevel(page, 'l1');
  await waitForListening(page);

  // Arm: as soon as the next word starts (phase "speaking" of flag 2), the child says it at once.
  const ignored = page.evaluate(
    (words) =>
      new Promise<{ phase: string | null; flagIndex: string | null; delivered: number }>(
        (resolve) => {
          const root = document.querySelector('[data-testid="race-screen"]')!;
          const observer = new MutationObserver(() => {
            if (root.getAttribute('data-phase') !== 'speaking') return;
            observer.disconnect();
            const fake = (window as unknown as FakeWindow).__fakeSpeech;
            const last = fake.spoken[fake.spoken.length - 1];
            const word = words.find((w) => w.stretched === last || w.text === last);
            const delivered = fake.say(word ? word.text : last);
            resolve({
              phase: root.getAttribute('data-phase'),
              flagIndex: root.getAttribute('data-flag-index'),
              delivered,
            });
          });
          observer.observe(root, { attributes: true, attributeFilter: ['data-phase'] });
        },
      ),
    L1_WORDS.map((w) => ({ text: w.text, stretched: stretchForTts(w.text) })),
  );
  await say(page, (await currentWord(page)).text);
  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'true');

  const result = await ignored;
  expect(result.phase).toBe('speaking');
  expect(result.flagIndex).toBe('1');

  // The car finishes the word and listens; flag 2 is still down and it is still the first attempt.
  await waitForListening(page);
  const root = page.getByTestId('race-screen');
  await expect(root).toHaveAttribute('data-flag-index', '1');
  await expect(root).toHaveAttribute('data-attempt', '1');
  await expect(page.getByTestId('flag-2')).toHaveAttribute('data-raised', 'false');

  // Said in the listening phase, the same word counts.
  await say(page, (await currentWord(page)).text);
  await expect(page.getByTestId('flag-2')).toHaveAttribute('data-raised', 'true');
});

test('tapping the bubble while listening repeats the same word without a new attempt', async ({
  page,
}) => {
  await startLevel(page, 'l1');
  await waitForListening(page);
  const root = page.getByTestId('race-screen');
  const word = await currentWord(page);
  const before = (await spokenTexts(page)).length;

  await page.getByTestId('bubble').tap();
  await expect.poll(async () => (await spokenTexts(page)).length).toBe(before + 1);
  expect((await spokenTexts(page)).at(-1)).toBe(stretchForTts(word.text));
  await expect(root).toHaveAttribute('data-attempt', '1');

  await waitForListening(page);
  await expect(root).toHaveAttribute('data-attempt', '1');
  await expect(root).toHaveAttribute('data-flag-index', '0');
  await expect(page.getByTestId('bubble-image')).toHaveText(emojiOf(word));
});

test('tapping the track map on the home screen unlocks audio and warms up speech synthesis', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __resumeCount: number };
    w.__resumeCount = 0;
    const original = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function (this: AudioContext) {
      w.__resumeCount += 1;
      return original.call(this);
    };
  });
  await startLevel(page, 'l1');
  // The empty warm-up utterance comes before the first word.
  expect((await spokenTexts(page))[0]).toBe('');
  // First gesture (document listener) + the explicit unlock on the map tap.
  expect(
    await page.evaluate(() => (window as unknown as { __resumeCount: number }).__resumeCount),
  ).toBe(2);
});
