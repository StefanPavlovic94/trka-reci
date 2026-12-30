// "O igri" in the parent area (#/roditelj/o-igri, PRD §1 and §3.4, architecture §10): a short guide
// for the parent (how the game is played, the thumb, voice recording, the gate and a forgotten PIN —
// ADR-0006, privacy) and the mandatory sentence that the game supplements the exercises and does not
// replace a speech therapist. Static text only (strings.ts); the car name comes from the settings.
import { PARENT_HOME_HASH } from '../../../app/router';
import { settings } from '../../../app/state';
import { DEFAULT_SETTINGS } from '../../../core/settings/settings';
import { BackButton } from '../../components/BackButton';
import { strings } from '../../strings';
import './parent.css';
import './AboutScreen.css';

const t = strings.parentAbout;

export function AboutScreen() {
  const sections = t.sections(settings.value.carName, DEFAULT_SETTINGS.pin);
  return (
    <section
      class="parent-screen parent-about"
      data-testid="parent-about"
      aria-labelledby="parent-about-title"
    >
      <header class="parent-screen__header">
        <BackButton to={PARENT_HOME_HASH} />
        <h1 id="parent-about-title" class="parent-screen__title">
          {t.title}
        </h1>
      </header>

      <div class="parent-about__notice">
        <p class="parent-about__notice-main">
          <strong>{t.notice}</strong>
        </p>
        <p class="parent-about__notice-more">{t.noticeMore}</p>
      </div>

      {sections.map((s) => (
        <section
          key={s.id}
          class="parent-about__section"
          aria-labelledby={`parent-about-${s.id}`}
          data-section={s.id}
        >
          <h2 id={`parent-about-${s.id}`} class="parent-about__subtitle">
            {s.title}
          </h2>
          {s.paragraphs.map((p, i) => (
            <p key={i} class="parent-about__text">
              {p}
            </p>
          ))}
        </section>
      ))}
    </section>
  );
}
