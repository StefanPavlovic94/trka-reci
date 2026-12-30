// Parent menu (#/roditelj, PRD §3.4, architecture §10): links to the parent screens and "Nazad na
// igru", which ends the parent session and goes back to the child home screen.
import { HOME_HASH, navigate } from '../../../app/router';
import { parentSession } from '../../../app/state';
import { strings } from '../../strings';
import './ParentHome.css';

const MENU = [
  { hash: '#/roditelj/nivoi', label: strings.parent.levels },
  { hash: '#/roditelj/podesavanja', label: strings.parent.settings },
  { hash: '#/roditelj/napredak', label: strings.parent.progress },
  { hash: '#/roditelj/backup', label: strings.parent.backup },
  { hash: '#/roditelj/o-igri', label: strings.parent.about },
] as const;

function backToGame() {
  parentSession.value = false;
  navigate(HOME_HASH);
}

export function ParentHome() {
  return (
    <section class="parent-home" data-testid="parent-home" aria-labelledby="parent-home-title">
      <h1 id="parent-home-title" class="parent-home__title">
        {strings.parent.title}
      </h1>
      <nav aria-label={strings.parent.menu}>
        <ul class="parent-home__menu">
          {MENU.map((item) => (
            <li key={item.hash}>
              <a class="parent-home__item" href={item.hash}>
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <button type="button" class="parent-home__back" onClick={backToGame}>
        {strings.parent.backToGame}
      </button>
    </section>
  );
}
