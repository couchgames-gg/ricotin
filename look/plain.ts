/** What the flat picture and the page need of the table picture as well: kept free of three.js, which is only loaded for 3D */
import type { Frame } from '../core/frame';

/** Where the `i`th of `n` places of a ring sits, clockwise from the top of the screen */
export const placeAngle = (i: number, n: number): number => -Math.PI / 2 + ((i + 0.5) * Math.PI * 2) / n;

/** So many seconds before the field closes it is announced */
export const WARNING = 8;
/** Seconds until it closes while that is announced, otherwise 0 */
export function warning(f: Frame): number {
  const b = f.battle;
  return b && f.phase === 'play' && b.close <= 0 && b.left > 0 && b.left <= WARNING ? b.left : 0;
}
