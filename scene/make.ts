/** Makes the picture of the game. three.js is only loaded here, when the picture is made. */
import type { Frame } from '../core/frame';
import { BlindStage, blind } from './blind';
import type { Room } from './parts';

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
};

/** Asked on a canvas of its own, so that the real one stays free */
function webgl(): boolean {
  const g = document.createElement('canvas').getContext('webgl2');
  g?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!g;
}

/** null: the browser has no WebGL 2, or the picture cannot be made */
export async function makeStage(canvas: HTMLCanvasElement, colors: readonly string[], room?: () => Room): Promise<AnyStage | null> {
  if (blind) return new BlindStage(canvas, colors, room);
  if (!webgl()) return null;
  try {
    const { Stage3D } = await import('./stage');
    const stage = new Stage3D(canvas, colors, room);
    await stage.prepare();
    return Object.assign(stage, { element: canvas });
  } catch (error) {
    console.warn('No 3D picture:', error);
    return null;
  }
}
