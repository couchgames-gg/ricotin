/** What one tank module hands to shapes.ts: everything in real metres */
import type { Piece, TankShape } from './kit';
import type { Deck } from './shape-parts';
import type { Way, Wheel } from './shape-track';

export interface Model {
  hull: Piece;
  turret: Piece;
  gun: Piece;
  turretAt: number;
  wheels: Wheel[];
  link: Piece;
  /** Length of one link: their number follows from the way around */
  pitch: number;
  trackAt: number;
  way: Way;
  muzzle: number;
  muzzleY: number;
  /** Where the flag of the team lies on the rear deck */
  deck: Deck;
  facts: TankShape['facts'];
}
