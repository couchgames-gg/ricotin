/** Small deterministic random generator (mulberry32, from Rotbox). The state is one number inside of the world, so everything stays plain JSON. */
export interface Dice { rng: number }

export function next(d: Dice): number {
  d.rng = (d.rng + 0x6d2b79f5) >>> 0;
  let t = d.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const range = (d: Dice, a: number, b: number): number => a + (b - a) * next(d);
export const pick = <T>(d: Dice, list: readonly T[]): T => list[Math.floor(next(d) * list.length)]!;
