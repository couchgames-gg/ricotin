/** One desk while it is fought over. Plain JSON, no DOM, no clock, no Math.random(). What happens is told in events, sound and drawing react to them. */
import { think } from './mind';
import { BODY, MINE, MUZZLE, PLAYER, PLAYER_SHELL, SHELL, TICK, kindOf, type KindId } from './content';
import { places, type Level } from './levels';
import { EMPTY, SUGAR, COLS, ROWS, collide, flow, fly, stopsShell, type Flying, type Grid } from './map';

export interface Input { mx: number; my: number; /** null: the horn stays as it is */ aim: number | null; fire: boolean; mine: boolean }
export const still = (): Input => ({ mx: 0, my: 0, aim: null, fire: false, mine: false });

export interface Tank {
  id: number;
  /** Seat of a player, -1 for enemies */
  seat: number;
  kind: KindId | null;
  x: number; y: number; vx: number; vy: number;
  hull: number; horn: number;
  alive: boolean;
  cool: number;
  /** Enemies only: what they are up to */
  burst: number; look: number; aim: number; lock: boolean; steer: number; go: number | null; mineIn: number; shown: number;
}
export interface Shell extends Flying { id: number; owner: number; left: number; dart: boolean }
export interface Mine { id: number; owner: number; x: number; y: number; t: number; age: number; /** Whose shell has set it off: the kill is theirs */ by?: number }
export interface Blast { x: number; y: number; t: number; owner: number }
export type EventName = 'shot' | 'dart' | 'bounce' | 'puff' | 'boom' | 'crumble' | 'dead' | 'mine' | 'go' | 'clear' | 'down' | 'life';
/** id: the beetle it is about, -1 for none */
export type Event = [name: EventName, x: number, y: number, id: number];

export interface World {
  rng: number;
  time: number;
  nextId: number;
  grid: Grid;
  tanks: Tank[];
  shells: Shell[];
  mines: Mine[];
  blasts: Blast[];
  /** Steps to the closest player */
  flow: number[];
  /** Who has destroyed whom: seat or -1, id */
  kills: [seat: number, id: number][];
  events: Event[];
}

const tank = (id: number, seat: number, kind: KindId | null, x: number, y: number, face: number): Tank =>
  ({ id, seat, kind, x, y, vx: 0, vy: 0, hull: face, horn: face, alive: true, cool: 0.4, burst: 0, look: 0, aim: face, lock: false, steer: 0, go: null, mineIn: 3, shown: 1.5 });

/** seats: who takes part. fallen: enemies of this mission that are gone already, by their place in the list. */
export function createWorld(level: Level, seats: readonly number[], fallen: readonly number[], seed: number): World {
  const starts = places(level.grid, level.start, seats.length), face = level.start.x < COLS / 2 ? 0 : Math.PI;
  const tanks = [
    ...level.foes.map((f, i) => ({ ...tank(i, -1, f.kind, f.x, f.y, Math.PI - face), alive: !fallen.includes(i) })),
    ...seats.map((s, i) => tank(100 + s, s, null, starts[i % starts.length]!.x, starts[i % starts.length]!.y, face)),
  ];
  return { rng: seed >>> 0, time: 0, nextId: 1000, grid: level.grid.slice(), tanks, shells: [], mines: [], blasts: [], flow: [], kills: [], events: [] };
}

export const angleDiff = (a: number, b: number): number => { const d = (a - b) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };
export const turnTo = (from: number, to: number, most: number): number => from + Math.max(-most, Math.min(most, angleDiff(to, from)));

function drive(w: World, t: Tank, i: Input, speed: number, turn: number): void {
  const ox = t.x, oy = t.y, want = Math.min(1, Math.hypot(i.mx, i.my));
  if (speed && want > 0.1) {
    let to = Math.atan2(i.my, i.mx), sign = 1;
    // Backwards is as good as forwards: nobody turns around on the spot
    if (Math.abs(angleDiff(to, t.hull)) > Math.PI / 2 + 0.05) { to += Math.PI; sign = -1; }
    t.hull = turnTo(t.hull, to, turn * TICK);
    const off = Math.abs(angleDiff(to, t.hull)), go = off > 0.8 ? 0 : Math.cos(off) * speed * want * sign * TICK;
    t.x += Math.cos(t.hull) * go;
    t.y += Math.sin(t.hull) * go;
  }
  for (const o of w.tanks) {
    if (o === t || !o.alive) continue;
    const dx = t.x - o.x, dy = t.y - o.y, d = Math.hypot(dx, dy);
    if (d < BODY * 2 && d > 1e-6) { t.x = o.x + (dx / d) * BODY * 2; t.y = o.y + (dy / d) * BODY * 2; }
  }
  [t.x, t.y] = collide(w.grid, t.x, t.y, BODY);
  t.vx = (t.x - ox) / TICK; t.vy = (t.y - oy) / TICK;
}

/** Where a shell would leave the horn, null if something is right in front of it */
export function muzzle(g: Grid, t: Tank, a: number): { x: number; y: number } | null {
  for (const d of [BODY, MUZZLE + SHELL]) if (stopsShell(g, t.x + Math.cos(a) * d, t.y + Math.sin(a) * d)) return null;
  return { x: t.x + Math.cos(a) * MUZZLE, y: t.y + Math.sin(a) * MUZZLE };
}

/** Shells and mines of one beetle that are on the desk: only so many of them at once */
export const flying = (w: World, owner: number): number => w.shells.filter((s) => s.owner === owner).length;
export const laid = (w: World, owner: number): number => w.mines.filter((m) => m.owner === owner).length;

