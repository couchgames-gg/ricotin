/** Plays by itself: behind the title, in tests and for pictures. A decent player, not a perfect one: it looks a moment ahead, tries a few banks and misses a little. */
import { BODY, MINE, ROCKET, SHELL, STRAIGHT, THROWER, TICK, guidedOf, holdFor, kindOf, launcherOf } from './content';
import { between } from './foes';
import { COLS, EMPTY, ROWS, SUGAR, collide, flow, fly, stopsShell, stopsTank } from './map';
import { next, range, type Dice } from './rng';
import type { Run } from './run';
import { NOBODY, angleDiff, bodyOf, buildOf, charges, holds, laid, muzzle, reachOf, sideOf, type Mine, type Shell, type Tank, type World } from './world';

const AHEAD = 12, SPAN = 0.08;
/** Math.hypot() is slow, and nobody here needs its last digit */
const hypot = (a: number, b: number): number => Math.sqrt(a * a + b * b);

/** true: a shell fired this way gets a foe before it gets anybody of the own side */
function lands(w: World, me: Tank, a: number, bounces = buildOf(me).bounces): boolean {
  const at = muzzle(w.grid, me, a);
  if (!at) return false;
  const s = { ...at, vx: Math.cos(a), vy: Math.sin(a) };
  let left = bounces;
  for (let way = 0; way < 24; way += 0.12) {
    if (fly(w.grid, s, 0.12, SHELL) && --left < 0) return false;
    for (const o of w.tanks) {
      if (!o.alive || (o === me && left === bounces)) continue;
      const dx = o.x - s.x, dy = o.y - s.y;
      const foe = sideOf(o) !== sideOf(me);
      const near = foe ? 0.5 + bodyOf(o) - BODY : 0.7746;
      // One behind its shield, or that is down already, is no target
      if (dx * dx + dy * dy < near * near) return foe && !o.down && !holds(o, s);
    }
  }
  return false;
}

/** Something worth to be set off from here: a mine beside the cubes in the way, or beside one that only a mine gets at */
function charge(w: World, me: Tank, shut: boolean, foes: readonly Tank[]): Mine | null {
  const cubes = (m: Mine): boolean => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => w.grid[Math.floor(m.y + dy!) * COLS + Math.floor(m.x + dx!)] === SUGAR && m.x + dx! > 0 && m.x + dx! < COLS);
  // One takes the next ones along: far enough from all of them
  const safe = (first: Mine): boolean => chainOf(w, first).every((m) => w.tanks.every((t) => !t.alive || sideOf(t) !== sideOf(me) || hypot(t.x - m.x, t.y - m.y) > reachOf(m) + 0.6));
  return w.mines.find((m) => (m.owner === me.id || m.owner === NOBODY) && m.age + (m.owner === NOBODY ? 1 : 0) > 0.6 && safe(m) && between(w, me, m) === 'nothing' &&
    ((shut && cubes(m)) || (m.owner === NOBODY && hypot(m.x - me.x, m.y - me.y) < 5.5) || foes.some((f) => f.kind && !!kindOf(f.kind).shield && !f.open && hypot(f.x - m.x, f.y - m.y) < reachOf(m) + bodyOf(f) * 0.4))) ?? null;
}

/** Where every shell on the desk will be in the next second */
const paths = (w: World, late: number): number[][] => w.shells.filter((s) => !late || w.time - (s.born ?? 0) >= late).map((shell) => {
  const s = { x: shell.x, y: shell.y, vx: shell.vx, vy: shell.vy }, at: number[] = [];
  let left = shell.left;
  for (let i = 0; i < AHEAD; i++) {
    if (fly(w.grid, s, SPAN, SHELL) && --left < 0) break;
    at.push(s.x, s.y);
  }
  return at;
});

/** late: seconds until it sees a new shell; shaky: how far off it aims (rad); rest: it fires every so many looks */
export interface Hands { late: number; shaky: number; rest: number; stick?: Skill }
/**
 * How good somebody with a stick is. error: spread of the aim (rad); react: seconds until a new shell is noticed; miss: share of the
 * shells that never are; minds: how many of them at once; steer: seconds between choices of way, ways: how many directions;
 * settle: seconds on a new target before a shot; pause: seconds between bursts; lead: how much it aims ahead; bank: seconds without
 * a free shot until it tries walls; aside: seconds for which it stays away from where a shell came close.
 */
export interface Skill { error: number; react: number; miss: number; minds: number; steer: number; ways: number; settle: number; pause: readonly [number, number]; lead: number; bank: number; aside: readonly [number, number];
  /** What people have who play to win, all missing for the others, see PAIR. second: fires its rocket at people; rings: gets out of the ring of a grenade as if it was the only thing there is */
  second?: boolean; rings?: boolean; /** Share of the shells right at it that it shoots at */ parry?: number }
const SURE: Hands = { late: 0, shaky: 0.04, rest: 3 };
/** Somebody who plays for an evening now and then. A guess that npm run campaign measures with, until enough people have played. */
export const AVERAGE: Hands = { late: 0.4, shaky: 0.09, rest: 5 };
/** Somebody with a stick: rough aim, late notice of shells, banks off one wall after a while, bursts with rests. */
export const STICK: Hands = { late: 0.45, shaky: 0.13, rest: 0, stick: { error: 0.13, react: 0.45, miss: 0.25, minds: 2, steer: 1 / 3, ways: 8, settle: 0.4, pause: [0.8, 1.5], lead: 0.4, bank: 1, aside: [1.2, 2] } };
/**
 * One of four who know the game and got through the campaign of December 2026 at their first evening. That campaign is what it was
 * measured with. Notices late what a machine would see at once, aims a little off, and has two hands like everybody.
 */
