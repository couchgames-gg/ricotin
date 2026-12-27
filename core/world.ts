/** One desk while it is fought over. Plain JSON, no DOM, no clock, no Math.random(). What happens is told in events, sound and drawing react to them. */
import { think } from './mind';
import { ARMOUR_FRONT, AT_ONCE, BODY, BUILD, MINE, MUZZLE, ROCKET, SHELL, STRAIGHT, TICK, kindOf, type Build, type KindId } from './content';
import { places, type Level } from './levels';
import { EMPTY, SUGAR, COLS, ROWS, collide, flow, fly, stopsShell, type Flying, type Grid } from './map';

/** mine: the second button, a mine or a rocket after the build. While a guided one flies, aim (else mx, my) steers it. */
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
  /** Battles only: who it fights for, see sideOf() */
  side?: number;
  /** Seats only, PLAYER's numbers if missing */
  build?: Build;
  /** Armour not used up, and the moment after it was, in which nothing else gets through */
  armoured?: boolean; guard?: number;
  /** Rockets only: seconds until the next can go, and whether the button was down in the step before */
  rocketIn?: number; second?: boolean;
  /** Bots only, see bot.ts: shells noticed (when, and how far off their way is judged), seconds without a straight shot, since when it has one, until when it looks away */
  eyes?: Record<string, [from: number, skew: number]>; dry?: number; since?: number; dazed?: number;
}
/** t: seconds of flight left */
export interface Rocket { id: number; owner: number; x: number; y: number; angle: number; t: number }
export interface Shell extends Flying { id: number; owner: number; left: number; dart: boolean; /** World time it was fired */ born?: number; /** The straight rocket of a player: does not bounce and goes off on what it touches */ rocket?: boolean }
export interface Mine { id: number; owner: number; x: number; y: number; t: number; age: number; /** Whose shell has set it off: the kill is theirs */ by?: number; /** Radius of its blast, MINE.blast if missing */ reach?: number }
export interface Blast { x: number; y: number; t: number; owner: number; reach?: number }
export type EventName = 'shot' | 'dart' | 'bounce' | 'puff' | 'boom' | 'crumble' | 'dead' | 'mine' | 'rocket' | 'go' | 'clear' | 'down' | 'life';
/** id: the beetle it is about, -1 for none */
export type Event = [name: EventName, x: number, y: number, id: number, /** boom only: radius of a blast that is not a mine's */ size?: number];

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
  /** false: shells and mines spare the own team, but never whoever fired them */
  friendly?: boolean;
  rockets?: Rocket[];
  /** Seconds before an enemy of the campaign sees a new shell, see DIFFICULTIES */
  slow?: number;
}
export const rocketOf = (w: World, owner: number): Rocket | undefined => w.rockets?.find((r) => r.owner === owner);

/** Without teams the seats are one side and the enemies the other */
export const sideOf = (t: Tank): number => t.side ?? (t.seat < 0 ? 1 : 0);
export const buildOf = (t: Tank): Build => t.build ?? BUILD;
export const reachOf = (m: { reach?: number }): number => m.reach ?? MINE.blast;
export const spares = (w: World, t: Tank, owner: number): boolean => {
  if (w.friendly !== false || t.id === owner) return false;
  const from = w.tanks.find((o) => o.id === owner);
  return !!from && sideOf(from) === sideOf(t);
};

export const tank = (id: number, seat: number, kind: KindId | null, x: number, y: number, face: number): Tank =>
  ({ id, seat, kind, x, y, vx: 0, vy: 0, hull: face, horn: face, alive: true, cool: 0.4, burst: 0, look: 0, aim: face, lock: false, steer: 0, go: null, mineIn: 3, shown: 1.5 });

/** seats: who takes part. fallen: enemies of this mission that are gone already, by their place in the list. */
export function createWorld(level: Level, seats: readonly number[], fallen: readonly number[], seed: number, builds?: readonly (Build | undefined)[]): World {
  const starts = places(level.grid, level.start, seats.length), face = level.start.x < COLS / 2 ? 0 : Math.PI;
  const tanks = [
    ...level.foes.map((f, i) => ({ ...tank(i, -1, f.kind, f.x, f.y, Math.PI - face), alive: !fallen.includes(i) })),
    ...seats.map((s, i) => fit(tank(100 + s, s, null, starts[i % starts.length]!.x, starts[i % starts.length]!.y, face), builds?.[s])),
  ];
  return { rng: seed >>> 0, time: 0, nextId: 1000, grid: level.grid.slice(), tanks, shells: [], mines: [], blasts: [], flow: [], kills: [], events: [] };
}

