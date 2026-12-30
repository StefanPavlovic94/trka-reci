import { useEffect } from 'preact/hooks';
import '../ui/theme.css';
import './app.css';
import { HomeScreen } from '../ui/screens/HomeScreen';
import { RaceScreen } from '../ui/screens/RaceScreen';
import { GarageScreen } from '../ui/screens/GarageScreen';
import { PlaceholderScreen } from '../ui/screens/PlaceholderScreen';
import { ParentHome } from '../ui/screens/parent/ParentHome';
import { LevelsScreen } from '../ui/screens/parent/LevelsScreen';
import { LevelWordsScreen } from '../ui/screens/parent/LevelWordsScreen';
import { WordEditor } from '../ui/screens/parent/WordEditor';
import { SettingsScreen } from '../ui/screens/parent/SettingsScreen';
import { AboutScreen } from '../ui/screens/parent/AboutScreen';
import { ProgressScreen } from '../ui/screens/parent/ProgressScreen';
import {
  HOME_HASH,
  PARENT_HOME_HASH,
  isHomeHash,
  isParentRoute,
  navigate,
  useRoute,
  type Route,
} from './router';
import { parentSession } from './state';

const HOME: Route = { name: 'home' };

/** Route → screen. Screens that do not exist yet render a temporary placeholder. */
function screenFor(route: Route) {
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'race':
      // A new screen (and race) for every level.
      return <RaceScreen key={route.levelId} levelId={route.levelId} />;
    case 'garage':
      return <GarageScreen />;
    case 'parentHome':
      return <ParentHome />;
    case 'parentLevels':
      return <LevelsScreen />;
    case 'parentLevelWords':
      return <LevelWordsScreen key={route.levelId} levelId={route.levelId} />;
    case 'wordNew':
      return <WordEditor key={`new-${route.levelId}`} levelId={route.levelId} />;
    case 'wordEdit':
      return <WordEditor key={`edit-${route.wordId}`} wordId={route.wordId} />;
    case 'parentSettings':
      return <SettingsScreen />;
    case 'parentProgress':
      return <ProgressScreen />;
    case 'parentAbout':
      return <AboutScreen />;
    default:
      // Parent screens not built yet (backup) go back to the parent menu.
      return (
        <PlaceholderScreen
          name={route.name}
          backTo={isParentRoute(route) ? PARENT_HOME_HASH : HOME_HASH}
        />
      );
  }
}

export function App() {
  const parsed = useRoute();
  // Guard (architecture §10): every #/roditelj* route needs the parent session; otherwise home.
  const route = isParentRoute(parsed) && !parentSession.value ? HOME : parsed;

  useEffect(() => {
    // Leaving the parent area for a child route (also by the back gesture) ends the parent session,
    // so going forward again needs the hold and the PIN.
    if (!isParentRoute(parsed)) parentSession.value = false;
  }, [parsed]);

  // Unknown and guarded routes render home; also normalize the address bar to `#/` (no history entry).
  useEffect(() => {
    if (route.name === 'home' && !isHomeHash(window.location.hash)) {
      navigate(HOME_HASH, { replace: true });
    }
    // `parsed` too: moving between two guarded routes keeps `route` the same (HOME).
  }, [route, parsed]);

  return (
    <main class="app" data-testid="app-shell" data-route={route.name}>
      {screenFor(route)}
    </main>
  );
}
