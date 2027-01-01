/**
 * Which paper map lies on the table, and the one that comes next. That one is drawn while the page between two missions is up, a piece
 * with every picture, and is on the graphics card before it is needed. None is drawn twice: a new try has the same one.
 */
import type { CanvasTexture } from 'three';
import { drawn } from '../core/campaign/index';
import type { Frame } from '../core/frame';
import { landKey, landOf } from './land';
import { heightOf, paintMap, paintWear } from './setting-table-map';
import { canvasTexture, sheet, type Kept } from './setting-util';

interface Side { canvas: HTMLCanvasElement; texture: CanvasTexture; key: string; /** What is still to be drawn, null once all of it is */ work: Generator<void, void, void> | null }
/** Seconds after a mission is won until the next map is begun: by then everything has burst */
const REST = 1;

/** The mission that comes after this frame, as far as it can be known: beyond the drawn ones it is made by chance, and so is the next map of a battle */
export function nextKey(f: Frame): string | null {
  const between = f.phase === 'pick' || (f.phase === 'clear' && f.t >= REST);
  return !f.battle && between && f.mission < f.last && drawn(f.mission + 1, 1) ? String(f.mission + 1) : null;
}

export class Sheets {
  /** How many have been begun, for the tests */
  drawn = 0;
  private readonly wear: HTMLCanvasElement;
  private readonly sides: [Side, Side];
  private up = 0;

  /** show: puts it on the table. ready: takes it to the graphics card. */
  constructor(px: number, kept: Kept, private readonly show: (t: CanvasTexture) => void, private readonly ready: (t: CanvasTexture) => void) {
    this.wear = paintWear(px);
    const side = (): Side => { const { canvas } = sheet(px, heightOf(px)); return { canvas, texture: kept.keep(canvasTexture(canvas)), key: '', work: null }; };
    this.sides = [side(), side()];
    // Something has to lie there before the first mission
    this.begin(this.sides[0], '1');
    this.finish(this.sides[0]);
    show(this.sides[0].texture);
  }

  private begin(side: Side, key: string, grid?: string): void {
    const land = landOf(key, grid);
    if (!land) return;
    side.key = key;
    side.work = paintMap(side.canvas, land, this.wear);
    this.drawn++;
  }
  /** The next piece. Once it is the last one, the picture goes to the card. */
  private step(side: Side): void {
    if (!side.work?.next().done) return;
    side.work = null;
    side.texture.needsUpdate = true;
    this.ready(side.texture);
  }
  private finish(side: Side): void { while (side.work) this.step(side); }

  push(f: Frame): void {
    const key = landKey(f), lies = this.sides[this.up]!, other = this.sides[1 - this.up]!;
    if (key !== null && key !== lies.key) {
      if (other.key !== key) this.begin(other, key, f.grid);
      if (other.key !== key) return;
      this.finish(other);
      this.up = 1 - this.up;
      this.show(other.texture);
      return;
    }
    const next = nextKey(f);
    if (next !== null && next !== other.key) this.begin(other, next);
  }
  update(): void { const other = this.sides[1 - this.up]!; if (other.work) this.step(other); }
}
