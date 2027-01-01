/**
 * The four bosses. Each is another fight: the giant comes closer, is only open at the sides and back, and fires out of its flanks;
 * of the twins one hunts while the other one drives everybody out of cover from above, and one that is down comes back unless the other
 * one falls in time; the fortress fires in turning directions and is closed until one of the mines that it lays goes off beside it; the
 * general does some of everything and calls escorts. Each has three phases, PHASES in content.ts: with the hits it has taken it gets
 * more weapons and is quicker with them. Every attack is announced: the gun by Tank.wind, what comes from above by its rings.
 */
import { BOSSES, LYING, MINE, PHASES, ROCKET, SKY, TICK, kindOf, type Kind, type Phase } from './content';
import { playersOf, rocket } from './foes';
import { COLS, EMPTY, ROWS, SUGAR, cellAt, flow, lineBetween, type Grid } from './map';
import { think } from './mind';
import { range } from './rng';
import { flying } from './rocket-bot';
import { bodyOf, destroy, explode, launch, lob, muzzle, NOBODY, rocketOf, sideOf, steer, still, tank, type Input, type Tank, type World } from './world';

type What = NonNullable<Tank['plan']>['what'];
const fullOf = (t: Tank): number => t.full ?? kindOf(t.kind!).boss!.hits;
const hurtOf = (t: Tank): number => Math.max(0, fullOf(t) - (t.hits ?? 0));
/** 0, 1, 2: a third of its hits each */
export const phaseOf = (t: Tank): 0 | 1 | 2 => Math.min(2, Math.floor((hurtOf(t) * 3) / fullOf(t))) as 0 | 1 | 2;
const pace = (w: World): number => w.wits?.boss ?? 1;

/** A hit that has got through. by: whose. true: it does not destroy the boss (yet), or everything about that has been done. */
export function bossHit(w: World, t: Tank, by: number, mine: boolean): boolean {
  const { guard } = kindOf(t.kind!).boss!;
  // They do not hurt themselves and each other, and a twin that is down is no target
  if (t.down || (by !== NOBODY && by < 100)) return true;
  if (t.kind === 'fort' && !t.open) {
    if (!mine) return true;
    t.open = BOSSES.fort.open;
    t.guard = MINE.lasts + TICK;
    delete t.wind;
    delete t.plan;
    w.events.push(['hurt', t.x, t.y, t.id]);
    return true;
  }
  delete t.post;
  t.hits!--;
  t.guard = guard;
  if (t.hits! > 0) { w.events.push(['hurt', t.x, t.y, t.id]); return true; }
  if (t.kind === 'twin') return fallen(w, t, by);
  // Without the general nobody goes on
  if (t.kind === 'general') for (const o of w.tanks) if (o !== t && o.seat < 0) destroy(w, o, by);
  destroy(w, t, by);
  return true;
}
function fallen(w: World, t: Tank, by: number): true {
  const twins = w.tanks.filter((o) => o.alive && o.kind === 'twin');
  if (twins.some((o) => o !== t && !o.down)) {
    t.down = BOSSES.twin.back;
    delete t.wind;
    delete t.plan;
    w.events.push(['hurt', t.x, t.y, t.id]);
    return true;
  }
  for (const o of twins) destroy(w, o, by);
  return true;
}

/** Steps to the players for one that is too large for a passage of one tile. through: cubes do not stop it. */
export function wideFlow(w: World, through: boolean): number[] {
  const free = w.grid.map((c) => c === EMPTY || (through && c === SUGAR)), wide: Grid = new Array<number>(COLS * ROWS).fill(1);
  for (let r = 0; r < ROWS - 1; r++)
    for (let c = 0; c < COLS - 1; c++) {
      const i = r * COLS + c, four = [i, i + 1, i + COLS, i + COLS + 1];
      if (four.every((k) => free[k])) for (const k of four) wide[k] = EMPTY;
    }
  const cells = wide.flatMap((c, i) => (c ? [] : [{ x: (i % COLS) + 0.5, y: Math.floor(i / COLS) + 0.5 }]));
  const near = playersOf(w).flatMap((p) => cells.length ? [cells.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a))] : []);
  return flow(wide, near);
}

