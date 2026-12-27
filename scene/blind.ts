/**
 * A picture that shows nothing, for the browser tests (?blind in the address): without a graphics card 3D takes a second for
 * each picture, and most tests are about the game and its menus. It only knows where the table would be, seen from above.
 */
import { COLS, ROWS } from '../core/map';
import type { Room } from './parts';

export const blind = new URLSearchParams(location.search).has('blind');

export class BlindStage {
  aims: ReadonlySet<number> | null = null;
  constructor(readonly element: HTMLCanvasElement, public colors: readonly string[], public room: () => Room = () => ({ left: 0, right: 0, top: 0, bottom: 0 })) {}
  push(): void {}
  draw(): void {}
  dispose(): void {}
  toDesk(x: number, y: number): { x: number; y: number } {
    const { s, ox, oy } = this.place();
    return { x: (x - ox) / s, y: (y - oy) / s };
  }
  toScreen(column: number, row: number): { x: number; y: number } {
    const { s, ox, oy } = this.place();
    return { x: ox + column * s, y: oy + row * s };
  }
  tileSize(): number { return this.place().s; }

  private place(): { s: number; ox: number; oy: number } {
    const r = this.room(), w = innerWidth - r.left - r.right, h = innerHeight - r.top - r.bottom, s = Math.min(w / COLS, h / ROWS);
    return { s, ox: r.left + (w - COLS * s) / 2, oy: r.top + (h - ROWS * s) / 2 };
  }
}
