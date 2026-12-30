// Picture of a word (PRD §3.2, §3.4, architecture §10): the emoji, or the parent's photo
// (`image.kind === 'media'`) read from the repository (`AppServices.repo`) and shown through an object
// URL that is revoked when the picture changes or the component goes away. Until the photo is loaded
// (or when it is missing) a placeholder emoji is shown. Used by the race bubble, the word list and
// the word editor (where `blob` previews a picture that is not saved yet).
import { useEffect, useState } from 'preact/hooks';
import { useServices } from '../../app/services';
import type { WordImage as WordImageValue } from '../../core/model';
import type { Repository } from '../../storage/repository';

/** Shown for a photo that is not loaded (yet) or missing. */
export const MISSING_IMAGE_EMOJI = '🖼️';

export interface WordImageProps {
  /** The word's picture. */
  image: WordImageValue;
  /** A picture to show instead of the stored one (the editor's unsaved photo). */
  blob?: Blob | null;
  /** Class of the emoji (`<span>`). */
  emojiClass?: string;
  /** Class of the photo (`<img>`). */
  photoClass?: string;
  testId?: string;
}

/** The stored Blob of `mediaId` (null for none, while loading or when missing). */
function useStoredBlob(repo: Repository, mediaId: string | null): Blob | null {
  const [loaded, setLoaded] = useState<{ mediaId: string; blob: Blob } | null>(null);

  useEffect(() => {
    if (!mediaId) return;
    let active = true;
    repo
      .getMedia(mediaId)
      .then((media) => {
        if (active && media) setLoaded({ mediaId, blob: media.blob });
      })
      .catch((e: unknown) => console.error('[WordImage] picture', e));
    return () => {
      active = false;
    };
  }, [repo, mediaId]);

  return loaded && loaded.mediaId === mediaId ? loaded.blob : null;
}

/** An object URL of `blob`, revoked when `blob` changes or the component unmounts. */
function useObjectUrl(blob: Blob | null): string | null {
  const [current, setCurrent] = useState<{ blob: Blob; url: string } | null>(null);

  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setCurrent({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  // Never hand out the URL of a previous (already revoked) blob.
  return current && current.blob === blob ? current.url : null;
}

export function WordImage({ image, blob, emojiClass, photoClass, testId }: WordImageProps) {
  const { repo } = useServices();
  const preview = blob ?? null;
  const mediaId = !preview && image.kind === 'media' ? image.mediaId : null;
  const stored = useStoredBlob(repo, mediaId);
  const src = useObjectUrl(preview ?? stored);

  if (src) {
    return (
      <img
        class={photoClass}
        data-testid={testId}
        data-image-kind="media"
        src={src}
        alt=""
        draggable={false}
      />
    );
  }
  return (
    <span class={emojiClass} data-testid={testId} data-image-kind="emoji" aria-hidden="true">
      {image.kind === 'emoji' && !preview ? image.emoji : MISSING_IMAGE_EMOJI}
    </span>
  );
}