export const fit = (t: Tank, build: Build | undefined): Tank => (build ? { ...t, build: { ...build }, armoured: build.armour } : t);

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
export const flying = (w: World, owner: number): number => w.shells.filter((s) => s.owner === owner && !s.rocket).length;
export const laid = (w: World, owner: number): number => w.mines.filter((m) => m.owner === owner).length;

function act(w: World, t: Tank, i: Input): void {
  const b = buildOf(t);
  const gun = t.kind ? kindOf(t.kind).gun : { speed: b.shellSpeed, bounces: b.bounces, most: b.magazine, cooldown: b.cooldown, dart: false };
  const mines = t.kind ? kindOf(t.kind).mines : b.second === 'mine' ? b.mines : 0;
  t.cool -= TICK;
  if (i.fire && t.cool <= 0 && flying(w, t.id) < gun.most) {
    const at = muzzle(w.grid, t, t.horn);
    if (at) {
      w.shells.push({ id: w.nextId++, owner: t.id, ...at, vx: Math.cos(t.horn) * gun.speed, vy: Math.sin(t.horn) * gun.speed, left: gun.bounces, dart: gun.dart, born: w.time });
      t.cool = gun.cooldown;
      t.shown = 0.5;
      w.events.push([gun.dart ? 'dart' : 'shot', at.x, at.y, t.id]);
    }
  }
  if (i.mine && laid(w, t.id) < mines && w.mines.every((m) => Math.hypot(m.x - t.x, m.y - t.y) > 0.6)) {
    w.mines.push({ id: w.nextId++, owner: t.id, x: t.x, y: t.y, t: MINE.fuse, age: 0, ...(t.build && { reach: t.build.mineRadius }) });
    w.events.push(['mine', t.x, t.y, t.id]);
  }
}

export function destroy(w: World, t: Tank, by: number): void {
  if (!t.alive) return;
  t.alive = false;
  w.kills.push([w.tanks.find((o) => o.id === by)?.seat ?? -1, t.id]);
  w.events.push(['dead', t.x, t.y, t.id]);
}

/** A hit by a shell or a blast */
function strike(w: World, t: Tank, by: number, from: { x: number; y: number }): void {
  if (!t.alive || (t.guard ?? 0) > 0) return;
  const ahead = Math.abs(angleDiff(Math.atan2(from.y - t.y, from.x - t.x), t.hull)) <= ARMOUR_FRONT;
  if (!t.armoured || !ahead) { destroy(w, t, by); return; }
  t.armoured = false;
  t.guard = MINE.lasts + TICK;
  w.events.push(['bounce', t.x, t.y, t.id]);
}

function launch(w: World, t: Tank): void {
  if ((t.rocketIn ?? 0) > 0) return;
  const at = muzzle(w.grid, t, t.horn);
  if (!at) return;
  (w.rockets ??= []).push({ id: w.nextId++, owner: t.id, ...at, angle: t.horn, t: ROCKET.life });
  t.shown = 0.5;
  w.events.push(['dart', at.x, at.y, t.id]);
}

/** The straight rocket is a fast shell to everybody who looks at it. Its wait starts at once. */
function loose(w: World, t: Tank): void {
  if ((t.rocketIn ?? 0) > 0) return;
  const at = muzzle(w.grid, t, t.horn);
  if (!at) return;
  w.shells.push({ id: w.nextId++, owner: t.id, ...at, vx: Math.cos(t.horn) * STRAIGHT.speed, vy: Math.sin(t.horn) * STRAIGHT.speed, left: 0, dart: true, born: w.time, rocket: true });
  t.rocketIn = STRAIGHT.wait;
  t.cool = Math.max(t.cool, STRAIGHT.hold);
  t.shown = 0.5;
  w.events.push(['rocket', at.x, at.y, t.id]);
}

