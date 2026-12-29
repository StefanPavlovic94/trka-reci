import { describe, expect, it } from 'vitest';
import type { Settings } from '../model';
import { DEFAULT_SETTINGS, MAX_NAME_LENGTH, sanitizeSettings } from './settings';

function withField(field: keyof Settings, value: unknown): Record<string, unknown> {
  return { ...DEFAULT_SETTINGS, [field]: value };
}

describe('DEFAULT_SETTINGS', () => {
  it('matches the PRD defaults', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      carName: 'Kiki',
      carNumber: 7,
      childName: '',
      sensitivity: 'medium',
      maxAttempts: 3,
      micEnabled: true,
      pin: '1234',
    });
  });

  it('is frozen', () => {
    expect(Object.isFrozen(DEFAULT_SETTINGS)).toBe(true);
  });
});

describe('sanitizeSettings', () => {
  it('keeps valid settings unchanged', () => {
    const valid: Settings = {
      carName: 'Munja',
      carNumber: 42,
      childName: 'Dete Test',
      sensitivity: 'tolerant',
      maxAttempts: 5,
      micEnabled: false,
      pin: '987654',
    };
    expect(sanitizeSettings(valid)).toEqual(valid);
  });

  it.each([null, undefined, 'string', 42, true, [], ['a']])(
    'returns DEFAULT_SETTINGS for unknown input %j',
    (input) => {
      const result = sanitizeSettings(input);
      expect(result).toEqual(DEFAULT_SETTINGS);
      expect(result).not.toBe(DEFAULT_SETTINGS);
    },
  );

  it('fills missing fields with defaults', () => {
    expect(sanitizeSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ carNumber: 12 })).toEqual({ ...DEFAULT_SETTINGS, carNumber: 12 });
  });

  it('drops unknown fields', () => {
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, extra: 'x' })).toEqual(DEFAULT_SETTINGS);
  });

  it('returns a new object every time', () => {
    const input = { ...DEFAULT_SETTINGS };
    expect(sanitizeSettings(input)).not.toBe(input);
  });

  describe('maxAttempts', () => {
    it.each([
      [0, 1],
      [-3, 1],
      [1, 1],
      [3, 3],
      [5, 5],
      [6, 5],
      [100, 5],
      [2.6, 3],
      [Infinity, 3],
      [NaN, 3],
      ['4', 3],
      [null, 3],
    ])('%j → %j', (input, expected) => {
      expect(sanitizeSettings(withField('maxAttempts', input)).maxAttempts).toBe(expected);
    });
  });

  describe('carNumber', () => {
    it.each([
      [-1, 0],
      [0, 0],
      [7, 7],
      [99, 99],
      [100, 99],
      [1000, 99],
      [12.4, 12],
      [NaN, 7],
      ['8', 7],
      [undefined, 7],
    ])('%j → %j', (input, expected) => {
      expect(sanitizeSettings(withField('carNumber', input)).carNumber).toBe(expected);
    });
  });

  describe('pin', () => {
    it.each(['1234', '0000', '12345', '123456', ' 4321 '])('accepts %j', (pin) => {
      expect(sanitizeSettings(withField('pin', pin)).pin).toBe(pin.trim());
    });

    it.each(['', '123', '1234567', '12a4', '12 34', '١٢٣٤', 1234, null])(
      'replaces invalid %j with "1234"',
      (pin) => {
        expect(sanitizeSettings(withField('pin', pin)).pin).toBe('1234');
      },
    );
  });

  describe('carName', () => {
    it.each(['', '   ', null, 5])('empty or invalid %j → "Kiki"', (name) => {
      expect(sanitizeSettings(withField('carName', name)).carName).toBe('Kiki');
    });

    it('is trimmed', () => {
      expect(sanitizeSettings(withField('carName', '  Munja  ')).carName).toBe('Munja');
    });

    it(`is limited to ${MAX_NAME_LENGTH} characters`, () => {
      expect(sanitizeSettings(withField('carName', 'a'.repeat(30))).carName).toBe('a'.repeat(20));
    });

    it('does not split characters outside the BMP when truncating', () => {
      const name = '🚗'.repeat(25);
      expect(sanitizeSettings(withField('carName', name)).carName).toBe('🚗'.repeat(20));
    });
  });

  describe('childName', () => {
    it('is trimmed and may be empty', () => {
      expect(sanitizeSettings(withField('childName', '  Dete Test ')).childName).toBe('Dete Test');
      expect(sanitizeSettings(withField('childName', '   ')).childName).toBe('');
    });

    it('is limited to 20 characters', () => {
      expect(sanitizeSettings(withField('childName', 'b'.repeat(21))).childName).toBe(
        'b'.repeat(20),
      );
    });

    it('non-string → ""', () => {
      expect(sanitizeSettings(withField('childName', 12)).childName).toBe('');
    });
  });

  describe('sensitivity', () => {
    it.each(['strict', 'medium', 'tolerant'])('accepts %j', (s) => {
      expect(sanitizeSettings(withField('sensitivity', s)).sensitivity).toBe(s);
    });

    it.each(['loose', '', 1, null])('unknown %j → "medium"', (s) => {
      expect(sanitizeSettings(withField('sensitivity', s)).sensitivity).toBe('medium');
    });
  });

  describe('micEnabled', () => {
    it('keeps booleans', () => {
      expect(sanitizeSettings(withField('micEnabled', false)).micEnabled).toBe(false);
      expect(sanitizeSettings(withField('micEnabled', true)).micEnabled).toBe(true);
    });

    it.each(['false', 0, null])('non-boolean %j → true', (v) => {
      expect(sanitizeSettings(withField('micEnabled', v)).micEnabled).toBe(true);
    });
  });
});
