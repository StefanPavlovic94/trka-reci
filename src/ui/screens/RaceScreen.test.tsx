import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { createTestServices, withServices, type TestServices } from '../../app/testServices';
import { garage, progress, resetState, settings } from '../../app/state';
import { DEFAULT_WORDS } from '../../core/content/defaultContent';
import type { Word } from '../../core/model';
import { TIMING } from '../../core/race/raceMachine';
import { FakeSynth } from '../../platform/fakes';
import { seedDefaults } from '../../storage/seed';
import { RaceScreen } from './RaceScreen';
import raceCss from './RaceScreen.css?raw';

/** Lets pending promise callbacks run (repository reads, speech resolves) inside act(). */
async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

function advance(services: TestServices, ms: number) {
  act(() => {
    services.clock.advance(ms);
  });
}

const root = () => screen.getByTestId('race-screen');
const phase = () => root().getAttribute('data-phase');
const carState = () => screen.getByTestId('car').getAttribute('data-state');

/** The word the car said last (FakeSynth records the unstretched text). */
function lastWord(services: TestServices): Word {
  const text = services.synth.texts.at(-1);
  const word = DEFAULT_WORDS.find((w) => w.text === text);
  expect(word, `spoken word ${text}`).toBeDefined();
  return word!;
}

async function seeded(overrides: Partial<TestServices> = {}): Promise<TestServices> {
  const services = createTestServices(overrides);
  await seedDefaults(services.repo);
  return services;
}

async function renderRace(services: TestServices, levelId: 'l1' | 'l2' | 'l3' = 'l1') {
  const view = render(withServices(<RaceScreen levelId={levelId} />, services));
  await flush();
  return view;
}

/** From `gap` to `listening` (TIMING.gapMs). */
function toListening(services: TestServices) {
  expect(phase()).toBe('gap');
  advance(services, TIMING.gapMs);
  expect(phase()).toBe('listening');
}

beforeEach(() => {
  window.history.replaceState(null, '', '#/staza/l1');
});

afterEach(() => {
  cleanup();
  resetState();
  delete window.__TRKA_E2E__;
  vi.restoreAllMocks();
});