/** The rocket is gone, and the wait for the next one starts */
function drop(w: World, r: Rocket): void {
  w.rockets = w.rockets!.filter((o) => o !== r);
  const t = w.tanks.find((o) => o.id === r.owner);
  if (t) t.rocketIn = buildOf(t).rocketWait;
}
function explode(w: World, r: Rocket): void {
  drop(w, r);
  w.blasts.push({ x: r.x, y: r.y, t: MINE.lasts, owner: r.owner, reach: ROCKET.blast });
  w.events.push(['boom', r.x, r.y, r.owner, ROCKET.blast]);
}
function shotDown(w: World, r: Rocket): void {
  drop(w, r);
  w.events.push(['puff', r.x, r.y, r.owner]);
}

function steer(r: Rocket, i: Input, turn: number): void {
  const to = i.aim ?? (Math.hypot(i.mx, i.my) > 0.1 ? Math.atan2(i.my, i.mx) : r.angle);
  r.angle = turnTo(r.angle, to, turn * TICK);
}

function stepRockets(w: World): void {
  for (const r of w.rockets ?? []) {
    if (!w.tanks.some((t) => t.id === r.owner && t.alive)) { shotDown(w, r); continue; }
    r.t -= TICK;
    const dx = Math.cos(r.angle), dy = Math.sin(r.angle), go = ROCKET.speed * TICK;
    if (r.t <= 0 || stopsShell(w.grid, r.x + dx * (go + ROCKET.size), r.y + dy * (go + ROCKET.size))) { explode(w, r); continue; }
    r.x += dx * go; r.y += dy * go;
    const shell = w.shells.find((s) => Math.hypot(s.x - r.x, s.y - r.y) < ROCKET.size + SHELL * 2);
    if (shell) { w.shells = w.shells.filter((s) => s !== shell); shotDown(w, r); continue; }
    const hit = w.tanks.find((t) => t.alive && Math.hypot(t.x - r.x, t.y - r.y) < BODY + ROCKET.size && !spares(w, t, r.owner));
    if (hit) { strike(w, hit, r.owner, r); explode(w, r); continue; }
    const mine = w.mines.find((m) => Math.hypot(m.x - r.x, m.y - r.y) < 0.32);
    if (mine) { mine.t = 0; mine.by = r.owner; explode(w, r); }
  }
}

function burst(w: World, s: Shell): void {
  w.blasts.push({ x: s.x, y: s.y, t: MINE.lasts, owner: s.owner, reach: STRAIGHT.blast });
  w.events.push(['boom', s.x, s.y, s.owner, STRAIGHT.blast]);
}

/** One step of a straight rocket, in pieces so short that it cannot jump over anything. true: it has gone off. */
function streak(w: World, s: Shell): boolean {
  const speed = Math.hypot(s.vx, s.vy), pieces = Math.ceil((speed * TICK) / SHELL), go = (speed * TICK) / pieces;
  const dx = s.vx / speed, dy = s.vy / speed;
  for (let i = 0; i < pieces; i++) {
    if (stopsShell(w.grid, s.x + dx * (go + STRAIGHT.size), s.y + dy * (go + STRAIGHT.size))) { burst(w, s); return true; }
    s.x += dx * go; s.y += dy * go;
    const hit = w.tanks.find((t) => t.alive && Math.hypot(t.x - s.x, t.y - s.y) < BODY + STRAIGHT.size && !spares(w, t, s.owner));
    if (hit) { strike(w, hit, s.owner, s); burst(w, s); return true; }
    const mine = w.mines.find((m) => Math.hypot(m.x - s.x, m.y - s.y) < 0.32);
    if (mine) { mine.t = 0; mine.by = s.owner; burst(w, s); return true; }
  }
  return false;
}

