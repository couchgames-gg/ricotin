/** One desk while it is fought over. Plain JSON, no DOM, no clock, no Math.random(). What happens is told in events, sound and drawing react to them. */
import { think } from './mind';
import { FOES, faceFoe, watching } from './foes';
import { bossHit } from './bosses';
import { AT_ONCE, BODY, BOX, BUILD, CRACKER, GRENADE, KITE, LYING, MINE, POST, MUZZLE, ROCKET, SHELL, STRAIGHT, TICK, guidedOf, kindOf, launcherOf, throwOf, waitOf, type Build, type Kind, type KindId, type Wits } from './content';
import { places, type Foe, type Level } from './levels';
import type { Tactics } from './tactics';
import { levers, platesFor, shieldHolds, turning, type NewWay } from './shield';
import { EMPTY, SUGAR, COLS, ROWS, cellAt, collide, flow, fly, stopsShell, type Flying, type Grid } from './map';

/**
 * mine: the second button is pressed, a mine, a rocket or a grenade after the build. held: it is still down, for a grenade that goes the
 * further the longer. While a guided missile flies, aim (else mx, my) steers it.
 */
export interface Input { mx: number; my: number; /** null: the horn stays as it is */ aim: number | null; fire: boolean; mine: boolean; held?: boolean }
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
  /** Campaign only: hits that its armour holds after the next one */
  spare?: number;
  /** Rockets and the launcher only: seconds until the next can go, and whether the button was down in the step before */
  rocketIn?: number; second?: boolean;
  /** Launcher only: seconds the button has been held for the next grenade. Missing: it does not aim one. */
  hold?: number;
  /** Campaign only, see foes.ts and bosses.ts. size: against a tank of a player; post: waits until it sees somebody; arrives: seconds until it wakes up */
  size?: number; post?: boolean; arrives?: number;
  /** wind: seconds until the attack that it announces; plan: which one, and what is left of it */
  wind?: number; plan?: { what: 'burst' | 'fan' | 'star' | 'rocket' | 'broad' | 'chase'; left: number; next: number }; attacks?: number;
  /** Bosses. hits: how many it still takes; down: seconds until a twin is back; open: seconds its plates stay open; layIn: until its next mine; called: calls for escorts so far */
  hits?: number; down?: number; open?: number; layIn?: number; called?: number;
  /** Bosses. full: the hits it began with; skyIn, chaseIn, throwIn: seconds until its next rockets from above, guided missile and thrown mine */
  full?: number; skyIn?: number; chaseIn?: number; throwIn?: number;
  /** Bots only, see tactics.ts: shells noticed (when, and how far off their way is judged), and what it has in mind */
  eyes?: Record<string, [from: number, skew: number, wrong?: boolean]>; tac?: Tactics;
  /** Campaign sight: where it last saw a player, when it woke from a post, and shells rolled on first sight (-1: ignore) */
  seen?: { x: number; y: number; at: number }; woke?: number; saw?: Record<string, number>;
  /** Campaign: since when it has somebody in sight, and until when it had; where its gun points while it has nobody */
  met?: number; kept?: number; front?: { x: number; y: number };
  /** Campaign: where it has been since when, and until when it goes somewhere else because it was stuck */
  been?: { x: number; y: number; at: number }; roams?: number;
  /** Campaign, those that work together, see TEAM: whom it is after, and since when it waits at a corner */
  mark?: number; held?: number;
  /** Moles only: where the next mine goes, and until when it makes off */
  dig?: { x: number; y: number }; away?: number;
  /** The other way that it takes to a place: tiles that it keeps out of */
  round?: { x: number; y: number; shut: number[] };
}
/** t: seconds of flight left */
export interface Rocket { id: number; owner: number; x: number; y: number; angle: number; t: number }
export interface Shell extends Flying { id: number; owner: number; left: number; dart: boolean; /** World time it was fired */ born?: number; /** A straight rocket: does not bounce, goes off on what it touches, and no shell and no blast stops it */ rocket?: boolean; /** Blows the cubes away that it hits */ breaks?: boolean }
/** One of NOBODY's lies there until it is shot or driven over: its time only runs from then on */
export interface Mine { id: number; owner: number; x: number; y: number; t: number; age: number; /** Whose shell has set it off: the kill is theirs */ by?: number; /** Radius of its blast, MINE.blast if missing */ reach?: number }
/**
 * A grenade in the air, over everything: nothing meets it. fx, fy: where it comes from; x, y: where it comes down; t: seconds until
 * then, of so many; above: it falls from the sky instead of rising first.
 */
