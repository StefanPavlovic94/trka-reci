// Reward catalog and granting (architecture §9.3, ADR-0005): one reward for every finished race, in
// a fixed order, until the catalog runs out. A new stripe/sticker goes on the car right away; the
// child changes the choice in the garage (only earned rewards). All functions are pure and return a
// new Garage; the input is never changed.
import type { Garage, Reward, RewardKind, SfxName } from '../model';

/** The horn that is always available (not part of the catalog). */
export const BASIC_HORN = 'horn-basic' satisfies SfxName;

const reward = (id: string, kind: RewardKind, value: string): Reward =>
  Object.freeze({ id, kind, value });

/** The catalog in granting order: reward n is granted for the n-th finished race. */
export const REWARDS: readonly Reward[] = Object.freeze([
  reward('stripe-yellow', 'stripe', '#FFD600'),
  reward('sticker-star', 'sticker', 'star'),
  reward('horn-high', 'horn', 'horn-high'),
  reward('stripe-white', 'stripe', '#FFFFFF'),
  reward('sticker-lightning', 'sticker', 'lightning'),
  reward('stripe-blue', 'stripe', '#2979FF'),
  reward('sticker-flame', 'sticker', 'flame'),
  reward('horn-low', 'horn', 'horn-low'),
  reward('stripe-green', 'stripe', '#00C853'),
  reward('sticker-heart', 'sticker', 'heart'),
  reward('sticker-number', 'sticker', 'number'),
  reward('horn-melody', 'horn', 'horn-melody'),
]);

/** Horn sounds of the catalog (a horn reward's value is its sound). */
const HORN_SOUNDS: ReadonlySet<string> = new Set<SfxName>(['horn-high', 'horn-low', 'horn-melody']);

export function getReward(id: string | null | undefined): Reward | undefined {
  return id ? REWARDS.find((r) => r.id === id) : undefined;
}

/** The reward for the `completedRaces`-th finished race (1-based), or undefined past the catalog. */
export function rewardForRace(completedRaces: number): Reward | undefined {
  return Number.isInteger(completedRaces) ? REWARDS[completedRaces - 1] : undefined;
}

function copy(garage: Garage): Garage {
  return { ...garage, earnedRewardIds: [...garage.earnedRewardIds] };
}

export interface GrantResult {
  /** The newly earned reward; null when the catalog is used up (or it was already earned). */
  reward: Reward | null;
  garage: Garage;
}

/**
 * Grants the reward of the `completedRaces`-th finished race (the count *after* the race:
 * 1 → `stripe-yellow`, …, 12 → `horn-melody`, 13+ → none). Adds it to `earnedRewardIds`; a new
 * stripe or sticker is put on the car, a horn is only added to the earned ones. A reward that is
 * already earned is not granted twice (null, garage unchanged).
 */
export function grantNext(garage: Garage, completedRaces: number): GrantResult {
  const next = rewardForRace(completedRaces);
  if (!next || garage.earnedRewardIds.includes(next.id))
    return { reward: null, garage: copy(garage) };
  const updated = copy(garage);
  updated.earnedRewardIds.push(next.id);
  if (next.kind === 'stripe') updated.stripe = next.id;
  if (next.kind === 'sticker') updated.sticker = next.id;
  return { reward: next, garage: updated };
}

/** Whether `rewardId` can be selected: an earned catalog reward, or the basic horn. */
export function isEarned(garage: Garage, rewardId: string): boolean {
  if (rewardId === BASIC_HORN) return true;
  return getReward(rewardId) !== undefined && garage.earnedRewardIds.includes(rewardId);
}

/**
 * Puts an earned reward on the car (stripe/sticker slot) or selects an earned horn (or the basic
 * horn). An unearned or unknown reward is refused: the garage is returned unchanged.
 */
export function selectReward(garage: Garage, rewardId: string): Garage {
  const updated = copy(garage);
  if (!isEarned(garage, rewardId)) return updated;
  if (rewardId === BASIC_HORN) {
    updated.horn = BASIC_HORN;
    return updated;
  }
  const r = getReward(rewardId)!;
  if (r.kind === 'stripe') updated.stripe = r.id;
  else if (r.kind === 'sticker') updated.sticker = r.id;
  else updated.horn = r.id;
  return updated;
}

/** Empties a slot of the car: no stripe / no sticker; for the horn, back to the basic horn. */
export function clearSlot(garage: Garage, kind: RewardKind): Garage {
  const updated = copy(garage);
  if (kind === 'stripe') updated.stripe = null;
  else if (kind === 'sticker') updated.sticker = null;
  else updated.horn = BASIC_HORN;
  return updated;
}

/** What the car wears: the stripe color and the sticker id of the selected rewards (or null). */
export function carLook(garage: Garage): { stripeColor: string | null; sticker: string | null } {
  const stripe = getReward(garage.stripe);
  const sticker = getReward(garage.sticker);
  return {
    stripeColor: stripe?.kind === 'stripe' ? stripe.value : null,
    sticker: sticker?.kind === 'sticker' ? sticker.value : null,
  };
}

/** The sound of a horn id (a horn reward or the basic horn); anything else → the basic horn. */
export function hornSound(hornId: string): SfxName {
  return HORN_SOUNDS.has(hornId) ? (hornId as SfxName) : BASIC_HORN;
}