function shoot(w: World, t: Tank, k: Kind, a: number, bounces = k.gun.bounces): void {
  const at = muzzle(w.grid, t, a);
  if (!at) return;
  w.shells.push({ id: w.nextId++, owner: t.id, ...at, vx: Math.cos(a) * k.gun.speed, vy: Math.sin(a) * k.gun.speed, left: bounces, dart: false, born: w.time });
  t.shown = 0.5;
  w.events.push(['shot', at.x, at.y, t.id]);
}
/** The side guns: at others than the one the main gun is meant for, if they are in the open */
function aside(w: World, t: Tank, k: Kind): void {
  const count = PHASES[t.kind!]?.[phaseOf(t)]?.side ?? 0, off = (p: Tank): number => Math.abs(angle(t, p) - t.horn) % (Math.PI * 2);
  const others = playersOf(w).filter((p) => off(p) > 0.3 && off(p) < Math.PI * 2 - 0.3 && lineBetween(w.grid, t, p) === 'nothing');
  for (const p of others.sort((a, b) => a.id - b.id).slice(0, count)) shoot(w, t, k, angle(t, p) + range(w, -0.08, 0.08), 0);
}
const angle = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.atan2(b.y - a.y, b.x - a.x);
const DO: Record<What, (w: World, t: Tank, k: Kind) => void> = {
  burst: (w, t, k) => { shoot(w, t, k, t.horn); aside(w, t, k); },
  broad: (w, t, k) => { const { broad: n, wide } = BOSSES.giant; for (const side of [1, -1]) for (let i = 0; i < n; i++) shoot(w, t, k, t.hull + side * (Math.PI / 2) + (i / (n - 1) - 0.5) * wide, 0); },
  chase: (w, t) => { delete t.rocketIn; launch(w, t); },
  fan: (w, t, k) => { const { shells: n, spread } = BOSSES.giant; for (let i = 0; i < n; i++) shoot(w, t, k, t.horn + (i / (n - 1) - 0.5) * spread); },
  star: (w, t, k) => { for (let i = 0; i < BOSSES.fort.star; i++) shoot(w, t, k, t.horn + (t.plan?.left ?? 0) * BOSSES.fort.turn + (i / BOSSES.fort.star) * Math.PI * 2, 0); },
  rocket: (w, t, k) => rocket(w, t, k, 8),
};
/** Announces an attack and then does it. out: what think() has said, its gun is not used. pick: what comes next, null: nothing now. */
function attacks(w: World, t: Tank, k: Kind, horn: number, out: Input, pause: number, pick: (n: number, aimed: boolean) => { what: What; left: number } | null, done?: (what: What) => void): void {
  const aimed = out.fire;
  out.fire = false;
  t.burst = 0;
  if (t.wind) {
    // It stops turning before it fires
    if (t.wind < 0.25) t.horn = horn;
    t.wind = Math.max(0, t.wind - TICK);
    return;
  }
  if (t.plan) {
    if ((t.plan.next -= TICK) > 0) return;
    DO[t.plan.what](w, t, k);
    t.plan.next = t.plan.what === 'star' ? 0.45 : k.gun.gap;
    if (--t.plan.left <= 0) { const what = t.plan.what; delete t.plan; t.cool = pause / pace(w); done?.(what); }
    return;
  }
  if (t.cool > 0 || w.time < 1.5) return;
  const next = pick(t.attacks ?? 0, aimed);
  if (!next) return;
  t.attacks = (t.attacks ?? 0) + 1;
  t.plan = { ...next, next: 0 };
  t.wind = (k.wind! * (next.what === 'burst' ? 1 : 1.35)) / Math.min(1, pace(w));
  w.events.push(['warn', t.x, t.y, t.id]);
}
/** Where something from above may come down: on the table, not on one of its own */
const clear = (w: World, t: Tank, at: { x: number; y: number }, reach: number): boolean =>
  at.x > 0 && at.y > 0 && at.x < COLS && at.y < ROWS && !w.tanks.some((o) => o !== t && o.alive && sideOf(o) === sideOf(t) && Math.hypot(o.x - at.x, o.y - at.y) < reach + bodyOf(o) + 0.4);
