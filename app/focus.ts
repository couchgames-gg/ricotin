/**
 * Moves a selection between the elements of a menu with a stick or the arrows, by their place on the screen. So a new
 * button can be reached without anybody writing down what lies next to it.
 *
 * From Rotbox (src/focus.ts, MIT). Changed: no menu here scrolls, so lists, soft edges and the fallback "instead" are
 * gone, the selection is always marked with the class "cur", and reset() was added for a new screen.
 */

export interface Rect { left: number; top: number; right: number; bottom: number }
export type Direction = 'up' | 'down' | 'left' | 'right';

/** Rounded places of neighbours may overlap by this many pixels */
const SLACK = 2;
/** So much worse is an element that lies to the side of the way than one straight ahead */
const ASIDE = { up: 2, down: 2, left: 6, right: 6 } as const;

/** Turns every direction into "to larger numbers on the first axis": near and far edge along the way, and both edges across */
const along = (r: Rect, dir: Direction): readonly [number, number, number, number] => {
  switch (dir) {
    case 'down': return [r.top, r.bottom, r.left, r.right];
    case 'up': return [-r.bottom, -r.top, r.left, r.right];
    case 'right': return [r.left, r.right, r.top, r.bottom];
    case 'left': return [-r.right, -r.left, r.top, r.bottom];
  }
};
const middle = (a: number, b: number) => (a + b) / 2;

/** The nearest of these in a direction, -1 if there is nothing that way */
function nearest(from: Rect, stops: readonly Rect[], dir: Direction): number {
  const [near, far, a, b] = along(from, dir);
  let best = -1, least = Infinity;
  stops.forEach((s, index) => {
    if (s === from) return;
    const [n, f, c, d] = along(s, dir);
    // Ahead means behind the far edge. Large ones next to small ones may overlap a little, then their middle decides.
    if (n < far - SLACK && !(middle(n, f) > far && n > near)) return;
    const gap = Math.max(0, c - b, a - d);
    const cost = Math.max(0, n - far) + gap * ASIDE[dir] + Math.abs(middle(a, b) - middle(c, d)) * 0.05;
    if (cost < least) { best = index; least = cost; }
  });
  return best;
}

/** Where a step leads: the index of the next place, -1 if there is none. wrap: at the edge it goes on at the other side. */
export function step(from: Rect, stops: readonly Rect[], dir: Direction, wrap = false): number {
  const there = nearest(from, stops, dir);
  if (there >= 0 || !wrap) return there;
  // Seen from far outside of the opposite edge, the first one in the way is the last one of the row
  const far = 1e5, { left, right, top, bottom } = from; // named, because spreading what the browser measures copies nothing
  const shift: Record<Direction, Rect> = {
    up: { left, right, top: far, bottom: far }, down: { left, right, top: -far, bottom: -far }, left: { top, bottom, left: far, right: far }, right: { top, bottom, left: -far, right: -far },
  };
  // The place itself keeps its number, but it is never where a step leads
  const last = nearest(shift[dir], stops, dir);
  return stops[last] === from ? -1 : last;
}

/** What an element is, however often the menu is built again */
const signature = (e: HTMLElement) => `${e.tagName}${e.id}${JSON.stringify(e.dataset)}`;

/** The selection inside of a menu. It finds its place again when the menu is rebuilt. */
export class Focus {
  private at: HTMLElement | null = null;
  private what = '';
  /** The first, second ... of several that look the same */
  private nth = 0;
  private rect: Rect = { left: 0, top: 0, right: 0, bottom: 0 };

  /** find: everything it can go to right now, in reading order */
  constructor(private readonly find: () => HTMLElement[], private readonly options: { wrap?: boolean } = {}) {}

  get current(): HTMLElement | null { return this.at; }

  set(e: HTMLElement | null, all = this.find()): void {
    this.at?.classList.remove('cur');
    this.at = e;
    if (!e) return;
    e.classList.add('cur');
    this.what = signature(e);
    this.nth = all.filter((x) => signature(x) === this.what).indexOf(e);
    this.rect = e.getBoundingClientRect();
  }

  /** A new screen: it starts at the first element */
  reset(): void { this.set(this.find()[0] ?? null); }

  /** After the menu has been built again or got another size */
  update(): void {
    const { at } = this;
    if (at?.isConnected) {
      at.classList.add('cur');
      this.rect = at.getBoundingClientRect();
      return;
    }
    const all = this.find(), same = all.filter((e) => signature(e) === this.what);
    this.set(same[this.nth] ?? same[0] ?? this.closest(all), all);
  }

  private closest(all: readonly HTMLElement[]): HTMLElement | null {
    const { left, right, top, bottom } = this.rect, x = middle(left, right), y = middle(top, bottom);
    const way = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return Math.hypot(middle(r.left, r.right) - x, middle(r.top, r.bottom) - y); };
    return all.map((e) => ({ e, d: way(e) })).reduce<{ e: HTMLElement; d: number } | null>((a, b) => (a && a.d <= b.d ? a : b), null)?.e ?? null;
  }

  /** False if there is nothing in this direction */
  move(dir: Direction): boolean {
    this.update();
    const all = this.find(), stops = all.map((e) => e.getBoundingClientRect()), i = this.at ? all.indexOf(this.at) : -1;
    const next = i < 0 ? all[0] : all[step(stops[i]!, stops, dir, this.options.wrap)];
    if (!next) return false;
    this.set(next, all);
    return true;
  }
}
