import { expect, test, type Page } from '@playwright/test';
import { E2E_TIME_SCALE, type FakeWindow } from './support/fakes';
import { installFakes, say, startLevel, waitForListening } from './support/helpers';

/**
 * Checks the e2e fakes themselves (T-017) on the loaded app: fake Web Speech API, `__TRKA_E2E__`,
 * micDenied and the helpers. Recognition events are recorded in `window.__events` by page code.
 */

type RecordedEvent = {
  type: string;
  error?: string;
  resultIndex?: number;
  results?: { isFinal: boolean; alternatives: string[] }[];
};
type TestWindow = FakeWindow & {
  __events: RecordedEvent[];
  __recognizer: EventTarget & { start(): void; stop(): void; abort(): void };
  __appStartTimeScale?: number | null;
};

/** Creates a recognizer configured like the production adapter and records its events. */
async function createRecognizer(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as TestWindow;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped browser global
    const Ctor = (window as any).webkitSpeechRecognition;
    const r = new Ctor();
    r.lang = 'sr-RS';
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 5;
    w.__events = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- SpeechRecognitionEvent-like
    const record = (e: any) => {
      const entry: RecordedEvent = { type: e.type };
      if (e.error !== undefined) entry.error = e.error;
      if (e.results !== undefined) {
        entry.resultIndex = e.resultIndex;
        entry.results = [];
        for (let i = 0; i < e.results.length; i++) {
          const result = e.results.item(i);
          const alternatives: string[] = [];
          for (let j = 0; j < result.length; j++) alternatives.push(result[j].transcript);
          entry.results.push({ isFinal: result.isFinal, alternatives });
        }
      }
      w.__events.push(entry);
    };
    r.onstart = record;
    r.onresult = record;
    r.onerror = record;
    r.onend = record;
    w.__recognizer = r;
  });
}

const events = (page: Page) =>
  page.evaluate(() => (window as unknown as TestWindow).__events.map((e) => e));

test.describe('fake speech recognition', () => {
  test.beforeEach(async ({ page }) => {
    await installFakes(page);
    await page.goto('./');
    await expect(page.getByTestId('app-shell')).toBeVisible();
  });

  test('replaces SpeechRecognition and webkitSpeechRecognition with the fake class', async ({
    page,
  }) => {
    const info = await page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped browser globals
      const w = window as any;
      return {
        same: w.SpeechRecognition === w.webkitSpeechRecognition,
        name: w.webkitSpeechRecognition.name,
        native: Function.prototype.toString
          .call(w.webkitSpeechRecognition)
          .includes('[native code]'),
      };
    });
    expect(info).toEqual({ same: true, name: 'FakeSpeechRecognition', native: false });
  });

  test("say('auto') emits a final onresult to the started instance", async ({ page }) => {
    await createRecognizer(page);
    expect(
      await page.evaluate(() => (window as unknown as TestWindow).__fakeSpeech.listening),
    ).toBe(false);
    expect(await say(page, 'auto')).toBe(0); // nobody listens yet

    await page.evaluate(() => (window as unknown as TestWindow).__recognizer.start());
    const controller = await page.evaluate(() => {
      const c = (window as unknown as TestWindow).__fakeSpeech;
      return { listening: c.listening, startCount: c.startCount, lang: c.lang };
    });
    expect(controller).toEqual({ listening: true, startCount: 1, lang: 'sr-RS' });

    expect(await say(page, 'auto')).toBe(1);
    const result = (await events(page)).find((e) => e.type === 'result');
    expect(result).toEqual({
      type: 'result',
      resultIndex: 0,
      results: [{ isFinal: true, alternatives: ['auto'] }],
    });
  });

  test('interim results are replaced, alternatives are kept and stop() ends the session', async ({
    page,
  }) => {
    await createRecognizer(page);
    await page.evaluate(() => (window as unknown as TestWindow).__recognizer.start());

    await say(page, 'au', { final: false });
    await say(page, ['auto', 'ajde'], { final: true });
    await say(page, 'bum');
    const results = (await events(page)).filter((e) => e.type === 'result');
    expect(results.map((e) => e.resultIndex)).toEqual([0, 0, 1]);
    expect(results[0].results).toEqual([{ isFinal: false, alternatives: ['au'] }]);
    expect(results[2].results).toEqual([
      { isFinal: true, alternatives: ['auto', 'ajde'] },
      { isFinal: true, alternatives: ['bum'] },
    ]);

    await page.evaluate(() => (window as unknown as TestWindow).__recognizer.stop());
    await expect.poll(async () => (await events(page)).map((e) => e.type)).toContain('end');
    expect(
      await page.evaluate(() => (window as unknown as TestWindow).__fakeSpeech.listening),
    ).toBe(false);
    expect(await say(page, 'auto')).toBe(0);
  });

  test('error(code) emits onerror and then onend to the started instance', async ({ page }) => {
    await createRecognizer(page);
    await page.evaluate(() => (window as unknown as TestWindow).__recognizer.start());
    await expect.poll(async () => (await events(page)).map((e) => e.type)).toEqual(['start']);

    expect(
      await page.evaluate(() => (window as unknown as TestWindow).__fakeSpeech.error('network')),
    ).toBe(1);
    expect(await events(page)).toEqual([
      { type: 'start' },
      { type: 'error', error: 'network' },
      { type: 'end' },
    ]);
    expect(
      await page.evaluate(() => (window as unknown as TestWindow).__fakeSpeech.listening),
    ).toBe(false);
  });

  test('getUserMedia uses the fake microphone when access is allowed', async ({ page }) => {
    const tracks = await page.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const kinds = stream.getTracks().map((t) => t.kind);
      stream.getTracks().forEach((t) => t.stop());
      return kinds;
    });
    expect(tracks).toEqual(['audio']);
  });
});

