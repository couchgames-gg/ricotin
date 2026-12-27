/**
 * Makes the picture of the game: in 3D where the browser can do it well, otherwise the flat one of flat.ts.
 * three.js is only loaded when the 3D picture is made.
 *
 * The caller has to go on with stage.element, not with the canvas it has passed in: a canvas only ever has one kind of context,
 * so when the 3D picture fails after it has taken the canvas, a fresh copy takes its place in the page. Listeners on the old one
 * do not move along.
 */
import type { Frame } from '../core/frame';
import { FlatStage } from './flat';
import type { Room } from './parts';
import type { Stage3D } from './stage';

export type AnyStage = {
  /** Of the players by seat. Can change at any time. */
  colors: readonly string[];
  /** Pixels at the edges that belong to something else */
  room: () => Room;
  /** Seats whose aim is shown as a dotted line, all if it is null */
  aims: ReadonlySet<number> | null;
  push(f: Frame, now: number): void;
  draw(now: number): void;
  /** From pixels of the page to the table */
  toDesk(x: number, y: number): { x: number; y: number };
  /** From the table to pixels of the page */
  toScreen(column: number, row: number, height?: number): { x: number; y: number };
  /** Roughly how many CSS pixels one tile has */
  tileSize(): number;
  dispose(): void;
  /** The canvas it draws on */
  readonly element: HTMLCanvasElement;
  readonly flat: boolean;
};

/** Asked on a canvas of its own, so that the real one stays free */
function webgl(force: boolean): boolean {
  const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: !force });
  g?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!g;
}

export async function makeStage(canvas: HTMLCanvasElement, colors: readonly string[], room?: () => Room, options: { flat?: boolean } = {}): Promise<AnyStage | Stage3D & AnyStage> {
  let target = canvas;
  if (!options.flat) {
    try {
      if (webgl(new URLSearchParams(location.search).has('3d'))) {
        const { Stage3D } = await import('./stage');
        const stage = new Stage3D(canvas, colors, room);
        await stage.prepare();
        return Object.assign(stage, { element: canvas, flat: false });
      }
    } catch (error) {
      console.warn('No 3D picture:', error);
      // Taken by WebGL already: there is no 2D context to be had from it any more
      if (!canvas.getContext('2d', { alpha: false })) {
        target = canvas.cloneNode(false) as HTMLCanvasElement;
        canvas.replaceWith(target);
      }
    }
  }
  return new FlatStage(target, colors, room);
}