export const CREW: Hands = { late: 0.28, shaky: 0.06, rest: 0, stick: { error: 0.06, react: 0.28, miss: 0.1, minds: 4, steer: 0.13, ways: 16, settle: 0.2, pause: [0.25, 0.6], lead: 0.75, bank: 0.6, aside: [0.5, 1] } };

/**
 * Two who play to win. They get to between mission 28 and 38 of the campaign as it was before the enemies worked together, as two
 * people who have played since the beginning did at their second try: quicker and surer hands than CREW, missiles at people, out of
 * every ring, and they shoot most shells out of the air that come right at them.
 */
export const PAIR: Hands = { ...CREW, stick: { ...CREW.stick!, error: 0.03, react: 0.2, miss: 0.03, minds: 6, steer: 0.09, settle: 0.1, pause: [0.1, 0.3], lead: 0.95, second: true, rings: true, parry: 0.9 } };

/** Between two that are equally far away it would go back and forth for ever: after a minute, if all wait at their posts, only one of them counts */
const undecided = (w: World, foes: Tank[]): Tank[] => (w.time > 60 && foes.every((f) => f.post) ? foes.slice().sort((a, b) => a.id - b.id).slice(0, 1) : foes);
/** When an enemy was last hurt or gone, for each desk: after 15 quiet seconds the stand-in closes in rather than wait forever */
const hurtAt = new WeakMap<World, { key: string; at: number }>();

interface StickState {
  dice: Dice; look: number; looks: number; target: number | null; since: number; error: number;
  burst: number; wait: number; lastShot: number; steer: number; clear: boolean; aim: number;
  cool: number; shells: Record<number, { at: number; ignored: boolean }>;
  freeAt: number; bankTry: number; bankIndex: number; tryAt: number;
  twist: number; twistAt: number; coverUntil: number; avoidAt: number; avoidX: number; avoidY: number;
  trail: { x: number; y: number; t: number }[]; retreat: { x: number; y: number; until: number } | null;
}
const sticks = new WeakMap<World, StickState[]>();
/** A generator of its own per stand-in and mission, so chance never touches the state of the run. */
function stickOf(w: World, seat: number): StickState {
  let all = sticks.get(w);
  if (!all) sticks.set(w, (all = []));
  return (all[seat] ??= {
    dice: { rng: (Math.imul(w.rng ^ 0x9e3779b9, 1664525) + seat * 1013904223 + 1) >>> 0 },
    look: 0, looks: 0, target: null, since: -10, error: 0, burst: 0, wait: 0, lastShot: 0, steer: 0, clear: false, aim: 0, cool: 0, shells: {},
    freeAt: 0, bankTry: 0, bankIndex: 0, tryAt: 0, twist: -1, twistAt: 0, coverUntil: 0, avoidAt: -10, avoidX: 0, avoidY: 0,
    trail: [], retreat: null,
  });
}

