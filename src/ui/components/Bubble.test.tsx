import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render as renderUi, screen, waitFor } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { createTestServices, withServices, type TestServices } from '../../app/testServices';
import { Bubble } from './Bubble';
import bubbleCss from './Bubble.css?raw';
import { MISSING_IMAGE_EMOJI } from './WordImage';

let services: TestServices = createTestServices();
const render = (ui: ComponentChildren) => renderUi(withServices(ui, services));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  services = createTestServices();
});

describe('Bubble', () => {
  it('shows the emoji of the word and no text of the word', () => {
    render(<Bubble image={{ kind: 'emoji', emoji: '🐶' }} label="Ponovi reč" onTap={() => {}} />);
    const bubble = screen.getByTestId('bubble');
    expect(bubble.getAttribute('data-image-kind')).toBe('emoji');
    expect(screen.getByTestId('bubble-image').textContent).toBe('🐶');
    // Only the picture: no letters at all (the child does not read).
    expect(bubble.textContent).toBe('🐶');
    expect(bubble.textContent).not.toMatch(/\p{L}/u);
  });

  it('is a labelled button; a tap calls onTap', () => {
    const onTap = vi.fn();
    render(<Bubble image={{ kind: 'emoji', emoji: '💧' }} label="Ponovi reč" onTap={onTap} />);
    const bubble = screen.getByRole('button', { name: 'Ponovi reč' });
    expect(bubble).toBe(screen.getByTestId('bubble'));
    fireEvent.click(bubble);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('shows the photo of a media word (filling most of the bubble)', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/abc');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await services.repo.putMedia({
      id: 'm1',
      kind: 'image',
      mimeType: 'image/jpeg',
      blob: new Blob(['x'], { type: 'image/jpeg' }),
      createdAt: '2026-12-30T10:00:00.000Z',
    });
    const view = render(
      <Bubble image={{ kind: 'media', mediaId: 'm1' }} label="Ponovi reč" onTap={() => {}} />,
    );
    const bubble = screen.getByTestId('bubble');
    expect(bubble.getAttribute('data-image-kind')).toBe('media');
    await waitFor(() => expect(screen.getByTestId('bubble-image').tagName).toBe('IMG'));
    const img = screen.getByTestId('bubble-image') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('blob:http://localhost/abc');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('class')).toBe('bubble__photo');
    expect(bubble.textContent).toBe('');
    expect(bubbleCss).toMatch(/\.bubble__photo\s*\{[^}]*width:\s*78%/);
    view.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:http://localhost/abc');
  });

  it('a media word without a loaded photo shows a placeholder picture', () => {
    render(<Bubble image={{ kind: 'media', mediaId: 'm1' }} label="x" onTap={() => {}} />);
    expect(screen.getByTestId('bubble-image').textContent).toBe(MISSING_IMAGE_EMOJI);
    expect(screen.getByTestId('bubble-image').getAttribute('class')).toBe('bubble__emoji');
  });

  it('fills the bubble slot, is at least the touch minimum and has a big picture', () => {
    expect(bubbleCss).toMatch(/\.bubble\s*\{[^}]*width:\s*100%/);
    expect(bubbleCss).toMatch(/\.bubble\s*\{[^}]*height:\s*100%/);
    expect(bubbleCss).toMatch(/\.bubble\s*\{[^}]*min-width:\s*var\(--touch-min\)/);
    // The emoji is ~60 % of the 180 px bubble.
    const size = Number(bubbleCss.match(/\.bubble__emoji\s*\{[^}]*font-size:\s*(\d+)px/)?.[1]);
    expect(size).toBeGreaterThanOrEqual(0.55 * 180);
    expect(bubbleCss).not.toMatch(/url\(/i);
  });

  it('does not shrink while it appears (fade only), no animation for reduced motion', () => {
    const keyframes = bubbleCss.match(/@keyframes bubble-in\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(keyframes).toContain('opacity');
    expect(keyframes).not.toContain('scale');
    expect(bubbleCss).toMatch(
      /prefers-reduced-motion:\s*reduce\)\s*\{\s*\.bubble\s*\{\s*animation:\s*none/,
    );
  });
});