function rain(w: World, t: Tank, at: { x: number; y: number }, late: number): void {
  if (clear(w, t, at, SKY.reach)) lob(w, t.id, at, { time: (SKY.time + late) / Math.min(1, pace(w)), reach: SKY.reach, above: true, from: t });
}
/** What it does beside its gun: rockets that go up and come down on everybody, and mines that it throws. Whoever keeps moving is out of the rings in time. */
function beside(w: World, t: Tank, phase: Phase | null | undefined, rate = 1): void {
  const foes = playersOf(w);
  if (!phase || !foes.length || t.post) return;
  const tick = TICK * pace(w) * rate;
  if ((t.skyIn = (t.skyIn ?? SKY.first) - tick) <= 0) {
    t.skyIn = phase.every;
    let n = 0;
    const from = foes[Math.floor(range(w, 0, foes.length))]!, a = angle(t, from), long = Math.hypot(from.x - t.x, from.y - t.y);
    for (const p of foes) rain(w, t, { x: p.x, y: p.y }, n++ * SKY.apart);
    for (const p of foes) for (let i = 0; i < (phase.more ?? 0); i++) { const b = range(w, -Math.PI, Math.PI); rain(w, t, { x: p.x + Math.cos(b) * SKY.stray, y: p.y + Math.sin(b) * SKY.stray }, n++ * SKY.apart); }
    // A row that creeps past whoever it is meant for
    for (let i = 0; i < (phase.creep ?? 0); i++) { const d = long + (i - 2) * SKY.step; if (i !== 2 && d > 2.5) rain(w, t, { x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d }, i * SKY.row); }
  }
  if (!phase.throws || (t.throwIn = (t.throwIn ?? phase.throws) - tick) > 0) return;
  t.throwIn = 0.3;
  const p = foes[Math.floor(range(w, 0, foes.length))]!, b = range(w, -Math.PI, Math.PI), at = { x: p.x + Math.cos(b) * SKY.near, y: p.y + Math.sin(b) * SKY.near };
  if (lying(w) >= BOSSES.general.mines + 2 || cellAt(w.grid, at.x, at.y) !== EMPTY || !clear(w, t, at, MINE.blast)) return;
  t.throwIn = phase.throws;
  lob(w, t.id, at, { time: SKY.mine, reach: LYING.near, mine: true });
}
/** Its guided missile flies on its own way, whatever it does itself meanwhile. It can be shot down. */
function guide(w: World, t: Tank): void {
  const flies = rocketOf(w, t.id);
  if (!flies) return;
  const { aim, mine } = flying(w, t, 'normal', []);
  if (mine) explode(w, flies);
  else steer(flies, { ...still(), aim }, ROCKET.turn);
}
/** think() with the ways of a large one, which are only worked out when it asks for them */
function lumber(w: World, t: Tank, k: Kind, through: boolean): Input {
  const now = t.steer - TICK <= 0;
  return think(w, t, k, now ? wideFlow(w, through) : w.flow, false, undefined, now && through ? w.grid.map((c) => (c === SUGAR ? EMPTY : c)) : undefined);
}