/** true: a shell along a would get the own side or set off a mine that reaches them within 1.2 s */
function riskyShot(w: World, me: Tank, a: number): boolean {
  const build = buildOf(me), at = muzzle(w.grid, me, a);
  if (!at) return false;
  const side = sideOf(me), s = { ...at, vx: Math.cos(a) * build.shellSpeed, vy: Math.sin(a) * build.shellSpeed };
  let left = build.bounces;
  for (let t = 0; t < 6; t += TICK) {
    if (fly(w.grid, s, TICK, SHELL) && --left < 0) break;
    const at = t + TICK, px = (o: Tank): number => Math.min(COLS - 0.43, Math.max(0.43, o.x + o.vx * at)), py = (o: Tank): number => Math.min(14.57, Math.max(0.43, o.y + o.vy * at));
    if (w.tanks.some((o) => o.alive && sideOf(o) === side && (hypot(px(o) - s.x, py(o) - s.y) < bodyOf(o) + SHELL || hypot(o.x - s.x, o.y - s.y) < bodyOf(o) + SHELL || (t > 0.5 && hypot(o.x - s.x, o.y - s.y) < 3)))) return true;
    if (w.tanks.some((o) => o.alive && sideOf(o) !== side && hypot(o.x - s.x, o.y - s.y) < bodyOf(o) + SHELL)) return false;
    for (const m of w.mines) {
      if (hypot(m.x - s.x, m.y - s.y) >= 0.32 || (m.owner === me.id && m.age < 0.5)) continue;
      return chainOf(w, m).some((b) => w.tanks.some((o) => o.alive && sideOf(o) === side && (hypot(px(o) - b.x, py(o) - b.y) < reachOf(b) + bodyOf(o) * 0.5 || hypot(o.x - b.x, o.y - b.y) < reachOf(b) + bodyOf(o) * 0.5)));
    }
  }
  return false;
}
/** true: a shell of the other side is on its way towards this tank */
function toward(w: World, me: Tank, side: number): boolean {
  const check = (o: { x: number; y: number; vx: number; vy: number; owner: number }): boolean => {
    const from = w.tanks.find((t) => t.id === o.owner);
    if (from && sideOf(from) === side) return false;
    return (me.x - o.x) * o.vx + (me.y - o.y) * o.vy > 0;
  };
  if (w.shells.some(check)) return true;
  return (w.rockets ?? []).some((r) => check({ x: r.x, y: r.y, vx: Math.cos(r.angle) * ROCKET.speed, vy: Math.sin(r.angle) * ROCKET.speed, owner: r.owner }));
}
/** true: a shell or rocket could hit this mine before it is gone */
function mineThreat(w: World, m: Mine): boolean {
  for (const shell of w.shells) {
    const s = { x: shell.x, y: shell.y, vx: shell.vx, vy: shell.vy };
    let left = shell.left;
    for (let i = 0; i < 60; i++) {
      if (hypot(s.x - m.x, s.y - m.y) < 0.32) return true;
      if (fly(w.grid, s, TICK, SHELL) && --left < 0) break;
    }
  }
  for (const r of w.rockets ?? []) {
    const s = { x: r.x, y: r.y, vx: Math.cos(r.angle) * ROCKET.speed, vy: Math.sin(r.angle) * ROCKET.speed };
    for (let t = 0; t < r.t; t += TICK) {
      if (hypot(s.x - m.x, s.y - m.y) < 0.32) return true;
      s.x += s.vx * TICK; s.y += s.vy * TICK;
      if (stopsShell(w.grid, s.x, s.y)) break;
    }
  }
  return false;
}
/** This mine and all that go off with it */
function chainOf(w: World, first: Mine): Mine[] {
  const chain = [first];
  for (let k = 0; k < chain.length; k++) for (const o of w.mines) if (!chain.includes(o) && hypot(o.x - chain[k]!.x, o.y - chain[k]!.y) < reachOf(chain[k]!)) chain.push(o);
  return chain;
}
/** Steps to the closest free cell this far from all of these mines, to get out of their blast and around walls */
function awayFlow(w: World, mines: readonly Mine[], more: number): number[] {
  const dist = new Array<number>(COLS * ROWS).fill(-1), queue: number[] = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const x = (i % COLS) + 0.5, y = Math.floor(i / COLS) + 0.5;
    if (!w.grid[i] && mines.every((m) => hypot(x - m.x, y - m.y) >= reachOf(m) + more)) { dist[i] = 0; queue.push(i); }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!, c = i % COLS, d = dist[i]! + 1;
    for (const j of [c > 0 ? i - 1 : -1, c < COLS - 1 ? i + 1 : -1, i >= COLS ? i - COLS : -1, i < COLS * (ROWS - 1) ? i + COLS : -1])
      if (j >= 0 && dist[j] === -1 && !w.grid[j]) { dist[j] = d; queue.push(j); }
  }
  return dist;
}
/** A bell curve with spread 1, from the stand-in's own dice */
function bell(d: Dice): number {
  const u = Math.max(1e-9, next(d)), v = next(d);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
/** Shells the stick has noticed: some are missed for good, only the closest are minded */
function stickPaths(w: World, me: Tank, st: StickState, skill: Skill): number[][] {
  // A guided missile is watched like a shell that flies straight on, look by look
  const missiles = (w.rockets ?? []).map((r): Shell => ({ id: r.id, owner: r.owner, x: r.x, y: r.y, vx: Math.cos(r.angle) * ROCKET.speed, vy: Math.sin(r.angle) * ROCKET.speed, left: 0, dart: true }));
  const air = [...w.shells, ...missiles], live = new Set(air.map((s) => s.id));
  for (const key in st.shells) if (!live.has(Number(key))) delete st.shells[Number(key)];
  for (const shell of air) {
    if (st.shells[shell.id]) continue;
    const from = w.tanks.find((o) => o.id === shell.owner), own = shell.owner === me.id || (!!from && sideOf(from) === sideOf(me));
    st.shells[shell.id] = { at: own ? w.time : (shell.born ?? w.time) + skill.react, ignored: !own && next(st.dice) < skill.miss };
  }
  const ready = air.filter((s) => {
    const eye = st.shells[s.id]!;
    return !eye.ignored && w.time >= eye.at;
  }).sort((a, b) => hypot(a.x - me.x, a.y - me.y) - hypot(b.x - me.x, b.y - me.y));
  const ownOf = (s: Shell): boolean => {
    const from = w.tanks.find((o) => o.id === s.owner);
    return s.owner === me.id || (!!from && sideOf(from) === sideOf(me));
  };
  const ownShells = ready.filter(ownOf), near = ownShells.concat(ownShells, ready.filter((s) => !ownOf(s)).slice(0, skill.minds));
  return near.map((shell) => {
    const s = { x: shell.x, y: shell.y, vx: shell.vx, vy: shell.vy }, at: number[] = [];
    let left = shell.left;
    for (let i = 0; i < AHEAD; i++) {
      if (fly(w.grid, s, SPAN, SHELL) && --left < 0) break;
      at.push(s.x, s.y);
    }
    return at;
  });
}

/** What somebody with a launcher has in mind: where, how far off the hand is in seconds, and until when it tries */
const tosses = new WeakMap<Tank, { x: number; y: number; late: number; until: number }>();
/** The grenades of a stand-in: at somebody it cannot shoot at, or who stands, with the button held for as long as it needs. True while the turret is needed for it. */
function throws(w: World, me: Tank, input: Run['seats'][number]['input'], hands: Hands): boolean {
  const beat = Math.round(w.time / TICK) + me.seat * 5, { most, reach, apart = 0 } = launcherOf(buildOf(me));
  input.held = false;
  let o = tosses.get(me);
  if (!o && !me.rocketIn && beat % 30 === 0) {
    const foe = w.tanks.find((f) => {
      const d = Math.hypot(f.x - me.x, f.y - me.y);
      if (!f.alive || f.down || sideOf(f) === sideOf(me) || d < THROWER.least || d > most) return false;
      return w.tanks.every((q) => !q.alive || sideOf(q) !== sideOf(me) || Math.hypot(q.x - f.x, q.y - f.y) > reach + apart + 1);
    });
    // Not a new number every time: chance never touches the state of the run
    if (foe) tosses.set(me, (o = { x: foe.x + foe.vx * 0.6, y: foe.y + foe.vy * 0.6, late: Math.sin(beat * 7.13) * hands.shaky * 0.8, until: w.time + 1 }));
  }
  if (!o) return false;
  const far = Math.hypot(o.x - me.x, o.y - me.y), a = Math.atan2(o.y - me.y, o.x - me.x);
  if (me.hold !== undefined) {
    input.aim = a;
    input.held = me.hold < holdFor(far, most) + o.late;
    if (!input.held) tosses.delete(me);
    return true;
  }
  if (me.rocketIn || w.time > o.until) { tosses.delete(me); return false; }
  input.aim = a;
  if (Math.abs(angleDiff(a, me.horn)) < 0.1) input.mine = input.held = true;
  return true;
}

export function demo(r: Run, seat: number, hands: Hands = SURE): void {
  const w = r.world, me = w.tanks.find((t) => t.seat === seat && t.alive), input = r.seats[seat]?.input;
  if (!me || !input) return;
  const busy = buildOf(me).second === 'launcher' && throws(w, me, input, hands), { aim, mine } = input;
  drives(r, seat, hands);
  // Nobody points at two things: the gun waits until the grenade is on its way
  if (busy) { input.aim = aim; input.fire = false; input.mine = mine; }
}

/** Everything but the grenades */
function drives(r: Run, seat: number, hands: Hands): void {
  const w = r.world, me = w.tanks.find((t) => t.seat === seat && t.alive), input = r.seats[seat]?.input;
  if (!me || !input) return;
  if (hands.stick) { stick(w, me, input, seat, hands.stick); return; }
  const build = buildOf(me), side = sideOf(me);
  const foes = w.tanks.filter((t) => sideOf(t) !== side && t.alive).sort((a, b) => hypot(a.x - me.x, a.y - me.y) - hypot(b.x - me.x, b.y - me.y));
  const spot = Math.floor(me.y) * COLS + Math.floor(me.x), boxes = w.boxes ?? [];
  const beat = Math.round(w.time / TICK) + seat * 3;
  // A press waits for the gun, and by then it points somewhere else: at a friend, too
  const ready = me.cool <= 0 && w.shells.filter((x) => x.owner === me.id).length < Math.min(3, build.magazine);

  // Aim, a few times a second
  if (beat % 6 === 0) {
    const shut = foes.length > 0 && flow(w.grid, foes)[spot]! < 0;
    const wobble = Math.sin(beat * 12.9898 + seat) * hands.shaky;
    let shot: number | null = null;
    for (const foe of foes) {
      const t = (hypot(foe.x - me.x, foe.y - me.y) / build.shellSpeed) * 0.8;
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
      if (beat % (6 * hands.rest) === 0 && ready) input.fire = true;
    }
    if (shot === null) {
      const mine = charge(w, me, shut, foes);
      if (mine) {
        input.aim = Math.atan2(mine.y - me.y, mine.x - me.x) + wobble * 0.4;
        if (beat % 18 === 0 && ready) input.fire = true;
        return;
      }
    }
    if (shot === null && foes[0]) input.aim = Math.atan2(foes[0].y - me.y, foes[0].x - me.x);
  }

  if (beat % 6 !== 3) return;
  const goals = boxes.length && !foes.some((f) => hypot(f.x - me.x, f.y - me.y) < 5) ? boxes : undecided(w, foes);
  const key = w.tanks.map((t) => (t.seat < 0 ? `${t.id}:${t.alive ? 1 : 0}:${t.hits ?? 0}` : '')).join('|'), before = hurtAt.get(w);
  if (!before) hurtAt.set(w, { key, at: w.time });
  else if (before.key !== key) { before.key = key; before.at = w.time; }
  const quiet = w.time - (before?.at ?? 0), blind = quiet > 15;
  // Mines of the map in the way for too long: back off, until they can be set off from there
  const lying = blind && Math.floor(quiet / 6) % 2 ? w.mines.find((m) => m.owner === NOBODY && hypot(m.x - me.x, m.y - me.y) < 6) : undefined;
  let way = lying ? awayFlow(w, chainOf(w, lying), 0.9) : goals.length ? flow(w.grid, goals) : [];
  // Nobody can be reached: through the cubes then, with whatever opens them
  const shut = !lying && goals.length > 0 && way[spot]! < 0;
  if (shut) {
    way = flow(w.grid.map((c) => (c === SUGAR ? EMPTY : c)), goals);
    if (!w.mines.some((m) => m.owner >= 100 && hypot(m.x - me.x, m.y - me.y) < 5)) opens(w, me, input, way, spot);
  }
  const shells = paths(w, hands.late), own = (m: Mine): boolean => m.owner === me.id || w.tanks.some((t) => t.id === m.owner && t !== me && sideOf(t) === side);
  // While a charge of the own side lies there nobody goes on
  const waits = shut && w.mines.some((m) => own(m) && hypot(m.x - me.x, m.y - me.y) < 5);
  const keep = lying ? 0 : waits ? 1e9 : goals === boxes ? 0 : shut ? 1 : blind ? 1 : 6;
  // Something for a shield to drive over, except the general: its ring is too tight for a mine that spares whoever laid it
  const heavy = foes.find((f) => f.kind && f.kind !== 'general' && kindOf(f.kind).shield && kindOf(f.kind).speed && hypot(f.x - me.x, f.y - me.y) < 4.2);
  if (heavy && build.second === 'mine' && laid(w, me.id) < 1 && w.mines.every((m) => hypot(m.x - me.x, m.y - me.y) > 2)) input.mine = true;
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
        const d = hypot(path[j]! - px, path[j + 1]! - py);
        if (d < BODY + SHELL + 0.3) { score -= (d < BODY + SHELL + 0.08 ? 20 : 6) * (1 - (j / 2) / (AHEAD + 2)); break; }
      }
    for (const b of w.blasts) if (hypot(b.x - x, b.y - y) < reachOf(b) + 0.6) score -= 12;
    for (const m of charges(w)) {
      const d = hypot(m.x - x, m.y - y), wide = Math.max(0, 1 - d / (reachOf(m) + 0.8));
      // One of the map only goes off if somebody touches or shoots it: past it, but not for long
      score -= m.owner === NOBODY && m.t === MINE.fuse ? 2.5 * wide + 9 * Math.max(0, 1 - d / 1.4) : 8 * wide;
    }
    if (!blind) for (const f of foes) score -= 3 * Math.max(0, 1 - hypot(f.x - x, f.y - y) / (f.kind && kindOf(f.kind).shield ? 1.6 + bodyOf(f) : 5));
    for (const o of w.tanks) if (o !== me && o.alive && sideOf(o) === side) score -= Math.max(0, 1 - hypot(o.x - x, o.y - y) / 2);
    // Goes looking for them
    const there = stepsAt(x, y);
    if (here > keep && there >= 0) score += (here - there) * 0.9;
    // Around whoever has a shield
    for (const f of foes) {
      const shield = f.kind && kindOf(f.kind).shield, d = hypot(f.x - me.x, f.y - me.y);
      if (!shield || shield > 3 || d > 7 || between(w, me, f) !== 'nothing') continue;
      const side = (px: number, py: number): number => Math.abs(angleDiff(Math.atan2(py - f.y, px - f.x), f.hull));
      score += (side(x, y) - side(me.x, me.y)) * (shield > 1.5 ? 6 : 2.2);
      // Close enough to be quicker around it than it turns
      if (shield > 1.5 && d > 3.2) score += (d - hypot(f.x - x, f.y - y)) * 1.4;
    }
    if (score > best) { best = score; input.mx = dx; input.my = dy; }
  }
}

