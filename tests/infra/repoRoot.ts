import { fileURLToPath } from 'node:url';

/** Absolute path of the repository root (tests/infra/ → ../../). */
export const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
