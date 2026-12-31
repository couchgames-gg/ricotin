/** The desk as a grid. One tile is one unit of the world. Collision and path finding come from Rotbox. */
export const COLS = 22, ROWS = 15;
export const EMPTY = 0, BOOK = 1, SUGAR = 2, INK = 3;
export type Grid = number[];

/** Outside of the desk there is only border */
export const cellAt = (g: Grid, x: number, y: number): number =>
  x < 0 || y < 0 || x >= COLS || y >= ROWS ? BOOK : g[Math.floor(y) * COLS + Math.floor(x)]!;
export const stopsShell = (g: Grid, x: number, y: number): boolean => { const c = cellAt(g, x, y); return c === BOOK || c === SUGAR; };
/** Ink stops beetles, but shells fly over it */
export const stopsTank = (g: Grid, x: number, y: number): boolean => cellAt(g, x, y) !== EMPTY;

/** What is in the way from one place to another: nothing, only cubes, or a wall (ink does not block sight) */
export function lineBetween(g: Grid, a: { x: number; y: number }, b: { x: number; y: number }): 'nothing' | 'cubes' | 'wall' {
  const d = Math.hypot(a.x - b.x, a.y - b.y), n = Math.ceil(d / 0.2);
  let cubes = false;
  for (let i = 1; i < n; i++) {
    const c = cellAt(g, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n);
    if (c === BOOK) return 'wall';
    if (c === SUGAR) cubes = true;
  }
  return cubes ? 'cubes' : 'nothing';
}

/** Pushes a circle out of everything a beetle cannot cross */
export function collide(g: Grid, x: number, y: number, rad: number): [number, number] {
  x = Math.min(COLS - rad, Math.max(rad, x));
  y = Math.min(ROWS - rad, Math.max(rad, y));
  const c0 = Math.max(0, Math.floor(x - rad)), c1 = Math.min(COLS - 1, Math.floor(x + rad));
  const r0 = Math.max(0, Math.floor(y - rad)), r1 = Math.min(ROWS - 1, Math.floor(y + rad));
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      if (!g[r * COLS + c]) continue;
      const nx = Math.min(c + 1, Math.max(c, x)), ny = Math.min(r + 1, Math.max(r, y));
      const dx = x - nx, dy = y - ny, d = Math.hypot(dx, dy);
      if (d >= rad) continue;
      if (d > 1e-6) { x = nx + (dx / d) * rad; y = ny + (dy / d) * rad; continue; }
      // The middle is inside: take the shortest way out
      const ways: [number, number, number][] = [[x - c, c - rad, y], [c + 1 - x, c + 1 + rad, y], [y - r, x, r - rad], [r + 1 - y, x, r + 1 + rad]];
      const [, ox, oy] = ways.reduce((a, b) => (b[0] < a[0] ? b : a));
      x = ox; y = oy;
    }
  return [x, y];
}

export interface Flying { x: number; y: number; vx: number; vy: number }
/** Moves a shell by dt and mirrors it where it hits. true: it has bounced. The enemies aim with the very same function. */
export function fly(g: Grid, s: Flying, dt: number, rad: number): boolean {
  let hit = false;
  const nx = s.x + s.vx * dt;
  if (stopsShell(g, nx + Math.sign(s.vx) * rad, s.y)) { s.vx = -s.vx; hit = true; } else s.x = nx;
  const ny = s.y + s.vy * dt;
  if (stopsShell(g, s.x, ny + Math.sign(s.vy) * rad)) { s.vy = -s.vy; hit = true; } else s.y = ny;
  return hit;
}

/** Steps from every tile to the closest target, -1 = no way */
export function flow(g: Grid, targets: readonly { x: number; y: number }[]): number[] {
  const dist = new Array<number>(COLS * ROWS).fill(-1), queue: number[] = [];
  const add = (i: number, d: number): void => { if (dist[i] === -1 && !g[i]) { dist[i] = d; queue.push(i); } };
  for (const t of targets) add(Math.floor(t.y) * COLS + Math.floor(t.x), 0);
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!, c = i % COLS, d = dist[i]! + 1;
    if (c > 0) add(i - 1, d);
    if (c < COLS - 1) add(i + 1, d);
    if (i >= COLS) add(i - COLS, d);
    if (i < COLS * (ROWS - 1)) add(i + COLS, d);
  }
  return dist;
}
