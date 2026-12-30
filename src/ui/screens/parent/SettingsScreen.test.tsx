import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { parentSession, resetState, settings } from '../../../app/state';
import { createTestServices, withServices, type TestServices } from '../../../app/testServices';
import { DEFAULT_SETTINGS } from '../../../core/settings/settings';
import {
  SETTINGS_KEY,
  createSettingsStore,
  type KeyValueStorage,
} from '../../../storage/settingsStore';
import { SettingsScreen } from './SettingsScreen';
import settingsCss from './SettingsScreen.css?raw';

let data: Map<string, string>;
let services: TestServices;

function memoryStorage(): KeyValueStorage {
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

beforeEach(() => {
  window.history.replaceState(null, '', '#/roditelj/podesavanja');
  parentSession.value = true;
  data = new Map();
  services = createTestServices({ settingsStore: createSettingsStore(memoryStorage) });
});

afterEach(() => {
  cleanup();
  resetState();
  vi.restoreAllMocks();
});

const renderScreen = () => render(withServices(<SettingsScreen />, services));
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.input(input(label), { target: { value } });
const saveButton = () => screen.getByRole('button', { name: 'Sačuvaj' }) as HTMLButtonElement;
const pinButton = () => screen.getByRole('button', { name: 'Promeni PIN' });
const stored = () => JSON.parse(data.get(SETTINGS_KEY) ?? 'null') as unknown;
const alerts = () => screen.queryAllByRole('alert').map((a) => a.textContent);

function changePin(pin: string, repeat: string) {
  type('Novi PIN', pin);
  type('Ponovite novi PIN', repeat);
  fireEvent.click(pinButton());
}

describe('SettingsScreen', () => {
  it('shows the current settings', () => {
    settings.value = {
      ...DEFAULT_SETTINGS,
      carName: 'Bobi',
      carNumber: 12,
      childName: 'Dete Test',
      sensitivity: 'tolerant',
      maxAttempts: 4,
      micEnabled: false,
    };
    renderScreen();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Podešavanja');
    expect(input('Ime auta').value).toBe('Bobi');
    expect(input('Broj na autu').value).toBe('12');
    expect(input('Ime deteta (nije obavezno)').value).toBe('Dete Test');
    expect((screen.getByRole('radio', { name: 'Tolerantno' }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect(
      (screen.getByLabelText('Broj pokušaja pre nego što auto ipak krene') as HTMLSelectElement)
        .value,
    ).toBe('4');
    expect(
      (screen.getByRole('switch', { name: 'Koristi mikrofon' }) as HTMLInputElement).checked,
    ).toBe(false);
    fireEvent.click(screen.getByTestId('back'));
    expect(window.location.hash).toBe('#/roditelj');
  });

  it('explains that the child name is used only in the spoken praise', () => {
    renderScreen();
    const description = input('Ime deteta (nije obavezno)').getAttribute('aria-describedby')!;
    const hint = document.getElementById(description.split(' ').at(-1)!)!;
    expect(hint.textContent).toContain('Koristi se samo u pohvali koju Kiki izgovara');
  });

  it('the attempts picker offers only 1..5 and the sensitivity three choices', () => {
    renderScreen();
    const select = screen.getByLabelText(
      'Broj pokušaja pre nego što auto ipak krene',
    ) as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['1', '2', '3', '4', '5']);
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual([
      'strict',
      'medium',
      'tolerant',
    ]);
    expect(
      screen.getByRole('group', { name: 'Osetljivost prepoznavanja' }).querySelectorAll('input'),
    ).toHaveLength(3);
  });

  it('Sačuvaj stores every field in the store and the settings signal (the PIN stays)', () => {
    settings.value = { ...DEFAULT_SETTINGS, pin: '9876' };
    renderScreen();
    type('Ime auta', '  Bobi ');
    type('Broj na autu', '12');
    type('Ime deteta (nije obavezno)', 'Dete Test');
    fireEvent.click(screen.getByRole('radio', { name: 'Strogo' }));
    fireEvent.change(screen.getByLabelText('Broj pokušaja pre nego što auto ipak krene'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Koristi mikrofon' }));
    expect(settings.value.carNumber).toBe(7); // nothing changes before Sačuvaj

    fireEvent.click(saveButton());
    const expected = {
      carName: 'Bobi',
      carNumber: 12,
      childName: 'Dete Test',
      sensitivity: 'strict',
      maxAttempts: 5,
      micEnabled: false,
      pin: '9876',
    };
    expect(settings.value).toEqual(expected);
    expect(stored()).toEqual(expected);
    expect(services.settingsStore.load()).toEqual(expected);
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain(
      'Podešavanja su sačuvana.',
    );
    expect(input('Ime auta').value).toBe('Bobi');
  });

  it('clearing the child name stores an empty name (praise without a name)', () => {
    settings.value = { ...DEFAULT_SETTINGS, childName: 'Dete Test' };
    renderScreen();
    type('Ime deteta (nije obavezno)', '   ');
    fireEvent.click(saveButton());
    expect(settings.value.childName).toBe('');
  });

  it.each(['', '100', 'abc', '-1', '1.5'])(
    'car number %j shows a message, disables Sačuvaj and changes nothing',
    (value) => {
      renderScreen();
      type('Broj na autu', value);
      expect(alerts()).toContain('Broj na autu mora biti ceo broj od 0 do 99.');
      expect(input('Broj na autu').getAttribute('aria-invalid')).toBe('true');
      expect(saveButton().disabled).toBe(true);
      fireEvent.submit(saveButton().closest('form')!);
      expect(settings.value).toEqual(DEFAULT_SETTINGS);
      expect(data.size).toBe(0);
    },
  );

  it('an empty or too long car name shows a message and disables Sačuvaj', () => {
    renderScreen();
    type('Ime auta', '  ');
    expect(alerts()).toContain('Unesite ime auta.');
    expect(saveButton().disabled).toBe(true);
    type('Ime auta', 'a'.repeat(21));
    expect(alerts()).toContain('Ime auta može imati najviše 20 znakova.');
    expect(saveButton().disabled).toBe(true);
    type('Ime auta', 'Kiki');
    expect(alerts()).toEqual([]);
    expect(saveButton().disabled).toBe(false);
  });

  it('a too long child name shows a message and disables Sačuvaj', () => {
    renderScreen();
    type('Ime deteta (nije obavezno)', 'b'.repeat(21));
    expect(alerts()).toContain('Ime deteta može imati najviše 20 znakova.');
    expect(saveButton().disabled).toBe(true);
  });

  it('a failing store shows a message and keeps the settings', () => {
    services.settingsStore = {
      load: () => ({ ...DEFAULT_SETTINGS }),
      save: () => {
        throw new Error('QuotaExceededError');
      },
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderScreen();
    type('Broj na autu', '12');
    fireEvent.click(saveButton());
    expect(alerts()).toContain('Čuvanje nije uspelo. Pokušajte ponovo.');
    expect(settings.value.carNumber).toBe(7);
  });

  describe('PIN change', () => {
    it("'4321' twice changes the PIN (store and signal) and empties the fields", () => {
      renderScreen();
      type('Broj na autu', '55'); // not saved: only the PIN changes
      changePin('4321', '4321');
      expect(settings.value.pin).toBe('4321');
      expect(settings.value.carNumber).toBe(7);
      expect(stored()).toMatchObject({ pin: '4321', carNumber: 7 });
      expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain(
        'PIN je promenjen.',
      );
      expect(input('Novi PIN').value).toBe('');
      expect(input('Ponovite novi PIN').value).toBe('');
      expect(input('Novi PIN').type).toBe('password');
      expect(input('Novi PIN').getAttribute('inputmode')).toBe('numeric');
    });

    it('6 digits are accepted', () => {
      renderScreen();
      changePin('123456', '123456');
      expect(settings.value.pin).toBe('123456');
    });

    it('entries that do not match show a message and keep the PIN', () => {
      renderScreen();
      changePin('4321', '4322');
      expect(alerts()).toContain('Dva unosa PIN-a se ne poklapaju. PIN nije promenjen.');
      expect(settings.value.pin).toBe('1234');
      expect(data.size).toBe(0);
    });

    it.each(['123', '1234567', 'abcd', '12 4', ''])(
      'PIN %j (not 4–6 digits) shows a message and keeps the PIN',
      (pin) => {
        renderScreen();
        changePin(pin, pin);
        expect(alerts()).toContain(
          'PIN mora imati od 4 do 6 cifara (samo brojevi). PIN nije promenjen.',
        );
        expect(settings.value.pin).toBe('1234');
        expect(data.size).toBe(0);
      },
    );

    it('typing again clears the message', () => {
      renderScreen();
      changePin('12', '12');
      expect(alerts()).toHaveLength(1);
      type('Novi PIN', '1');
      expect(alerts()).toEqual([]);
    });
  });

  it('inputs, choices and buttons are at least 48 px high', () => {
    expect(settingsCss).toMatch(
      /\.parent-settings__input \{[^}]*min-height:\s*var\(--touch-min-parent\)/,
    );
    expect(settingsCss).toMatch(
      /\.parent-settings__choice,\s*\.parent-settings__switch \{[^}]*min-height:\s*var\(--touch-min-parent\)/,
    );
  });
});