export interface Lob { id: number; owner: number; fx: number; fy: number; x: number; y: number; t: number; of: number; reach: number; above?: boolean; /** Lies there as a mine instead of going off */ mine?: boolean }
export const NOBODY = -1;
/** What a supply tank has dropped: a life. from: which one */
export interface Box { id: number; x: number; y: number; from?: number }
export interface Blast { x: number; y: number; t: number; owner: number; reach?: number; /** From above: no shield holds it */ over?: boolean }
export type EventName = 'shot' | 'dart' | 'bounce' | 'puff' | 'boom' | 'crumble' | 'dead' | 'mine' | 'rocket' | 'go' | 'clear' | 'down' | 'life'
  /** An attack is announced, a boss is hit, one at its post has noticed somebody, a box has been dropped */
  | 'warn' | 'hurt' | 'wake' | 'box'
  /** A grenade is lobbed */
  | 'lob';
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
  lobs?: Lob[];
  /** Seconds before an enemy of the campaign sees a new shell, see DIFFICULTIES */
  slow?: number;
  /** Campaign only: what enemies know and can do in this mission, see WITS */
  wits?: Wits;
  /** Campaign with lives only: boxes on the desk, and lives out of them that the run has not counted yet */
  boxes?: Box[]; found?: number;
  /** Supply tanks whose box has been fetched: there is no second life in them */
  given?: number[];
  /** Campaign: where a player was last heard shooting, and when the first shot of this try was */
  heard?: { x: number; y: number; at: number }; loud?: number;
  /** Campaign: seconds since any player did anything */
  idle?: number;
  /** Another way to have the shield, for everybody at a seat, see shield.ts */
  shield?: NewWay;
}
export const rocketOf = (w: World, owner: number): Rocket | undefined => w.rockets?.find((r) => r.owner === owner);

/** Without teams the seats are one side and the enemies the other */
export const sideOf = (t: Tank): number => t.side ?? (t.seat < 0 ? 1 : 0);
export const buildOf = (t: Tank): Build => t.build ?? BUILD;
export const reachOf = (m: { reach?: number }): number => m.reach ?? MINE.blast;
export const bodyOf = (t: { size?: number }): number => BODY * (t.size ?? 1);
export const spares = (w: World, t: Tank, owner: number): boolean => {
  if (w.friendly !== false || t.id === owner) return false;
  const from = w.tanks.find((o) => o.id === owner);
  return !!from && sideOf(from) === sideOf(t);
};

export const tank = (id: number, seat: number, kind: KindId | null, x: number, y: number, face: number): Tank =>
  ({ id, seat, kind, x, y, vx: 0, vy: 0, hull: face, horn: face, alive: true, cool: 0.4, burst: 0, look: 0, aim: face, lock: false, steer: 0, go: null, mineIn: 3, shown: 1.5 });

