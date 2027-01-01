/** What the page needs of the table picture as well: kept free of three.js, which is only loaded for 3D */
import { CHAPTER } from '../core/campaign/index';
import type { Frame } from '../core/frame';

/** Where the `i`th of `n` places of a ring sits, clockwise from the top of the screen */
export const placeAngle = (i: number, n: number): number => -Math.PI / 2 + ((i + 0.5) * Math.PI * 2) / n;

/** The sign of the straight rocket beside a tank, seen from above: it stands upright, nose up, with its fins at the foot */
export const UPRIGHT: readonly (readonly [x: number, y: number])[] = [
  [0, -0.21], [0.075, -0.09], [0.075, 0.07], [0.155, 0.17], [0.155, 0.2], [0.05, 0.18], [-0.05, 0.18], [-0.155, 0.2], [-0.155, 0.17], [-0.075, 0.07], [-0.075, -0.09]];

/** The grenade of the launcher, upright: an egg with its neck and the lever beside it */
export const EGG: readonly (readonly [x: number, y: number])[] = [
  [-0.05, -0.2], [0.11, -0.2], [0.2, 0], [0.16, 0.02], [0.09, -0.14], [0.05, -0.14], [0.05, -0.08], [0.11, -0.03], [0.14, 0.06], [0.1, 0.16], [0, 0.21], [-0.1, 0.16], [-0.14, 0.06], [-0.11, -0.03], [-0.05, -0.08]];

/** The guided missile from above, nose along +x, in tiles */
export const MISSILE: readonly (readonly [x: number, y: number])[] = [
  [0.2, 0], [0.12, 0.055], [0.02, 0.055], [-0.07, 0.15], [-0.13, 0.15], [-0.1, 0.055], [-0.19, 0.075], [-0.19, -0.075], [-0.1, -0.055], [-0.13, -0.15], [-0.07, -0.15], [0.02, -0.055], [0.12, -0.055]];

/**
 * The round sign below a tank of a person with a rocket: how far below the middle of the tank, its radius, the width of the
 * ring that fills, and the seconds it flashes once it is ready. All lengths in tiles.
 */
export const LOAD = { z: 1.13, r: 0.29, band: 0.11, flash: 0.7 } as const;

/** So many seconds before the field closes it is announced */
export const WARNING = 8;
/** Seconds until it closes while that is announced, otherwise 0 */
export function warning(f: Frame): number {
  const b = f.battle;
  return b && f.phase === 'play' && b.close <= 0 && b.left > 0 && b.left <= WARNING ? b.left : 0;
}

/** Whether white is easier to read on it than black */
export function isDark(color: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(color.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18;
}

/** The countries the paper maps on the table show, one for each chapter. After the last mission they come again in the same order. */
export const REGIONS = ['farm', 'river', 'winter', 'coast'] as const;
export type Region = (typeof REGIONS)[number];
export const regionOf = (mission: number): Region => REGIONS[Math.floor((mission - 1) / CHAPTER) % REGIONS.length]!;
