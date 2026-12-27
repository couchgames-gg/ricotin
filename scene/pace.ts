/**
 * Watches the time between two pictures and says when they have to get cheaper. Only ever downwards, so that nothing flips
 * back and forth, and if possible between two fights, so that nobody sees the picture jump.
 */

/** A picture that takes longer than this, in ms, is under 50 a second; a screen with 50 stays just below it */
const SLOW = 20.8;
/** So slow that waiting for the end of the fight would be worse than the jump */
const HOPELESS = 40;
/** Pictures are judged by the middle one of each stretch of so many ms, and so many slow ones in a row count */
const STRETCH = 1000, IN_A_ROW = 3;
/** After a step the pictures do not count for so long, in ms */
const SETTLE = 1500;

export class Pace {
  level = 0;
  private samples: number[] = [];
  private total = 0;
  private skip = SETTLE;
  private slow = 0;
  private pending = false;
  /** The median before the last step, to see whether it has helped */
  private before = 0;
  private done = false;

  constructor(private readonly most: number) {}

  /** ms: since the last picture, 0 while nothing moves. quiet: no fight is going on. True when the level has just risen. */
  feed(ms: number, quiet: boolean): boolean {
    if (ms > 0 && ms <= 250) this.judge(ms);
    if (!this.pending || !(quiet || this.before > HOPELESS)) return false;
    this.pending = false;
    this.level++;
    this.skip = SETTLE;
    if (this.level >= this.most) this.done = true;
    return true;
  }

  /** Forgets what has been measured, after the picture was gone for a while */
  again(): void { this.samples = []; this.total = 0; this.slow = 0; this.skip = SETTLE; }

  private judge(ms: number): void {
    if (this.done || this.pending) return;
    if (this.skip > 0) { this.skip -= ms; return; }
    this.samples.push(ms);
    this.total += ms;
    if (this.total < STRETCH) return;
    const median = this.samples.sort((a, b) => a - b)[this.samples.length >> 1]!;
    this.samples = [];
    this.total = 0;
    this.slow = median > SLOW ? this.slow + 1 : 0;
    if (this.slow < IN_A_ROW) return;
    this.slow = 0;
    // A screen that only shows 30 pictures a second looks slow and stays so: then nothing else is given up
    if (this.level && median < 36 && Math.abs(median - this.before) < 1.5) { this.done = true; return; }
    this.before = median;
    this.pending = true;
  }
}
