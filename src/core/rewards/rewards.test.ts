import { describe, expect, it } from 'vitest';
import type { Garage } from '../model';
import {
  BASIC_HORN,
  REWARDS,
  carLook,
  clearSlot,
  getReward,
  grantNext,
  hornSound,
  isEarned,
  rewardForRace,
  selectReward,
} from './rewards';

const empty = (): Garage => ({
  earnedRewardIds: [],
  stripe: null,
  sticker: null,
  horn: BASIC_HORN,
});

/** Architecture §9.3, in order. */
const TABLE = [
  ['stripe-yellow', 'stripe', '#FFD600'],
  ['sticker-star', 'sticker', 'star'],
  ['horn-high', 'horn', 'horn-high'],
  ['stripe-white', 'stripe', '#FFFFFF'],
  ['sticker-lightning', 'sticker', 'lightning'],
  ['stripe-blue', 'stripe', '#2979FF'],
  ['sticker-flame', 'sticker', 'flame'],
  ['horn-low', 'horn', 'horn-low'],
  ['stripe-green', 'stripe', '#00C853'],
  ['sticker-heart', 'sticker', 'heart'],
  ['sticker-number', 'sticker', 'number'],
  ['horn-melody', 'horn', 'horn-melody'],
] as const;

/** Grants races 1..n one after another, like the controller does. */
function afterRaces(n: number): Garage {
  let garage = empty();
  for (let race = 1; race <= n; race++) garage = grantNext(garage, race).garage;
  return garage;
}

describe('REWARDS', () => {
  it('is the fixed catalog of 12 rewards from §9.3, frozen', () => {
    expect(REWARDS.map((r) => [r.id, r.kind, r.value])).toEqual(TABLE);
    expect(Object.isFrozen(REWARDS)).toBe(true);
    expect(REWARDS.every((r) => Object.isFrozen(r))).toBe(true);
    expect(new Set(REWARDS.map((r) => r.id)).size).toBe(12);
  });

  it('getReward / rewardForRace look rewards up', () => {
    expect(getReward('sticker-heart')?.value).toBe('heart');
    expect(getReward('nope')).toBeUndefined();
    expect(getReward(null)).toBeUndefined();
    expect(rewardForRace(1)?.id).toBe('stripe-yellow');
    expect(rewardForRace(12)?.id).toBe('horn-melody');
    expect(rewardForRace(0)).toBeUndefined();
    expect(rewardForRace(13)).toBeUndefined();
    expect(rewardForRace(1.5)).toBeUndefined();
  });
});

describe('grantNext', () => {
  it('grants the rewards exactly in the order of §9.3 for completedRaces 1..12', () => {
    let garage = empty();
    for (let race = 1; race <= 12; race++) {
      const result = grantNext(garage, race);
      expect(result.reward?.id).toBe(TABLE[race - 1]![0]);
      garage = result.garage;
    }
    expect(garage.earnedRewardIds).toEqual(TABLE.map(([id]) => id));
  });

  it('gives null for 13+ (catalog used up) and leaves the garage as it is', () => {
    const full = afterRaces(12);
    for (const race of [13, 14, 100]) {
      const result = grantNext(full, race);
      expect(result.reward).toBeNull();
      expect(result.garage).toEqual(full);
    }
  });

  it('gives null for 0 or a negative count', () => {
    expect(grantNext(empty(), 0)).toEqual({ reward: null, garage: empty() });
    expect(grantNext(empty(), -1).reward).toBeNull();
  });

  it('a new stripe is put on the car automatically', () => {
    const { reward, garage } = grantNext(empty(), 1);
    expect(reward?.kind).toBe('stripe');
    expect(garage).toEqual({
      earnedRewardIds: ['stripe-yellow'],
      stripe: 'stripe-yellow',
      sticker: null,
      horn: BASIC_HORN,
    });
    // A later stripe replaces it.
    expect(afterRaces(4).stripe).toBe('stripe-white');
  });

  it('a new sticker is put on the car automatically', () => {
    const garage = afterRaces(2);
    expect(garage.sticker).toBe('sticker-star');
    expect(garage.stripe).toBe('stripe-yellow');
    expect(afterRaces(5).sticker).toBe('sticker-lightning');
  });

  it('a horn is only added to the earned rewards (the selected horn does not change)', () => {
    const before = afterRaces(2);
    const { reward, garage } = grantNext(before, 3);
    expect(reward?.id).toBe('horn-high');
    expect(garage.earnedRewardIds).toEqual(['stripe-yellow', 'sticker-star', 'horn-high']);
    expect(garage.horn).toBe(BASIC_HORN);
    expect(garage.stripe).toBe('stripe-yellow');
    expect(garage.sticker).toBe('sticker-star');
  });

  it('keeps the child’s choice of the other slot', () => {
    const noStripe = clearSlot(afterRaces(1), 'stripe');
    expect(grantNext(noStripe, 2).garage.stripe).toBeNull();
  });

  it('does not grant an already earned reward twice', () => {
    const once = afterRaces(1);
    const again = grantNext(clearSlot(once, 'stripe'), 1);
    expect(again.reward).toBeNull();
    expect(again.garage.earnedRewardIds).toEqual(['stripe-yellow']);
    expect(again.garage.stripe).toBeNull();
  });

  it('does not change the input garage', () => {
    const garage = empty();
    const result = grantNext(garage, 1);
    expect(garage).toEqual(empty());
    expect(result.garage).not.toBe(garage);
    expect(result.garage.earnedRewardIds).not.toBe(garage.earnedRewardIds);
  });
});

