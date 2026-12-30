import { expect, test, type Locator, type Page } from '@playwright/test';
import { REWARDS } from '../src/core/rewards/rewards';
import { enterParent, installFakes, startLevel, waitForListening } from './support/helpers';

/**
 * Accessibility and the text-free child UI (T-039, PRD §6 and §3.1, architecture §1.1, §10, §11.6):
 * - child screens (home, track, garage): every button is ≥ 64 × 64 px with a non-empty aria-label, the
 *   screen shows no letters (only pictures, emoji and digits), no text selection and no context menu;
 * - parent screens: every form field has a label, every button has a name, text has enough contrast.
 */

const TOUCH_MIN = 64;
/** WCAG AA contrast for normal text. */
const MIN_CONTRAST = 4.5;

const CHILD_BUTTONS = 'button, [role="button"]';

/** Every button of `root`: visible, ≥ 64 × 64 px and with a non-empty aria-label. */
async function expectChildButtons(root: Locator): Promise<number> {
  // Measure the final size: wait for finite animations (e.g. the reward "pop" from scale 0.3).
  await root.evaluate((el) =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const buttons = root.locator(CHILD_BUTTONS);
  const count = await buttons.count();
  for (let i = 0; i < count; i++) {
    const button = buttons.nth(i);
    const name = (await button.getAttribute('data-testid')) ?? `button ${i}`;
    await expect(button, name).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.width, `${name} width`).toBeGreaterThanOrEqual(TOUCH_MIN);
    expect(box.height, `${name} height`).toBeGreaterThanOrEqual(TOUCH_MIN);
    const label = await button.getAttribute('aria-label');
    expect(label?.trim(), `${name} aria-label`).toBeTruthy();
  }
  return count;
}

/** The child screen shows no letters (emoji and digits, e.g. the car number in SVG, are fine). */
async function expectNoLetters(root: Locator): Promise<void> {
  const text = await root.innerText();
  expect(text, 'visible text of the child screen').not.toMatch(/\p{L}/u);
  // innerText may leave out SVG <text>: check the text drawn in SVG separately.
  const svgText = await root
    .locator('svg text')
    .evaluateAll((els) => els.map((el) => el.textContent ?? '').join(' '));
  expect(svgText, 'text drawn in SVG').not.toMatch(/\p{L}/u);
}

/** No text selection and no long-press context menu on the child screen (architecture §11.6). */
async function expectNoSelectionNorContextMenu(root: Locator): Promise<void> {
  expect(await root.evaluate((el) => getComputedStyle(el).userSelect)).toBe('none');
  const targets = root.locator(`${CHILD_BUTTONS}, svg`);
  const count = await targets.count();
  for (let i = 0; i < count; i++) {
    const prevented = await targets.nth(i).evaluate((el) => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented, `context menu on element ${i}`).toBe(true);
  }
}

async function expectChildScreen(root: Locator): Promise<void> {
  await expect(root).toBeVisible();
  expect(await expectChildButtons(root)).toBeGreaterThan(0);
  await expectNoLetters(root);
  await expectNoSelectionNorContextMenu(root);
}