/** Somebody with a stick: rough aim, late notice of shells, banks off one wall after a while, bursts with rests. */
function stick(w: World, me: Tank, input: Run['seats'][number]['input'], seat: number, skill: Skill): void {
  const st = stickOf(w, seat), build = buildOf(me), side = sideOf(me);
  // Between two looks nobody needs to know
  const foes = w.time < st.look && w.time < st.steer ? [] : w.tanks.filter((t) => sideOf(t) !== side && t.alive).sort((a, b) => hypot(a.x - me.x, a.y - me.y) - hypot(b.x - me.x, b.y - me.y));
  const spot = Math.floor(me.y) * COLS + Math.floor(me.x), boxes = w.boxes ?? [];

  // A shot since the last look: the next one gets a new error and the burst counts down
  if (me.cool > st.cool + 0.02) {
    st.lastShot = w.time;
    if (st.burst > 0) st.burst--;
    if (!st.burst) st.wait = w.time + range(st.dice, ...skill.pause);
    st.error = bell(st.dice) * skill.error;
  }
  st.cool = me.cool;

  // Aim in short looks, with a little time to settle on a new target
  if (w.time >= st.look) {
    st.look = w.time + 0.1;
    st.looks++;
    let target: Tank | null = null, aim = 0, clear = false;
    for (const foe of foes) {
      const t = (hypot(foe.x - me.x, foe.y - me.y) / build.shellSpeed) * skill.lead;
      const a = Math.atan2(foe.y + foe.vy * t - me.y, foe.x + foe.vx * t - me.x);
      if (lands(w, me, a, 0)) { target = foe; aim = a; clear = true; break; }
    }
    if (clear) st.freeAt = w.time;
    if (!target && foes[0]) { target = foes[0]; aim = Math.atan2(foes[0].y - me.y, foes[0].x - me.x); }
    // No free shot for about a second: one try around one wall every quarter second
    const shieldFront = !!target && target.kind === 'shield' && !clear;
    if (!clear && target && build.bounces > 0 && w.time - st.freeAt >= (shieldFront ? 0.25 : skill.bank) && w.time >= st.bankTry) {
      st.bankTry = w.time + 0.25;
      st.bankIndex = (st.bankIndex + 1) % 16;
      const a = (st.bankIndex / 16) * Math.PI * 2 - Math.PI;
      if (lands(w, me, a, 1)) { aim = a; clear = true; }
    }
    const id = target ? target.id : null;
    if (id !== st.target) { st.target = id; st.since = w.time; }
    // A missile that comes closer is shot at, by whoever has noticed it
    const missile = (w.rockets ?? []).find((r) => sideOf(w.tanks.find((t) => t.id === r.owner) ?? me) !== side && (st.shells[r.id]?.ignored === false) && w.time >= st.shells[r.id]!.at && hypot(r.x - me.x, r.y - me.y) < 7 && between(w, me, r) === 'nothing');
    if (missile) {
      const t = hypot(missile.x - me.x, missile.y - me.y) / (build.shellSpeed + ROCKET.speed);
      aim = Math.atan2(missile.y + Math.sin(missile.angle) * ROCKET.speed * t - me.y, missile.x + Math.cos(missile.angle) * ROCKET.speed * t - me.x);
      clear = true;
      st.burst = Math.max(st.burst, 2);
      st.since = -10;
    }
    st.aim = aim;
    st.clear = clear;
    if (target && w.time - st.since >= skill.settle) input.aim = aim + st.error;
    if (!clear) {
      const shut = foes.length > 0 && flow(w.grid, foes)[spot]! < 0;
      const mine = charge(w, me, shut, foes);
      if (mine) {
        const a = Math.atan2(mine.y - me.y, mine.x - me.x) + st.error * 0.4;
        if (!riskyShot(w, me, a)) {
          input.aim = a;
          if (Math.round(w.time / TICK) % 18 === 0) input.fire = true;
        }
      }
    }
  }

  // Bursts of two or three shots, then rest; never a shell that comes back to the own side
  if (st.clear && st.target !== null && w.time - st.since >= skill.settle) {
    if (!st.burst && w.time >= st.wait) st.burst = next(st.dice) < 0.5 ? 2 : 3;
    if (st.burst > 0 && me.cool <= 0 && w.time >= st.tryAt) {
      const a = st.aim + st.error;
      if (riskyShot(w, me, a)) { st.error = bell(st.dice) * skill.error; st.tryAt = w.time + 0.15; }
      else { input.aim = a; input.fire = true; }
    }
  }

  if (skill.second && st.clear && st.target !== null && build.second === 'straight' && !me.rocketIn && !me.second && w.time - st.since >= skill.settle) {
    const foe = foes.length ? foes.find((f) => f.id === st.target) : w.tanks.find((f) => f.id === st.target);
    if (foe && foe.alive && between(w, me, foe) === 'nothing' && !(foe.kind && kindOf(foe.kind).shield && holds(foe, me))) {
      const d = hypot(foe.x - me.x, foe.y - me.y), t = (d / STRAIGHT.speed) * skill.lead, a = Math.atan2(foe.y + foe.vy * t - me.y, foe.x + foe.vx * t - me.x) + st.error;
      if (d > 2 && lands(w, me, a, 0) && !riskyShot(w, me, a)) { input.aim = a; input.fire = false; input.mine = true; }
    }
  }

  if (skill.parry && me.cool <= 0 && !input.mine) {
    const at = w.shells.find((s) => {
      const eye = st.shells[s.id], from = w.tanks.find((o) => o.id === s.owner);
      if (!eye || eye.ignored || w.time < eye.at || s.rocket || s.owner === me.id || (from && sideOf(from) === side)) return false;
      const fast = s.vx * s.vx + s.vy * s.vy, when = ((me.x - s.x) * s.vx + (me.y - s.y) * s.vy) / fast;
      return when > 0.12 && when < 0.9 && hypot(s.x + s.vx * when - me.x, s.y + s.vy * when - me.y) < BODY + 0.15 && ((s.id * 0.618) % 1) < skill.parry! && between(w, me, s) === 'nothing';
    });
    if (at) {
      const t = hypot(at.x - me.x, at.y - me.y) / (build.shellSpeed + hypot(at.vx, at.vy)), a = Math.atan2(at.y + at.vy * t - me.y, at.x + at.vx * t - me.x) + st.error * 0.5;
      if (!riskyShot(w, me, a)) { input.aim = a; input.fire = true; }
    }
  }

  // A shell that came close makes it stay behind cover for a moment and come out on the other side
  const close = w.shells.some((s) => {
    const from = w.tanks.find((o) => o.id === s.owner);
    if (from && sideOf(from) === side) return false;
    return hypot(s.x - me.x, s.y - me.y) < 1.3;
  });
  if (close && w.time >= st.coverUntil) {
    st.coverUntil = w.time + range(st.dice, ...skill.aside);
    st.twist = -st.twist;
    st.twistAt = w.time + range(st.dice, 0.8, 1.2);
  }

  if (w.time < st.steer) return;
  st.steer = w.time + skill.steer;
  const own = (m: Mine): boolean => m.owner === me.id || w.tanks.some((t) => t.id === m.owner && t !== me && sideOf(t) === side);
  const ownMines = w.mines.filter(own), hotMines = new Set(ownMines.filter((m) => m.t < 1.5 || mineThreat(w, m)));
  const escape = ownMines.find((m) => hypot(m.x - me.x, m.y - me.y) < reachOf(m) + 0.8);
  if (!st.trail.length || w.time - st.trail[st.trail.length - 1]!.t >= 0.25) st.trail.push({ x: me.x, y: me.y, t: w.time });
  while (st.trail.length && w.time - st.trail[0]!.t > 8) st.trail.shift();
  const awake = foes.filter((f) => !f.post && !f.arrives);
  const openNow = awake.filter((f) => between(w, me, f) === 'nothing');
  if (st.retreat) {
    if (w.time >= st.retreat.until) st.retreat = null;
    else if (hypot(me.x - st.retreat.x, me.y - st.retreat.y) < 0.7) {
      if (openNow.length || escape || (skill.rings && (w.lobs ?? []).some((o) => o.of - o.t >= skill.react && hypot(o.x - me.x, o.y - me.y) < o.reach + 0.7))) st.retreat = null;
      else { input.mx = 0; input.my = 0; return; }
    }
  }
  if (!st.retreat && !escape && openNow.length) {
    const tight = openNow.some((f) => {
      const dx = me.x - f.x, dy = me.y - f.y, d = hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const room = (sx: number, sy: number): number => {
        let r = 0;
        while (r < 1.2 && !stopsTank(w.grid, me.x + sx * r, me.y + sy * r)) r += 0.15;
        return r;
      };
      return room(-uy, ux) < 1.2 && room(uy, -ux) < 1.2;
    });
    if (tight) {
      for (let i = st.trail.length - 1; i >= 0; i--) {
        const p = st.trail[i]!;
        if (awake.every((f) => between(w, p, f) !== 'nothing')) { st.retreat = { x: p.x, y: p.y, until: w.time + 6 }; break; }
      }
    }
  }
  if (w.time >= st.twistAt) { st.twist = -st.twist; st.twistAt = w.time + range(st.dice, 0.8, 1.2); }
  if (st.coverUntil && w.time >= st.coverUntil) { st.avoidAt = w.time; st.avoidX = me.x; st.avoidY = me.y; st.coverUntil = 0; }
  const goals = st.retreat ? [{ x: st.retreat.x, y: st.retreat.y }] : boxes.length && !foes.some((f) => hypot(f.x - me.x, f.y - me.y) < 5) ? boxes : undecided(w, foes);
  const key = w.tanks.map((t) => (t.seat < 0 ? `${t.id}:${t.alive ? 1 : 0}:${t.hits ?? 0}` : '')).join('|'), before = hurtAt.get(w);
  if (!before) hurtAt.set(w, { key, at: w.time });
  else if (before.key !== key) { before.key = key; before.at = w.time; }
  const quiet = w.time - (before?.at ?? 0), blind = quiet > 15;
  // Mines of the map in the way for too long: back off, all of them, until somebody can set them off
  const lying = blind && Math.floor(quiet / 6) % 2 ? w.mines.find((m) => m.owner === NOBODY && hypot(m.x - me.x, m.y - me.y) < 6) : undefined;
  let way = escape ? awayFlow(w, [escape], 1) : lying ? awayFlow(w, chainOf(w, lying), 0.9) : goals.length ? flow(w.grid, goals) : [];
  // Nobody can be reached: through the cubes then, with whatever opens them
  const shut = !escape && !lying && goals.length > 0 && way[spot]! < 0;
  let cube: ReturnType<typeof blasts> = null;
  if (shut) {
    way = flow(w.grid.map((c) => (c === SUGAR ? EMPTY : c)), goals);
    if (!w.mines.some((m) => m.owner >= 100 && hypot(m.x - me.x, m.y - me.y) < 5)) cube = blasts(w, me, input, way, spot);
  }
  const shells = stickPaths(w, me, st, skill);
  // While a charge of the own side lies there nobody goes on
  const waits = shut && w.mines.some((m) => own(m) && hypot(m.x - me.x, m.y - me.y) < 5);
  const keep = st.retreat || lying ? 0 : waits ? 1e9 : goals === boxes ? 0 : shut ? 1 : blind ? 1 : 6;
  const mineClose = !!escape;
  // Something for a shield to drive over, except the general: its ring is too tight for a mine that spares whoever laid it
  const heavy = st.retreat || mineClose ? undefined : foes.find((f) => f.kind && f.kind !== 'general' && kindOf(f.kind).shield && kindOf(f.kind).speed && hypot(f.x - me.x, f.y - me.y) < 5.5);
  const freeLine = foes.some((f) => between(w, me, f) === 'nothing');
  if (heavy && !freeLine && !toward(w, me, side) && build.second === 'mine' && laid(w, me.id) < 1 && w.mines.every((m) => hypot(m.x - me.x, m.y - me.y) > 2)) { input.mine = true; st.steer = 0; }
  const luring = (f: Tank): boolean => f.kind === 'shield' && w.mines.some((m) => own(m) && hypot(m.x - f.x, m.y - f.y) < 9);
  const lines = st.retreat || escape ? [] : foes.filter((f) => !f.post && !f.arrives && !luring(f) && between(w, me, f) === 'nothing').map((f) => {
    const d = hypot(me.x - f.x, me.y - f.y) || 1;
    return { ux: (me.x - f.x) / d, uy: (me.y - f.y) / d };
  });
  // Beyond the border the index would land in another row
  const stepsAt = (x: number, y: number): number => (x < 0 || x >= COLS ? -1 : way[Math.floor(y) * COLS + Math.floor(x)] ?? -1);
  const here = stepsAt(me.x, me.y);
  // The same for every way, so only looked at once
  const open = new Set(foes.filter((f) => f.kind && kindOf(f.kind).shield && between(w, me, f) === 'nothing')), PIECE = SPAN * build.speed, off = foes.map((f) => (f.kind && kindOf(f.kind).shield ? 1.6 + bodyOf(f) : 5));
  let best = -1e9;
  for (let i = -1; i < skill.ways; i++) {
    const a = (i / skill.ways) * Math.PI * 2, dx = i < 0 ? 0 : Math.cos(a), dy = i < 0 ? 0 : Math.sin(a);
    const x = me.x + dx, y = me.y + dy;
    if (i >= 0 && stopsTank(w.grid, me.x + dx * 0.6, me.y + dy * 0.6)) continue;
    let score = i < 0 ? 0 : 0.3 * Math.cos(a - Math.sin(w.time * 0.6 + seat) * 3);
    const at: [number, number][] = [];
    for (const path of shells)
      for (let j = 0, k = 0; j < path.length; j += 2, k++) {
        const [px, py] = (at[k] ??= collide(w.grid, me.x + dx * (k + 1) * PIECE, me.y + dy * (k + 1) * PIECE, BODY)), ex = path[j]! - px, ey = path[j + 1]! - py, near = ex * ex + ey * ey;
        if (near < (BODY + SHELL + 0.3) ** 2) { score -= (near < (BODY + SHELL + 0.08) ** 2 ? 20 : 6) * (1 - k / (AHEAD + 2)); break; }
      }
    for (const b of w.blasts) if (hypot(b.x - x, b.y - y) < reachOf(b) + 0.6) score -= 12;
    for (const m of charges(w, skill.react)) {
      const d = hypot(m.x - x, m.y - y), reach = reachOf(m), wide = Math.max(0, 1 - d / (reach + 0.8));
      const now = hypot(m.x - me.x, m.y - me.y), ownMine = own(m), hot = ownMine && hotMines.has(m);
      if (ownMine && now < reach + 0.8) score += (d - now) * 8;
      if (hot) {
        score -= 16 * Math.max(0, 1 - d / (reach + 1.1));
        if (now < reach + 1.2) score += (d - now) * 6;
      }
      // One of the map only goes off if somebody touches or shoots it: past it, but not for long
      score -= m.owner === NOBODY && m.t === MINE.fuse ? 2.5 * wide + 9 * Math.max(0, 1 - d / 1.4) : (hot || m.falls ? 16 : 8) * wide;
    }
    if (skill.rings) for (const o of w.lobs ?? []) {
      if (o.of - o.t < skill.react) continue;
      const now = hypot(o.x - me.x, o.y - me.y), edge = o.reach + BODY * 0.5 + 0.35;
      if (now < edge) score += (hypot(o.x - x, o.y - y) - now) * 25;
    }
    if (cube) score -= 7 * Math.max(0, cube.off - hypot(cube.x - x, cube.y - y));
    if (!blind) foes.forEach((f, k) => { score -= 3 * Math.max(0, 1 - hypot(f.x - x, f.y - y) / off[k]!); });
    for (const f of foes) if (f.kind === 'cracker') score -= 14 * Math.max(0, 1 - hypot(f.x - x, f.y - y) / 3.2);
    for (const o of w.tanks) if (o !== me && o.alive && sideOf(o) === side) score -= Math.max(0, 1 - hypot(o.x - x, o.y - y) / 2);
    // Goes looking for them
    const there = stepsAt(x, y);
    if (here > keep && there >= 0) score += (here - there) * (escape ? 8 : lying ? 4 : 0.9);
    // Across the line of an awake turret, changing side now and then
    for (const l of lines) {
      const along = dx * l.ux + dy * l.uy, across = -dx * l.uy + dy * l.ux;
      score += (Math.abs(across) - Math.abs(along)) * 0.3 + across * st.twist * 0.4;
    }
    // Stay behind cover for a moment after a shell came close, and come out elsewhere
    if (w.time < st.coverUntil) {
      const exposed = foes.some((f) => !f.post && !f.arrives && between(w, { x, y }, f) === 'nothing');
      score += exposed ? -12 : 4;
    }
    if (w.time < st.avoidAt + 1.5) score -= 2 * Math.max(0, 1 - hypot(x - st.avoidX, y - st.avoidY) / 2);
    // Around whoever has a shield, and keep five tiles until beside it or a mine is in its way
    for (const f of foes) {
      if (st.retreat || escape) continue;
      const shield = f.kind && kindOf(f.kind).shield, d = hypot(f.x - me.x, f.y - me.y);
      if (!shield || f.post || f.arrives || !open.has(f)) continue;
      const nd = hypot(f.x - x, f.y - y);
      const beside = Math.abs(angleDiff(Math.atan2(me.y - f.y, me.x - f.x), f.hull)) > shield + 0.15;
      const ownMine = w.mines.find((m) => (m.owner === me.id || w.tanks.some((o) => o.id === m.owner && sideOf(o) === side)) && hypot(m.x - f.x, m.y - f.y) < 9);
      if (!beside && !ownMine) score -= (Math.max(0, 5 - nd) - Math.max(0, 5 - d)) * 4;
      if (shield > 3 || d > 7) continue;
      const turned = (px: number, py: number): number => Math.abs(angleDiff(Math.atan2(py - f.y, px - f.x), f.hull));
      score += (turned(x, y) - turned(me.x, me.y)) * (shield > 1.5 ? 6 : 2.2);
      // Close enough to be quicker around it than it turns
      if (shield > 1.5 && d > 3.2) score += (d - hypot(f.x - x, f.y - y)) * 1.4;
      if (f.kind === 'shield' && (ownMine || beside) && !mineClose) {
        // With a mine laid or once beside, go round the shield to its side and back
        score += (turned(x, y) - turned(me.x, me.y)) * 8;
        if (nd > 1.5) score += (d - nd) * 3.2;
        if (nd < 1.1) score -= (1.1 - nd) * 6;
      }
    }
    if (score > best) { best = score; input.mx = dx; input.my = dy; }
  }
}