function act(w: World, t: Tank, i: Input): void {
  const gun = t.kind ? kindOf(t.kind).gun : { ...PLAYER, speed: PLAYER_SHELL, dart: false }, mines = t.kind ? kindOf(t.kind).mines : PLAYER.mines;
  t.cool -= TICK;
  if (i.fire && t.cool <= 0 && flying(w, t.id) < gun.most) {
    const at = muzzle(w.grid, t, t.horn);
    if (at) {
      w.shells.push({ id: w.nextId++, owner: t.id, ...at, vx: Math.cos(t.horn) * gun.speed, vy: Math.sin(t.horn) * gun.speed, left: gun.bounces, dart: gun.dart });
      t.cool = gun.cooldown;
      t.shown = 0.5;
      w.events.push([gun.dart ? 'dart' : 'shot', at.x, at.y, t.id]);
    }
  }
  if (i.mine && laid(w, t.id) < mines && w.mines.every((m) => Math.hypot(m.x - t.x, m.y - t.y) > 0.6)) {
    w.mines.push({ id: w.nextId++, owner: t.id, x: t.x, y: t.y, t: MINE.fuse, age: 0 });
    w.events.push(['mine', t.x, t.y, t.id]);
  }
}

function destroy(w: World, t: Tank, by: number): void {
  if (!t.alive) return;
  t.alive = false;
  w.kills.push([w.tanks.find((o) => o.id === by)?.seat ?? -1, t.id]);
  w.events.push(['dead', t.x, t.y, t.id]);
}

function stepShells(w: World): void {
  const gone = new Set<Shell>();
  for (const s of w.shells) {
    if (fly(w.grid, s, TICK, SHELL)) {
      if (--s.left < 0) { gone.add(s); w.events.push(['puff', s.x, s.y, s.owner]); continue; }
      w.events.push(['bounce', s.x, s.y, s.owner]);
    }
    const hit = w.tanks.find((t) => t.alive && Math.hypot(t.x - s.x, t.y - s.y) < BODY + SHELL);
    if (hit) { gone.add(s); destroy(w, hit, s.owner); continue; }
    const mine = w.mines.find((m) => Math.hypot(m.x - s.x, m.y - s.y) < 0.32 && !(m.owner === s.owner && m.age < 0.5));
    if (mine) { gone.add(s); mine.t = 0; mine.by = s.owner; }
  }
  // Two that meet cancel each other out
  w.shells.forEach((a, i) => w.shells.slice(i + 1).forEach((b) => {
    if (gone.has(a) || gone.has(b) || Math.hypot(a.x - b.x, a.y - b.y) > SHELL * 2.6) return;
    gone.add(a).add(b);
    w.events.push(['puff', (a.x + b.x) / 2, (a.y + b.y) / 2, -1]);
  }));
  if (gone.size) w.shells = w.shells.filter((s) => !gone.has(s));
}

function stepMines(w: World): void {
  for (const m of w.mines) {
    m.t -= TICK; m.age += TICK;
    const mine = w.tanks.find((t) => t.id === m.owner)?.seat ?? -1;
    // Whoever comes close from the other side sets it off
    if (m.age > MINE.arm && m.t > MINE.hurry && w.tanks.some((t) => t.alive && t.seat < 0 !== mine < 0 && Math.hypot(t.x - m.x, t.y - m.y) < MINE.near)) m.t = MINE.hurry;
    if (m.t > 0) continue;
    w.blasts.push({ x: m.x, y: m.y, t: MINE.lasts, owner: m.by ?? m.owner });
    w.events.push(['boom', m.x, m.y, m.owner]);
  }
  w.mines = w.mines.filter((m) => m.t > 0);
  for (const b of w.blasts) {
    b.t -= TICK;
    const within = (o: { x: number; y: number }, more = 0) => Math.hypot(o.x - b.x, o.y - b.y) < MINE.blast + more;
    for (const t of w.tanks) if (t.alive && within(t, BODY * 0.5)) destroy(w, t, b.owner);
    for (const m of w.mines) if (within(m)) m.t = Math.min(m.t, 0.05);
    w.shells = w.shells.filter((s) => !within(s));
    for (let i = 0; i < COLS * ROWS; i++) {
      const x = (i % COLS) + 0.5, y = Math.floor(i / COLS) + 0.5;
      if (w.grid[i] === SUGAR && within({ x, y }, 0.2)) { w.grid[i] = EMPTY; w.events.push(['crumble', x, y, -1]); }
    }
  }
  w.blasts = w.blasts.filter((b) => b.t > 0);
}

/** inputs: by seat */
export function stepWorld(w: World, inputs: readonly (Input | undefined)[]): void {
  w.time += TICK;
  // Once for all enemies
  if (!w.flow.length || Math.round(w.time / TICK) % 20 === 0) {
    const players = w.tanks.filter((t) => t.alive && t.seat >= 0);
    if (players.length) w.flow = flow(w.grid, players);
  }
  for (const t of w.tanks) {
    if (!t.alive) continue;
    t.shown = Math.max(0, t.shown - TICK);
    if (!t.kind) {
      const i = inputs[t.seat] ?? still();
      if (i.aim !== null) t.horn = i.aim;
      drive(w, t, i, PLAYER.speed, PLAYER.turn);
      act(w, t, i);
      continue;
    }
    const k = kindOf(t.kind), i = think(w, t, k);
    drive(w, t, i, k.speed, k.turn);
    act(w, t, i);
  }
  stepShells(w);
  stepMines(w);
}
