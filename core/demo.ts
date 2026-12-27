/** Plays by itself: behind the title, in tests and for pictures. A decent player, not a perfect one: it looks a moment ahead, tries a few banks and misses a little. */
import { BODY, SHELL, TICK } from './content';
import { COLS, collide, flow, fly, stopsTank } from './map';
import type { Run } from './run';
import { buildOf, muzzle, reachOf, sideOf, type Tank, type World } from './world';

const AHEAD = 12, SPAN = 0.08;

/** true: a shell fired this way gets a foe before it gets anybody of the own side */
function lands(w: World, me: Tank, a: number): boolean {
  const at = muzzle(w.grid, me, a);
  if (!at) return false;
  const s = { ...at, vx: Math.cos(a), vy: Math.sin(a) };
  const bounces = buildOf(me).bounces;
  let left = bounces;
  for (let way = 0; way < 24; way += 0.12) {
    if (fly(w.grid, s, 0.12, SHELL) && --left < 0) return false;
    for (const o of w.tanks) {
      if (!o.alive || (o === me && left === bounces)) continue;
      const dx = o.x - s.x, dy = o.y - s.y;
      const foe = sideOf(o) !== sideOf(me);
      if (dx * dx + dy * dy < (foe ? 0.25 : 0.6)) return foe;
    }
  }
  return false;
}

/** Where every shell on the desk will be in the next second */
const paths = (w: World): number[][] => w.shells.map((shell) => {
  const s = { x: shell.x, y: shell.y, vx: shell.vx, vy: shell.vy }, at: number[] = [];
  let left = shell.left;
  for (let i = 0; i < AHEAD; i++) {
    if (fly(w.grid, s, SPAN, SHELL) && --left < 0) break;
    at.push(s.x, s.y);
  }
  return at;
});

export function demo(r: Run, seat: number): void {
  const w = r.world, me = w.tanks.find((t) => t.seat === seat && t.alive), input = r.seats[seat]?.input;
  if (!me || !input) return;
  const build = buildOf(me), side = sideOf(me);
  const foes = w.tanks.filter((t) => sideOf(t) !== side && t.alive).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
  const beat = Math.round(w.time / TICK) + seat * 3;

  // Aim, a few times a second
  if (beat % 6 === 0) {
    const wobble = Math.sin(beat * 12.9898 + seat) * 0.04;
    let shot: number | null = null;
    for (const foe of foes) {
      const t = (Math.hypot(foe.x - me.x, foe.y - me.y) / build.shellSpeed) * 0.8;
      const a = Math.atan2(foe.y + foe.vy * t - me.y, foe.x + foe.vx * t - me.x);
      if (lands(w, me, a)) { shot = a; break; }
    }
    // Around the corner: a different fan of angles each time
    for (let i = 0; shot === null && i < 10 && foes.length; i++) {
      const a = (i / 10) * Math.PI * 2 + beat * 0.0137;
      if (lands(w, me, a)) shot = a;
    }
    if (shot !== null) {
      input.aim = shot + wobble;
      if (beat % 18 === 0 && w.shells.filter((s) => s.owner === me.id).length < 3) input.fire = true;
    }
    if (shot === null && foes[0]) input.aim = Math.atan2(foes[0].y - me.y, foes[0].x - me.x);
  }

  if (beat % 6 !== 3) return;
  const shells = paths(w), way = foes.length ? flow(w.grid, foes) : [];
  // Beyond the border the index would land in another row
  const stepsAt = (x: number, y: number): number => (x < 0 || x >= COLS ? -1 : way[Math.floor(y) * COLS + Math.floor(x)] ?? -1);
  const here = stepsAt(me.x, me.y);
  let best = -1e9;
  for (let i = -1; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, dx = i < 0 ? 0 : Math.cos(a), dy = i < 0 ? 0 : Math.sin(a);
    const x = me.x + dx, y = me.y + dy;
    if (i >= 0 && stopsTank(w.grid, me.x + dx * 0.6, me.y + dy * 0.6)) continue;
    let score = i < 0 ? 0 : 0.3 * Math.cos(a - Math.sin(w.time * 0.6 + seat) * 3);
    for (const path of shells)
      for (let j = 0; j < path.length; j += 2) {
        const far = (j / 2 + 1) * SPAN * build.speed;
        const [px, py] = collide(w.grid, me.x + dx * far, me.y + dy * far, BODY);
        const d = Math.hypot(path[j]! - px, path[j + 1]! - py);
        if (d < BODY + SHELL + 0.3) { score -= (d < BODY + SHELL + 0.08 ? 20 : 6) * (1 - (j / 2) / (AHEAD + 2)); break; }
      }
    for (const m of w.mines) score -= 8 * Math.max(0, 1 - Math.hypot(m.x - x, m.y - y) / (reachOf(m) + 0.8));
    for (const f of foes) score -= 3 * Math.max(0, 1 - Math.hypot(f.x - x, f.y - y) / 5);
    for (const o of w.tanks) if (o !== me && o.alive && sideOf(o) === side) score -= Math.max(0, 1 - Math.hypot(o.x - x, o.y - y) / 2);
    // Goes looking for them
    const there = stepsAt(x, y);
    if (here > 6 && there >= 0) score += (here - there) * 0.9;
    if (score > best) { best = score; input.mx = dx; input.my = dy; }
  }
}
