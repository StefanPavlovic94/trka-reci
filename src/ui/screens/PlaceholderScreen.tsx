import { BackButton } from '../components/BackButton';
import { strings } from '../strings';
import './PlaceholderScreen.css';

/**
 * Temporary empty screen for routes whose screens are built in later tasks. No text (it is also
 * used for child screens); only a back arrow.
 */
export function PlaceholderScreen({ name }: { name: string }) {
  return (
    <section
      class="placeholder-screen"
      data-testid={`placeholder-${name}`}
      aria-label={strings.placeholder.screen}
    >
      <BackButton />
    </section>
  );
}