test.describe('fake speech synthesis', () => {
  test.beforeEach(async ({ page }) => {
    await installFakes(page);
    await page.goto('./');
  });

  test('speak(u) records u.text in spoken and calls u.onend', async ({ page }) => {
    const outcome = await page.evaluate(async () => {
      const voices = speechSynthesis.getVoices();
      const u = new SpeechSynthesisUtterance('Bravo, Kiki!');
      u.lang = 'sr-RS';
      u.voice = voices[0]; // must not throw: production adapter assigns the found voice
      const listenerCalls: string[] = [];
      u.addEventListener('end', () => listenerCalls.push('end'));
      const ended = new Promise<string>((resolve) => {
        u.onend = (e) => resolve(e.type);
      });
      speechSynthesis.speak(u);
      const spokenRightAway = [...(window as unknown as FakeWindow).__fakeSpeech.spoken];
      const speaking = speechSynthesis.speaking;
      const endType = await ended;
      return {
        voices: voices.map((v) => v.lang),
        spokenRightAway,
        speaking,
        endType,
        listenerCalls,
        speakingAfter: speechSynthesis.speaking,
      };
    });
    expect(outcome).toEqual({
      voices: ['sr-RS'],
      spokenRightAway: ['Bravo, Kiki!'],
      speaking: true,
      endType: 'end',
      listenerCalls: ['end'],
      speakingAfter: false,
    });
  });

  test('utterances are spoken in order and cancel() interrupts the pending ones', async ({
    page,
  }) => {
    const outcome = await page.evaluate(async () => {
      const log: string[] = [];
      const make = (text: string) => {
        const u = new SpeechSynthesisUtterance(text);
        u.onend = () => log.push(`end:${text}`);
        u.onerror = (e) => log.push(`${e.error}:${text}`);
        return u;
      };
      speechSynthesis.speak(make('jedan'));
      speechSynthesis.speak(make('dva'));
      await new Promise((r) => setTimeout(r, 200));
      speechSynthesis.speak(make('tri'));
      speechSynthesis.speak(make('četiri'));
      speechSynthesis.cancel();
      return { log, spoken: (window as unknown as FakeWindow).__fakeSpeech.spoken };
    });
    expect(outcome.log).toEqual(['end:jedan', 'end:dva', 'interrupted:tri', 'interrupted:četiri']);
    expect(outcome.spoken).toEqual(['jedan', 'dva', 'tri', 'četiri']);
  });
});

test.describe('micDenied', () => {
  test.beforeEach(async ({ page }) => {
    await installFakes(page, { micDenied: true });
    await page.goto('./');
  });

  test("start() emits onerror 'not-allowed' and the recognizer never listens", async ({ page }) => {
    await createRecognizer(page);
    await page.evaluate(() => (window as unknown as TestWindow).__recognizer.start());
    await expect
      .poll(() => events(page))
      .toEqual([{ type: 'error', error: 'not-allowed' }, { type: 'end' }]);
    const controller = await page.evaluate(() => {
      const c = (window as unknown as TestWindow).__fakeSpeech;
      return { listening: c.listening, startCount: c.startCount };
    });
    expect(controller).toEqual({ listening: false, startCount: 1 });
    expect(await say(page, 'auto')).toBe(0);
  });

  test('getUserMedia rejects with NotAllowedError', async ({ page }) => {
    const error = await page.evaluate(() =>
      navigator.mediaDevices.getUserMedia({ audio: true }).then(
        () => 'resolved',
        (e: DOMException) => e.name,
      ),
    );
    expect(error).toBe('NotAllowedError');
  });
});

test('__TRKA_E2E__.timeScale is 0.05 before app code runs', async ({ page }) => {
  await installFakes(page);
  // Prepend a probe to every app script: it runs before the first statement of the app bundle.
  await page.route('**/assets/*.js', async (route) => {
    const response = await route.fetch();
    const probe =
      'globalThis.__appStartTimeScale ??= globalThis.__TRKA_E2E__ ? globalThis.__TRKA_E2E__.timeScale : null;\n';
    await route.fulfill({ response, body: probe + (await response.text()) });
  });
  await page.goto('./');
  await expect(page.getByTestId('app-shell')).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as TestWindow).__appStartTimeScale);
  expect(seen).toBe(E2E_TIME_SCALE);
  expect(E2E_TIME_SCALE).toBe(0.05);
});

test('helpers drive a race screen: startLevel, waitForListening and say', async ({ page }) => {
  await installFakes(page);
  // Stub level card + race screen outside #app (the real screens arrive in T-018). The race goes
  // speaking → listening and only then starts a recognizer, like the race controller.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const card = document.createElement('button');
      card.dataset.testid = 'level-card-l1';
      card.textContent = 'l1';
      card.addEventListener('click', () => {
        location.hash = '#/staza/l1';
        const race = document.createElement('div');
        race.dataset.testid = 'race-screen';
        race.dataset.phase = 'speaking';
        race.textContent = 'staza';
        document.body.append(race);
        setTimeout(() => {
          race.dataset.phase = 'listening';
          setTimeout(() => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped browser global
            const r = new (window as any).webkitSpeechRecognition();
            r.continuous = true;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- SpeechRecognitionEvent-like
            r.onresult = (e: any) => {
              race.dataset.heard = e.results[e.resultIndex][0].transcript;
            };
            r.start();
          }, 300);
        }, 100);
      });
      document.body.append(card);
    });
  });

  await startLevel(page, 'l1');
  await waitForListening(page);
  expect(await say(page, 'auto')).toBe(1);
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-heard', 'auto');
});
