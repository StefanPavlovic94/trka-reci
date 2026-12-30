import { describe, expect, it } from 'vitest';
import type { Garage } from '../../core/model';
import { REWARDS } from '../../core/rewards/rewards';
import { garageGroups } from './garageView';

const empty: Garage = { earnedRewardIds: [], stripe: null, sticker: null, horn: 'horn-basic' };

const ids = (g: Garage) => garageGroups(g).map((group) => group.tiles.map((t) => t.id));
const selected = (g: Garage) =>
  garageGroups(g)
    .flatMap((group) => group.tiles)
    .filter((t) => t.selected)
    .map((t) => t.id);

describe('garageGroups', () => {
  it('an empty garage has only the basic horn (selected)', () => {
    expect(garageGroups(empty)).toEqual([
      { kind: 'horn', tiles: [{ id: 'horn-basic', kind: 'horn', selected: true }] },
    ]);
  });

  it('after two races: yellow stripe and star (worn), each with its empty-slot tile', () => {
    const g: Garage = {
      earnedRewardIds: ['stripe-yellow', 'sticker-star'],
      stripe: 'stripe-yellow',
      sticker: 'sticker-star',
      horn: 'horn-basic',
    };
    expect(ids(g)).toEqual([
      ['no-stripe', 'stripe-yellow'],
      ['no-sticker', 'sticker-star'],
      ['horn-basic'],
    ]);
    expect(selected(g)).toEqual(['stripe-yellow', 'sticker-star', 'horn-basic']);
    const star = garageGroups(g)[1].tiles[1];
    expect(star.reward).toBe(REWARDS[1]);
  });

  it('an empty slot selects its "no …" tile', () => {
    const g: Garage = {
      earnedRewardIds: ['stripe-yellow', 'sticker-star', 'horn-high'],
      stripe: null,
      sticker: 'sticker-star',
      horn: 'horn-high',
    };
    expect(selected(g)).toEqual(['no-stripe', 'sticker-star', 'horn-high']);
  });

  it('unearned rewards get no tile; a full garage lists the catalog in order', () => {
    const all: Garage = {
      earnedRewardIds: REWARDS.map((r) => r.id).reverse(),
      stripe: 'stripe-green',
      sticker: 'sticker-number',
      horn: 'horn-melody',
    };
    expect(ids(all)).toEqual([
      ['no-stripe', 'stripe-yellow', 'stripe-white', 'stripe-blue', 'stripe-green'],
      [
        'no-sticker',
        'sticker-star',
        'sticker-lightning',
        'sticker-flame',
        'sticker-heart',
        'sticker-number',
      ],
      ['horn-basic', 'horn-high', 'horn-low', 'horn-melody'],
    ]);
    expect(selected(all)).toEqual(['stripe-green', 'sticker-number', 'horn-melody']);
  });

  it('a selection that is not earned (or unknown) counts as the empty slot / basic horn', () => {
    const g: Garage = {
      earnedRewardIds: ['stripe-yellow', 'bogus'],
      stripe: 'stripe-blue',
      sticker: 'sticker-star',
      horn: 'horn-low',
    };
    expect(ids(g)).toEqual([['no-stripe', 'stripe-yellow'], ['horn-basic']]);
    expect(selected(g)).toEqual(['no-stripe', 'horn-basic']);
  });
});
