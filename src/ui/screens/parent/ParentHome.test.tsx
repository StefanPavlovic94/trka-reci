import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { parentSession, resetState } from '../../../app/state';
import { ParentHome } from './ParentHome';
import parentHomeCss from './ParentHome.css?raw';

beforeEach(() => {
  window.history.replaceState(null, '', '#/roditelj');
  parentSession.value = true;
});

afterEach(() => {
  cleanup();
  resetState();
});

describe('ParentHome', () => {
  it('shows the title and the menu of parent screens', () => {
    render(<ParentHome />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Roditeljski deo');
    const nav = screen.getByRole('navigation', { name: 'Meni roditelja' });
    const links = [...nav.querySelectorAll('a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Nivoi i reči', '#/roditelj/nivoi'],
      ['Podešavanja', '#/roditelj/podesavanja'],
      ['Napredak', '#/roditelj/napredak'],
      ['Backup i uvoz', '#/roditelj/backup'],
      ['O igri', '#/roditelj/o-igri'],
    ]);
  });

  it('"Nazad na igru" ends the parent session and goes to #/', () => {
    render(<ParentHome />);
    fireEvent.click(screen.getByRole('button', { name: 'Nazad na igru' }));
    expect(parentSession.value).toBe(false);
    expect(window.location.hash).toBe('#/');
  });

  it('menu items and the button are at least 48 px high', () => {
    expect(parentHomeCss).toMatch(/min-height:\s*var\(--touch-min-parent\)/);
  });
});
