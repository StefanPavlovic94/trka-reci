// Word editor in the parent area (#/roditelj/nivoi/:levelId/nova and #/roditelj/rec/:wordId, PRD §3.4,
// architecture §10): text (required, trimmed, ≤ 40 characters), the "dovoljno za prolaz" list (comma
// separated, shown as chips), the default picture as an emoji (palette or one free emoji), and
// Sačuvaj / Otkaži / Obriši. A photo from a file ("Izaberi sliku") or the camera ("Slikaj") replaces
// the emoji (shrunk to a ≤ 512 px JPEG by AppServices.imageResizer, previewed, written to `media` only
// on Sačuvaj); "Vrati emoji" goes back to an emoji. "Snimak glasa" (T-026): Snimi / Stop records the
// parent's voice (AppServices.recorder, at most 10 s), Pusti plays it, "Obriši snimak" removes it; like
// the photo, the change is written (MediaRecord kind 'audio' + word.recordingId) only on Sačuvaj.
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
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

/** Recorder progress in the editor. */
type RecordState = 'idle' | 'starting' | 'recording' | 'stopping';

/** A recording made in this visit, not saved yet. */
interface NewRecording {
  blob: Blob;
  mimeType: string;
}

/** Message for a failed `recorder.start()` / `stop()` (port errors, architecture §6). */
function recordingErrorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  if (code === 'not-allowed') return strings.wordEditor.micDenied;
  if (code === 'unsupported') return strings.wordEditor.recordingUnsupported;
  return strings.wordEditor.recordingFailed;
}

