/**
 * What the parts of the 3D picture have in common. The table lies in the x/z plane, one tile is 1: x is the column, z the row, y is up.
 * An angle a of the rules points to (cos a, sin a) in x/z, so a model that looks along +x gets rotation.y = -a.
 */
import type { Object3D, Texture } from 'three';
import type { Frame } from '../core/frame';

/** How far the camera leans away from looking straight down, and its angle of view, both in degrees */
export const TILT = 30, VIEW = 24;
/** Border around the tiles, and how high blocks and stacks stand. Low enough to see a tank behind them. */
export const EDGE = 0.55, HEIGHT = 0.55;

/** Pixels at the edges of the picture that belong to something else */
export interface Room { left: number; right: number; top: number; bottom: number }

/** One tank right now, between two frames */
export interface Pose {
  id: number;
  /** Index into KIND_IDS, or -1 - seat for a player */
  who: number;
  x: number; z: number; hull: number; horn: number;
  /** One that nobody sees: no model and no shadow, but its way is drawn */
  hidden: boolean;
}
/** One picture. k: how far it is from prev to frame, 0 to 1. dt: seconds since the last picture, 0 while the game is paused. */
export interface Moment { frame: Frame; prev: Frame; k: number; dt: number; time: number; poses: readonly Pose[] }

/** What a part may ask or tell the stage */
export interface Around {
  /** Of the players, by seat. Can change at any time. */
  colors(): readonly string[];
  /** Seats whose aim is shown, all if it is null */
  aims(): ReadonlySet<number> | null;
  /** Shakes the camera for so many seconds */
  shake(seconds: number): void;
  /** Weak devices: fewer pieces, no shadows. Can change while it runs. */
  low(): boolean;
  /** Takes a picture to the graphics card now, so that nothing waits for it when it is first seen */
  ready?(picture: Texture): void;
}
export interface Part {
  readonly group: Object3D;
  /** Every frame exactly once, with its events. clean: another desk begins, nothing from before lies on it. */
  push(frame: Frame, clean: boolean): void;
  update(m: Moment): void;
  dispose(): void;
}
export type MakePart = (around: Around) => Part;
