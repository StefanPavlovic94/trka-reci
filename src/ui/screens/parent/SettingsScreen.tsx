// Settings in the parent area (#/roditelj/podesavanja, PRD §3.4, architecture §9.5, §10): the car's
// name and number, the child's name (only for the spoken praise), recognition sensitivity, attempts
// before the car moves on anyway (1–5), microphone on/off, and a separate PIN change (new PIN twice,
// 4–6 digits). Saving goes through `settingsStore.save` into the `settings` signal, so the home screen
// shows the change right away and the next race uses it (RaceScreen reads the settings on entry).
import { useState } from 'preact/hooks';
import { PARENT_HOME_HASH } from '../../../app/router';
import { useServices } from '../../../app/services';
import { settings } from '../../../app/state';
import type { Settings } from '../../../core/model';
import { MAX_NAME_LENGTH } from '../../../core/settings/settings';
import { BackButton } from '../../components/BackButton';
import { strings } from '../../strings';
import {
  ATTEMPT_OPTIONS,
  SENSITIVITY_OPTIONS,
  applyDraft,
  draftErrors,
  draftFrom,
  hasErrors,
  validatePinChange,
  type PinChangeError,
  type SettingsDraft,
} from './settingsForm';
import './parent.css';
import './SettingsScreen.css';

const t = strings.parentSettings;

type SaveStatus = 'idle' | 'saved' | 'failed';
type PinStatus = PinChangeError | 'changed' | 'failed' | null;

