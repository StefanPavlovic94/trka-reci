import { describe, expect, it } from 'vitest';
import {
  HOME_HASH,
  PARENT_HOME_HASH,
  isHomeHash,
  isParentRoute,
  parseRoute,
  type Route,
} from './router';

describe('parseRoute', () => {
  const cases: [string, Route][] = [
    ['#/', { name: 'home' }],
    ['#/staza/l1', { name: 'race', levelId: 'l1' }],
    ['#/staza/l2', { name: 'race', levelId: 'l2' }],
    ['#/staza/l4', { name: 'race', levelId: 'l4' }],
    ['#/garaza', { name: 'garage' }],
    ['#/roditelj', { name: 'parentHome' }],
    ['#/roditelj/nivoi', { name: 'parentLevels' }],
    ['#/roditelj/nivoi/l3', { name: 'parentLevelWords', levelId: 'l3' }],
    ['#/roditelj/nivoi/l2/nova', { name: 'wordNew', levelId: 'l2' }],
    ['#/roditelj/rec/l1-brrrm', { name: 'wordEdit', wordId: 'l1-brrrm' }],
    ['#/roditelj/podesavanja', { name: 'parentSettings' }],
    ['#/roditelj/napredak', { name: 'parentProgress' }],
    ['#/roditelj/backup', { name: 'parentBackup' }],
    ['#/roditelj/o-igri', { name: 'parentAbout' }],
  ];

  it.each(cases)('%s → %o', (hash, expected) => {
    expect(parseRoute(hash)).toEqual(expected);
  });

  it.each(['', '#', '#/', '/'])('treats %j as home', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'home' });
  });

  it('accepts a path without the leading # and a trailing slash', () => {
    expect(parseRoute('/staza/l2')).toEqual({ name: 'race', levelId: 'l2' });
    expect(parseRoute('#/staza/l2/')).toEqual({ name: 'race', levelId: 'l2' });
    expect(parseRoute('#/roditelj/')).toEqual({ name: 'parentHome' });
  });

  it('decodes a percent-encoded word id', () => {
    const id = '3f2a 9c/ć';
    expect(parseRoute(`#/roditelj/rec/${encodeURIComponent(id)}`)).toEqual({
      name: 'wordEdit',
      wordId: id,
    });
  });

  it.each([
    '#/nepoznato',
    '#/staza',
    '#/staza/l9',
    '#/staza/L1',
    '#/staza/l1/visak',
    '#/garaza/1',
    '#/roditelj/nepoznato',
    '#/roditelj/nivoi/l5',
    '#/roditelj/nivoi/l9/nova',
    '#/roditelj/nivoi/l1/nesto',
    '#/roditelj/rec',
    '#/roditelj/rec/%E0%A4%A',
    '#/roditelj/rec/a/b',
    '#/Garaza',
    '#garaza?x=1',
  ])('unknown route %s → home', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'home' });
  });
});

describe('isHomeHash', () => {
  it('is true only for the canonical home hashes', () => {
    expect(HOME_HASH).toBe('#/');
    expect(isHomeHash('')).toBe(true);
    expect(isHomeHash('#')).toBe(true);
    expect(isHomeHash('#/')).toBe(true);
    expect(isHomeHash('#/nepoznato')).toBe(false);
    expect(isHomeHash('#/garaza')).toBe(false);
  });
});

describe('isParentRoute', () => {
  it('is true exactly for the #/roditelj* routes', () => {
    const parent = [
      '#/roditelj',
      '#/roditelj/nivoi',
      '#/roditelj/nivoi/l1',
      '#/roditelj/nivoi/l1/nova',
      '#/roditelj/rec/abc',
      '#/roditelj/podesavanja',
      '#/roditelj/napredak',
      '#/roditelj/backup',
      '#/roditelj/o-igri',
    ];
    for (const hash of parent) expect(isParentRoute(parseRoute(hash)), hash).toBe(true);
    for (const hash of ['#/', '#/staza/l1', '#/garaza', '#/roditelj/nepoznato']) {
      expect(isParentRoute(parseRoute(hash)), hash).toBe(false);
    }
  });

  it('PARENT_HOME_HASH is the parent menu', () => {
    expect(parseRoute(PARENT_HOME_HASH)).toEqual({ name: 'parentHome' });
  });
});
