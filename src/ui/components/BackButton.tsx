import { navigate, HOME_HASH } from '../../app/router';
import { strings } from '../strings';
import { ArrowBackIcon } from './icons';
import './BackButton.css';

/** Big arrow back (no text), data-testid "back". Goes home unless another target is given. */
export function BackButton({ to = HOME_HASH }: { to?: string }) {
  return (
    <button
      type="button"
      class="back-button"
      data-testid="back"
      aria-label={strings.common.back}
      onClick={() => navigate(to)}
    >
      <ArrowBackIcon />
    </button>
  );
}
