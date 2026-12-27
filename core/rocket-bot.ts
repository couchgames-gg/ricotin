/** How a bot uses a steered rocket: it follows the way around the walls, and fires only if a flight it plays through gets there. */
import { BODY, ROCKET, TICK } from './content';
import { COLS, INK, flow, stopsShell, type Grid } from './map';
import { buildOf, sideOf, turnTo, spares, type Tank, type World } from './world';

interface Point { x: number; y: number }
/** Steps between two looks at the way, and tiles it looks ahead */
const LOOK = 5, AHEAD = 6;

const clear = (g: Grid, a: Point, b: Point): boolean => {
  const d = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / d, dy = (b.y - a.y) / d, side = 0.25;
  for (let s = 0; s < d; s += 0.25)
    for (const o of [-side, 0, side]) if (stopsShell(g, a.x + dx * s - dy * o, a.y + dy * s + dx * o)) return false;
  return true;
};

/** Steps to the target for something that flies over ink */
const wayTo = (g: Grid, to: Point): number[] => flow(g.map((c) => (c === INK ? 0 : c)), [to]);

/** Where to head from here: straight at the target if nothing is between, else at the furthest point of the way that can be seen */
function heading(g: Grid, at: Point, to: Point, way: readonly number[]): number {
  let goal = to;
  if (!clear(g, at, to)) {
    let c = Math.floor(at.x), r = Math.floor(at.y);
    for (let i = 0; i < AHEAD; i++) {
      const here = way[r * COLS + c] ?? -1;
      const down = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).find(([dx, dy]) => {
        const x = c + dx, there = x < 0 || x >= COLS ? -1 : way[(r + dy) * COLS + x] ?? -1;
        return there >= 0 && there < here;
      });
      if (!down) break;
      c += down[0]; r += down[1];
      const next = { x: c + 0.5, y: r + 0.5 };
      if (i > 0 && !clear(g, at, next)) break;
      goal = next;
    }
  }
  return Math.atan2(goal.y - at.y, goal.x - at.x);
}

/** The closest foe of a point */
const prey = (w: World, t: Tank, from: Point): Tank | undefined =>
  w.tanks.filter((o) => o.alive && sideOf(o) !== sideOf(t)).sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];

/** Where the steering goes, null without a foe */
export function steering(w: World, t: Tank, from: Point): number | null {
  const foe = prey(w, t, from);
  return foe ? heading(w.grid, from, foe, wayTo(w.grid, foe)) : null;
}

/** true: a rocket fired now, steered like that, reaches a foe without taking a friend or itself along */
export function worthFiring(w: World, t: Tank): boolean {
  const foe = prey(w, t, t);
  if (!foe || Math.hypot(foe.x - t.x, foe.y - t.y) < 3) return false;
  // Standing still with a shell on the way would be the end
  if (w.shells.some((s) => Math.hypot(s.x - t.x, s.y - t.y) < 5 && (t.x - s.x) * s.vx + (t.y - s.y) * s.vy > 0)) return false;
  const way = wayTo(w.grid, foe), turn = buildOf(t).rocketTurn * TICK, go = ROCKET.speed * TICK;
  const at = { x: t.x + Math.cos(t.horn) * 0.66, y: t.y + Math.sin(t.horn) * 0.66 };
  const friends = w.tanks.filter((o) => o.alive && o !== t && sideOf(o) === sideOf(t) && !spares(w, o, t.id));
  let angle = t.horn, to = angle;
  for (let i = 0; i < ROCKET.life / TICK; i++) {
    if (i % LOOK === 0) to = heading(w.grid, at, foe, way);
    angle = turnTo(angle, to, turn);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    if (stopsShell(w.grid, at.x + dx * (go + ROCKET.size), at.y + dy * (go + ROCKET.size))) return false;
    at.x += dx * go; at.y += dy * go;
    if (friends.some((o) => Math.hypot(o.x - at.x, o.y - at.y) < BODY + 0.4)) return false;
    if (Math.hypot(foe.x - at.x, foe.y - at.y) < BODY) return true;
  }
  return false;
}
