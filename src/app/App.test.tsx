import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { App } from './App';

afterEach(cleanup);

describe('App', () => {
  it('renders the temporary garage shell', () => {
    render(<App />);
    const shell = screen.getByTestId('app-shell');
    expect(shell.tagName).toBe('MAIN');
    expect(shell.classList.contains('app')).toBe(true);
  });
});
