/** How enemies press the people: seconds to their first shot, what camping is worth, and who stands around. For push.test.ts and for comparing versions. */
import { KINDS, TICK, type KindId } from '../core/content';
import { CREW, demo } from '../core/demo';
import { lineBetween } from '../core/map';
import { createRun, stepRun, type Run } from '../core/run';
import type { Tank } from '../core/world';

const begin = (mission: number, players: number, seed: number): Run => { const r = createRun(seed * 7919 + mission, players, 100, mission, undefined, { difficulty: 'medium' }); while (r.phase !== 'play') stepRun(r); r.events = []; return r; };
const people = (r: Run): Tank[] => r.world.tanks.filter((t) => t.seat >= 0 && t.alive);
const enemies = (r: Run): Tank[] => r.world.tanks.filter((t) => t.seat < 0 && t.alive && !(KINDS[t.kind as KindId] as { boss?: unknown }).boss);
/** People who drive around like the stand-in, do not shoot and cannot be hurt: what the enemies do is all that counts */
function stroll(r: Run): void {
  for (const t of people(r)) { demo(r, t.seat, CREW); const i = r.seats[t.seat]!.input; i.fire = false; i.mine = false; t.guard = 1; }
}
/** One of its own stands in the line: nobody wants it to shoot then */
function between(r: Run, a: Tank, b: Tank): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  return enemies(r).some((o) => { const along = ((o.x - a.x) * dx + (o.y - a.y) * dy) / d; return o !== a && along > 0 && along < d && Math.abs((o.x - a.x) * dy - (o.y - a.y) * dx) / d < 0.7; });
}
export interface Shot { kind: string; seconds: number; /** false: it never fired in the time it had */ fired: boolean }
/** The first moments of a mission belong to the players: whoever has somebody in sight by then only waits for the end of them */
const QUIET = 2;
/** For every enemy with a gun of its own: for how long it had a free line to somebody until its first shot */
export function firstShots(mission: number, players: number, seed: number, seconds = 30): Shot[] {
  const r = begin(mission, players, seed), since = new Map<number, number>(), out = new Map<number, Shot>(), early = new Set<number>();
  const armed = (t: Tank): boolean => !['supply', 'toad', 'kite', 'rocketeer', 'mole', 'cracker'].includes(t.kind!);
  for (let i = 0; i < seconds / TICK && r.phase === 'play'; i++) {
    stroll(r);
    for (const t of enemies(r)) if (armed(t) && !out.get(t.id)?.fired && people(r).some((p) => lineBetween(r.world.grid, t, p) === 'nothing' && !between(r, t, p))) {
      if (r.world.time < QUIET) early.add(t.id);
      if (early.has(t.id)) continue;
      since.set(t.id, (since.get(t.id) ?? 0) + TICK);
      out.set(t.id, { kind: t.kind!, seconds: since.get(t.id)!, fired: false });
    }
    stepRun(r);
    for (const [name, , , id] of r.events) { const s = out.get(id); if ((name === 'shot' || name === 'dart') && s) s.fired = true; }
    r.events = [];
  }
  return [...out.values()];
}
/** Seconds after which this share has fired, those that never did counted for as long as they were seen (Kaplan and Meier) */
export function after(all: readonly Shot[], share: number): number {
  let left = 1, n = all.length;
  for (const s of all.slice().sort((a, b) => a.seconds - b.seconds)) { if (s.fired) left *= 1 - 1 / n; n--; if (left <= 1 - share + 1e-9) return s.seconds; }
  return Infinity;
}
/** People who never leave their camp and only shoot, throw and launch from there: who is left */
export function camp(mission: number, players: number, seed: number, seconds = 120): 'won' | 'lost' | 'nobody' {
  const r = begin(mission, players, seed), home = people(r).map((t) => ({ seat: t.seat, x: t.x, y: t.y }));
  for (let i = 0; i < seconds / TICK && r.phase === 'play'; i++) {
    for (const t of people(r)) {
      demo(r, t.seat, CREW);
      const h = home.find((o) => o.seat === t.seat)!, i2 = r.seats[t.seat]!.input, d = Math.hypot(t.x - h.x, t.y - h.y);
      if (d > 2.5 && (h.x - t.x) * i2.mx + (h.y - t.y) * i2.my < 0) { i2.mx = (h.x - t.x) / d; i2.my = (h.y - t.y) / d; }
    }
    stepRun(r);
    r.events = [];
  }
  if (r.phase === 'play') return 'nobody';
  return r.phase === 'clear' ? 'won' : 'lost';
}
export interface Idle { who: string; /** Tiles driven in the first 15 seconds */ way: number; /** The longest time within half a tile, neither at its post nor winding up */ still: number }
export function idlers(mission: number, players: number, seed: number, seconds = 30): Idle[] {
  const r = begin(mission, players, seed), seen = new Map<number, { x: number; y: number; px: number; py: number; way: number; still: number; most: number; kind: string }>();
  for (let i = 0; i < seconds / TICK && r.phase === 'play'; i++) {
    stroll(r); stepRun(r); r.events = [];
    for (const t of enemies(r)) {
      const s = seen.get(t.id) ?? { x: t.x, y: t.y, px: t.x, py: t.y, way: 0, still: 0, most: 0, kind: t.kind! };
      seen.set(t.id, s);
      if (r.world.time < 15) s.way += Math.hypot(t.x - s.px, t.y - s.py);
      s.px = t.x; s.py = t.y;
      if (Math.hypot(t.x - s.x, t.y - s.y) > 0.5) { s.x = t.x; s.y = t.y; s.still = 0; }
      // Right in front of somebody it is where it wants to be, and only here nobody can be hurt and gets out of its way
      else if (!t.wind && !t.post && !r.world.rockets?.some((o) => o.owner === t.id) && !people(r).some((o) => Math.hypot(o.x - t.x, o.y - t.y) < 1)) s.still += TICK;
      s.most = Math.max(s.most, s.still);
    }
  }
  const up = new Set(enemies(r).map((t) => t.id));
  return [...seen].filter(([id, s]) => up.has(id) || s.way >= 4).map(([id, s]) => ({ who: `${s.kind} ${id}`, way: s.way, still: s.most }));
}