/** seats: who takes part. fallen: enemies of this mission that are gone already, by their place in the list. */
export function createWorld(level: Level, seats: readonly number[], fallen: readonly number[], seed: number, builds?: readonly (Build | undefined)[]): World {
  const own = level.starts, starts = own && own.length >= seats.length ? own : places(level.grid, level.start, seats.length), face = level.start.x < COLS / 2 ? 0 : Math.PI;
  const way = own ? flow(level.grid.map((c) => (c === SUGAR ? EMPTY : c)), own.slice(0, seats.length)) : [];
  const tanks = [
    ...level.foes.map((f, i) => ({ ...tank(i, -1, f.kind, f.x, f.y, own ? guards(way, f) : Math.PI - face), alive: !fallen.includes(i), ...special(f, seats.length) })),
    // Two camps of two, see campaign/index.ts: up to two are together, three and four are in both
    ...seats.map((s, i) => { const at = starts[i % starts.length]!; return fit(tank(100 + s, s, null, at.x, at.y, own ? middle(at) : face), builds?.[s]); }),
  ];
  return {
    rng: seed >>> 0, time: 0, nextId: 1000 + (level.mines?.length ?? 0), grid: level.grid.slice(), tanks, shells: [],
    mines: (level.mines ?? []).map((m, i): Mine => ({ id: 1000 + i, owner: NOBODY, x: m.x, y: m.y, t: MINE.fuse, age: 0 })), blasts: [], flow: [], kills: [], events: [],
  };
}
/** What only the kinds of the campaign have */
function special(f: Foe, players: number): Partial<Tank> {
  const k = kindOf(f.kind);
  const hits = k.boss && k.boss.hits + k.boss.crew * Math.max(0, players - 1);
  return { ...(f.post && { post: true }), ...(k.size && { size: k.size }), ...(hits && { hits, full: hits }) };
}
/** An enemy of a drawn map looks along the way that leads to the start */
function guards(way: readonly number[], f: { x: number; y: number }): number {
  const c = Math.floor(f.x), r = Math.floor(f.y);
  const sides = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy]) => {
    const x = c + dx!, y = r + dy!, d = x < 0 || y < 0 || x >= COLS || y >= ROWS ? -1 : way[y * COLS + x]!;
    return { a: Math.atan2(dy!, dx!), d: d < 0 ? 1e9 : d };
  });
  return sides.reduce((a, b) => (b.d < a.d ? b : a)).a;
}
/** From the start to the middle of the map, straight along a line or a column */
function middle(at: { x: number; y: number }): number {
  const dx = COLS / 2 - at.x, dy = ROWS / 2 - at.y;
  return Math.abs(dx) > Math.abs(dy) ? Math.atan2(0, dx) : Math.atan2(dy, 0);
}

export const fit = (t: Tank, build: Build | undefined): Tank => (build ? { ...t, build: { ...build }, ...armoured(build) } : t);
/** The armour of a build, new. way: if the table has its shields another way. */
export function armoured(b: Build, way?: NewWay): Pick<Tank, 'armoured' | 'spare'> {
  const { hits } = platesFor(b, way);
  return { armoured: hits > 0, ...(hits > 1 && { spare: hits - 1 }) };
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
  settle(w, t, ox, oy);
}
/** Steered like a tank, see shield.ts */
function roll(w: World, t: Tank, i: Input, b: Build): void {
  const ox = t.x, oy = t.y, { go, turn } = levers(i.mx, i.my);
  t.hull += turn * turning(b) * TICK;
  t.x += Math.cos(t.hull) * go * b.speed * TICK;
  t.y += Math.sin(t.hull) * go * b.speed * TICK;
  settle(w, t, ox, oy);
}
/** One that shows its shield: the hull turns to the foe, and the tank only drives along the hull */
function march(w: World, t: Tank, i: Input, k: Kind): void {
  const ox = t.x, oy = t.y, { speed, turn, to } = faceFoe(w, t, i, k);
  t.hull = turnTo(t.hull, to, turn * TICK);
  const along = Math.cos(t.hull) * i.mx + Math.sin(t.hull) * i.my, go = Math.abs(along) > 0.25 ? along * speed * TICK : 0;
  t.x += Math.cos(t.hull) * go;
  t.y += Math.sin(t.hull) * go;
  settle(w, t, ox, oy);
}
/** Out of everything it cannot be in */
function settle(w: World, t: Tank, ox: number, oy: number): void {
  const own = bodyOf(t);
  for (const o of w.tanks) {
    if (o === t || !o.alive) continue;
    const dx = t.x - o.x, dy = t.y - o.y, d = Math.hypot(dx, dy), apart = own + bodyOf(o);
    if (d < apart && d > 1e-6) { t.x = o.x + (dx / d) * apart; t.y = o.y + (dy / d) * apart; }
  }
  [t.x, t.y] = collide(w.grid, t.x, t.y, own);
  t.vx = (t.x - ox) / TICK; t.vy = (t.y - oy) / TICK;
}