/** The next tile of the way is a stack of cubes: a mine beside it, or a rocket at it */
function opens(w: World, me: Tank, input: Run['seats'][number]['input'], way: readonly number[], spot: number): void {
  const next = onward(way, spot).find((i) => w.grid[i] === SUGAR);
  if (next === undefined) return;
  if (buildOf(me).second === 'mine') { input.mine = true; return; }
  // It has a place in mind already, see throws()
  if (buildOf(me).second === 'launcher') { tosses.set(me, { x: (next % COLS) + 0.5, y: Math.floor(next / COLS) + 0.5, late: 0, until: w.time + 1 }); return; }
  input.aim = Math.atan2(Math.floor(next / COLS) + 0.5 - me.y, (next % COLS) + 0.5 - me.x);
  input.mine = !me.second;
}
/** The tiles beside this one that are a step closer */
const onward = (way: readonly number[], spot: number): number[] => [1, -1, COLS, -COLS].map((d) => spot + d).filter((i) => way[i] === way[spot]! - 1 && Math.abs((i % COLS) - (spot % COLS)) <= 1);
/** As above for somebody who minds the own rocket: from so far away that its blast stays off. Where to keep away from, and how far. */
function blasts(w: World, me: Tank, input: Run['seats'][number]['input'], way: readonly number[], spot: number): { x: number; y: number; off: number } | null {
  const build = buildOf(me);
  if (build.second === 'mine' || build.second === 'launcher') { opens(w, me, input, way, spot); return null; }
  let at: number | undefined = spot;
  for (let k = 0; k < 4 && at !== undefined && w.grid[at] !== SUGAR; k++) at = onward(way, at)[0];
  if (at === undefined || w.grid[at] !== SUGAR) return null;
  const cube = { x: (at % COLS) + 0.5, y: Math.floor(at / COLS) + 0.5, off: (build.second === 'straight' ? STRAIGHT.blast : guidedOf(build).blast) + (build.charge ?? 0) + BODY + 0.8 };
  if (between(w, me, cube) === 'wall') return null;
  if (hypot(cube.x - me.x, cube.y - me.y) < cube.off - 0.2) return cube;
  // Mines beside it go off as well, and whatever lies in their reach: out of all of that first
  const reach = cube.off - BODY - 0.3;
  for (const m of w.mines.filter((o) => hypot(o.x - cube.x, o.y - cube.y) < reach).flatMap((o) => chainOf(w, o)))
    if (w.tanks.some((t) => t.alive && sideOf(t) === sideOf(me) && hypot(t.x - m.x, t.y - m.y) < reachOf(m) + 0.6)) return { x: m.x, y: m.y, off: reachOf(m) + 0.9 };
  input.aim = Math.atan2(cube.y - me.y, cube.x - me.x);
  input.mine = !me.second;
  return cube;
}