export function WordEditor(props: WordEditorProps) {
  const { repo, clock, imageResizer, recorder, clipPlayer } = useServices();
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
  const [recordState, setRecordState] = useState<RecordState>('idle');
  const recordStateRef = useRef<RecordState>('idle');
  const [newRecording, setNewRecording] = useState<NewRecording | null>(null);
  /** "Obriši snimak" on the stored recording: deleted from media on Sačuvaj. */
  const [recordingRemoved, setRecordingRemoved] = useState(false);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const mounted = useRef(true);

  const changeRecordState = (state: RecordState) => {
    recordStateRef.current = state;
    if (mounted.current) setRecordState(state);
  };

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

  /** Stop: the recording becomes the word's new recording (saved on Sačuvaj). */
  const stopRecording = useCallback(async () => {
    if (recordStateRef.current !== 'recording') return;
    changeRecordState('stopping');
    try {
      const { blob, mimeType } = await recorder.stop();
      if (!mounted.current) return;
      if (blob.size === 0) throw new Error('failed');
      setNewRecording({ blob, mimeType });
    } catch (e) {
      console.error(e);
      if (mounted.current) setRecordingError(strings.wordEditor.recordingFailed);
    } finally {
      changeRecordState('idle');
    }
  }, [recorder]);

  // The recorder stops by itself after 10 s; leaving the editor releases the microphone and the player.
  useEffect(() => {
    mounted.current = true;
    recorder.onAutoStop = () => void stopRecording();
    return () => {
      mounted.current = false;
      if (recorder.onAutoStop) recorder.onAutoStop = null;
      if (recordStateRef.current === 'recording') recorder.stop().catch(() => {});
      clipPlayer.stop();
    };
  }, [recorder, clipPlayer, stopRecording]);

  const word = load.state === 'ready' ? load.word : undefined;
  const storedRecordingId = recordingRemoved ? undefined : word?.recordingId;
  const hasRecording = newRecording !== null || storedRecordingId !== undefined;
  const recordingBusy = recordState !== 'idle';
  const levelId = props.levelId ?? word?.levelId;
  const listHash = levelId ? levelWordsHash(levelId) : PARENT_LEVELS_HASH;

  const textError = validateText(form.text);
  const customInvalid = customEmoji.trim() !== '' && !isSingleEmoji(customEmoji);
  const phrases = parsePassPhrases(form.passPhrases);
  const canSave =
    load.state === 'ready' && !textError && !customInvalid && !busy && !photoBusy && !recordingBusy;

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

  /** Stores the new recording as a MediaRecord (kind 'audio'); returns its id. */
  const storeRecording = async ({ blob, mimeType }: NewRecording): Promise<string> => {
    const id = crypto.randomUUID();
    await repo.putMedia({
      id,
      kind: 'audio',
      mimeType: mimeType || blob.type || 'audio/webm',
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
    const oldRecordingId = word?.recordingId ?? null;
    clipPlayer.stop();
    void write(async () => {
      let image: WordImageValue;
      let newMediaId: string | null = null;
      let newRecordingId: string | null = null;
      if (emoji !== null) {
        image = { kind: 'emoji', emoji };
      } else if (photo) {
        newMediaId = await storePhoto(photo);
        image = { kind: 'media', mediaId: newMediaId };
      } else {
        image = word?.image ?? { kind: 'emoji', emoji: DEFAULT_NEW_WORD_EMOJI };
      }
      let recordingId = storedRecordingId;
      try {
        if (newRecording) {
          newRecordingId = await storeRecording(newRecording);
          recordingId = newRecordingId;
        }
        const fields = { text, passPhrases: phrases, image };
        const next: Word = word
          ? { ...word, ...fields, recordingId }
          : {
              id: crypto.randomUUID(),
              levelId,
              order: nextOrder(await repo.listWords(levelId)),
              ...fields,
              recordingId,
            };
        if (recordingId === undefined) delete next.recordingId;
        await repo.saveWord(next);
      } catch (e) {
        // The word was not saved: do not leave its new photo or recording behind.
        if (newMediaId) await repo.deleteMedia(newMediaId).catch(console.error);
        if (newRecordingId) await repo.deleteMedia(newRecordingId).catch(console.error);
        throw e;
      }
      // A new recording or "Obriši snimak" replaced the stored recording.
      if (oldRecordingId && oldRecordingId !== recordingId) {
        await repo.deleteMedia(oldRecordingId).catch(console.error);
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

  /** Snimi: asks for the microphone and records until Stop (or 10 s). */
  const startRecording = async () => {
    if (recordStateRef.current !== 'idle') return;
    setRecordingError(null);
    clipPlayer.stop();
    changeRecordState('starting');
    try {
      await recorder.start();
    } catch (e) {
      if (!(e instanceof Error && e.message === 'not-allowed')) console.error(e);
      setRecordingError(recordingErrorMessage(e));
      changeRecordState('idle');
      return;
    }
    if (!mounted.current) {
      // The editor closed while the microphone was being opened.
      recorder.stop().catch(() => {});
      return;
    }
    changeRecordState('recording');
  };

  /** Pusti: the new recording, or else the stored one. */
  const playRecording = async () => {
    setRecordingError(null);
    let blob: Blob | undefined = newRecording?.blob;
    if (!blob && storedRecordingId) {
      try {
        blob = (await repo.getMedia(storedRecordingId))?.blob;
      } catch (e) {
        console.error(e);
      }
    }
    if (!mounted.current) return;
    if (!blob) {
      setRecordingError(strings.wordEditor.recordingMissing);
      return;
    }
    setPlaying(true);
    await clipPlayer.play(blob);
    if (mounted.current) setPlaying(false);
  };

  /** Obriši snimak: no recording any more (the stored one is deleted on Sačuvaj). */
  const removeRecording = () => {
    clipPlayer.stop();
    setNewRecording(null);
    setRecordingRemoved(true);
    setRecordingError(null);
  };

  const recordingStateText = newRecording
    ? strings.wordEditor.recordingNew
    : storedRecordingId
      ? strings.wordEditor.recordingStored
      : recordingRemoved && word?.recordingId
        ? strings.wordEditor.recordingRemoved
        : strings.wordEditor.recordingNone;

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

          <fieldset class="word-editor__fieldset word-editor__slot" data-slot="recording">
            <legend class="word-editor__label">{strings.wordEditor.recording}</legend>
            <p class="parent-screen__note">{strings.wordEditor.recordingHint}</p>
            <p
              class="word-editor__recording-state"
              data-testid="recording-state"
              data-recording={newRecording ? 'new' : storedRecordingId ? 'stored' : 'none'}
            >
              {recordingStateText}
            </p>
            {!recorder.supported && (
              <p class="parent-screen__note">{strings.wordEditor.recordingUnsupported}</p>
            )}
            <div class="word-editor__recording-actions">
              {recordState === 'recording' || recordState === 'stopping' ? (
                <button
                  type="button"
                  class="parent-screen__button parent-screen__button--primary"
                  disabled={recordState === 'stopping'}
                  onClick={() => void stopRecording()}
                >
                  {strings.wordEditor.recordStop}
                </button>
              ) : (
                recorder.supported && (
                  <button
                    type="button"
                    class="parent-screen__button"
                    disabled={recordState === 'starting' || busy}
                    onClick={() => void startRecording()}
                  >
                    {strings.wordEditor.record}
                  </button>
                )
              )}
              {hasRecording && !recordingBusy && (
                <>
                  <button
                    type="button"
                    class="parent-screen__button"
                    disabled={playing || busy}
                    onClick={() => void playRecording()}
                  >
                    {strings.wordEditor.play}
                  </button>
                  <button
                    type="button"
                    class="parent-screen__button parent-screen__button--danger"
                    disabled={busy}
                    onClick={removeRecording}
                  >
                    {strings.wordEditor.removeRecording}
                  </button>
                </>
              )}
            </div>
            {recordState === 'starting' && (
              <p class="parent-screen__note" role="status">
                {strings.wordEditor.recordingStarting}
              </p>
            )}
            {recordState === 'recording' && (
              <p class="word-editor__recording-now" role="status" data-testid="recording-now">
                <span class="word-editor__rec-dot" aria-hidden="true" />
                {strings.wordEditor.recordingNow}
              </p>
            )}
            {playing && (
              <p class="parent-screen__note" role="status" data-testid="recording-playing">
                {strings.wordEditor.playing}
              </p>
            )}
            {recordingError && (
              <p class="parent-screen__alert" role="alert">
                {recordingError}
              </p>
            )}
          </fieldset>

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