export function SettingsScreen() {
  const { settingsStore } = useServices();
  const [draft, setDraft] = useState<SettingsDraft>(() => draftFrom(settings.peek()));
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [pin, setPin] = useState('');
  const [pinRepeat, setPinRepeat] = useState('');
  const [pinStatus, setPinStatus] = useState<PinStatus>(null);

  const errors = draftErrors(draft);
  const invalid = hasErrors(errors);

  const update = (patch: Partial<SettingsDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setSaveStatus('idle');
  };

  /** Stores `next` and publishes what was stored; false when storage fails (quota, privacy mode). */
  const store = (next: Settings): boolean => {
    try {
      settings.value = settingsStore.save(next);
      return true;
    } catch (e) {
      console.error(e);
      return false;
    }
  };

  const save = () => {
    // The PIN is taken from the stored settings: this form never changes it.
    const next = applyDraft(settings.peek(), draft);
    if (!next) return;
    if (store(next)) {
      setDraft(draftFrom(settings.peek()));
      setSaveStatus('saved');
    } else {
      setSaveStatus('failed');
    }
  };

  const changePin = () => {
    const error = validatePinChange(pin, pinRepeat);
    if (error) {
      setPinStatus(error);
      return;
    }
    // Only the PIN changes; unsaved edits of the other form stay unsaved.
    if (store({ ...settings.peek(), pin })) {
      setPin('');
      setPinRepeat('');
      setPinStatus('changed');
    } else {
      setPinStatus('failed');
    }
  };

  const pinError =
    pinStatus === 'format'
      ? t.pinFormat
      : pinStatus === 'mismatch'
        ? t.pinMismatch
        : pinStatus === 'failed'
          ? t.saveFailed
          : null;

  return (
    <section
      class="parent-screen parent-settings"
      data-testid="parent-settings"
      aria-labelledby="parent-settings-title"
    >
      <header class="parent-screen__header">
        <BackButton to={PARENT_HOME_HASH} />
        <h1 id="parent-settings-title" class="parent-screen__title">
          {t.title}
        </h1>
      </header>

      <form
        class="parent-settings__form"
        aria-label={t.game}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div class="parent-settings__field">
          <label class="parent-settings__label" for="settings-car-name">
            {t.carName}
          </label>
          <input
            id="settings-car-name"
            class="parent-settings__input"
            type="text"
            autoComplete="off"
            value={draft.carName}
            aria-invalid={errors.carName !== null}
            aria-describedby={errors.carName ? 'settings-car-name-error' : undefined}
            onInput={(e) => update({ carName: e.currentTarget.value })}
          />
          {errors.carName && (
            <p id="settings-car-name-error" class="parent-screen__alert" role="alert">
              {errors.carName === 'empty' ? t.carNameEmpty : t.carNameTooLong(MAX_NAME_LENGTH)}
            </p>
          )}
        </div>

        <div class="parent-settings__field">
          <label class="parent-settings__label" for="settings-car-number">
            {t.carNumber}
          </label>
          <input
            id="settings-car-number"
            class="parent-settings__input parent-settings__input--short"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            value={draft.carNumber}
            aria-invalid={errors.carNumber}
            aria-describedby={
              errors.carNumber ? 'settings-car-number-error' : 'settings-car-number-hint'
            }
            onInput={(e) => update({ carNumber: e.currentTarget.value })}
          />
          {errors.carNumber ? (
            <p id="settings-car-number-error" class="parent-screen__alert" role="alert">
              {t.carNumberInvalid}
            </p>
          ) : (
            <p id="settings-car-number-hint" class="parent-screen__note">
              {t.carNumberHint}
            </p>
          )}
        </div>

        <div class="parent-settings__field">
          <label class="parent-settings__label" for="settings-child-name">
            {t.childName}
          </label>
          <input
            id="settings-child-name"
            class="parent-settings__input"
            type="text"
            autoComplete="off"
            value={draft.childName}
            aria-invalid={errors.childName !== null}
            aria-describedby={
              errors.childName
                ? 'settings-child-name-error settings-child-name-hint'
                : 'settings-child-name-hint'
            }
            onInput={(e) => update({ childName: e.currentTarget.value })}
          />
          <p id="settings-child-name-hint" class="parent-screen__note">
            {t.childNameHint(settings.value.carName)}
          </p>
          {errors.childName && (
            <p id="settings-child-name-error" class="parent-screen__alert" role="alert">
              {t.childNameTooLong(MAX_NAME_LENGTH)}
            </p>
          )}
        </div>

        <fieldset class="parent-settings__fieldset" aria-describedby="settings-sensitivity-hint">
          <legend class="parent-settings__label">{t.sensitivity}</legend>
          <div class="parent-settings__choices">
            {SENSITIVITY_OPTIONS.map((s) => (
              <label key={s} class="parent-settings__choice">
                <input
                  type="radio"
                  name="sensitivity"
                  value={s}
                  checked={draft.sensitivity === s}
                  onChange={() => update({ sensitivity: s })}
                />
                <span>{t.sensitivityOption[s]}</span>
              </label>
            ))}
          </div>
          <p id="settings-sensitivity-hint" class="parent-screen__note">
            {t.sensitivityHint}
          </p>
        </fieldset>

        <div class="parent-settings__field">
          <label class="parent-settings__label" for="settings-max-attempts">
            {t.maxAttempts}
          </label>
          <select
            id="settings-max-attempts"
            class="parent-settings__input parent-settings__input--short"
            value={String(draft.maxAttempts)}
            aria-describedby="settings-max-attempts-hint"
            onChange={(e) => update({ maxAttempts: Number(e.currentTarget.value) })}
          >
            {ATTEMPT_OPTIONS.map((n) => (
              <option key={n} value={String(n)}>
                {n}
              </option>
            ))}
          </select>
          <p id="settings-max-attempts-hint" class="parent-screen__note">
            {t.maxAttemptsHint}
          </p>
        </div>

        <div class="parent-settings__field">
          <label class="parent-settings__switch">
            <input
              type="checkbox"
              role="switch"
              checked={draft.micEnabled}
              aria-describedby="settings-mic-hint"
              onChange={(e) => update({ micEnabled: e.currentTarget.checked })}
            />
            <span class="parent-settings__label">{t.micEnabled}</span>
          </label>
          <p id="settings-mic-hint" class="parent-screen__note">
            {t.micEnabledHint}
          </p>
        </div>

        {saveStatus === 'failed' && (
          <p class="parent-screen__alert" role="alert">
            {t.saveFailed}
          </p>
        )}
        <p class="parent-settings__status" role="status">
          {saveStatus === 'saved' ? t.saved : ''}
        </p>
        <div class="parent-settings__actions">
          <button
            type="submit"
            class="parent-screen__button parent-screen__button--primary"
            disabled={invalid}
          >
            {t.save}
          </button>
        </div>
      </form>

      <form
        class="parent-settings__form parent-settings__fieldset"
        aria-labelledby="settings-pin-title"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          changePin();
        }}
      >
        <h2 id="settings-pin-title" class="parent-settings__subtitle">
          {t.pin}
        </h2>
        <p id="settings-pin-hint" class="parent-screen__note">
          {t.pinHint}
        </p>
        <div class="parent-settings__field">
          <label class="parent-settings__label" for="settings-pin-new">
            {t.pinNew}
          </label>
          <input
            id="settings-pin-new"
            class="parent-settings__input parent-settings__input--short"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={pin}
            aria-describedby="settings-pin-hint"
            onInput={(e) => {
              setPin(e.currentTarget.value);
              setPinStatus(null);
            }}
          />
        </div>
        <div class="parent-settings__field">
          <label class="parent-settings__label" for="settings-pin-repeat">
            {t.pinRepeat}
          </label>
          <input
            id="settings-pin-repeat"
            class="parent-settings__input parent-settings__input--short"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={pinRepeat}
            onInput={(e) => {
              setPinRepeat(e.currentTarget.value);
              setPinStatus(null);
            }}
          />
        </div>
        {pinError && (
          <p class="parent-screen__alert" role="alert">
            {pinError}
          </p>
        )}
        <p class="parent-settings__status" role="status">
          {pinStatus === 'changed' ? t.pinChanged : ''}
        </p>
        <div class="parent-settings__actions">
          <button type="submit" class="parent-screen__button parent-screen__button--primary">
            {t.pinChange}
          </button>
        </div>
      </form>
    </section>
  );
}
