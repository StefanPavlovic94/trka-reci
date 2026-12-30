import { expect, test, type Locator, type Page } from '@playwright/test';
import { enterParent, installFakes, startLevel } from './support/helpers';

/**
 * Picture of a word from a file (T-025, PRD §3.4, §3.2): a PNG generated in the test (2:1, larger than
 * 512 px) is chosen in the word editor, shrunk to a 512×256 JPEG and shown in the editor, in the word
 * list and in the bubble above Kiki on the track.
 */

/** A 1024×512 PNG drawn on a canvas in the page (no image files in the repo). */
async function generatePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#2196F3';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#E53935';
    ctx.beginPath();
    ctx.arc(512, 256, 200, 0, Math.PI * 2);
    ctx.fill();
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}

/** Natural size of a loaded <img> whose src is an object URL. */
async function loadedImage(img: Locator): Promise<{ src: string; width: number; height: number }> {
  await expect(img).toBeVisible();
  await expect
    .poll(() =>
      img.evaluate(
        (el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth,
      ),
    )
    .toBeGreaterThan(0);
  return img.evaluate((el) => {
    const i = el as HTMLImageElement;
    return { src: i.src, width: i.naturalWidth, height: i.naturalHeight };
  });
}

async function openLevelWords(page: Page, levelId: string) {
  await page.getByRole('link', { name: 'Nivoi i reči' }).click();
  await page.getByTestId(`parent-level-${levelId}`).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`#/roditelj/nivoi/${levelId}$`));
  await expect(page.getByText('Učitavanje…')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test('a chosen PNG is shown in the editor, in the word list and in the bubble on the track', async ({
  page,
}) => {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  const png = await generatePng(page);
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  await openLevelWords(page, 'l1');

  // Editor of "brrrm": choose the file.
  await page.getByTestId('word-row-l1-brrrm').getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'Izmena reči' })).toBeVisible();
  await page
    .getByLabel('Izaberi sliku')
    .setInputFiles({ name: 'auto.png', mimeType: 'image/png', buffer: png });
  const picture = page.getByTestId('word-picture');
  await expect(picture).toHaveAttribute('data-image-kind', 'media');
  // Shrunk in the browser: 1024×512 → 512×256 (aspect ratio kept).
  const preview = await loadedImage(picture.locator('img'));
  expect(preview.src).toMatch(/^blob:/);
  expect([preview.width, preview.height]).toEqual([512, 256]);
  await expect(page.getByRole('button', { name: 'Vrati emoji' })).toBeVisible();
  await page.getByRole('button', { name: 'Sačuvaj' }).click();

  // Word list: the row shows the photo instead of the emoji.
  await expect(page).toHaveURL(/#\/roditelj\/nivoi\/l1$/);
  const row = page.getByTestId('word-row-l1-brrrm');
  const listed = await loadedImage(row.getByTestId('word-image'));
  expect([listed.width, listed.height]).toEqual([512, 256]);
  await expect(row).not.toContainText('🏎️');

  // Stored in IndexedDB: still there after a reload (the parent enters again).
  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await openLevelWords(page, 'l1');
  await loadedImage(page.getByTestId('word-row-l1-brrrm').getByTestId('word-image'));
  await page.getByTestId('word-row-l1-brrrm').getByRole('link').click();
  await loadedImage(page.getByTestId('word-picture').locator('img'));
  await page.getByTestId('back').click();
  await expect(page.getByText('Učitavanje…')).toHaveCount(0);

  // Leave only "brrrm" in level 1, so the race shows it at every flag.
  const rows = page.getByTestId(/^word-row-/);
  await expect(rows).toHaveCount(6);
  for (const [i, text] of ['bi-bip', 'uuu', 'aaa', 'iii', 'tu-tu'].entries()) {
    await page.getByRole('button', { name: `Obriši: ${text}`, exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Obriši', exact: true })
      .click();
    await expect(rows).toHaveCount(5 - i);
  }
  await expect(page.getByTestId('word-row-l1-brrrm')).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = '#/roditelj';
  });
  await page.getByRole('button', { name: 'Nazad na igru' }).click();
  await expect(page.getByTestId('home-screen')).toBeVisible();

  // The track: the bubble above Kiki shows the photo.
  await startLevel(page, 'l1');
  const bubble = page.getByTestId('bubble');
  await expect(bubble).toHaveAttribute('data-image-kind', 'media');
  const inBubble = await loadedImage(bubble.getByTestId('bubble-image'));
  expect(inBubble.src).toMatch(/^blob:/);
  expect([inBubble.width, inBubble.height]).toEqual([512, 256]);
  // The picture fills most of the bubble.
  const b = (await bubble.boundingBox())!;
  const i = (await bubble.getByTestId('bubble-image').boundingBox())!;
  expect(i.width).toBeGreaterThan(0.6 * b.width);
});
