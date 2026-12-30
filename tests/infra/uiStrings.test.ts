import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { repoRoot } from './repoRoot';

/**
 * Every interface text comes from src/ui/strings.ts (T-039, architecture §1.1, §14): no Serbian string
 * literals in .tsx files. Test files (*.test.tsx) are not scanned — they may query by the Serbian
 * aria-labels. The scan uses the TypeScript AST and flags:
 * - JSX text with letters (`<p>Sačuvaj</p>`);
 * - string/template literals with letters in user-visible JSX attributes (aria-label, title, alt,
 *   placeholder, label, …) and as JSX children (`{'Sačuvaj'}`);
 * - any other string/template literal that reads like interface text: Serbian Latin diacritics
 *   (č ć š ž đ), Cyrillic, or a sentence (capital letter, then words separated by spaces).
 */

/** User-visible JSX attributes (their values are read or shown to the user). */
const TEXT_ATTRIBUTES = new Set([
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'title',
  'alt',
  'placeholder',
  'label',
]);

const LETTER = /\p{L}/u;
const LOGICAL = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
]);
const SERBIAN_OR_CYRILLIC = /[čćšžđČĆŠŽĐ\p{Script=Cyrillic}]/u;
/** "Nazad na igru", "Ime auta" — a capital letter followed by words separated by spaces. */
const SENTENCE = /^\p{Lu}\p{Ll}+(?:[ ,]+\p{L}+)+[.!?…:]?$/u;

/**
 * Literals that may stay in .tsx files, with the reason (file relative to the repo root, exact text).
 * Keep it empty unless a literal truly is not interface text.
 */
const ALLOWLIST: readonly { file: string; text: string; reason: string }[] = [];

interface Finding {
  line: number;
  text: string;
  kind: 'jsx-text' | 'jsx-attribute' | 'jsx-child' | 'literal';
}

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node))
    return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' ');
  return null;
}

/** Finds interface texts written directly in a .tsx source (see the header comment). */
function findInlineTexts(source: string, fileName = 'file.tsx'): Finding[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const findings: Finding[] = [];
  const report = (node: ts.Node, text: string, kind: Finding['kind']) =>
    findings.push({
      line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
      text: text.trim(),
      kind,
    });

  const visit = (node: ts.Node, context: 'attribute' | 'child' | null) => {
    if (ts.isJsxText(node)) {
      if (LETTER.test(node.text)) report(node, node.text, 'jsx-text');
      return;
    }
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(sf);
      const visible = TEXT_ATTRIBUTES.has(name);
      if (node.initializer) visit(node.initializer, visible ? 'attribute' : null);
      return;
    }
    if (ts.isJsxExpression(node) && node.parent && !ts.isJsxAttribute(node.parent)) {
      if (node.expression) visit(node.expression, 'child');
      return;
    }
    const text = literalText(node);
    if (text !== null) {
      // Import paths and other module specifiers are not interface text.
      if (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent)) return;
      if (context === 'attribute' && LETTER.test(text)) report(node, text, 'jsx-attribute');
      else if (context === 'child' && LETTER.test(text)) report(node, text, 'jsx-child');
      else if (SERBIAN_OR_CYRILLIC.test(text) || SENTENCE.test(text.trim()))
        report(node, text, 'literal');
      // Expressions inside a template (`${strings.x}`) are scanned in the same context.
      if (ts.isTemplateExpression(node))
        node.templateSpans.forEach((s) => visit(s.expression, context));
      return;
    }
    // The rendered branches keep the context (`{ok ? 'x' : 'y'}`, `{ok && 'x'}`, `{a ?? 'x'}`);
    // a condition or a comparison (`phase !== 'finished'`) is not rendered.
    if (ts.isConditionalExpression(node)) {
      visit(node.condition, null);
      visit(node.whenTrue, context);
      visit(node.whenFalse, context);
      return;
    }
    if (ts.isBinaryExpression(node) && LOGICAL.has(node.operatorToken.kind)) {
      visit(node.left, context);
      visit(node.right, context);
      return;
    }
    const keep = ts.isParenthesizedExpression(node) || ts.isJsxExpression(node);
    ts.forEachChild(node, (child) => visit(child, keep ? context : null));
  };
  visit(sf, null);
  return findings;
}

/** Source files with `ext` under `dir` (recursively), without tests (*.test.*) and test contracts. */
function listSources(dir: string, ext: '.ts' | '.tsx'): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return listSources(path, ext);
    return path.endsWith(ext) && !/\.(test|contract)\.tsx?$/.test(path) ? [path] : [];
  });
}

