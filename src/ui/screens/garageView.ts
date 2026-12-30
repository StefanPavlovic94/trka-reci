// Pure view model of the garage screen (architecture §9.3, §10): which tiles the child sees and which
// of them are selected. Only earned rewards get a tile; the basic horn is always there. A "no stripe"
// / "no sticker" tile is shown only when at least one stripe / sticker has been earned.
import type { Garage, Reward, RewardKind } from '../../core/model';
import { BASIC_HORN, REWARDS, isEarned } from '../../core/rewards/rewards';

/** Tile ids of the empty slots (`data-testid="garage-item-<id>"`). */
export const NO_STRIPE = 'no-stripe';
export const NO_STICKER = 'no-sticker';

export interface GarageTile {
  /** Reward id, `BASIC_HORN`, `NO_STRIPE` or `NO_STICKER` (testid `garage-item-<id>`). */
  id: string;
  kind: RewardKind;
  /** The catalog reward of the tile; absent for the empty-slot tiles and the basic horn. */
  reward?: Reward;
  /** Whether the car wears it (stripe/sticker, or the empty slot) or it is the selected horn. */
  selected: boolean;
}

export interface GarageGroup {
  kind: RewardKind;
  tiles: GarageTile[];
}

const KINDS: readonly RewardKind[] = ['stripe', 'sticker', 'horn'];

function selectedId(garage: Garage, kind: RewardKind): string | null {
  return kind === 'stripe' ? garage.stripe : kind === 'sticker' ? garage.sticker : garage.horn;
}

/**
 * Tile groups in the order stripes, stickers, horns (catalog order inside a group). Groups without a
 * tile are left out, so an empty garage has only the horn group with the basic horn.
 */
export function garageGroups(garage: Garage): GarageGroup[] {
  const groups: GarageGroup[] = [];
  for (const kind of KINDS) {
    const current = selectedId(garage, kind);
    const earned = REWARDS.filter((r) => r.kind === kind && isEarned(garage, r.id));
    // A selection that is not an earned reward of this kind counts as the empty slot / basic horn.
    const wearsEarned = earned.some((r) => r.id === current);
    const tiles: GarageTile[] = earned.map((r) => ({
      id: r.id,
      kind,
      reward: r,
      selected: r.id === current,
    }));
    if (kind === 'horn') {
      tiles.unshift({ id: BASIC_HORN, kind, selected: !wearsEarned });
    } else if (tiles.length > 0) {
      tiles.unshift({
        id: kind === 'stripe' ? NO_STRIPE : NO_STICKER,
        kind,
        selected: !wearsEarned,
      });
    }
    if (tiles.length > 0) groups.push({ kind, tiles });
  }
  return groups;
}
