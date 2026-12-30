import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { parentSession, resetState, settings } from '../../../app/state';
import { AboutScreen } from './AboutScreen';
import aboutCss from './AboutScreen.css?raw';

beforeEach(() => {
  window.history.replaceState(null, '', '#/roditelj/o-igri');
  parentSession.value = true;
});

afterEach(() => {
  cleanup();
  resetState();
});

/** Text of the section whose heading is `title`. */
function sectionText(title: string): string {
  const region = screen.getByRole('region', { name: title });
  return region.textContent ?? '';
}

describe('AboutScreen', () => {
  it('shows the title and the mandatory sentence about the speech therapist', () => {
    render(<AboutScreen />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('O igri');
    expect(screen.getByText('Igra je dodatak vežbama, ne zamena za logopeda.')).toBeTruthy();
  });

  it('has a section for each topic of the parent guide, in order', () => {
    render(<AboutScreen />);
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titles).toEqual([
      'Kako se igra',
      'Roditeljska potvrda (palac)',
      'Snimanje vašeg glasa',
      'Roditeljski deo i PIN',
      'Privatnost',
    ]);
  });

  it('explains how to play: the bubble, listening, flags and that attempts are rewarded', () => {
    render(<AboutScreen />);
    const text = sectionText('Kako se igra');
    expect(text).toContain('oblačić');
    expect(text).toContain('zastavic');
    expect(text).toContain('pokušaj');
  });

  it('explains the parent confirmation (thumb) and when to use it', () => {
    render(<AboutScreen />);
    const text = sectionText('Roditeljska potvrda (palac)');
    expect(text).toContain('donjem levom uglu');
    expect(text).toContain('palc');
    expect(text).toContain('prepoznavanje ne razume');
    expect(text).toContain('mikrofon');
  });

  it('explains voice recording and recommends it when the synthesized voice sounds bad', () => {
    render(<AboutScreen />);
    const text = sectionText('Snimanje vašeg glasa');
    expect(text).toContain('Snimi');
    expect(text).toContain('Stop');
    expect(text).toContain('10 sekundi');
    expect(text).toContain('ne zvuči dobro');
    expect(text).toContain('preporučujemo da snimite svoj glas');
  });

  it('explains the gate (hold 3 s + PIN) and what to do when the PIN is forgotten', () => {
    render(<AboutScreen />);
    const text = sectionText('Roditeljski deo i PIN');
    expect(text).toContain('3 sekunde');
    expect(text).toContain('PIN');
    expect(text).toContain('1234');
    expect(text).toContain('zaboravite PIN');
    expect(text).toContain('obrišite podatke ovog sajta');
  });

  it('explains privacy: everything stays on the device, recognition uses the browser service', () => {
    render(<AboutScreen />);
    const text = sectionText('Privatnost');
    expect(text).toContain('Sve ostaje na ovom uređaju');
    expect(text).toContain('servis browsera');
    expect(text).toContain('nikome ne šalje');
  });

  it('uses the current car name from the settings', () => {
    settings.value = { ...settings.value, carName: 'Munja' };
    render(<AboutScreen />);
    const region = screen.getByRole('region', { name: 'Kako se igra' });
    expect(within(region).getAllByText(/Munja/).length).toBeGreaterThan(0);
    expect(region.textContent).not.toContain('Kiki');
  });

  it('the back arrow goes to the parent menu and keeps the session', () => {
    render(<AboutScreen />);
    fireEvent.click(screen.getByTestId('back'));
    expect(window.location.hash).toBe('#/roditelj');
    expect(parentSession.value).toBe(true);
  });

  it('the notice is styled to stand out', () => {
    expect(aboutCss).toMatch(/\.parent-about__notice\s*\{/);
  });
});
