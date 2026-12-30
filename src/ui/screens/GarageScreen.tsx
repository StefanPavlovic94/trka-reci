// Garage (PRD §3.3, architecture §9.3, §10): the big car wearing the selected stripe and sticker, and
// below it big tiles (no text) for the earned stripes, stickers and horns, plus "no stripe" / "no
// sticker" tiles. Tapping a stripe/sticker puts it on the car, tapping a horn selects and plays it,
// tapping the car plays the selected horn. Every choice updates the `garage` signal (home screen and
// race) right away and is saved with `repo.saveGarage` (writes in tap order).
import { useRef } from 'preact/hooks';
import { useServices } from '../../app/services';
import { garage, settings } from '../../app/state';
import type { Garage } from '../../core/model';
import {
  BASIC_HORN,
  carLook,
  clearSlot,
  hornSound,
  selectReward,
} from '../../core/rewards/rewards';
import { BackButton } from '../components/BackButton';
import { Car } from '../components/Car';
import { GarageBackdrop } from '../components/GarageBackdrop';
import { HornIcon } from '../components/icons';
import { StickerShape } from '../components/stickers';
import { preventContextMenu } from '../components/preventContextMenu';
import { strings } from '../strings';
import { NO_STICKER, NO_STRIPE, garageGroups, type GarageTile } from './garageView';
import './GarageScreen.css';

/** Horn colors, so the horns look different (bell, rim, neck). */
const HORN_COLORS: Record<string, { bell: string; rim: string; neck: string }> = {
  [BASIC_HORN]: { bell: '#B0BEC5', rim: '#607D8B', neck: '#78909C' },
  'horn-high': { bell: '#FFC107', rim: '#FF8F00', neck: '#FFB300' },
  'horn-low': { bell: '#A1887F', rim: '#5D4037', neck: '#6D4C41' },
  'horn-melody': { bell: '#BA68C8', rim: '#7B1FA2', neck: '#8E24AA' },
};

const GROUP_LABELS = {
  stripe: strings.garage.stripes,
  sticker: strings.garage.stickers,
  horn: strings.garage.horns,
} as const;

function tileLabel(tile: GarageTile): string {
  if (tile.id === NO_STRIPE) return strings.garage.noStripe;
  if (tile.id === NO_STICKER) return strings.garage.noSticker;
  if (tile.id === BASIC_HORN) return strings.garage.basicHorn;
  return strings.garage.items[tile.id] ?? tile.id;
}

/** "Nothing" mark of an empty slot: a dashed outline crossed by a slash. */
function EmptySlot({ round }: { round: boolean }) {
  return (
    <>
      {round ? (
        <circle r="15" fill="none" stroke="#90A4AE" stroke-width="3" stroke-dasharray="5 4" />
      ) : (
        <rect
          x="-20"
          y="-7"
          width="40"
          height="14"
          rx="7"
          fill="none"
          stroke="#90A4AE"
          stroke-width="3"
          stroke-dasharray="5 4"
        />
      )}
      <line x1="-15" y1="15" x2="15" y2="-15" stroke="#E57373" stroke-width="4" />
    </>
  );
}

function TileArt({ tile, carNumber }: { tile: GarageTile; carNumber: number }) {
  if (tile.kind === 'horn')
    return <HornIcon {...(HORN_COLORS[tile.id] ?? HORN_COLORS[BASIC_HORN])} />;
  return (
    <svg class="icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <g transform="translate(24 24)">
        {!tile.reward ? (
          <EmptySlot round={tile.kind === 'sticker'} />
        ) : tile.kind === 'stripe' ? (
          <rect
            data-testid="garage-stripe"
            x="-20"
            y="-7"
            width="40"
            height="14"
            rx="7"
            fill={tile.reward.value}
            // Outline: a white stripe stays visible on the white tile.
            stroke="#455A64"
            stroke-width="1.5"
          />
        ) : (
          <StickerShape sticker={tile.reward.value} number={carNumber} />
        )}
      </g>
    </svg>
  );
}

const sameGarage = (a: Garage, b: Garage) =>
  a.stripe === b.stripe && a.sticker === b.sticker && a.horn === b.horn;

export function GarageScreen() {
  const { repo, sfx } = useServices();
  const { carName, carNumber } = settings.value;
  const current = garage.value;
  const { stripeColor, sticker } = carLook(current);
  // Saves run one after another, so the last tap is the one that stays stored.
  const saving = useRef<Promise<void>>(Promise.resolve());

  const playHorn = (hornId: string) => {
    // iOS lets audio start only from a gesture (architecture §11.6).
    sfx.unlock();
    void sfx.play(hornSound(hornId)).catch(() => {});
  };

  const apply = (next: Garage) => {
    if (sameGarage(next, garage.value)) return;
    garage.value = next;
    saving.current = saving.current
      .then(() => repo.saveGarage(next))
      .catch((e: unknown) => console.error('[GarageScreen] saveGarage', e));
  };

  const tap = (tile: GarageTile) => {
    const now = garage.value;
    if (tile.kind === 'horn') {
      const next = selectReward(now, tile.id);
      apply(next);
      playHorn(next.horn);
    } else {
      apply(tile.reward ? selectReward(now, tile.id) : clearSlot(now, tile.kind));
    }
  };

  return (
    <section
      class="garage"
      data-testid="garage-screen"
      aria-label={strings.garage.screen}
      onContextMenu={preventContextMenu}
    >
      <div class="garage__stage">
        <GarageBackdrop class="garage__bg" />
        <button
          type="button"
          class="garage__car"
          data-testid="garage-car"
          data-horn={current.horn}
          aria-label={strings.garage.car(carName)}
          onClick={() => playHorn(garage.value.horn)}
        >
          <Car
            state="idle"
            number={carNumber}
            name={carName}
            stripeColor={stripeColor}
            sticker={sticker}
          />
        </button>
      </div>
      <div class="garage__back">
        <BackButton />
      </div>
      <div class="garage__items">
        {garageGroups(current).map((group) => (
          <ul
            key={group.kind}
            class="garage__group"
            data-testid={`garage-group-${group.kind}`}
            aria-label={GROUP_LABELS[group.kind]}
          >
            {group.tiles.map((tile) => (
              <li key={tile.id} class="garage__cell">
                <button
                  type="button"
                  class="garage__tile"
                  data-testid={`garage-item-${tile.id}`}
                  data-kind={tile.kind}
                  data-selected={String(tile.selected)}
                  aria-pressed={tile.selected}
                  aria-label={tileLabel(tile)}
                  onClick={() => tap(tile)}
                >
                  <TileArt tile={tile} carNumber={carNumber} />
                </button>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </section>
  );
}
