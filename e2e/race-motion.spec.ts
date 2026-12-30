import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_WORDS } from '../src/core/content/defaultContent';
import { TIMING } from '../src/core/race/raceMachine';
import { stretchForTts } from '../src/core/text/normalize';
import { installFakes, playWholeRace, startLevel, waitForListening } from './support/helpers';

/**
 * Final animations (T-038, PRD §3.2/§6): a smooth 1–2 s drive where the camera follows the car with
 * the same curve (Kiki stays put on screen), headlight pulse ≤ 1 Hz, short confetti that never blocks
 * a touch, and prefers-reduced-motion turning off the sway and the confetti.
 */

const L1_WORDS = DEFAULT_WORDS.filter((w) => w.levelId === 'l1').map((w) => ({
  text: w.text,
  spoken: stretchForTts(w.text),
}));

interface MotionLog {
  /** `animation-name` of the car body every time the car starts talking. */
  talkingAnimations: string[];
  /** `display` of the confetti layer every time one appears. */
  confettiDisplays: string[];
  /** performance.now() when each confetti burst appeared / disappeared. */
  confettiShown: number[];
  confettiHidden: number[];
}

/** Before the app loads: records the car's sway and the confetti bursts (MutationObserver). */
async function recordMotion(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __motion: MotionLog };
    w.__motion = {
      talkingAnimations: [],
      confettiDisplays: [],
      confettiShown: [],
      confettiHidden: [],
    };
    let talking = false;
    let confetti: Element | null = null;
    const record = () => {
      const car = document.querySelector('[data-testid="car"]');
      const nowTalking = car?.getAttribute('data-state') === 'talking';
      if (nowTalking && !talking) {
        const body = document.querySelector('[data-testid="car-body"]');
        if (body) w.__motion.talkingAnimations.push(getComputedStyle(body).animationName);
      }
      talking = nowTalking;
      const current = document.querySelector('[data-testid="confetti"]');
      if (current !== confetti) {
        if (confetti) w.__motion.confettiHidden.push(performance.now());
        if (current) {
          w.__motion.confettiShown.push(performance.now());
          w.__motion.confettiDisplays.push(getComputedStyle(current).display);
        }
        confetti = current;
      }
    };
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(record).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-state'],
      });
    });
  });
}

function motionLog(page: Page): Promise<MotionLog> {
  return page.evaluate(() => (window as unknown as { __motion: MotionLog }).__motion);
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
  await recordMotion(page);
});

test('the drive lasts TIMING.driveMs, moves by transform and the camera follows with the same curve', async ({
  page,
}) => {
  await startLevel(page, 'l1');
  await waitForListening(page);
  const carBefore = (await page.getByTestId('race-car').boundingBox())!;

  // Real time for this drive (e2e normally runs 20× faster), then confirm and sample every frame.
  const samples = await page.evaluate(async (driveMs) => {
    (window as unknown as { __TRKA_E2E__: { timeScale: number } }).__TRKA_E2E__.timeScale = 1;
    const car = document.querySelector<HTMLElement>('[data-testid="race-car"]')!;
    const world = document.querySelector<HTMLElement>('[data-testid="race-world"]')!;
    const out: { t: number; carLeft: number; worldX: number; carX: number }[] = [];
    document.querySelector<HTMLElement>('[data-testid="parent-confirm"]')!.click();
    const t0 = performance.now();
    await new Promise<void>((resolve) => {
      const frame = () => {
        out.push({
          t: performance.now() - t0,
          carLeft: car.getBoundingClientRect().left,
          worldX: new DOMMatrix(getComputedStyle(world).transform).m41,
          carX: new DOMMatrix(getComputedStyle(car).transform).m41,
        });
        if (performance.now() - t0 < driveMs + 400) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });
    return out;
  }, TIMING.driveMs);

  // Same transition (property, duration, curve) on the car and the world: transform only.
  const styles = await page.evaluate(() =>
    ['race-car', 'race-world', 'race-bubble']
      .map((id) => document.querySelector(`[data-testid="${id}"]`))
      .filter((el): el is Element => el !== null)
      .map((el) => {
        const s = getComputedStyle(el);
        return {
          property: s.transitionProperty,
          duration: s.transitionDuration,
          timing: s.transitionTimingFunction,
          left: s.left,
          top: s.top,
        };
      }),
  );
  expect(styles.length).toBeGreaterThanOrEqual(2);
  for (const s of styles) {
    expect(s).toEqual({
      property: 'transform',
      duration: `${TIMING.driveMs / 1000}s`,
      timing: 'ease-in-out',
      left: '0px',
      top: '0px',
    });
  }

  // The world (camera) and the car in the world really move over many frames…
  const first = samples[0];
  const last = samples[samples.length - 1];
  expect(last.carX).toBeGreaterThan(first.carX);
  expect(last.worldX).toBeLessThan(first.worldX);
  const moving = samples.filter((s) => s.worldX !== first.worldX && s.worldX !== last.worldX);
  expect(moving.length).toBeGreaterThanOrEqual(10);
  // …gently: slow at the start and at the end, fastest in the middle (ease-in-out).
  const progress = (s: (typeof samples)[number]) =>
    (s.worldX - first.worldX) / (last.worldX - first.worldX);
  const at = (t: number) =>
    progress(samples.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)));
  const D = TIMING.driveMs;
  expect(at(0.1 * D)).toBeLessThan(0.1);
  expect(at(0.5 * D)).toBeGreaterThan(0.3);
  expect(at(0.5 * D)).toBeLessThan(0.7);
  // The motion takes the whole drive: from ~0 to TIMING.driveMs (1–2 s).
  const end = samples.find((s) => s.worldX === last.worldX)!.t;
  expect(end).toBeGreaterThan(0.8 * D);
  expect(end).toBeLessThan(D + 300);

  // Kiki does not jump on screen: the camera follows the car with the same curve and duration.
  const lefts = samples.map((s) => s.carLeft);
  expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThanOrEqual(2);
  expect(Math.abs(lefts[0] - carBefore.x)).toBeLessThanOrEqual(2);

  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'true');
});

