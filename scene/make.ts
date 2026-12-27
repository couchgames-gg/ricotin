/**
 * Makes the picture of the game: in 3D where the browser can do it well, otherwise the flat one of core/draw.ts.
 * three.js is only loaded when the 3D picture is made.
 *
 * The caller has to go on with stage.element, not with the canvas it has passed in: a canvas only ever has one kind of context,
 * so when the 3D picture fails after it has taken the canvas, a fresh copy takes its place in the page. Listeners on the old one
 * do not move along.
 */
import { Stage, type Room } from '../core/draw';
import { COLS, ROWS } from '../core/map';
import { EDGE, HEIGHT } from './parts';
import type { Stage3D } from './stage';

export type AnyStage = Pick<Stage, 'colors' | 'room' | 'aims' | 'push' | 'draw' | 'toDesk'> & {
  /** From the desk to pixels of the page */
  toScreen(column: number, row: number, height?: number): { x: number; y: number };
  /** Roughly how many CSS pixels one tile has */
  tileSize(): number;
  dispose(): void;
  /** The canvas it draws on */
  readonly element: HTMLCanvasElement;
  readonly flat: boolean;
};

/** How far the flat picture lifts the top of a book */
const LIFT = 0.36;

class FlatStage extends Stage implements AnyStage {
  readonly flat = true;
  constructor(readonly element: HTMLCanvasElement, colors: readonly string[], room?: () => Room) { super(element, colors, room); }
  /** The same formulas as Stage.fit, in CSS pixels */
  private place(): { s: number; ox: number; oy: number } {
    const e = this.room(), w = this.element.clientWidth - e.left - e.right, h = this.element.clientHeight - e.top - e.bottom;
    const s = Math.max(1 / Math.min(2, window.devicePixelRatio || 1), Math.min(w / (COLS + 2 * EDGE + 0.2), h / (ROWS + 2 * EDGE + 0.2)));
    return { s, ox: e.left + (w - COLS * s) / 2, oy: e.top + (h - ROWS * s) / 2 };
  }
  toScreen(column: number, row: number, height = 0): { x: number; y: number } {
    const { s, ox, oy } = this.place(), box = this.element.getBoundingClientRect();
    return { x: box.left + ox + column * s, y: box.top + oy + (row - (height * LIFT) / HEIGHT) * s };
  }
  tileSize(): number { return this.place().s; }
  dispose(): void {}
}

/** Asked on a canvas of its own, so that the real one stays free */
function webgl(force: boolean): boolean {
  const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: !force });
  g?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!g;
}

export async function makeStage(canvas: HTMLCanvasElement, colors: readonly string[], room?: () => Room, options: { flat?: boolean } = {}): Promise<Stage & AnyStage | Stage3D & AnyStage> {
  let target = canvas;
  if (!options.flat) {
    try {
      if (webgl(new URLSearchParams(location.search).has('3d'))) {
        const { Stage3D } = await import('./stage');
        return Object.assign(new Stage3D(canvas, colors, room), { element: canvas, flat: false });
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