/** Writes progress and garage into IndexedDB (after the app seeded it) and reloads the app. */
async function seedMeta(
  page: Page,
  progress: { unlockedLevelIds: string[]; completedRaces: number },
  garage: {
    earnedRewardIds: string[];
    stripe: string | null;
    sticker: string | null;
    horn: string;
  },
): Promise<void> {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await page.evaluate(
    ([p, g]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('trka-reci');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('meta', 'readwrite');
          tx.objectStore('meta').put(p, 'progress');
          tx.objectStore('meta').put(g, 'garage');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    [progress, garage] as const,
  );
  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

/** Every reward except the first horn: the next (3rd) finished race grants `horn-high`. */
const ALMOST_ALL = REWARDS.filter((r) => r.id !== 'horn-high').map((r) => r.id);

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test('the document language is Serbian Latin', async ({ page }) => {
  await page.goto('./#/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'sr-Latn-RS');
});

test.describe('child screens', () => {
  test('home screen (first start: locked maps)', async ({ page }) => {
    await page.goto('./#/');
    const home = page.getByTestId('home-screen');
    await expectChildScreen(home);
    await expect(home.locator('[data-locked="true"]')).not.toHaveCount(0);
  });

  test('home screen with every level unlocked and decorations on the car', async ({ page }) => {
    await seedMeta(
      page,
      { unlockedLevelIds: ['l1', 'l2', 'l3', 'l4'], completedRaces: 2 },
      {
        earnedRewardIds: ALMOST_ALL,
        stripe: 'stripe-blue',
        sticker: 'sticker-number',
        horn: 'horn-low',
      },
    );
    const home = page.getByTestId('home-screen');
    await expect(home.locator('[data-locked="false"]')).toHaveCount(4);
    await expectChildScreen(home);
  });

  test('track while listening, and the finish with a new horn', async ({ page }) => {
    await seedMeta(
      page,
      { unlockedLevelIds: ['l1'], completedRaces: 2 },
      {
        earnedRewardIds: ['stripe-yellow', 'sticker-star'],
        stripe: null,
        sticker: 'sticker-number',
        horn: 'horn-basic',
      },
    );
    await startLevel(page, 'l1');
    await waitForListening(page);
    const race = page.getByTestId('race-screen');
    await expect(race.getByTestId('bubble')).toBeVisible();
    await expectChildScreen(race);

    // Finish with the parent's thumb (5 flags), then check the trophy screen with the horn button.
    for (let n = 1; n <= 5; n++) {
      await expect(race).toHaveAttribute('data-flag-index', String(n - 1));
      await expect(race).not.toHaveAttribute('data-phase', /idle|advancing/);
      await page.getByTestId('parent-confirm').click();
      await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
    }
    await expect(race).toHaveAttribute('data-phase', 'finished');
    await expect(page.getByTestId('reward-new')).toHaveAttribute('data-reward-kind', 'horn');
    await expect(page.getByTestId('go-home')).toBeVisible();
    await expectChildScreen(race);
  });

  test('garage with every decoration earned', async ({ page }) => {
    await seedMeta(
      page,
      { unlockedLevelIds: ['l1'], completedRaces: 12 },
      {
        earnedRewardIds: REWARDS.map((r) => r.id),
        stripe: 'stripe-white',
        sticker: 'sticker-heart',
        horn: 'horn-melody',
      },
    );
    await page.getByTestId('home-car').click();
    const garage = page.getByTestId('garage-screen');
    await expect(garage.locator('[data-testid^="garage-item-"]')).toHaveCount(REWARDS.length + 3);
    await expectChildScreen(garage);
  });
});

/** Opens a parent route (session from the gate is kept: the app is a SPA, hash changes only). */
async function openParentRoute(page: Page, hash: string, testId: string): Promise<Locator> {
  await page.evaluate((h) => {
    window.location.hash = h;
  }, hash);
  const screen = page.getByTestId(testId);
  await expect(screen).toBeVisible();
  return screen;
}

/** Every visible input/select/textarea of `root` has an accessible label (label element or aria). */
async function expectLabelledFields(root: Locator, where: string): Promise<number> {
  const problems = await root.locator('input, select, textarea').evaluateAll((els) =>
    els
      .filter((el) => (el as HTMLInputElement).type !== 'hidden')
      .filter((el) => {
        const field = el as HTMLInputElement;
        const byLabel = Array.from(field.labels ?? []).some((l) => l.textContent?.trim());
        const byAria = field.getAttribute('aria-label')?.trim();
        const byLabelledBy = (field.getAttribute('aria-labelledby') ?? '')
          .split(/\s+/)
          .filter(Boolean)
          .some((id) => document.getElementById(id)?.textContent?.trim());
        return !byLabel && !byAria && !byLabelledBy;
      })
      .map((el) => el.outerHTML.slice(0, 120)),
  );
  expect(problems, `unlabelled fields on ${where}`).toEqual([]);
  return root.locator('input, select, textarea').count();
}

/** Every button and link of `root` has an accessible name. */
async function expectNamedControls(root: Locator, where: string): Promise<void> {
  const controls = root.locator('button, [role="button"], a[href], [role="switch"]');
  const count = await controls.count();
  for (let i = 0; i < count; i++) {
    const control = controls.nth(i);
    const name = await control.evaluate((el) => {
      const labelledBy = (el.getAttribute('aria-labelledby') ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ');
      return (
        el.getAttribute('aria-label') ||
        labelledBy ||
        Array.from((el as HTMLButtonElement).labels ?? [])
          .map((l) => l.textContent)
          .join(' ') ||
        (el as HTMLElement).innerText ||
        ''
      ).trim();
    });
    expect(name, `name of control ${i} on ${where}`).not.toBe('');
  }
}

/** Visible text of `root` (except disabled controls) has a contrast of at least 4.5:1. */
async function expectTextContrast(root: Locator, where: string): Promise<void> {
  const failures = await root.evaluate((rootEl, min) => {
    const parse = (c: string): [number, number, number, number] => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return [0, 0, 0, 0];
      const parts = m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number);
      return [parts[0], parts[1], parts[2], parts[3] ?? 1];
    };
    const lum = ([r, g, b]: number[]) => {
      const ch = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
    };
    const blend = (top: number[], bottom: number[]) => {
      const a = top[3];
      return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1);
    };
    /** Effective background: blend the backgrounds of the element and its ancestors. */
    const background = (el: Element): number[] => {
      const layers: number[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const bg = parse(getComputedStyle(e).backgroundColor);
        if (bg[3] > 0) layers.push(bg);
        if (bg[3] >= 1) break;
      }
      let color = [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) color = blend(layers[i], color);
      return color;
    };
    const out: string[] = [];
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !n.textContent?.trim()) continue;
      seen.add(el);
      if (el.closest('[disabled], [aria-disabled="true"], [aria-hidden="true"], svg')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden') continue;
      const fg = parse(style.color);
      const bg = background(el);
      const text = blend(fg, bg);
      const [l1, l2] = [lum(text), lum(bg)].sort((a, b) => b - a);
      const ratio = (l1 + 0.05) / (l2 + 0.05);
      if (ratio < min) out.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 40)}"`);
    }
    return out;
  }, MIN_CONTRAST);
  expect(failures, `low-contrast text on ${where}`).toEqual([]);
}

