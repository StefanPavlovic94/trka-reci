// Seeded pseudo-random number generator (architecture §9.1, §14: randomness is passed in).

/** A source of random numbers in [0, 1), like `Math.random`. */
export type Rng = () => number;

/**
 * mulberry32: small, fast, deterministic 32-bit PRNG.
 * The same seed always produces the same sequence of numbers in [0, 1).
 */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random integer in [0, n) drawn from `rng` (n ≥ 1). */
export function randomInt(rng: Rng, n: number): number {
  // Clamp guards against an rng that (incorrectly) returns exactly 1.
  return Math.min(n - 1, Math.floor(rng() * n));
}

/** Returns a new array with the items in random order (Fisher–Yates). */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}
