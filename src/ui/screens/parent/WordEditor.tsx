// Word editor in the parent area (#/roditelj/nivoi/:levelId/nova and #/roditelj/rec/:wordId, PRD §3.4,
// architecture §10): text (required, trimmed, ≤ 40 characters), the "dovoljno za prolaz" list (comma
// separated, shown as chips), the default picture as an emoji (palette or one free emoji), and
// Sačuvaj / Otkaži / Obriši. A photo from a file ("Izaberi sliku") or the camera ("Slikaj") replaces
// the emoji (shrunk to a ≤ 512 px JPEG by AppServices.imageResizer, previewed, written to `media` only
// on Sačuvaj); "Vrati emoji" goes back to an emoji. The parent's recording (T-026) has its place in
// the layout.
import { useCallback, useEffect, useState } from 'preact/hooks';
import { navigate } from '../../../app/router';
import { useServices } from '../../../app/services';
import { refreshWordCounts } from '../../../app/state';
import { getLevel } from '../../../core/content/defaultContent';
import type { LevelId, Word, WordImage as WordImageValue } from '../../../core/model';
import { BackButton } from '../../components/BackButton';
import { WordImage } from '../../components/WordImage';
import { strings } from '../../strings';
import { ConfirmDelete } from './ConfirmDelete';
import { levelWordsHash } from './LevelsScreen';
import { PARENT_LEVELS_HASH } from './LevelWordsScreen';
import {
  DEFAULT_NEW_WORD_EMOJI,
  EMOJI_PALETTE,
  MAX_WORD_TEXT_LENGTH,
  formatPassPhrases,
  isSingleEmoji,
  nextOrder,
  parsePassPhrases,
  validateText,
} from './wordForm';
import './parent.css';
import './WordEditor.css';

/** A new word in `levelId`, or the stored word `wordId`. */
export type WordEditorProps =
  { levelId: LevelId; wordId?: undefined } | { wordId: string; levelId?: undefined };

interface FormValues {
  text: string;
  passPhrases: string;
  /** Picked emoji; `null` = a photo (the newly picked one, or else the word's stored photo). */
  emoji: string | null;
}

const emptyForm = (): FormValues => ({ text: '', passPhrases: '', emoji: DEFAULT_NEW_WORD_EMOJI });

const formOf = (word: Word): FormValues => ({
  text: word.text,
  passPhrases: formatPassPhrases(word.passPhrases),
  emoji: word.image.kind === 'emoji' ? word.image.emoji : null,
});

type Load =
  { state: 'loading' } | { state: 'ready'; word?: Word } | { state: 'missing' | 'failed' };

