// Word editor in the parent area (#/roditelj/nivoi/:levelId/nova and #/roditelj/rec/:wordId, PRD §3.4,
// architecture §10): text (required, trimmed, ≤ 40 characters), the "dovoljno za prolaz" list (comma
// separated, shown as chips), the default picture as an emoji (palette or one free emoji), and
// Sačuvaj / Otkaži / Obriši. Sections for a photo (T-025) and the parent's recording (T-026) have
// their place in the layout.
import { useCallback, useEffect, useState } from 'preact/hooks';
import { navigate } from '../../../app/router';
import { useServices } from '../../../app/services';
import { refreshWordCounts } from '../../../app/state';
import { getLevel } from '../../../core/content/defaultContent';
import type { LevelId, Word, WordImage } from '../../../core/model';
import { BackButton } from '../../components/BackButton';
import { MISSING_IMAGE_EMOJI } from '../../components/Bubble';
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
  /** Picked emoji; `null` keeps the word's current non-emoji picture (a photo, T-025). */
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
  const { repo } = useServices();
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

  useEffect(() => {
    if (wordId === undefined) return;
    let active = true;
    repo.getWord(wordId).then(
      (word) => {
        if (!active) return;
        if (word) setForm(formOf(word));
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
  const canSave = load.state === 'ready' && !textError && !customInvalid && !busy;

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

  const save = () => {
    if (!canSave || !levelId) return;
    const image: WordImage | undefined =
      form.emoji !== null ? { kind: 'emoji', emoji: form.emoji } : word?.image;
    const fields = {
      text: form.text.trim(),
      passPhrases: phrases,
      image: image ?? { kind: 'emoji', emoji: DEFAULT_NEW_WORD_EMOJI },
    };
    void write(async () => {
      if (word) {
        await repo.saveWord({ ...word, ...fields });
        // An emoji replaced the photo: its blob is not needed any more.
        if (word.image.kind === 'media' && fields.image.kind === 'emoji') {
          await repo.deleteMedia(word.image.mediaId);
        }
      } else {
        const order = nextOrder(await repo.listWords(levelId));
        await repo.saveWord({ id: crypto.randomUUID(), levelId, order, ...fields });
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
  };

  const enterCustomEmoji = (value: string) => {
    setCustomEmoji(value);
    if (isSingleEmoji(value)) setForm((f) => ({ ...f, emoji: value.trim() }));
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
                {form.emoji ?? MISSING_IMAGE_EMOJI}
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
            {/* T-025: picture from a file or the camera ("Izaberi sliku", "Slikaj", "Vrati emoji"). */}
            <div class="word-editor__slot" data-slot="image-media" />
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
