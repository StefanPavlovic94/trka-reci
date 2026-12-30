import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { PinPad } from './PinPad';

afterEach(cleanup);

function setup(pin = '1234') {
  const onSuccess = vi.fn();
  const onCancel = vi.fn();
  render(<PinPad pin={pin} onSuccess={onSuccess} onCancel={onCancel} />);
  return { onSuccess, onCancel };
}

const type = (digits: string) => {
  for (const d of digits) fireEvent.click(screen.getByTestId(`pin-key-${d}`));
};
const entry = () => screen.getByTestId('pin-entry');

describe('PinPad', () => {
  it('is a modal overlay with the digits 0–9, delete and cancel', () => {
    setup();
    const pad = screen.getByTestId('pin-pad');
    expect(pad.getAttribute('role')).toBe('dialog');
    expect(pad.getAttribute('aria-modal')).toBe('true');
    expect(pad.getAttribute('aria-label')).toBe('Unesite PIN');
    for (let d = 0; d <= 9; d++) {
      expect(screen.getByTestId(`pin-key-${d}`).textContent).toBe(String(d));
    }
    expect(screen.getByTestId('pin-delete').getAttribute('aria-label')).toBe('Obriši');
    expect(screen.getByTestId('pin-cancel').textContent).toBe('Otkaži');
  });

  it('shows one dot per PIN digit and fills them while typing', () => {
    setup('123456');
    expect(entry().querySelectorAll('.pin-pad__dot').length).toBe(6);
    type('12');
    expect(entry().getAttribute('data-length')).toBe('2');
    expect(entry().querySelectorAll('.pin-pad__dot--on').length).toBe(2);
    expect(entry().getAttribute('aria-label')).toBe('Uneto cifara: 2 od 6');
  });

  it('the right PIN calls onSuccess once', () => {
    const { onSuccess, onCancel } = setup();
    type('1234');
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('a wrong PIN empties the entry with a shake and does not unlock', () => {
    const { onSuccess } = setup();
    type('0000');
    expect(onSuccess).not.toHaveBeenCalled();
    expect(entry().getAttribute('data-length')).toBe('0');
    expect(entry().getAttribute('data-wrong')).toBe('true');
    expect(entry().className).toContain('pin-pad__dots--shake');
    // No error text or alert: the overlay can be over a child screen.
    expect(document.querySelector('[role="alert"]')).toBeNull();
    // Retrying with the right PIN works.
    type('1234');
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('every wrong PIN restarts the shake (new element)', () => {
    setup();
    type('0000');
    const first = entry();
    type('9999');
    expect(entry()).not.toBe(first);
    expect(entry().className).toContain('pin-pad__dots--shake');
  });

  it('delete removes the last digit', () => {
    const { onSuccess } = setup();
    expect((screen.getByTestId('pin-delete') as HTMLButtonElement).disabled).toBe(true);
    type('125');
    fireEvent.click(screen.getByTestId('pin-delete'));
    expect(entry().getAttribute('data-length')).toBe('2');
    type('34');
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('cancel calls onCancel', () => {
    const { onSuccess, onCancel } = setup();
    type('12');
    fireEvent.click(screen.getByTestId('pin-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('works with a 6-digit PIN', () => {
    const { onSuccess } = setup('908172');
    type('9081');
    expect(onSuccess).not.toHaveBeenCalled();
    type('72');
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });
});
