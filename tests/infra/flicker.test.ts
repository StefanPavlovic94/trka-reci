import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from './repoRoot';

/**
 * PRD §6 / T-038: no flicker stronger than a gentle pulse. Every repeating CSS animation that changes
 * brightness or color must last at least 1 s per cycle (≤ 1 Hz). Scans every stylesheet in src/, so
 * new animations are covered too.
 */

function listCss(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return listCss(path);
    return extname(path) === '.css' ? [path] : [];
  });
}

const sheets = listCss(join(repoRoot, 'src')).map((path) => ({
  file: relative(repoRoot, path),
  css: readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
}));

/** Properties whose animation changes how bright or what color something looks. */
const BRIGHTNESS_PROPS =
  /^(opacity|fill|fill-opacity|stroke|stroke-opacity|color|background|background-color|filter|box-shadow|visibility)$/;

/** Body of `@keyframes name { … }` (balanced braces). */
function keyframeBodies(css: string): Map<string, string> {
  const bodies = new Map<string, string>();
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    let depth = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (depth > 0 && i < css.length) {
      if (css[i] === '{') depth++;
      if (css[i] === '}') depth--;
      i++;
    }
    bodies.set(m[1], css.slice(start, i - 1));
  }
  return bodies;
}

const keyframes = new Map<string, string>();
for (const sheet of sheets) {
  for (const [name, body] of keyframeBodies(sheet.css)) keyframes.set(name, body);
}

function changesBrightness(body: string): boolean {
  return [...body.matchAll(/([a-z-]+)\s*:/g)].some((m) => BRIGHTNESS_PROPS.test(m[1]));
}

/** Seconds of a CSS time token (`1.25s`, `400ms`), or null. */
function seconds(token: string): number | null {
  const m = /^(\d*\.?\d+)(ms|s)$/.exec(token);
  if (!m) return null;
  return m[2] === 'ms' ? Number(m[1]) / 1000 : Number(m[1]);
}

interface Animation {
  file: string;
  selector: string;
  name: string;
  duration: number;
  repeats: boolean;
}

/** Every `animation:` shorthand (comma-separated lists included, commas inside `cubic-bezier()` kept). */
function animations(): Animation[] {
  const found: Animation[] = [];
  for (const { file, css } of sheets) {
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = rule[1].trim();
      for (const decl of rule[2].matchAll(/(?:^|;)\s*animation\s*:\s*([^;]+)/g)) {
        for (const part of decl[1].split(/,(?![^(]*\))/)) {
          const tokens = part.trim().split(/\s+/);
          if (tokens[0] === 'none') continue;
          const name = tokens.find((t) => keyframes.has(t)) ?? '';
          const duration = tokens.map(seconds).find((s) => s !== null) ?? 0;
          const repeats = tokens.some(
            (t) => t === 'infinite' || (/^\d+$/.test(t) && Number(t) > 1),
          );
          found.push({ file, selector, name, duration, repeats });
        }
      }
    }
  }
  return found;
}

const all = animations();

describe('no flicker stronger than a gentle pulse (PRD §6, T-038)', () => {
  it('finds the stylesheets and their animations', () => {
    expect(sheets.length).toBeGreaterThan(5);
    expect(all.length).toBeGreaterThan(5);
  });

  it('animations use the `animation` shorthand only (so this scan sees all of them)', () => {
    for (const { file, css } of sheets) {
      expect(css, file).not.toMatch(/animation-(name|duration|iteration-count)\s*:/);
    }
  });

  it('every animation refers to a known @keyframes and has a duration', () => {
    for (const a of all) {
      expect(a.name, `${a.file} ${a.selector}`).not.toBe('');
      expect(a.duration, `${a.file} ${a.selector}`).toBeGreaterThan(0);
    }
  });

  it('repeating brightness/color animations last ≥ 1 s per cycle (≤ 1 Hz)', () => {
    const pulses = all.filter((a) => a.repeats && changesBrightness(keyframes.get(a.name) ?? ''));
    // The headlight pulse (listening), the trophy shine and the recording dot are such pulses.
    expect(pulses.map((a) => a.name)).toEqual(
      expect.arrayContaining(['car-pulse', 'trophy-shine', 'word-editor-rec']),
    );
    for (const a of pulses) {
      expect(a.duration, `${a.file} ${a.selector} (${a.name})`).toBeGreaterThanOrEqual(1);
    }
  });

  it("the pulse classes of the children's part last ≥ 1 s", () => {
    const duration = (selector: string) =>
      all.find((a) => a.selector.split(',').some((s) => s.trim() === selector))?.duration;
    expect(duration('.car__headlight--pulse')).toBeGreaterThanOrEqual(1);
    expect(duration('.trophy__shine')).toBeGreaterThanOrEqual(1);
  });

  it('the blink is a rare, short motion (not a brightness change)', () => {
    expect(changesBrightness(keyframes.get('car-blink') ?? '')).toBe(false);
  });
});