function stepShells(w: World): void {
  const gone = new Set<Shell>();
  for (const s of w.shells) {
    if (s.rocket) {
      if (streak(w, s)) gone.add(s);
      continue;
    }
    if (fly(w.grid, s, TICK, SHELL)) {
      if (--s.left < 0) { gone.add(s); w.events.push(['puff', s.x, s.y, s.owner]); continue; }
      w.events.push(['bounce', s.x, s.y, s.owner]);
    }
    const hit = w.tanks.find((t) => t.alive && Math.hypot(t.x - s.x, t.y - s.y) < BODY + SHELL && !spares(w, t, s.owner));
    if (hit) { gone.add(s); strike(w, hit, s.owner, s); continue; }
    const mine = w.mines.find((m) => Math.hypot(m.x - s.x, m.y - s.y) < 0.32 && !(m.owner === s.owner && m.age < 0.5));
    if (mine) { gone.add(s); mine.t = 0; mine.by = s.owner; }
  }
  // Two that meet cancel each other out
  w.shells.forEach((a, i) => w.shells.slice(i + 1).forEach((b) => {
    if (gone.has(a) || gone.has(b) || Math.hypot(a.x - b.x, a.y - b.y) > SHELL * 2.6) return;
    // Its own shells and its own rocket pass each other: the rocket overtakes what was fired just before it
    if (a.owner === b.owner && (a.rocket || b.rocket)) return;
    gone.add(a).add(b);
    w.events.push(['puff', (a.x + b.x) / 2, (a.y + b.y) / 2, -1]);
  }));
  if (gone.size) w.shells = w.shells.filter((s) => !gone.has(s));
}

function stepMines(w: World): void {
  for (const m of w.mines) {
    m.t -= TICK; m.age += TICK;
    const owner = w.tanks.find((t) => t.id === m.owner), side = owner ? sideOf(owner) : 1;
    // Whoever comes close from the other side sets it off
    if (m.age > MINE.arm && m.t > MINE.hurry && w.tanks.some((t) => t.alive && sideOf(t) !== side && Math.hypot(t.x - m.x, t.y - m.y) < MINE.near)) m.t = MINE.hurry;
    if (m.t > 0) continue;
    w.blasts.push({ x: m.x, y: m.y, t: MINE.lasts, owner: m.by ?? m.owner, ...(m.reach !== undefined && { reach: m.reach }) });
    w.events.push(['boom', m.x, m.y, m.owner]);
  }
  w.mines = w.mines.filter((m) => m.t > 0);
  for (const b of w.blasts) {
    b.t -= TICK;
    const within = (o: { x: number; y: number }, more = 0) => Math.hypot(o.x - b.x, o.y - b.y) < reachOf(b) + more;
    for (const t of w.tanks) if (t.alive && within(t, BODY * 0.5) && !spares(w, t, b.owner)) strike(w, t, b.owner, b);
    for (const m of w.mines) if (within(m)) m.t = Math.min(m.t, 0.05);
    w.shells = w.shells.filter((s) => !within(s));
    for (const r of w.rockets ?? []) if (within(r)) shotDown(w, r);
    for (let i = 0; i < COLS * ROWS; i++) {
      const x = (i % COLS) + 0.5, y = Math.floor(i / COLS) + 0.5;
      if (w.grid[i] === SUGAR && within({ x, y }, 0.2)) { w.grid[i] = EMPTY; w.events.push(['crumble', x, y, -1]); }
    }
  }
  w.blasts = w.blasts.filter((b) => b.t > 0);
}

function command(w: World, t: Tank, i: Input): void {
  const b = buildOf(t);
  if (i.aim !== null) t.horn = b.turret >= AT_ONCE ? i.aim : turnTo(t.horn, i.aim, b.turret * TICK);
  drive(w, t, i, b.speed, b.turn);
  act(w, t, i);
}

/** A tank with a rocket: while it steers a guided one it does nothing else, otherwise it is a tank like any other */
function rocketeer(w: World, t: Tank, i: Input, b: Build): void {
  const pressed = i.mine && !t.second, flying = rocketOf(w, t.id);
  t.second = i.mine;
  if (flying) {
    t.vx = t.vy = 0;
    t.cool -= TICK;
    if (pressed) { explode(w, flying); return; }
    steer(flying, i, b.rocketTurn);
    return;
  }
  if (t.rocketIn) t.rocketIn = Math.max(0, t.rocketIn - TICK);
  command(w, t, i);
  if (!pressed) return;
  if (b.second === 'straight') { loose(w, t); return; }
  launch(w, t);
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
    if (t.guard) t.guard = Math.max(0, t.guard - TICK);
    if (!t.kind) {
      const i = inputs[t.seat] ?? still();
      if (t.build && t.build.second !== 'mine') { rocketeer(w, t, i, t.build); continue; }
      command(w, t, i);
      continue;
    }
    const k = kindOf(t.kind), i = think(w, t, k);
    drive(w, t, i, k.speed, k.turn);
    act(w, t, i);
  }
  stepShells(w);
  stepRockets(w);
  stepMines(w);
}
