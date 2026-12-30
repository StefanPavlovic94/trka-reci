// Small hash router (ADR-0002, architecture §10). Routes live after `#`, so a reload on any route
// is served by the same index.html on GitHub Pages and offline.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { LEVELS } from '../core/content/defaultContent';
import type { LevelId } from '../core/model';

export type Route =
  | { name: 'home' } // #/ (and every unknown route)
  | { name: 'race'; levelId: LevelId } // #/staza/:levelId
  | { name: 'garage' } // #/garaza
  | { name: 'parentHome' } // #/roditelj
  | { name: 'parentLevels' } // #/roditelj/nivoi
  | { name: 'parentLevelWords'; levelId: LevelId } // #/roditelj/nivoi/:levelId
  | { name: 'wordNew'; levelId: LevelId } // #/roditelj/nivoi/:levelId/nova
  | { name: 'wordEdit'; wordId: string } // #/roditelj/rec/:wordId
  | { name: 'parentSettings' } // #/roditelj/podesavanja
  | { name: 'parentProgress' } // #/roditelj/napredak
  | { name: 'parentBackup' } // #/roditelj/backup
  | { name: 'parentAbout' }; // #/roditelj/o-igri

export type RouteName = Route['name'];

/** Canonical hash of the home screen. */
export const HOME_HASH = '#/';

/** Hash of the parent menu (ParentHome). */
export const PARENT_HOME_HASH = '#/roditelj';

const HOME: Route = { name: 'home' };

const PARENT_ROUTE_NAMES: ReadonlySet<RouteName> = new Set<RouteName>([
  'parentHome',
  'parentLevels',
  'parentLevelWords',
  'wordNew',
  'wordEdit',
  'parentSettings',
  'parentProgress',
  'parentBackup',
  'parentAbout',
]);

/** True for every `#/roditelj*` route (they need the parent session, architecture §10). */
export function isParentRoute(route: Route): boolean {
  return PARENT_ROUTE_NAMES.has(route.name);
}

const PARENT_PAGES: Readonly<Record<string, Route>> = {
  podesavanja: { name: 'parentSettings' },
  napredak: { name: 'parentProgress' },
  backup: { name: 'parentBackup' },
  'o-igri': { name: 'parentAbout' },
};

function toLevelId(segment: string | undefined): LevelId | undefined {
  return LEVELS.find((l) => l.id === segment)?.id;
}

function decode(segment: string): string | undefined {
  try {
    return decodeURIComponent(segment);
  } catch {
    return undefined;
  }
}

function parseParentRoute(rest: string[]): Route | undefined {
  const [page, param, extra] = rest;
  if (page === undefined) return { name: 'parentHome' };
  if (page === 'nivoi') {
    if (param === undefined) return { name: 'parentLevels' };
    const levelId = toLevelId(param);
    if (!levelId) return undefined;
    if (extra === undefined) return { name: 'parentLevelWords', levelId };
    if (extra === 'nova' && rest.length === 3) return { name: 'wordNew', levelId };
    return undefined;
  }
  if (page === 'rec') {
    if (param === undefined || rest.length !== 2) return undefined;
    const wordId = decode(param);
    return wordId ? { name: 'wordEdit', wordId } : undefined;
  }
  return rest.length === 1 && Object.hasOwn(PARENT_PAGES, page)
    ? { ...PARENT_PAGES[page] }
    : undefined;
}

/**
 * Pure: maps `location.hash` (with or without the leading `#`) to a route.
 * Unknown routes and invalid level ids map to home.
 */
export function parseRoute(hash: string): Route {
  const path = hash.startsWith('#') ? hash.slice(1) : hash;
  const segments = path.split('/').filter((s) => s !== '');
  const [head, ...rest] = segments;
  let route: Route | undefined;
  if (head === undefined) {
    route = HOME;
  } else if (head === 'staza') {
    const levelId = rest.length === 1 ? toLevelId(rest[0]) : undefined;
    route = levelId ? { name: 'race', levelId } : undefined;
  } else if (head === 'garaza') {
    route = rest.length === 0 ? { name: 'garage' } : undefined;
  } else if (head === 'roditelj') {
    route = parseParentRoute(rest);
  }
  return route ? { ...route } : { ...HOME };
}

/** True for hashes that already show home canonically (`''`, `#`, `#/`). */
export function isHomeHash(hash: string): boolean {
  return hash === '' || hash === '#' || hash === HOME_HASH;
}

/**
 * Goes to `path` (`'#/staza/l1'` or `'/staza/l1'`). With `replace`, the current history entry is
 * replaced (used to normalize unknown routes) and a `hashchange` is dispatched so listeners update.
 */
export function navigate(path: string, options: { replace?: boolean } = {}): void {
  const hash = path.startsWith('#') ? path : `#${path}`;
  if (options.replace) {
    window.history.replaceState(window.history.state, '', hash);
    window.dispatchEvent(new Event('hashchange'));
    return;
  }
  if (window.location.hash !== hash) window.location.hash = hash;
}

/** Current route; re-renders on every `hashchange`. */
export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    update(); // the hash may have changed between the first render and this effect
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return useMemo(() => parseRoute(hash), [hash]);
}