test('parent screens: labelled fields, named controls and readable text on every route', async ({
  page,
}) => {
  await page.goto('./#/');
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();

  // The edit route needs an existing word: take the first word of level 1.
  await openParentRoute(page, '#/roditelj/nivoi/l1', 'parent-level-words');
  const firstWord = page.locator('[data-testid^="word-row-"]').first();
  const wordHref = (await firstWord.locator('a').first().getAttribute('href')) ?? '';
  expect(wordHref).toMatch(/#\/roditelj\/rec\//);

  const routes: { hash: string; testId: string }[] = [
    { hash: '#/roditelj', testId: 'parent-home' },
    { hash: '#/roditelj/nivoi', testId: 'parent-levels' },
    { hash: '#/roditelj/nivoi/l1', testId: 'parent-level-words' },
    { hash: wordHref.slice(wordHref.indexOf('#')), testId: 'word-editor' },
    { hash: '#/roditelj/nivoi/l2/nova', testId: 'word-editor' },
    { hash: '#/roditelj/podesavanja', testId: 'parent-settings' },
    { hash: '#/roditelj/napredak', testId: 'parent-progress' },
    { hash: '#/roditelj/backup', testId: 'parent-backup' },
    { hash: '#/roditelj/o-igri', testId: 'parent-about' },
  ];
  let fields = 0;
  for (const { hash, testId } of routes) {
    const screen = await openParentRoute(page, hash, testId);
    fields += await expectLabelledFields(screen, hash);
    await expectNamedControls(screen, hash);
    await expectTextContrast(screen, hash);
  }
  // Editor, settings and backup have fields: the check really looked at some.
  expect(fields).toBeGreaterThan(10);
});

test('parent confirmation dialogs have labelled controls', async ({ page }) => {
  await page.goto('./#/');
  await enterParent(page);
  const words = await openParentRoute(page, '#/roditelj/nivoi/l1', 'parent-level-words');
  await words
    .getByRole('button', { name: /^Obriši: / })
    .first()
    .click();
  const dialog = page.getByTestId('confirm-delete');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('role', 'alertdialog');
  await expectNamedControls(dialog, 'confirm-delete');
  await expectTextContrast(dialog, 'confirm-delete');
  await expect(dialog.getByRole('button', { name: 'Otkaži' })).toBeFocused();
});
