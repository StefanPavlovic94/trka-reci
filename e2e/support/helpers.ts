import { expect, type Page } from '@playwright/test';
import {
  fakeSpeechInitScript,
  type FakeSpeechOptions,
  type FakeWindow,
  type SayOptions,
} from './fakes';

/**
 * E2E helpers (architecture §13.2). Call `installFakes` before the first `page.goto` so the fakes
 * exist before any app code runs.
 */

/** Installs the fake Web Speech API and `__TRKA_E2E__` for every document loaded in `page`. */
export async function installFakes(page: Page, opts: FakeSpeechOptions = {}): Promise<void> {
  await page.addInitScript(fakeSpeechInitScript, opts);
}

/** Opens the home screen and taps the map of level `levelId`; resolves once the race screen shows. */
export async function startLevel(page: Page, levelId: string): Promise<void> {
  await page.goto('./#/');
  await page.getByTestId(`level-card-${levelId}`).click();
  await expect(page).toHaveURL(new RegExp(`#/staza/${levelId}$`));
  await expect(page.getByTestId('race-screen')).toBeVisible();
}

/**
 * Presses the parent gear (`parent-gear`, home or race screen) with the mouse for `ms` of real time
 * and releases it. The gate opens the PIN pad after 3 s (architecture §10).
 */
export async function holdParentGear(page: Page, ms: number): Promise<void> {
  const gear = page.getByTestId('parent-gear');
  await expect(gear).toBeVisible();
  const box = (await gear.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

/** Taps the PIN pad keys for `digits` (the pad must be open). */
export async function typePin(page: Page, digits: string): Promise<void> {
  for (const digit of digits) await page.getByTestId(`pin-key-${digit}`).click();
}

/**
 * Passes the parent gate: holds the gear 3.2 s, waits for the PIN pad and enters `pin`. On the home
 * screen the right PIN opens `#/roditelj`; on the race screen it stops the race and goes to `#/`.
 */
export async function enterParent(page: Page, pin = '1234'): Promise<void> {
  await holdParentGear(page, 3200);
  await expect(page.getByTestId('pin-pad')).toBeVisible();
  await typePin(page, pin);
}

/**
 * Waits until the race is in the `listening` phase and the fake recognizer has actually been
 * started, so a following `say` is guaranteed to reach the app.
 */
export async function waitForListening(page: Page): Promise<void> {
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'listening');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as FakeWindow).__fakeSpeech.listening))
    .toBe(true);
}

/**
 * Simulates the child speaking: emits a recognition result with `text` (or several alternatives) to
 * every started recognizer. Returns how many recognizers received it (0 if nobody was listening).
 */
export async function say(page: Page, text: string | string[], opts?: SayOptions): Promise<number> {
  return page.evaluate(([t, o]) => (window as unknown as FakeWindow).__fakeSpeech.say(t, o), [
    text,
    opts ?? {},
  ] as const);
}

/** Texts the app passed to speech synthesis so far (`__fakeSpeech.spoken`), in order. */
export async function spokenTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window as unknown as FakeWindow).__fakeSpeech.spoken]);
}

/**
 * Plays a whole race on `levelId`: for each of the 5 flags waits for listening and says the word the
 * car has just said (looked up among `words` by its spoken — possibly stretched — text). Resolves when
 * the race screen reports `data-phase="finished"`.
 */
export async function playWholeRace(
  page: Page,
  words: readonly { text: string; spoken: string }[],
): Promise<void> {
  for (let n = 1; n <= 5; n++) {
    await waitForListening(page);
    const spoken = await spokenTexts(page);
    const word = [...spoken]
      .reverse()
      .map((s) => words.find((w) => w.spoken === s || w.text === s))
      .find((w) => w !== undefined);
    if (!word) throw new Error(`no word of the level spoken yet: ${JSON.stringify(spoken)}`);
    expect(await say(page, word.text)).toBeGreaterThan(0);
    await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
  }
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'finished');
}

/** The garage saved in IndexedDB (`meta` store, key `garage`). */
export function storedGarage(page: Page): Promise<unknown> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('trka-reci');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('meta', 'readonly').objectStore('meta').get('garage');
          req.onsuccess = () => {
            db.close();
            resolve(req.result);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}
