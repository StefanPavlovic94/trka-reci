import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { MIC_BANNER_MS, MicBanner } from './MicBanner';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MicBanner', () => {
  it('shows nothing while there is no microphone notice', () => {
    render(<MicBanner show={false} />);
    expect(screen.queryByTestId('mic-banner')).toBeNull();
  });

  it('shows the message for the parent as a non-modal status strip', () => {
    render(<MicBanner show />);
    const banner = screen.getByTestId('mic-banner');
    expect(banner.textContent).toBe('Mikrofon nije dostupan. Dodirnite palac kad dete pokuša.');
    expect(banner.getAttribute('role')).toBe('status');
    expect(banner.getAttribute('aria-modal')).toBeNull();
    expect(document.querySelector('dialog, [role="dialog"], [role="alertdialog"]')).toBeNull();
  });

  it('disappears after 6 s and does not come back while the notice stays on', () => {
    const { rerender } = render(<MicBanner show={false} />);
    rerender(<MicBanner show />);
    expect(MIC_BANNER_MS).toBe(6000);
    act(() => {
      vi.advanceTimersByTime(MIC_BANNER_MS - 1);
    });
    expect(screen.queryByTestId('mic-banner')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('mic-banner')).toBeNull();
    rerender(<MicBanner show />);
    act(() => {
      vi.advanceTimersByTime(MIC_BANNER_MS);
    });
    expect(screen.queryByTestId('mic-banner')).toBeNull();
  });

  it('disappears when tapped', () => {
    render(<MicBanner show />);
    fireEvent.click(screen.getByTestId('mic-banner'));
    expect(screen.queryByTestId('mic-banner')).toBeNull();
  });

  it('a new notice after it was switched off shows the strip again', () => {
    const { rerender } = render(<MicBanner show />);
    fireEvent.click(screen.getByTestId('mic-banner'));
    rerender(<MicBanner show={false} />);
    rerender(<MicBanner show />);
    expect(screen.getByTestId('mic-banner')).toBeTruthy();
  });
});
