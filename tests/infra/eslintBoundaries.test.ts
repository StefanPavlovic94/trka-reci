import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { repoRoot } from './repoRoot';

const eslint = new ESLint({ cwd: repoRoot });

async function restrictedImportErrors(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages
    .filter((m) => m.ruleId === 'no-restricted-imports' && m.severity === 2)
    .map((m) => m.message);
}

describe('ESLint layer boundary for src/core', () => {
  it.each([
    ['../ui/strings', 'src/core/matching/matcher.ts'],
    ['../../ui/components/Car', 'src/core/race/raceMachine.ts'],
    ['../platform/ports', 'src/core/model.ts'],
    ['../storage/repository', 'src/core/model.ts'],
    ['../game/raceController', 'src/core/model.ts'],
    ['../app/state', 'src/core/model.ts'],
  ])('reports an error when core imports %s', async (source, filePath) => {
    const errors = await restrictedImportErrors(
      filePath,
      `import { x } from '${source}';\nexport const y = x;\n`,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('src/core is pure logic');
  });

  it('reports type-only imports from ui as well', async () => {
    const errors = await restrictedImportErrors(
      'src/core/model.ts',
      `import type { X } from '../ui/types';\nexport type Y = X;\n`,
    );
    expect(errors).toHaveLength(1);
  });

  it('allows core to import other core modules', async () => {
    const errors = await restrictedImportErrors(
      'src/core/matching/matcher.ts',
      `import { normalize } from '../text/normalize';\nexport const n = normalize;\n`,
    );
    expect(errors).toEqual([]);
  });

  it('does not restrict other layers from importing ui or core', async () => {
    const errors = await restrictedImportErrors(
      'src/ui/screens/HomeScreen.tsx',
      `import { x } from '../../core/model';\nimport { y } from '../components/Car';\nexport const z = [x, y];\n`,
    );
    expect(errors).toEqual([]);
  });
});