export function WordEditor(props: WordEditorProps) {
  const { repo, clock, imageResizer } = useServices();
  const { wordId } = props;
  const [load, setLoad] = useState<Load>(() =>
    wordId === undefined ? { state: 'ready' } : { state: 'loading' },
  );
  const [form, setForm] = useState<FormValues>(emptyForm);
  const [customEmoji, setCustomEmoji] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** Photo picked in this visit (already shrunk), not saved yet. */
  const [photo, setPhoto] = useState<Blob | null>(null);
  /** Emoji that "Vrati emoji" brings back. */
  const [lastEmoji, setLastEmoji] = useState(DEFAULT_NEW_WORD_EMOJI);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    if (wordId === undefined) return;
    let active = true;
    repo.getWord(wordId).then(
      (word) => {
        if (!active) return;
        if (word) setForm(formOf(word));
        if (word?.image.kind === 'emoji') setLastEmoji(word.image.emoji);
        setLoad(word ? { state: 'ready', word } : { state: 'missing' });
      },
      (e: unknown) => {
        console.error(e);
        if (active) setLoad({ state: 'failed' });
      },
    );
    return () => {
      active = false;
    };
  }, [repo, wordId]);

  const word = load.state === 'ready' ? load.word : undefined;
  const levelId = props.levelId ?? word?.levelId;
  const listHash = levelId ? levelWordsHash(levelId) : PARENT_LEVELS_HASH;

  const textError = validateText(form.text);
  const customInvalid = customEmoji.trim() !== '' && !isSingleEmoji(customEmoji);
  const phrases = parsePassPhrases(form.passPhrases);
  const canSave = load.state === 'ready' && !textError && !customInvalid && !busy && !photoBusy;

  const leave = useCallback(() => navigate(listHash, { replace: true }), [listHash]);

  /** Runs one write against the repository, then goes back to the level's word list. */
  const write = async (run: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      // The home screen locks a level without words.
      await refreshWordCounts(repo);
      leave();
    } catch (e) {
      console.error(e);
      setError(strings.wordEditor.saveFailed);
      setBusy(false);
    }
  };

  /** Stores the picked photo as a new MediaRecord; returns its id. */
  const storePhoto = async (blob: Blob): Promise<string> => {
    const id = crypto.randomUUID();
    await repo.putMedia({
      id,
      kind: 'image',
      mimeType: blob.type || 'image/jpeg',
      blob,
      createdAt: new Date(clock.now()).toISOString(),
    });
    return id;
  };

  const save = () => {
    if (!canSave || !levelId) return;
    const text = form.text.trim();
    const { emoji } = form;
    const oldMediaId = word?.image.kind === 'media' ? word.image.mediaId : null;
    void write(async () => {
      let image: WordImageValue;
      let newMediaId: string | null = null;
      if (emoji !== null) {
        image = { kind: 'emoji', emoji };
      } else if (photo) {
        newMediaId = await storePhoto(photo);
        image = { kind: 'media', mediaId: newMediaId };
      } else {
        image = word?.image ?? { kind: 'emoji', emoji: DEFAULT_NEW_WORD_EMOJI };
      }
      const fields = { text, passPhrases: phrases, image };
      try {
        if (word) {
          await repo.saveWord({ ...word, ...fields });
        } else {
          const order = nextOrder(await repo.listWords(levelId));
          await repo.saveWord({ id: crypto.randomUUID(), levelId, order, ...fields });
        }
      } catch (e) {
        // The word was not saved: do not leave its new photo behind.
        if (newMediaId) await repo.deleteMedia(newMediaId).catch(console.error);
        throw e;
      }
      // An emoji or a new photo replaced the stored photo: its blob is not needed any more.
      if (oldMediaId && (image.kind !== 'media' || image.mediaId !== oldMediaId)) {
        await repo.deleteMedia(oldMediaId).catch(console.error);
      }
    });
  };

  const remove = () => {
    setConfirming(false);
    if (word) void write(() => repo.deleteWord(word.id));
  };

  const cancelDelete = useCallback(() => setConfirming(false), []);

  const pickEmoji = (emoji: string) => {
    setForm((f) => ({ ...f, emoji }));
    setCustomEmoji('');
    setPhoto(null);
    setLastEmoji(emoji);
  };

  const enterCustomEmoji = (value: string) => {
    setCustomEmoji(value);
    if (isSingleEmoji(value)) {
      setForm((f) => ({ ...f, emoji: value.trim() }));
      setPhoto(null);
      setLastEmoji(value.trim());
    }
  };

  /** A file from "Izaberi sliku" / "Slikaj": shrink it and show it as the picture (saved on Sačuvaj). */
  const pickPhoto = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    // Picking the same file again must fire `change` again.
    input.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const blob = await imageResizer.resize(file);
      setPhoto(blob);
      setForm((f) => ({ ...f, emoji: null }));
      setCustomEmoji('');
    } catch (e) {
      console.error(e);
      setPhotoError(strings.wordEditor.photoFailed);
    } finally {
      setPhotoBusy(false);
    }
  };

  /** "Vrati emoji": back to the last emoji; the photo is dropped (deleted from media on Sačuvaj). */
  const restoreEmoji = () => {
    setPhoto(null);
    setPhotoError(null);
    setForm((f) => ({ ...f, emoji: lastEmoji }));
  };

  const title = wordId === undefined ? strings.wordEditor.titleNew : strings.wordEditor.titleEdit;
  // "Empty" waits until the parent touches the field; a too long stored text (e.g. imported) shows at once.
  const showTextError = textError === 'tooLong' || (touched && textError !== null);
  const textErrorMessage =
    textError === 'empty'
      ? strings.wordEditor.textEmpty
      : strings.wordEditor.textTooLong(MAX_WORD_TEXT_LENGTH);

  return (
    <section
      class="parent-screen word-editor"
      data-testid="word-editor"
      data-mode={wordId === undefined ? 'new' : 'edit'}
      aria-labelledby="word-editor-title"
    >
      <header class="parent-screen__header">
        <BackButton to={listHash} />
        <h1 id="word-editor-title" class="parent-screen__title">
          {title}
        </h1>
      </header>
      {levelId && (
        <p class="parent-screen__note">{strings.wordEditor.level(getLevel(levelId).name)}</p>
      )}
      {load.state === 'loading' && <p class="parent-screen__note">{strings.wordEditor.loading}</p>}
      {(load.state === 'missing' || load.state === 'failed') && (
        <p class="parent-screen__alert" role="alert">
          {load.state === 'missing' ? strings.wordEditor.notFound : strings.wordEditor.loadFailed}
        </p>
      )}
      {load.state === 'ready' && (
        <form
          class="word-editor__form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div class="word-editor__field">
            <label for="word-text" class="word-editor__label">
              {strings.wordEditor.text}
            </label>
            <input
              id="word-text"
              class="word-editor__input"
              type="text"
              required
              maxLength={MAX_WORD_TEXT_LENGTH}
              autoComplete="off"
              autoCapitalize="none"
              spellcheck={false}
              value={form.text}
              aria-invalid={showTextError}
              aria-describedby={showTextError ? 'word-text-error' : undefined}
              onInput={(e) => {
                const text = e.currentTarget.value;
                setForm((f) => ({ ...f, text }));
                setTouched(true);
              }}
              onBlur={() => setTouched(true)}
            />
            {showTextError && (
              <p id="word-text-error" class="parent-screen__alert" role="alert">
                {textErrorMessage}
              </p>
            )}
          </div>

          <div class="word-editor__field">
            <label for="word-pass" class="word-editor__label">
              {strings.wordEditor.passPhrases}
            </label>
            <p id="word-pass-hint" class="parent-screen__note">
              {strings.wordEditor.passPhrasesHint}
            </p>
            <input
              id="word-pass"
              class="word-editor__input"
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellcheck={false}
              value={form.passPhrases}
              aria-describedby="word-pass-hint"
              onInput={(e) => {
                const passPhrases = e.currentTarget.value;
                setForm((f) => ({ ...f, passPhrases }));
              }}
            />
            {phrases.length > 0 ? (
              <ul class="word-editor__chips" aria-label={strings.wordEditor.passPhrasesList}>
                {phrases.map((p, i) => (
                  <li key={`${i}-${p}`} class="word-editor__chip" data-testid="pass-phrase-chip">
                    {p}
                  </li>
                ))}
              </ul>
            ) : (
              <p class="parent-screen__note">{strings.wordEditor.passPhrasesNone}</p>
            )}
          </div>

          <fieldset class="word-editor__fieldset">
            <legend class="word-editor__label">{strings.wordEditor.picture}</legend>
            <p class="word-editor__selected">
              {strings.wordEditor.pictureSelected}{' '}
              <span
                class="word-editor__selected-emoji"
                data-testid="word-picture"
                data-image-kind={form.emoji !== null ? 'emoji' : 'media'}
                role="img"
                aria-label={form.emoji ?? strings.wordEditor.pictureMedia}
              >
                {form.emoji ?? (
                  <WordImage
                    image={word?.image ?? { kind: 'emoji', emoji: DEFAULT_NEW_WORD_EMOJI }}
                    blob={photo}
                    testId="word-picture-image"
                    photoClass="word-editor__photo"
                  />
                )}
              </span>
            </p>
            <div class="word-editor__palette" role="group" aria-label={strings.wordEditor.palette}>
              {EMOJI_PALETTE.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  class="word-editor__emoji"
                  aria-label={strings.wordEditor.paletteItem(emoji)}
                  aria-pressed={form.emoji === emoji}
                  onClick={() => pickEmoji(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <label for="word-emoji" class="word-editor__label word-editor__label--small">
              {strings.wordEditor.customEmoji}
            </label>
            <input
              id="word-emoji"
              class="word-editor__input word-editor__input--emoji"
              type="text"
              autoComplete="off"
              value={customEmoji}
              aria-invalid={customInvalid}
              aria-describedby={customInvalid ? 'word-emoji-error' : 'word-emoji-hint'}
              onInput={(e) => enterCustomEmoji(e.currentTarget.value)}
            />
            {customInvalid ? (
              <p id="word-emoji-error" class="parent-screen__alert" role="alert">
                {strings.wordEditor.customEmojiInvalid}
              </p>
            ) : (
              <p id="word-emoji-hint" class="parent-screen__note">
                {strings.wordEditor.customEmojiHint}
              </p>
            )}
            <div class="word-editor__slot word-editor__photo-actions" data-slot="image-media">
              <label class="parent-screen__button word-editor__file">
                {strings.wordEditor.photoPick}
                <input
                  class="word-editor__file-input"
                  type="file"
                  accept="image/*"
                  disabled={photoBusy || busy}
                  onChange={(e) => void pickPhoto(e.currentTarget)}
                />
              </label>
              <label class="parent-screen__button word-editor__file">
                {strings.wordEditor.photoTake}
                <input
                  class="word-editor__file-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={photoBusy || busy}
                  onChange={(e) => void pickPhoto(e.currentTarget)}
                />
              </label>
              {form.emoji === null && (
                <button
                  type="button"
                  class="parent-screen__button"
                  disabled={photoBusy || busy}
                  onClick={restoreEmoji}
                >
                  {strings.wordEditor.photoRestoreEmoji}
                </button>
              )}
            </div>
            {photoBusy && (
              <p class="parent-screen__note" role="status">
                {strings.wordEditor.photoProcessing}
              </p>
            )}
            {photoError && (
              <p class="parent-screen__alert" role="alert">
                {photoError}
              </p>
            )}
          </fieldset>

          {/* T-026: the parent's recording ("Snimak glasa": Snimi / Pusti / Obriši). */}
          <div class="word-editor__slot" data-slot="recording" />

          {error && (
            <p class="parent-screen__alert" role="alert">
              {error}
            </p>
          )}

          <div class="word-editor__actions">
            <button
              type="submit"
              class="parent-screen__button parent-screen__button--primary"
              disabled={!canSave}
            >
              {strings.wordEditor.save}
            </button>
            <button type="button" class="parent-screen__button" disabled={busy} onClick={leave}>
              {strings.wordEditor.cancel}
            </button>
            {word && (
              <button
                type="button"
                class="parent-screen__button parent-screen__button--danger word-editor__delete"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                {strings.wordEditor.delete}
              </button>
            )}
          </div>
        </form>
      )}
      {confirming && word && (
        <ConfirmDelete word={word} onConfirm={remove} onCancel={cancelDelete} />
      )}
    </section>
  );
}