describe('selectReward', () => {
  it('puts an earned stripe / sticker on the car and selects an earned horn', () => {
    let garage = afterRaces(6); // ..., stripe-blue (6) on the car, sticker-lightning (5)
    garage = selectReward(garage, 'stripe-yellow');
    expect(garage.stripe).toBe('stripe-yellow');
    garage = selectReward(garage, 'sticker-star');
    expect(garage.sticker).toBe('sticker-star');
    garage = selectReward(garage, 'horn-high');
    expect(garage.horn).toBe('horn-high');
    expect(garage.earnedRewardIds).toHaveLength(6);
  });

  it('refuses an unearned reward: the garage stays as it is', () => {
    const garage = afterRaces(2);
    expect(selectReward(garage, 'stripe-white')).toEqual(garage);
    expect(selectReward(garage, 'horn-melody')).toEqual(garage);
    expect(selectReward(garage, 'sticker-heart').sticker).toBe('sticker-star');
    expect(selectReward(empty(), 'stripe-yellow')).toEqual(empty());
  });

  it('refuses an unknown id, even if it is somehow in the earned list', () => {
    const garage = { ...empty(), earnedRewardIds: ['bogus'] };
    expect(selectReward(garage, 'bogus')).toEqual(garage);
  });

  it('the basic horn is always selectable', () => {
    const garage = selectReward(afterRaces(3), 'horn-high');
    expect(selectReward(garage, BASIC_HORN).horn).toBe(BASIC_HORN);
    expect(isEarned(empty(), BASIC_HORN)).toBe(true);
  });

  it('does not change the input garage', () => {
    const garage = afterRaces(4);
    const snapshot = structuredClone(garage);
    const result = selectReward(garage, 'stripe-yellow');
    expect(garage).toEqual(snapshot);
    expect(result).not.toBe(garage);
  });
});

describe('clearSlot', () => {
  it("clearSlot('sticker') removes the sticker", () => {
    const garage = afterRaces(2);
    const cleared = clearSlot(garage, 'sticker');
    expect(cleared.sticker).toBeNull();
    expect(cleared.stripe).toBe('stripe-yellow');
    expect(cleared.earnedRewardIds).toEqual(garage.earnedRewardIds);
    expect(garage.sticker).toBe('sticker-star');
  });

  it("clearSlot('stripe') removes the stripe; clearSlot('horn') goes back to the basic horn", () => {
    expect(clearSlot(afterRaces(1), 'stripe').stripe).toBeNull();
    const withHorn = selectReward(afterRaces(3), 'horn-high');
    expect(clearSlot(withHorn, 'horn').horn).toBe(BASIC_HORN);
  });
});

describe('carLook / hornSound', () => {
  it('maps the selected rewards to the stripe color and sticker id', () => {
    expect(carLook(empty())).toEqual({ stripeColor: null, sticker: null });
    expect(carLook(afterRaces(2))).toEqual({ stripeColor: '#FFD600', sticker: 'star' });
    // Unknown or mismatched ids are ignored.
    expect(carLook({ ...empty(), stripe: 'sticker-star', sticker: 'bogus' })).toEqual({
      stripeColor: null,
      sticker: null,
    });
  });

  it('gives the sound of a horn; anything else is the basic horn', () => {
    expect(hornSound('horn-high')).toBe('horn-high');
    expect(hornSound('horn-low')).toBe('horn-low');
    expect(hornSound('horn-melody')).toBe('horn-melody');
    expect(hornSound(BASIC_HORN)).toBe(BASIC_HORN);
    expect(hornSound('stripe-yellow')).toBe(BASIC_HORN);
  });
});