describe('RaceScreen', () => {
  it('shows the track with 5 lowered flags, the finish and the car at the start', async () => {
    await renderRace(await seeded({ synth: new FakeSynth({ autoResolve: false }) }));
    expect(root().getAttribute('aria-label')).toBe('Staza 1');
    expect(root().getAttribute('data-level-id')).toBe('l1');
    expect(root().querySelector('[data-testid="track"]')).toBeTruthy();
    for (let n = 1; n <= 5; n++) {
      expect(screen.getByTestId(`flag-${n}`).getAttribute('data-raised')).toBe('false');
    }
    expect(screen.getByTestId('finish-line')).toBeTruthy();
    const viewport = screen.getByTestId('race-viewport');
    expect(root().contains(viewport)).toBe(true);
    expect(viewport.contains(screen.getByTestId('race-world'))).toBe(true);
    expect(screen.getByTestId('race-car').getAttribute('data-position')).toBe('0');
  });

  it('Kiki wears the stripe and sticker selected in the garage', async () => {
    garage.value = {
      earnedRewardIds: ['stripe-yellow', 'sticker-star'],
      stripe: null,
      sticker: 'sticker-star',
      horn: 'horn-basic',
    };
    const services = await seeded();
    await renderRace(services);
    const car = screen.getByTestId('race-car');
    expect(car.querySelector('[data-testid="car-stripe"]')).toBeNull();
    expect(screen.getByTestId('car').getAttribute('data-sticker')).toBe('star');
  });

  it('starts the race on entry: root attributes, talking car and the word bubble', async () => {
    const services = await seeded({ synth: new FakeSynth({ autoResolve: false }) });
    await renderRace(services);
    expect(phase()).toBe('speaking');
    expect(root().getAttribute('data-flag-index')).toBe('0');
    expect(root().getAttribute('data-attempt')).toBe('1');
    expect(root().getAttribute('data-input-mode')).toBe('mic');
    expect(carState()).toBe('talking');

    // The bubble shows the picture of the spoken word and never its text.
    const word = lastWord(services);
    const bubble = screen.getByTestId('bubble');
    expect(screen.getByTestId('race-bubble').contains(bubble)).toBe(true);
    expect(word.image.kind).toBe('emoji');
    expect(bubble.textContent).toBe(word.image.kind === 'emoji' ? word.image.emoji : '');
    expect(bubble.textContent).not.toContain(word.text);
    expect(bubble.getAttribute('aria-label')).toBe('Ponovi reč');
  });

  it('a recognized word: listening → driving to flag 1 → flag raised, confetti, next word', async () => {
    const services = await seeded();
    await renderRace(services);
    expect(carState()).toBe('listening'); // gap after the word
    toListening(services);
    expect(carState()).toBe('listening');
    expect(services.recognizer.started).toBe(true);

    act(() => services.recognizer.emitResult(lastWord(services).text));
    expect(phase()).toBe('advancing');
    expect(carState()).toBe('driving');
    expect(screen.getByTestId('race-car').getAttribute('data-position')).toBe('1');
    expect(screen.queryByTestId('bubble')).toBeNull(); // the word is done
    expect(screen.getByTestId('flag-1').getAttribute('data-raised')).toBe('false');
    expect(screen.queryByTestId('confetti')).toBeNull();

    advance(services, TIMING.driveMs);
    expect(screen.getByTestId('flag-1').getAttribute('data-raised')).toBe('true');
    expect(screen.getByTestId('confetti')).toBeTruthy();
    expect(root().getAttribute('data-flag-index')).toBe('1');
    expect(screen.getByTestId('race-car').getAttribute('data-position')).toBe('1');
    await flush();
    expect(phase()).toBe('gap'); // the next word has been said
    expect(screen.getByTestId('bubble')).toBeTruthy();
  });

  it('drives with the TIMING.driveMs / finishMs transition scaled by the e2e time scale', async () => {
    window.__TRKA_E2E__ = { timeScale: 0.05 };
    const services = await seeded();
    await renderRace(services);
    const car = screen.getByTestId('race-car');
    expect(car.style.transition).toContain(`${TIMING.driveMs * 0.05}ms`);
    for (let flag = 1; flag <= 5; flag++) {
      toListening(services);
      act(() => services.recognizer.emitResult(lastWord(services).text));
      advance(services, TIMING.driveMs);
      await flush();
    }
    // After the 5th flag the car heads to the finish with the finish duration.
    expect(phase()).toBe('finishing');
    expect(car.getAttribute('data-position')).toBe('6');
    expect(car.style.transition).toContain(`${TIMING.finishMs * 0.05}ms`);
    expect(carState()).toBe('driving');
  });

  it('a full race of 5 recognized words ends in finished and saves the progress', async () => {
    const services = await seeded();
    await renderRace(services);
    for (let flag = 1; flag <= 5; flag++) {
      toListening(services);
      act(() => services.recognizer.emitResult(lastWord(services).text));
      advance(services, TIMING.driveMs);
      expect(screen.getByTestId(`flag-${flag}`).getAttribute('data-raised')).toBe('true');
      await flush();
    }
    advance(services, TIMING.finishMs);
    expect(phase()).toBe('finished');
    expect(carState()).toBe('idle');
    expect(screen.queryByTestId('bubble')).toBeNull();
    await flush();
    expect(progress.value.unlockedLevelIds).toContain('l2');
    expect(progress.value.completedRaces).toBe(1);
  });

  /** Plays l1 up to the moment the car reaches the finish line (FINISH_DONE still pending). */
  async function driveToFinish(services: TestServices) {
    for (let flag = 1; flag <= 5; flag++) {
      toListening(services);
      act(() => services.recognizer.emitResult(lastWord(services).text));
      advance(services, TIMING.driveMs);
      await flush();
    }
    expect(phase()).toBe('finishing');
  }

  it('at the finish: trophy, new-reward slot and the house button; fanfare and praise with the car name', async () => {
    const services = await seeded();
    await renderRace(services);
    await driveToFinish(services);
    // While the car drives through the finish there is no trophy yet.
    expect(screen.queryByTestId('trophy')).toBeNull();
    expect(screen.queryByTestId('go-home')).toBeNull();
    expect(services.sfx.played).not.toContain('fanfare');

    advance(services, TIMING.finishMs);
    expect(phase()).toBe('finished');
    const finish = screen.getByTestId('race-finish');
    expect(finish.getAttribute('aria-label')).toBe('Cilj! Pehar');
    expect(finish.contains(screen.getByTestId('trophy'))).toBe(true);
    expect(screen.getByTestId('trophy').tagName.toLowerCase()).toBe('svg');
    expect(screen.getByTestId('reward-new').childNodes).toHaveLength(0);
    const home = screen.getByTestId('go-home');
    expect(home.tagName).toBe('BUTTON');
    expect(home.getAttribute('aria-label')).toBe('Kući');
    expect(home.querySelector('svg')).toBeTruthy();
    expect(finish.textContent).toBe('');

    expect(services.sfx.played.at(-1)).toBe('fanfare');
    expect(services.synth.texts.at(-1)).toBe('Bravo! Kiki je stigao na cilj!');
    await flush();
    expect(progress.value.unlockedLevelIds).toContain('l2');
  });

  it('the first finished race shows the new yellow stripe and updates the garage signal', async () => {
    const services = await seeded();
    await renderRace(services);
    await driveToFinish(services);
    advance(services, TIMING.finishMs);
    await flush();

    const slot = screen.getByTestId('reward-new');
    expect(screen.getByTestId('race-finish').contains(slot)).toBe(true);
    expect(slot.getAttribute('data-reward-id')).toBe('stripe-yellow');
    expect(slot.getAttribute('data-reward-kind')).toBe('stripe');
    expect(screen.getByTestId('reward-stripe').getAttribute('fill')).toBe('#FFD600');
    expect(screen.getByRole('img', { name: 'Nova traka' })).toBeTruthy();
    expect(screen.getByTestId('race-finish').textContent).toBe('');
    expect(garage.value.stripe).toBe('stripe-yellow');
    expect((await services.repo.getGarage()).earnedRewardIds).toEqual(['stripe-yellow']);
  });

  it('a horn reward is a button that plays its horn', async () => {
    const services = await seeded();
    await services.repo.saveProgress({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 2 });
    await renderRace(services);
    await driveToFinish(services);
    advance(services, TIMING.finishMs);
    await flush();

    expect(screen.getByTestId('reward-new').getAttribute('data-reward-id')).toBe('horn-high');
    const horn = screen.getByRole('button', { name: 'Nova truba' });
    expect(services.sfx.played).not.toContain('horn-high');
    fireEvent.click(horn);
    expect(services.sfx.played.at(-1)).toBe('horn-high');
    // A horn is only added to the earned rewards.
    expect(garage.value.horn).toBe('horn-basic');
  });

  it('after the whole catalog the trophy comes with an empty (hidden) reward slot', async () => {
    const services = await seeded();
    await services.repo.saveProgress({ unlockedLevelIds: ['l1'], completedRaces: 12 });
    await renderRace(services);
    await driveToFinish(services);
    advance(services, TIMING.finishMs);
    await flush();

    expect(screen.getByTestId('trophy')).toBeTruthy();
    expect(screen.getByTestId('reward-new').childNodes).toHaveLength(0);
    expect(screen.getByTestId('reward-new').hasAttribute('data-reward-id')).toBe(false);
    expect(raceCss).toMatch(/\.race__reward:empty\s*\{\s*display:\s*none/);
  });

  it('the praise at the finish uses the car and child names from settings', async () => {
    settings.value = { ...settings.value, carName: 'Munja', childName: 'Dete Test' };
    const services = await seeded();
    await renderRace(services);
    await driveToFinish(services);
    advance(services, TIMING.finishMs);
    expect(services.synth.texts.at(-1)).toBe('Bravo, Dete Test! Munja je stigao na cilj!');
  });

  it('the house button goes to #/ without a history entry and ends the race', async () => {
    const services = await seeded();
    const view = await renderRace(services);
    await driveToFinish(services);
    advance(services, TIMING.finishMs);
    await flush();
    const historyLength = window.history.length;
    const onHashChange = vi.fn();
    window.addEventListener('hashchange', onHashChange);
    fireEvent.click(screen.getByTestId('go-home'));
    window.removeEventListener('hashchange', onHashChange);
    expect(window.location.hash).toBe('#/');
    expect(window.history.length).toBe(historyLength);
    expect(onHashChange).toHaveBeenCalledTimes(1);
    // App unmounts the screen on the route change: the race is disposed, the progress stays saved.
    view.unmount();
    expect(services.clock.pendingCount).toBe(0);
    expect((await services.repo.getProgress()).unlockedLevelIds).toContain('l2');
  });

  it('a tap on the bubble while listening repeats the same word without a new attempt', async () => {
    const services = await seeded();
    await renderRace(services);
    toListening(services);
    const word = lastWord(services);
    const spoken = services.synth.texts.length;

    fireEvent.click(screen.getByTestId('bubble'));
    expect(services.synth.texts.length).toBe(spoken + 1);
    expect(services.synth.texts.at(-1)).toBe(word.text);
    expect(root().getAttribute('data-attempt')).toBe('1');
    // The microphone stays on; what it hears while the car speaks is ignored.
    expect(services.recognizer.started).toBe(true);
    await flush();
    expect(phase()).toBe('gap');
  });

  it('a result while the car is speaking does not count', async () => {
    const services = await seeded({ synth: new FakeSynth({ autoResolve: false }) });
    await renderRace(services);
    expect(phase()).toBe('speaking');
    act(() => services.recognizer.emitResult(lastWord(services).text));
    expect(phase()).toBe('speaking');
    expect(screen.getByTestId('flag-1').getAttribute('data-raised')).toBe('false');
  });

  it('without the microphone it waits for the parent with steady headlights', async () => {
    settings.value = { ...settings.value, micEnabled: false };
    const services = await seeded();
    await renderRace(services);
    expect(phase()).toBe('waitingConfirm');
    expect(root().getAttribute('data-input-mode')).toBe('confirmOnly');
    expect(carState()).toBe('listening');
    for (const light of screen.getAllByTestId('car-headlight')) {
      expect(light.classList.contains('car__headlight--steady')).toBe(true);
    }
    expect(services.recognizer.startCount).toBe(0);
  });

  it('the thumb button (bottom left, semi-transparent, ≥ 64 px) confirms the attempt: confirmed stat, not recognized', async () => {
    const services = await seeded({ synth: new FakeSynth({ autoResolve: false }) });
    await renderRace(services);
    const thumb = screen.getByTestId('parent-confirm');
    expect(thumb.tagName).toBe('BUTTON');
    expect(thumb.getAttribute('aria-label')).toBe('Potvrdi pokušaj');
    expect(thumb.querySelector('svg')).toBeTruthy();
    expect(thumb.textContent).toBe('');
    const word = lastWord(services);

    // Even while the car is still speaking (rule 8).
    expect(phase()).toBe('speaking');
    fireEvent.click(thumb);
    expect(phase()).toBe('advancing');
    expect(carState()).toBe('driving');
    await flush(); // the serial repository writes
    const stats = await services.repo.listStats();
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ wordId: word.id, shown: 1, recognized: 0, confirmed: 1 });
  });

  it('the thumb button styles: bottom left corner, opacity < 1, at least 64×64 px', () => {
    const rule = raceCss.match(/\.race__confirm\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/position:\s*absolute/);
    expect(rule).toMatch(/left:\s*calc\(var\(--safe-left\)/);
    expect(rule).toMatch(/bottom:\s*calc\(var\(--safe-bottom\)/);
    expect(rule).toMatch(/min-width:\s*var\(--touch-min\)/);
    expect(rule).toMatch(/min-height:\s*var\(--touch-min\)/);
    const opacity = Number(rule.match(/(?:^|;|\s)opacity:\s*([\d.]+)/)?.[1]);
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
  });

  it('5 taps on the thumb finish the race without any recognized word', async () => {
    const services = await seeded();
    await renderRace(services);
    for (let flag = 1; flag <= 5; flag++) {
      fireEvent.click(screen.getByTestId('parent-confirm'));
      advance(services, TIMING.driveMs);
      expect(screen.getByTestId(`flag-${flag}`).getAttribute('data-raised')).toBe('true');
      await flush();
    }
    advance(services, TIMING.finishMs);
    expect(phase()).toBe('finished');
    expect(screen.queryByTestId('parent-confirm')).toBeNull(); // nothing to confirm on the finish
    await flush();
    const stats = await services.repo.listStats();
    expect(stats.reduce((n, b) => n + b.confirmed, 0)).toBe(5);
    expect(stats.reduce((n, b) => n + b.recognized, 0)).toBe(0);
  });

  it('a denied microphone: confirmOnly, the mic banner for the parent, no modal, the race goes on with the thumb', async () => {
    const services = await seeded();
    await renderRace(services);
    expect(screen.queryByTestId('mic-banner')).toBeNull();
    toListening(services);
    act(() => services.recognizer.emitError('not-allowed'));
    expect(phase()).toBe('waitingConfirm');
    expect(root().getAttribute('data-input-mode')).toBe('confirmOnly');
    const banner = screen.getByTestId('mic-banner');
    expect(banner.textContent).toBe('Mikrofon nije dostupan. Dodirnite palac kad dete pokuša.');
    expect(
      document.querySelector('dialog, [role="dialog"], [role="alertdialog"], [aria-modal]'),
    ).toBeNull();

    // Waiting does not move the car; the thumb does.
    advance(services, TIMING.silenceMs * 5);
    expect(phase()).toBe('waitingConfirm');
    fireEvent.click(screen.getByTestId('parent-confirm'));
    expect(phase()).toBe('advancing');
    // A tap on the banner hides it.
    fireEvent.click(screen.getByTestId('mic-banner'));
    expect(screen.queryByTestId('mic-banner')).toBeNull();
  });

  it('without the microphone in settings there is no mic banner; waiting never moves the car, the bubble repeats the word', async () => {
    settings.value = { ...settings.value, micEnabled: false };
    const services = await seeded();
    await renderRace(services);
    expect(phase()).toBe('waitingConfirm');
    const word = lastWord(services);
    const spoken = services.synth.texts.length;
    advance(services, settings.value.maxAttempts * TIMING.silenceMs * 2);
    await flush();
    expect(phase()).toBe('waitingConfirm');
    expect(root().getAttribute('data-flag-index')).toBe('0');
    expect(services.synth.texts.length).toBe(spoken);
    expect(screen.queryByTestId('mic-banner')).toBeNull();

    fireEvent.click(screen.getByTestId('bubble'));
    expect(services.synth.texts.at(-1)).toBe(word.text);
    expect(services.synth.texts.length).toBe(spoken + 1);
    await flush();
    expect(phase()).toBe('waitingConfirm');
    expect(root().getAttribute('data-attempt')).toBe('1');
    expect(services.recognizer.startCount).toBe(0);
    expect(screen.queryByTestId('mic-banner')).toBeNull();
  });

  it('leaving the track disposes the race: speech, recognizer and timers stop', async () => {
    const services = await seeded();
    const view = await renderRace(services);
    toListening(services);
    expect(services.recognizer.started).toBe(true);
    view.unmount();
    expect(services.recognizer.started).toBe(false);
    expect(services.recognizer.onResult).toBeNull();
    expect(services.synth.cancelCount).toBeGreaterThan(0);
    expect(services.clock.pendingCount).toBe(0);
  });

  it('shows the photo of a media word in the bubble and revokes its URL afterwards', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/photo');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const services = createTestServices({ synth: new FakeSynth({ autoResolve: false }) });
    await seedDefaults(services.repo);
    const blob = new Blob(['x'], { type: 'image/jpeg' });
    await services.repo.putMedia({
      id: 'm1',
      kind: 'image',
      mimeType: 'image/jpeg',
      blob,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    for (const w of await services.repo.listWords('l1')) await services.repo.deleteWord(w.id);
    await services.repo.saveWord({
      id: 'w-photo',
      levelId: 'l1',
      text: 'brrrm',
      passPhrases: [],
      order: 0,
      image: { kind: 'media', mediaId: 'm1' },
    });

    const view = await renderRace(services);
    expect(screen.getByTestId('bubble').getAttribute('data-image-kind')).toBe('media');
    await waitFor(() => expect(screen.getByTestId('bubble-image').tagName).toBe('IMG'));
    const img = screen.getByTestId('bubble-image');
    expect(img.getAttribute('src')).toBe('blob:test/photo');
    expect(create).toHaveBeenCalledWith(blob);
    view.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:test/photo');
  });

  it('shows the car with the name and number from settings', async () => {
    settings.value = { ...settings.value, carName: 'Bobi', carNumber: 12 };
    await renderRace(await seeded());
    expect(screen.getByTestId('car').getAttribute('aria-label')).toBe('Bobi');
    expect(screen.getByTestId('car-number').textContent).toBe('12');
  });

  it('a locked level renders nothing, starts no race and redirects to #/ without a history entry', async () => {
    const services = await seeded();
    const before = window.history.length;
    await renderRace(services, 'l3');
    expect(screen.queryByTestId('race-screen')).toBeNull();
    expect(window.location.hash).toBe('#/');
    expect(window.history.length).toBe(before);
    expect(services.synth.texts).toEqual([]);
  });

  it('an unlocked level other than l1 is shown', async () => {
    progress.value = { unlockedLevelIds: ['l1', 'l2', 'l3'], completedRaces: 2 };
    window.history.replaceState(null, '', '#/staza/l3');
    const services = await seeded();
    await renderRace(services, 'l3');
    expect(root().getAttribute('aria-label')).toBe('Staza 3');
    expect(window.location.hash).toBe('#/staza/l3');
    expect(DEFAULT_WORDS.filter((w) => w.levelId === 'l3').map((w) => w.text)).toContain(
      services.synth.texts.at(-1),
    );
  });

  describe('uses the settings on entry (T-027)', () => {
    /** l3 with the single word "lopta" (no pass phrases): "lepta" is a near miss. */
    async function loptaRace(sensitivity: 'strict' | 'tolerant') {
      progress.value = { unlockedLevelIds: ['l1', 'l2', 'l3'], completedRaces: 2 };
      settings.value = { ...settings.value, sensitivity };
      window.history.replaceState(null, '', '#/staza/l3');
      const services = createTestServices();
      await services.repo.saveWord({
        id: 'l3-test',
        levelId: 'l3',
        text: 'lopta',
        passPhrases: [],
        order: 0,
        image: { kind: 'emoji', emoji: '⚽' },
      });
      await renderRace(services, 'l3');
      toListening(services);
      act(() => services.recognizer.emitResult('lepta'));
      return services;
    }

    it('strict sensitivity rejects a near miss', async () => {
      await loptaRace('strict');
      expect(root().getAttribute('data-attempt')).toBe('2');
      expect(phase()).not.toBe('advancing');
    });

    it('tolerant sensitivity accepts the same near miss', async () => {
      await loptaRace('tolerant');
      expect(phase()).toBe('advancing');
      expect(root().getAttribute('data-attempt')).toBe('1');
    });

    it('maxAttempts=1: the car moves on after the first failed attempt', async () => {
      settings.value = { ...settings.value, maxAttempts: 1 };
      const services = await seeded();
      await renderRace(services);
      toListening(services);
      advance(services, TIMING.silenceMs);
      expect(phase()).toBe('speakingFinal');
      expect(root().getAttribute('data-attempt')).toBe('1');
    });

    it('micEnabled=false: confirmOnly from the start', async () => {
      settings.value = { ...settings.value, micEnabled: false };
      await renderRace(await seeded());
      expect(root().getAttribute('data-input-mode')).toBe('confirmOnly');
    });
  });

  it('the parent gear (top right): hold 3 s + PIN stops the race and goes to #/ without a history entry', async () => {
    const services = await seeded();
    await renderRace(services);
    toListening(services);
    expect(services.recognizer.started).toBe(true);
    const gear = screen.getByTestId('parent-gear');
    expect(root().contains(gear)).toBe(true);
    expect(gear.classList.contains('race__gear')).toBe(true);

    // The hold is measured in real time (not the game clock).
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(gear);
      expect(screen.queryByTestId('pin-pad')).toBeNull();
      fireEvent.pointerDown(gear, { button: 0 });
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      fireEvent.pointerUp(gear, { button: 0 });
    } finally {
      vi.useRealTimers();
    }
    expect(screen.getByTestId('pin-pad')).toBeTruthy();
    expect(services.recognizer.started).toBe(true); // the race goes on until the right PIN

    const historyLength = window.history.length;
    for (const d of '0000') fireEvent.click(screen.getByTestId(`pin-key-${d}`));
    expect(window.location.hash).toBe('#/staza/l1');
    for (const d of '1234') fireEvent.click(screen.getByTestId(`pin-key-${d}`));
    expect(window.location.hash).toBe('#/');
    expect(window.history.length).toBe(historyLength);
    // Disposed right away, before the screen unmounts.
    expect(services.recognizer.started).toBe(false);
    expect(services.recognizer.onResult).toBeNull();
    expect(services.clock.pendingCount).toBe(0);
  });

  it('the gear styles: top right, at least 64×64 px, above the finish layer', () => {
    const rule = /\.race__gear\s*\{([^}]*)\}/.exec(raceCss)?.[1] ?? '';
    expect(rule).toMatch(/position:\s*absolute/);
    expect(rule).toMatch(/top:/);
    expect(rule).toMatch(/right:/);
    expect(rule).toMatch(/width:\s*var\(--touch-min\)/);
    expect(rule).toMatch(/height:\s*var\(--touch-min\)/);
    expect(rule).toMatch(/z-index:\s*4/);
  });

  it('all graphics are inline SVG and there is no visible text (only the car number and the emoji)', async () => {
    const { container } = await renderRace(await seeded());
    expect(container.querySelectorAll('img, image, picture, canvas, video')).toHaveLength(0);
    expect(container.querySelectorAll('svg').length).toBeGreaterThanOrEqual(3); // track, car, bubble
    const text = root().textContent ?? '';
    expect(text).not.toMatch(/\p{L}/u);
    expect(raceCss).not.toMatch(/url\(/i);
  });

  it('covers the whole screen without overflow (the stage is positioned inside it)', () => {
    expect(raceCss).toMatch(/\.race\s*\{[^}]*overflow:\s*hidden/);
    expect(raceCss).toMatch(/\.race\s*\{[^}]*position:\s*relative/);
    expect(raceCss).toMatch(/\.race\s*\{[^}]*height:\s*100dvh/);
  });

  it('suppresses the long-press context menu on the whole track (architecture §11.6)', async () => {
    await renderRace(await seeded({ synth: new FakeSynth({ autoResolve: false }) }));
    for (const el of [root(), ...root().querySelectorAll('button, svg')]) {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });
});
