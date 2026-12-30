import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/preact';
import { createTestServices, withServices, type TestServices } from '../../app/testServices';
import type { WordImage as WordImageValue } from '../../core/model';
import { MISSING_IMAGE_EMOJI, WordImage } from './WordImage';

let services: TestServices;
let created: Map<string, Blob>;
let create: MockInstance<typeof URL.createObjectURL>;
let revoke: MockInstance<typeof URL.revokeObjectURL>;

/** Object URLs created and not revoked yet. */
const live = () => {
  const revoked = new Set(revoke.mock.calls.map((c) => c[0]));
  return [...created.keys()].filter((u) => !revoked.has(u));
};

async function putPhoto(id: string, content = id): Promise<Blob> {
  const blob = new Blob([content], { type: 'image/jpeg' });
  await services.repo.putMedia({
    id,
    kind: 'image',
    mimeType: 'image/jpeg',
    blob,
    createdAt: '2026-12-30T10:00:00.000Z',
  });
  return blob;
}

const media = (mediaId: string): WordImageValue => ({ kind: 'media', mediaId });
const picture = () => screen.getByTestId('pic');

beforeEach(() => {
  services = createTestServices();
  created = new Map();
  let n = 0;
  create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    const url = `blob:test/${++n}`;
    created.set(url, blob as Blob);
    return url;
  });
  revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WordImage', () => {
  it('shows the emoji of an emoji picture (no object URL)', () => {
    render(
      withServices(<WordImage image={{ kind: 'emoji', emoji: '🐶' }} testId="pic" />, services),
    );
    expect(picture().tagName).toBe('SPAN');
    expect(picture().textContent).toBe('🐶');
    expect(picture().getAttribute('data-image-kind')).toBe('emoji');
    expect(picture().getAttribute('aria-hidden')).toBe('true');
    expect(create).not.toHaveBeenCalled();
  });

  it('shows a stored photo through an object URL of its blob (placeholder until loaded)', async () => {
    const blob = await putPhoto('m1');
    render(
      withServices(
        <WordImage image={media('m1')} testId="pic" photoClass="photo" emojiClass="emoji" />,
        services,
      ),
    );
    expect(picture().textContent).toBe(MISSING_IMAGE_EMOJI);
    expect(picture().getAttribute('class')).toBe('emoji');
    await waitFor(() => expect(picture().tagName).toBe('IMG'));
    expect(picture().getAttribute('src')).toBe('blob:test/1');
    expect(picture().getAttribute('alt')).toBe('');
    expect(picture().getAttribute('class')).toBe('photo');
    expect(picture().getAttribute('data-image-kind')).toBe('media');
    expect(create).toHaveBeenCalledWith(blob);
  });

  it('revokes the object URL when it is removed (no leak)', async () => {
    await putPhoto('m1');
    const view = render(withServices(<WordImage image={media('m1')} testId="pic" />, services));
    await waitFor(() => expect(picture().tagName).toBe('IMG'));
    expect(live()).toEqual(['blob:test/1']);
    view.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:test/1');
    expect(live()).toEqual([]);
  });

  it('revokes the previous URL when the picture changes, and the last one on removal', async () => {
    await putPhoto('m1');
    await putPhoto('m2');
    const view = render(withServices(<WordImage image={media('m1')} testId="pic" />, services));
    await waitFor(() => expect(picture().getAttribute('src')).toBe('blob:test/1'));

    view.rerender(withServices(<WordImage image={media('m2')} testId="pic" />, services));
    await waitFor(() => expect(picture().getAttribute('src')).toBe('blob:test/2'));
    expect(revoke).toHaveBeenCalledWith('blob:test/1');
    expect(live()).toEqual(['blob:test/2']);

    view.rerender(
      withServices(<WordImage image={{ kind: 'emoji', emoji: '🐱' }} testId="pic" />, services),
    );
    expect(picture().textContent).toBe('🐱');
    expect(live()).toEqual([]);
    view.unmount();
    expect(create.mock.calls.length).toBe(revoke.mock.calls.length);
  });

  it('removed before the photo is read: no object URL is created at all', async () => {
    await putPhoto('m1');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const getMedia = services.repo.getMedia.bind(services.repo);
    vi.spyOn(services.repo, 'getMedia').mockImplementation(async (id) => {
      await gate;
      return getMedia(id);
    });
    const view = render(withServices(<WordImage image={media('m1')} testId="pic" />, services));
    view.unmount();
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(create).not.toHaveBeenCalled();
  });

  it('a missing photo or a failed read keeps the placeholder', async () => {
    render(withServices(<WordImage image={media('nema')} testId="pic" />, services));
    await new Promise((r) => setTimeout(r, 0));
    expect(picture().textContent).toBe(MISSING_IMAGE_EMOJI);
    cleanup();

    vi.spyOn(services.repo, 'getMedia').mockRejectedValue(new Error('idb'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(withServices(<WordImage image={media('m1')} testId="pic" />, services));
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(picture().textContent).toBe(MISSING_IMAGE_EMOJI);
    expect(create).not.toHaveBeenCalled();
  });

  it('previews an unsaved blob instead of the stored picture and revokes it when replaced', async () => {
    const first = new Blob(['a'], { type: 'image/jpeg' });
    const second = new Blob(['b'], { type: 'image/jpeg' });
    const image: WordImageValue = { kind: 'emoji', emoji: '🐶' };
    const view = render(
      withServices(<WordImage image={image} blob={first} testId="pic" />, services),
    );
    await waitFor(() => expect(picture().tagName).toBe('IMG'));
    expect(create).toHaveBeenCalledWith(first);

    view.rerender(withServices(<WordImage image={image} blob={second} testId="pic" />, services));
    await waitFor(() => expect(picture().getAttribute('src')).toBe('blob:test/2'));
    expect(created.get('blob:test/2')).toBe(second);
    expect(live()).toEqual(['blob:test/2']);
    view.unmount();
    expect(live()).toEqual([]);
  });
});
