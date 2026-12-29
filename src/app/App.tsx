import { useEffect } from 'preact/hooks';
import '../ui/theme.css';
import './app.css';
import { HomeScreen } from '../ui/screens/HomeScreen';
import { RaceScreen } from '../ui/screens/RaceScreen';
import { PlaceholderScreen } from '../ui/screens/PlaceholderScreen';
import { HOME_HASH, isHomeHash, navigate, useRoute, type Route } from './router';

/** Route → screen. Screens that do not exist yet render a temporary placeholder. */
function screenFor(route: Route) {
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'race':
      // A new screen (and race) for every level.
      return <RaceScreen key={route.levelId} levelId={route.levelId} />;
    default:
      // garage (T-029/T-030), parent screens (T-022+).
      return <PlaceholderScreen name={route.name} />;
  }
}

export function App() {
  const route = useRoute();

  // Unknown routes render home; also normalize the address bar to `#/` (without a history entry).
  useEffect(() => {
    if (route.name === 'home' && !isHomeHash(window.location.hash)) {
      navigate(HOME_HASH, { replace: true });
    }
  }, [route]);

  return (
    <main class="app" data-testid="app-shell" data-route={route.name}>
      {screenFor(route)}
    </main>
  );
}