/** Where a shell would leave the horn, null if something is right in front of it */
export function muzzle(g: Grid, t: Tank, a: number): { x: number; y: number } | null {
  const size = t.size ?? 1, ahead = MUZZLE * size;
  for (const d of [BODY * size, ahead + SHELL]) if (stopsShell(g, t.x + Math.cos(a) * d, t.y + Math.sin(a) * d)) return null;
  return { x: t.x + Math.cos(a) * ahead, y: t.y + Math.sin(a) * ahead };
}

/** Shells and mines of one beetle that are on the desk: only so many of them at once */
export const flying = (w: World, owner: number): number => w.shells.filter((s) => s.owner === owner && !s.rocket).length;
export const laid = (w: World, owner: number): number => w.mines.filter((m) => m.owner === owner).length;

function act(w: World, t: Tank, i: Input): void {
  const b = buildOf(t);
  const gun = t.kind ? kindOf(t.kind).gun : { speed: b.shellSpeed, bounces: b.bounces, most: b.magazine, cooldown: b.cooldown, dart: false };
  // Enemies of the campaign are quicker with their guns the further it goes, bosses have their own rules
  const wits = t.kind && !kindOf(t.kind).boss ? w.wits : undefined, most = gun.most && gun.most + Math.floor(wits?.more ?? 0);
  const mines = t.kind ? kindOf(t.kind).mines : b.second === 'mine' ? b.mines : 0;
  t.cool -= TICK;
  if (i.fire && t.cool <= 0 && flying(w, t.id) < most) {
    const at = muzzle(w.grid, t, t.horn);
    if (at) {
      w.shells.push({ id: w.nextId++, owner: t.id, ...at, vx: Math.cos(t.horn) * gun.speed, vy: Math.sin(t.horn) * gun.speed, left: gun.bounces, dart: gun.dart, born: w.time, ...(b.breaker && { breaks: true }) });
      t.cool = gun.cooldown / (wits?.fire ?? 1);
      if (wits?.fire && t.burst > 0 && --t.burst) t.cool = kindOf(t.kind!).gun.gap;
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
  // Whoever has shot it has all that go with it
  if (t.kind === 'cracker') {
    w.blasts.push({ x: t.x, y: t.y, t: MINE.lasts, owner: by, reach: CRACKER.reach });
    w.events.push(['boom', t.x, t.y, t.id, CRACKER.reach]);
  }
  if (t.kind !== 'supply' || !w.boxes) return;
  w.boxes.push({ id: w.nextId++, x: t.x, y: t.y, from: t.id });
  w.events.push(['box', t.x, t.y, -1]);
}

/** Whether its shield holds what comes from there. That of a fortress is all around it, until it is blown open. */
export const holds = (t: Tank, from: { x: number; y: number }): boolean => {
  const shield = t.kind ? kindOf(t.kind).shield : undefined;
  return !!shield && !t.open && Math.abs(angleDiff(Math.atan2(from.y - t.y, from.x - t.x), t.hull)) <= shield;
};
/** above: a grenade */
type Hit = 'shell' | 'blast' | 'mine' | 'above';
/** Through a shield only a mine and a grenade get. true: this hit is dealt with */
function sturdy(w: World, t: Tank, by: number, from: { x: number; y: number }, hit: Hit): boolean {
  const strong = hit === 'mine' || hit === 'above';
  if (!strong && holds(t, from)) {
    delete t.post;
    return true;
  }
  return t.hits !== undefined && bossHit(w, t, by, strong);
}

/** One of its own side's that lies there for the others, and does not go off soon */
export const spared = (w: World, t: Tank, m: Mine): boolean => m.t > MINE.flash && w.tanks.some((o) => o.id === m.owner && o.kind === 'mole' && sideOf(o) === sideOf(t));

/** A hit by a shell or a blast */
function strike(w: World, t: Tank, by: number, from: { x: number; y: number }, hit: Hit = 'shell'): void {
  if (!t.alive) return;
  const said = w.events.length;
  if ((t.guard ?? 0) > 0 || (t.kind && sturdy(w, t, by, from, hit))) {
    // Whoever shoots at one that it does nothing to sees that: no shell is gone without a spark
    if (hit === 'shell' && w.events.length === said) w.events.push(['bounce', from.x, from.y, t.id]);
    return;
  }
  // What comes from above goes past every plate, whichever way the table has its shields
  if (!t.armoured || hit === 'above' || !shieldHolds(w, t, from)) { destroy(w, t, by); return; }
  if (t.spare) t.spare--; else t.armoured = false;
  t.guard = MINE.lasts + TICK;
  w.events.push(['bounce', t.x, t.y, t.id]);
}

export function launch(w: World, t: Tank): void {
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
  t.rocketIn = waitOf(buildOf(t));
  t.cool = Math.max(t.cool, STRAIGHT.hold);
  t.shown = 0.5;
  w.events.push(['rocket', at.x, at.y, t.id]);
}

/** The rocket is gone, and the wait for the next one starts */
function drop(w: World, r: Rocket): void {
  w.rockets = w.rockets!.filter((o) => o !== r);
  const t = w.tanks.find((o) => o.id === r.owner);
  if (t) t.rocketIn = t.kind ? KITE.wait / (w.wits?.fire ?? 1) : waitOf(buildOf(t));
}
/** How far a rocket of this tank reaches when it goes off */
const charge = (w: World, owner: number, blast: number): number => blast + (w.tanks.find((t) => t.id === owner)?.build?.charge ?? 0);
export function explode(w: World, r: Rocket): void {
  drop(w, r);
  const reach = charge(w, r.owner, guidedOf(w.tanks.find((t) => t.id === r.owner)?.build).blast);
  w.blasts.push({ x: r.x, y: r.y, t: MINE.lasts, owner: r.owner, reach });
  w.events.push(['boom', r.x, r.y, r.owner, reach]);
}
function shotDown(w: World, r: Rocket): void {
  drop(w, r);
  w.events.push(['puff', r.x, r.y, r.owner]);
}

export function steer(r: Rocket, i: Input, turn: number): void {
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
    if (shell) { w.shells = w.shells.filter((s) => s !== shell || s.rocket); shotDown(w, r); continue; }
    const hit = w.tanks.find((t) => t.alive && Math.hypot(t.x - r.x, t.y - r.y) < bodyOf(t) + ROCKET.size && !spares(w, t, r.owner));
    if (hit) { strike(w, hit, r.owner, r); explode(w, r); continue; }
    const mine = w.mines.find((m) => Math.hypot(m.x - r.x, m.y - r.y) < 0.32);
    if (mine) { mine.t = 0; mine.by = r.owner; explode(w, r); }
  }
}

/**
 * Lobs a grenade over the walls, for whoever wants to: a player, an enemy, a boss several at once. It comes down at that place (or the
 * closest one on the table), and everybody sees the ring there from now on. owner: whose it is, for its colour and for whom it spares.
 * from: the owner if left out; time: seconds in the air, after the distance if left out; above: it falls out of the sky, right over the place.
 */
export function lob(w: World, owner: number, to: { x: number; y: number }, how: { from?: { x: number; y: number }; time?: number; reach?: number; above?: boolean; mine?: boolean } = {}): Lob {
  const x = Math.max(0, Math.min(COLS, to.x)), y = Math.max(0, Math.min(ROWS, to.y)), by = w.tanks.find((t) => t.id === owner), start = how.from ?? (how.above ? undefined : by) ?? { x, y };
  const of = Math.min(GRENADE.longest, how.time ?? GRENADE.time + GRENADE.far * Math.hypot(x - start.x, y - start.y));
  const made: Lob = { id: w.nextId++, owner, fx: start.x, fy: start.y, x, y, t: of, of, reach: how.reach ?? GRENADE.reach, ...(how.above && { above: true }), ...(how.mine && { mine: true }) };
  (w.lobs ??= []).push(made);
  w.events.push(['lob', by?.x ?? start.x, by?.y ?? start.y, owner]);
  return made;
}
/** They come down by the clock alone, whatever has become of whoever fired them */
function stepLobs(w: World): void {
  if (!w.lobs?.length) return;
  for (const o of w.lobs) {
    o.t -= TICK;
    if (o.t > 1e-9) continue;
    if (o.mine) {
      if (cellAt(w.grid, o.x, o.y) === EMPTY) { w.mines.push({ id: w.nextId++, owner: NOBODY, x: o.x, y: o.y, t: MINE.fuse, age: 0 }); w.events.push(['mine', o.x, o.y, -1]); }
      continue;
    }
    w.blasts.push({ x: o.x, y: o.y, t: MINE.lasts, owner: o.owner, reach: o.reach, over: true });
    w.events.push(['boom', o.x, o.y, o.owner, o.reach]);
  }
  w.lobs = w.lobs.filter((o) => o.t > 1e-9);
}
/** Something on the table that is about to go off. falls: a grenade that is still in the air, nothing but its time sets it off */
export type Charge = Mine & { falls?: true };
/** For whoever thinks: all that one has to stay out of, the mines and the rings of the grenades in the air. late: seconds until it notices a ring */
export const charges = (w: World, late = 0): readonly Charge[] => {
  const seen = w.lobs?.filter((o) => o.of - o.t >= late);
  return seen?.length ? [...w.mines, ...seen.map((o): Charge => ({ id: o.id, owner: o.owner, x: o.x, y: o.y, t: o.t, age: o.of - o.t, reach: o.reach, falls: true }))] : w.mines;
};

function burst(w: World, s: Shell): void {
  const reach = charge(w, s.owner, STRAIGHT.blast);
  w.blasts.push({ x: s.x, y: s.y, t: MINE.lasts, owner: s.owner, reach });
  w.events.push(['boom', s.x, s.y, s.owner, reach]);
}

/** In how many pieces a straight rocket takes a step */
export const piecesOf = (s: Flying): number => Math.ceil((Math.hypot(s.vx, s.vy) * TICK) / SHELL);
/** A straight rocket goes on for a moment. false: there is a wall, and it stays where it is. */
export function rush(grid: Grid, s: Flying, dt: number): boolean {
  const speed = Math.hypot(s.vx, s.vy), far = speed * dt, dx = s.vx / speed, dy = s.vy / speed;
  if (stopsShell(grid, s.x + dx * (far + STRAIGHT.size), s.y + dy * (far + STRAIGHT.size))) return false;
  s.x += dx * far; s.y += dy * far;
  return true;
}
/** One step of a straight rocket, in pieces so short that it cannot jump over anything. true: it has gone off. */
function streak(w: World, s: Shell): boolean {
  for (let i = 0, pieces = piecesOf(s); i < pieces; i++) {
    if (!rush(w.grid, s, TICK / pieces)) { burst(w, s); return true; }
    const hit = w.tanks.find((t) => t.alive && Math.hypot(t.x - s.x, t.y - s.y) < bodyOf(t) + STRAIGHT.size && !spares(w, t, s.owner));
    if (hit) { strike(w, hit, s.owner, s); burst(w, s); return true; }
    const mine = w.mines.find((m) => Math.hypot(m.x - s.x, m.y - s.y) < 0.32);
    if (mine) { mine.t = 0; mine.by = s.owner; burst(w, s); return true; }
  }
  return false;
}

/** A shell that blows cubes away: those that it would come off from now */
function breaks(w: World, s: Shell): boolean {
  const x = s.x + s.vx * TICK + Math.sign(s.vx) * SHELL, y = s.y + s.vy * TICK + Math.sign(s.vy) * SHELL;
  for (const [cx, cy] of [[x, s.y], [s.x, y]] as const) {
    if (cellAt(w.grid, cx, cy) !== SUGAR) continue;
    w.grid[Math.floor(cy) * COLS + Math.floor(cx)] = EMPTY;
    w.events.push(['crumble', Math.floor(cx) + 0.5, Math.floor(cy) + 0.5, -1]);
    return true;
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
    if (s.breaks && breaks(w, s)) { gone.add(s); w.events.push(['puff', s.x, s.y, s.owner]); continue; }
    if (fly(w.grid, s, TICK, SHELL)) {
      if (--s.left < 0) { gone.add(s); w.events.push(['puff', s.x, s.y, s.owner]); continue; }
      w.events.push(['bounce', s.x, s.y, s.owner]);
    }
    const hit = w.tanks.find((t) => t.alive && Math.hypot(t.x - s.x, t.y - s.y) < bodyOf(t) + SHELL && !spares(w, t, s.owner));
    if (hit) { gone.add(s); strike(w, hit, s.owner, s); continue; }
    const mine = w.mines.find((m) => Math.hypot(m.x - s.x, m.y - s.y) < 0.32 && !(m.owner === s.owner && m.age < 0.5));
    if (mine) { gone.add(s); mine.t = 0; mine.by = s.owner; }
  }
  // Two that meet cancel each other out. A rocket flies on, whatever meets it.
  w.shells.forEach((a, i) => w.shells.slice(i + 1).forEach((b) => {
    if (gone.has(a) || gone.has(b) || Math.hypot(a.x - b.x, a.y - b.y) > SHELL * 2.6) return;
    // Its own shells and its own rocket pass each other: the rocket overtakes what was fired just before it
    if ((a.rocket && b.rocket) || (a.owner === b.owner && (a.rocket || b.rocket))) return;
    if (!a.rocket) gone.add(a);
    if (!b.rocket) gone.add(b);
    w.events.push(['puff', (a.x + b.x) / 2, (a.y + b.y) / 2, -1]);
  }));
  if (gone.size) w.shells = w.shells.filter((s) => !gone.has(s));
}

function stepMines(w: World): void {
  for (const m of w.mines) {
    if (m.owner === NOBODY && m.t === MINE.fuse) {
      if (w.tanks.some((t) => t.alive && Math.hypot(t.x - m.x, t.y - m.y) < LYING.near + bodyOf(t) - BODY)) m.t = MINE.hurry;
      continue;
    }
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
    const hit = b.over ? 'above' : reachOf(b) < LYING.rocket ? 'blast' : 'mine';
    for (const t of w.tanks) if (t.alive && within(t, bodyOf(t) * 0.5) && !spares(w, t, b.owner)) strike(w, t, b.owner, b, hit);
    for (const m of w.mines) if (within(m)) m.t = Math.min(m.t, 0.05);
    w.shells = w.shells.filter((s) => s.rocket || !within(s));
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
  if (w.shield === 'tank') roll(w, t, i, b);
  else drive(w, t, i, b.speed, b.turn);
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

/** Where a grenade of this tank would come down if the button were let go now: along its gun, over everything, but never off the table */
export function landing(t: Tank): { x: number; y: number } {
  const dx = Math.cos(t.horn), dy = Math.sin(t.horn), room = (at: number, d: number, size: number): number => (Math.abs(d) < 1e-6 ? Infinity : ((d > 0 ? size - EDGE : EDGE) - at) / d);
  const far = Math.max(0, Math.min(throwOf(t.hold ?? 0, launcherOf(buildOf(t)).most), room(t.x, dx, COLS), room(t.y, dy, ROWS)));
  return { x: t.x + dx * far, y: t.y + dy * far };
}
/** The places of the two others of three grenades, to the left and to the right of the one in the middle */
export const beside = (from: { x: number; y: number }, at: { x: number; y: number }, apart: number): { x: number; y: number }[] => {
  const a = Math.atan2(at.y - from.y, at.x - from.x), keep = (v: number, size: number): number => Math.max(EDGE, Math.min(size - EDGE, v));
  return [-apart, apart].map((d) => ({ x: keep(at.x - Math.sin(a) * d, COLS), y: keep(at.y + Math.cos(a) * d, ROWS) }));
};
/** So far from the border a grenade comes down at least */
const EDGE = 0.3;
export const reachOfLauncher = (t: Tank): number => launcherOf(buildOf(t)).reach;
/** A tank with a launcher drives and shoots like any other. Its grenade goes when the button is let go, and only a fresh press begins to aim. */
function grenadier(w: World, t: Tank, i: Input): void {
  const pressed = i.mine && !t.second;
  t.second = i.mine;
  if (t.rocketIn) t.rocketIn = Math.max(0, t.rocketIn - TICK);
  command(w, t, i);
  if (pressed && !t.rocketIn && t.hold === undefined) t.hold = 0;
  if (t.hold === undefined) return;
  if (i.held) { t.hold += TICK; return; }
  const { reach, apart = 0 } = launcherOf(buildOf(t)), at = landing(t);
  lob(w, t.id, at, { reach });
  if (apart) for (const side of beside(t, at, apart)) lob(w, t.id, side, { reach });
  delete t.hold;
  t.rocketIn = waitOf(buildOf(t));
  t.shown = 0.5;
}
const SECONDS: Record<Exclude<Build['second'], 'mine'>, (w: World, t: Tank, i: Input, b: Build) => void> = { rocket: rocketeer, straight: rocketeer, launcher: grenadier };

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
      if (t.build && t.build.second !== 'mine') { SECONDS[t.build.second](w, t, i, t.build); continue; }
      command(w, t, i);
      continue;
    }
    if ((t.post || t.arrives) && watching(w, t)) continue;
    const k = kindOf(t.kind), i = (FOES[t.kind] ?? think)(w, t, k);
    if (k.shield) march(w, t, i, k);
    else drive(w, t, i, w.wits && !k.boss ? k.speed * w.wits.speed : k.speed, k.turn);
    act(w, t, i);
  }
  for (const [name, x, y, id] of w.events) if (w.wits && id >= 100 && LOUD.has(name)) { w.heard = { x, y, at: w.time }; w.loud ??= w.time; }
  stepShells(w);
  stepRockets(w);
  stepLobs(w);
  stepMines(w);
  if (w.boxes?.length) fetch(w);
  if (w.tanks.some((t) => t.alive && t.kind)) impatient(w, inputs);
}