const flanked = (w: World, t: Tank): boolean => playersOf(w).some((p) => { const off = Math.abs(Math.sin(angle(t, p) - t.hull)); return off > 0.75 && Math.hypot(p.x - t.x, p.y - t.y) < 9 && lineBetween(w.grid, t, p) !== 'wall'; });
export function thinkGiant(w: World, t: Tank, k: Kind): Input {
  const horn = t.horn, out = lumber(w, t, k, true), hurt = hurtOf(t), phase = phaseOf(t), g = BOSSES.giant;
  attacks(w, t, k, horn, out, Math.max(1, k.gun.cooldown - phase * g.hurry), (n, aimed) => {
    // Whoever gets around it is right in front of its side guns
    if (phase && flanked(w, t) && n % 2) return { what: 'broad', left: phase };
    if (hurt >= g.fan && n % 3 === 2) return { what: 'fan', left: 1 };
    return aimed ? { what: 'burst', left: 1 + phase } : null;
  });
  beside(w, t, PHASES.giant![phase]);
  // Cubes are nothing to it
  const own = bodyOf(t) + 0.12;
  for (let y = Math.floor(t.y - own); y <= Math.floor(t.y + own); y++)
    for (let x = Math.floor(t.x - own); x <= Math.floor(t.x + own); x++) {
      if (cellAt(w.grid, x, y) !== SUGAR || Math.hypot(Math.max(x, Math.min(x + 1, t.x)) - t.x, Math.max(y, Math.min(y + 1, t.y)) - t.y) > own) continue;
      w.grid[y * COLS + x] = EMPTY;
      w.events.push(['crumble', x + 0.5, y + 0.5, -1]);
    }
  return out;
}

export function thinkTwin(w: World, t: Tank, k: Kind): Input {
  if (t.down) {
    t.vx = t.vy = 0;
    t.down = Math.max(0, t.down - TICK);
    if (t.down) return still();
    delete t.down;
    t.hits = BOSSES.twin.hits;
    t.guard = 0.5;
    w.events.push(['wake', t.x, t.y, t.id]);
  }
  const other = w.tanks.find((o) => o !== t && o.alive && o.kind === 'twin'), alone = !other || !!other.down, rage = alone ? BOSSES.twin.rage : 1;
  // The first one hunts. The second one stays back and drives everybody out of cover. Whoever is alone does both.
  const drives = !alone && t.id > other!.id, phase = phaseOf(t);
  const horn = t.horn, out = lumber(w, t, drives ? { ...k, mind: { ...k.mind, range: 11, push: 0.5 } } : { ...k, mind: { ...k.mind, range: 3, push: 1.2 } }, false);
  attacks(w, t, k, horn, out, k.gun.cooldown / rage, (_, aimed) => (aimed ? { what: 'burst', left: k.gun.burst + phase } : null));
  if (drives || alone) beside(w, t, PHASES.twin![phase], rage);
  return out;
}

/** Lays one of nobody's mines at this place if there is room for it */
function lay(w: World, x: number, y: number, clear: number): boolean {
  const free = [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([dx, dy]) => cellAt(w.grid, x + dx!, y + dy!) === EMPTY);
  if (!free || w.mines.some((m) => Math.hypot(m.x - x, m.y - y) < 0.9) || playersOf(w).some((p) => Math.hypot(p.x - x, p.y - y) < clear)) return false;
  w.mines.push({ id: w.nextId++, owner: NOBODY, x, y, t: MINE.fuse, age: 0 });
  w.events.push(['mine', x, y, -1]);
  return true;
}
const lying = (w: World): number => w.mines.filter((m) => m.owner === NOBODY).length;

export function thinkFort(w: World, t: Tank, k: Kind): Input {
  const f = BOSSES.fort;
  if (t.open) { t.open = Math.max(0, t.open - TICK); t.cool = Math.max(t.cool, 0.8); return still(); }
  const horn = t.horn, out = think(w, t, k), foes = playersOf(w), phase = phaseOf(t);
  beside(w, t, PHASES.fort![phase]);
  attacks(w, t, k, horn, out, k.gun.cooldown - phase * 0.4, (n, aimed) => {
    if (n % 3 === 2) return { what: 'star', left: f.salvos[phase]! };
    return aimed ? { what: 'burst', left: k.gun.burst } : null;
  });
  if ((t.layIn = (t.layIn ?? 1.5) - TICK) <= 0) {
    t.layIn = 0.3;
    const foe = foes[Math.floor(range(w, 0, foes.length))], a = (foe ? Math.atan2(foe.y - t.y, foe.x - t.x) : 0) + range(w, -1.1, 1.1);
    // Far enough out to be hit by a shell before the walls of the fortress are
    if (lying(w) < f.most && lay(w, t.x + Math.cos(a) * f.away, t.y + Math.sin(a) * f.away, 1.3)) t.layIn = f.every;
  }
  return out;
}

