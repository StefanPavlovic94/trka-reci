import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../core/settings/settings';
import {
  ATTEMPT_OPTIONS,
  SENSITIVITY_OPTIONS,
  applyDraft,
  draftErrors,
  draftFrom,
  hasErrors,
  parseCarNumber,
  validateCarName,
  validateChildName,
  validatePinChange,
} from './settingsForm';

describe('settingsForm', () => {
  it('offers exactly 1..5 attempts and the three sensitivities', () => {
    expect(ATTEMPT_OPTIONS).toEqual([1, 2, 3, 4, 5]);
    expect(SENSITIVITY_OPTIONS).toEqual(['strict', 'medium', 'tolerant']);
  });

  it.each([
    ['0', 0],
    ['7', 7],
    ['12', 12],
    [' 99 ', 99],
    ['05', 5],
  ])('parseCarNumber(%j) = %j', (raw, n) => {
    expect(parseCarNumber(raw)).toBe(n);
  });

  it.each(['', ' ', '100', '-1', '1.5', '1e1', 'abc', '12a'])(
    'parseCarNumber(%j) is invalid',
    (raw) => {
      expect(parseCarNumber(raw)).toBeNull();
    },
  );

  it('the car name is required and at most 20 characters (emoji count once)', () => {
    expect(validateCarName('Kiki')).toBeNull();
    expect(validateCarName('   ')).toBe('empty');
    expect(validateCarName('a'.repeat(20))).toBeNull();
    expect(validateCarName('a'.repeat(21))).toBe('tooLong');
    expect(validateCarName('🏎️'.repeat(10))).toBe(null); // 2 code points each
    expect(validateCarName('🚗'.repeat(21))).toBe('tooLong');
  });

  it('the child name is optional, at most 20 characters', () => {
    expect(validateChildName('')).toBeNull();
    expect(validateChildName('Dete Test')).toBeNull();
    expect(validateChildName('b'.repeat(21))).toBe('tooLong');
  });

  it('draftFrom → applyDraft keeps the settings (and the PIN)', () => {
    const s = { ...DEFAULT_SETTINGS, pin: '4321' };
    expect(applyDraft(s, draftFrom(s))).toEqual(s);
  });

  it('applyDraft trims names, parses the number and keeps the PIN', () => {
    const s = { ...DEFAULT_SETTINGS, pin: '987654' };
    const next = applyDraft(s, {
      carName: '  Bobi ',
      carNumber: ' 12 ',
      childName: ' Dete Test ',
      sensitivity: 'strict',
      maxAttempts: 5,
      micEnabled: false,
    });
    expect(next).toEqual({
      carName: 'Bobi',
      carNumber: 12,
      childName: 'Dete Test',
      sensitivity: 'strict',
      maxAttempts: 5,
      micEnabled: false,
      pin: '987654',
    });
  });

  it('applyDraft clamps attempts to 1..5', () => {
    const d = draftFrom(DEFAULT_SETTINGS);
    expect(applyDraft(DEFAULT_SETTINGS, { ...d, maxAttempts: 9 })?.maxAttempts).toBe(5);
    expect(applyDraft(DEFAULT_SETTINGS, { ...d, maxAttempts: 0 })?.maxAttempts).toBe(1);
  });

  it('an invalid draft is not applied', () => {
    const d = draftFrom(DEFAULT_SETTINGS);
    expect(applyDraft(DEFAULT_SETTINGS, { ...d, carNumber: '100' })).toBeNull();
    expect(applyDraft(DEFAULT_SETTINGS, { ...d, carName: '' })).toBeNull();
    expect(applyDraft(DEFAULT_SETTINGS, { ...d, childName: 'x'.repeat(21) })).toBeNull();
    expect(hasErrors(draftErrors({ ...d, carNumber: '' }))).toBe(true);
    expect(hasErrors(draftErrors(d))).toBe(false);
  });

  it.each([
    ['4321', '4321', null],
    ['123456', '123456', null],
    ['4321', '4322', 'mismatch'],
    ['4321', '', 'mismatch'],
    ['123', '123', 'format'],
    ['1234567', '1234567', 'format'],
    ['12a4', '12a4', 'format'],
    [' 4321', ' 4321', 'format'],
    ['', '', 'format'],
  ])('validatePinChange(%j, %j) = %j', (pin, repeat, error) => {
    expect(validatePinChange(pin, repeat)).toBe(error);
  });
});