/** What everybody on the table hears of a player */
const LOUD: ReadonlySet<EventName> = new Set<EventName>(['shot', 'rocket', 'dart', 'lob']);
/**
 * Whoever has left must not hold up the others: if no player does anything for long, those at their posts go looking for them. Some
 * cannot come, they stand or are behind a door. If somebody who is out waits for the next try, those who do nothing are out as well then.
 */
function impatient(w: World, inputs: readonly (Input | undefined)[]): void {
  const players = w.tanks.filter((t) => t.seat >= 0), here = players.filter((t) => t.alive);
  const busy = here.some((t) => { const i = inputs[t.seat]; return i && (i.fire || i.mine || i.held || Math.hypot(i.mx, i.my) > 0.1); });
  w.idle = busy ? 0 : (w.idle ?? 0) + TICK;
  if (w.idle < POST.patience) return;
  for (const t of w.tanks) delete t.post;
  if (w.idle > POST.patience + POST.waits && here.length < players.length) for (const t of here) destroy(w, t, t.id);
}

/** A player who drives over a box has its life */
function fetch(w: World): void {
  w.boxes = w.boxes!.filter((b) => {
    const by = w.tanks.find((t) => t.alive && t.seat >= 0 && Math.hypot(t.x - b.x, t.y - b.y) < BOX.near);
    if (!by) return true;
    w.found = (w.found ?? 0) + 1;
    if (b.from !== undefined) (w.given ??= []).push(b.from);
    w.events.push(['life', b.x, b.y, by.id]);
    return false;
  });
}