describe('interface texts come from src/ui/strings.ts', () => {
  it('<html lang="sr-Latn-RS">', () => {
    const html = readFileSync(join(repoRoot, 'index.html'), 'utf8');
    expect(html).toMatch(/<html\s+lang="sr-Latn-RS"\s*>/);
  });

  it('strings.ts exists and holds the Serbian texts', () => {
    const strings = readFileSync(join(repoRoot, 'src/ui/strings.ts'), 'utf8');
    expect(strings).toMatch(SERBIAN_OR_CYRILLIC);
  });

  it('no .tsx file in src/ (except tests) writes interface text directly', () => {
    const files = listSources(join(repoRoot, 'src'), '.tsx');
    expect(files.length).toBeGreaterThan(20);
    const offenders = files.flatMap((path) => {
      const file = relative(repoRoot, path).split('\\').join('/');
      return findInlineTexts(readFileSync(path, 'utf8'), file)
        .filter((f) => !ALLOWLIST.some((a) => a.file === file && a.text === f.text))
        .map((f) => `${file}:${f.line} [${f.kind}] ${JSON.stringify(f.text)}`);
    });
    expect(offenders).toEqual([]);
  });

  it('no ui/ or app/ .ts module (except strings.ts) holds interface text either', () => {
    // core/ keeps its own Serbian messages on purpose (BACKUP_ERRORS, GTB_ERRORS, default words):
    // core must not import ui/strings.ts (architecture §12). game/ and platform/ only throw internal
    // (English) errors that are never shown.
    const files = ['ui', 'app'].flatMap((dir) => listSources(join(repoRoot, 'src', dir), '.ts'));
    const offenders = files
      .filter((path) => !path.endsWith(join('ui', 'strings.ts')))
      .flatMap((path) => {
        const file = relative(repoRoot, path).split('\\').join('/');
        return findInlineTexts(readFileSync(path, 'utf8'), file).map(
          (f) => `${file}:${f.line} [${f.kind}] ${JSON.stringify(f.text)}`,
        );
      });
    expect(offenders).toEqual([]);
  });

  it('every allowlisted literal still exists (no stale entries)', () => {
    for (const entry of ALLOWLIST) {
      const source = readFileSync(join(repoRoot, entry.file), 'utf8');
      expect(findInlineTexts(source, entry.file).map((f) => f.text)).toContain(entry.text);
    }
  });

  describe('the scanner', () => {
    const texts = (source: string) => findInlineTexts(source).map((f) => `${f.kind}:${f.text}`);

    it('flags JSX text, visible attributes, JSX children and Serbian literals', () => {
      const source = `
        const msg = 'Greška pri čuvanju';
        const title = \`Nivo \${n}\`;
        export function A({ ok }: { ok: boolean }) {
          return (
            <section aria-label="Početni ekran" title={ok ? 'Gotovo' : 'Čekam'}>
              <p>Sačuvaj</p>
              {'Otkaži'}
              <input placeholder={\`Unesite \${x}\`} />
              <img alt="Slika reči" />
              <span>{ok && 'Nazad'}</span>
            </section>
          );
        }`;
      expect(texts(source)).toEqual([
        'literal:Greška pri čuvanju',
        'jsx-attribute:Početni ekran',
        'jsx-attribute:Gotovo',
        'jsx-attribute:Čekam',
        'jsx-text:Sačuvaj',
        'jsx-child:Otkaži',
        'jsx-attribute:Unesite',
        'jsx-attribute:Slika reči',
        'jsx-child:Nazad',
      ]);
      // A template without diacritics outside JSX is not flagged (ids, test ids, paths).
      expect(texts(source)).not.toContain('literal:Nivo');
    });

    it('flags a plain sentence and Cyrillic, but not code-like strings', () => {
      const source = `
        const a = 'Nazad na igru';
        const b = 'Пример';
        const c = 'level-card';
        const d = '[GarageScreen] saveGarage';
        const e = \`#/staza/\${id}\`;
        const f = 'translate(80 54)';
        const g = 'M16 80 C46 80';
        import x from './Styles.css';
        export const C = () => (
          <div class="home__car" data-testid="home-car" role="img" aria-label={strings.home.car(n)}>
            <svg viewBox="0 0 10 10">
              <text>{number}</text>
            </svg>
            {'🚗'} 7
            {phase !== 'finished' && <b />}
            {kind === 'emoji' ? image.emoji : MISSING}
          </div>
        );`;
      expect(texts(source)).toEqual(['literal:Nazad na igru', 'literal:Пример']);
    });
  });
});