test('the listening headlight pulse lasts ≥ 1 s per cycle (≤ 1 Hz)', async ({ page }) => {
  await startLevel(page, 'l1');
  await waitForListening(page);
  const pulse = await page
    .getByTestId('car-headlight')
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el);
      return { name: s.animationName, duration: s.animationDuration };
    });
  expect(pulse.name).toBe('car-pulse');
  expect(parseFloat(pulse.duration)).toBeGreaterThanOrEqual(1);
  expect(pulse.duration).toMatch(/^\d*\.?\d+s$/);
});

test('confetti is short (≤ 1.5 s) and never blocks a touch', async ({ page }) => {
  await startLevel(page, 'l1');
  await waitForListening(page);
  await page.getByTestId('parent-confirm').click();
  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'true');
  await expect(page.getByTestId('confetti')).toBeVisible();

  // While the confetti covers the screen, a touch on the thumb reaches the thumb.
  const hit = await page.evaluate(() => {
    const confetti = document.querySelector('[data-testid="confetti"]');
    const thumb = document.querySelector('[data-testid="parent-confirm"]')!;
    const r = thumb.getBoundingClientRect();
    const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
      confetti: confetti !== null,
      pointerEvents: confetti ? getComputedStyle(confetti).pointerEvents : null,
      onThumb: target !== null && thumb.contains(target),
    };
  });
  expect(hit).toEqual({ confetti: true, pointerEvents: 'none', onThumb: true });
  await page.getByTestId('parent-confirm').click();
  await expect(page.getByTestId('flag-2')).toHaveAttribute('data-raised', 'true');

  // Every burst disappears within 1.5 s.
  await expect(page.getByTestId('confetti')).toHaveCount(0, { timeout: 1500 });
  const log = await motionLog(page);
  expect(log.confettiShown.length).toBeGreaterThanOrEqual(2);
  expect(log.confettiHidden.length).toBe(log.confettiShown.length);
  log.confettiShown.forEach((shown, i) => {
    expect(log.confettiHidden[i] - shown).toBeLessThanOrEqual(1500);
  });
  expect(log.confettiDisplays.every((d) => d !== 'none')).toBe(true);
  // Without reduced motion the car sways while it talks (control for the test below).
  expect(log.talkingAnimations).toContain('car-sway');
});

test.describe('prefers-reduced-motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('no sway and no confetti, and the whole race still works', async ({ page }) => {
    await startLevel(page, 'l1');
    await waitForListening(page);
    await expect
      .poll(() =>
        page
          .getByTestId('car-headlight')
          .first()
          .evaluate((el) => getComputedStyle(el).animationName),
      )
      .toBe('none');

    await playWholeRace(page, L1_WORDS);
    await expect(page.getByTestId('trophy')).toBeVisible();
    await expect(page.getByTestId('go-home')).toBeVisible();

    const log = await motionLog(page);
    expect(log.talkingAnimations.length).toBeGreaterThanOrEqual(5);
    expect(log.talkingAnimations.every((name) => name === 'none')).toBe(true);
    // A burst is still counted (the joy sound plays), but nothing is shown.
    expect(log.confettiDisplays.length).toBeGreaterThanOrEqual(5);
    expect(log.confettiDisplays.every((d) => d === 'none')).toBe(true);
  });
});