export function thinkGeneral(w: World, t: Tank, k: Kind): Input {
  const g = BOSSES.general;
  if (t.open) t.open = Math.max(0, t.open - TICK);
  if (w.time < g.wait) t.cool = Math.max(t.cool, g.wait - w.time);
  let horn = t.horn, out: Input;
  if (t.wind || t.plan) out = still();
  else {
    out = lumber(w, t, k, false);
    for (let i = 1; !muzzle(w.grid, t, t.horn) && i <= 16; i++) {
      let found = false;
      for (const s of [1, -1]) if (muzzle(w.grid, t, t.horn + s * i * 0.15)) { t.horn += s * i * 0.15; found = true; break; }
      if (found) break;
    }
    horn = t.horn;
  }
  const hurt = hurtOf(t), phase = phaseOf(t), arms = PHASES.general![phase];
  guide(w, t);
  if (w.time >= g.wait) beside(w, t, arms);
  t.chaseIn = Math.max(0, (t.chaseIn ?? 0) - TICK * pace(w));
  attacks(w, t, k, horn, out, Math.max(1, k.gun.cooldown - phase * 0.3), () => {
    if (!arms?.chase || t.chaseIn || rocketOf(w, t.id)) return { what: 'burst', left: k.gun.burst + phase };
    t.chaseIn = arms.chase;
    return { what: 'chase', left: 1 };
  }, () => { t.open = g.open / Math.min(1, pace(w)); });
  for (let n = t.called ?? 0; n < g.after.length && hurt >= g.after[n]!; n++) { call(w, t, g.calls); t.called = n + 1; }
  if ((t.layIn = (t.layIn ?? 1) - TICK) <= 0) {
    t.layIn = 0.5;
    if (w.time >= g.wait && lying(w) < g.mines && lay(w, t.x - Math.cos(t.hull) * 1.4, t.y - Math.sin(t.hull) * 1.4, 1.3)) t.layIn = g.mineEvery;
  }
  return t.wind || t.plan ? still() : out;
}

/** Escorts come up far from the players and need a moment until they do anything */
function call(w: World, t: Tank, count: number): void {
  const ways = flow(w.grid, playersOf(w)), kinds = BOSSES.general.escorts;
  for (let i = 0; i < count; i++) {
    const spots = ways.flatMap((d, c) => {
      const x = (c % COLS) + 0.5, y = Math.floor(c / COLS) + 0.5;
      const good = d >= 0 && playersOf(w).every((p) => Math.hypot(p.x - x, p.y - y) > 6.5) && w.tanks.every((o) => !o.alive || Math.hypot(o.x - x, o.y - y) > bodyOf(o) + 1) && w.mines.every((m) => Math.hypot(m.x - x, m.y - y) > 1.5);
      return good ? [{ x, y }] : [];
    });
    const at = spots[Math.floor(range(w, 0, spots.length))];
    if (!at) return;
    const id = Math.max(39, ...w.tanks.filter((o) => o.seat < 0).map((o) => o.id)) + 1, face = Math.atan2(t.y - at.y, t.x - at.x);
    // In the order of the calls, not before the players: the seats find their tank by its id
    w.tanks.push({ ...tank(id, -1, kinds[(i + (t.called ?? 0)) % kinds.length]!, at.x, at.y, face), arrives: BOSSES.general.arrive });
    w.events.push(['wake', at.x, at.y, id]);
  }
}
