/**
 * The four bosses. Each has one idea that can be seen: the giant is only open at the back and gets angrier with every hit; a twin
 * that is down comes back unless the other one falls in time; the fortress is closed until one of the mines that it lays goes off
 * beside it; the general does some of everything and calls escorts. Every attack is announced (Tank.wind). Numbers are in content.ts.
 */
import { BOSSES, MINE, TICK, kindOf, type Kind } from './content';
import { playersOf, rocket } from './foes';
import { COLS, EMPTY, ROWS, SUGAR, cellAt, flow, type Grid } from './map';
import { think } from './mind';
import { range } from './rng';
import { bodyOf, destroy, muzzle, NOBODY, still, tank, type Input, type Tank, type World } from './world';

type What = NonNullable<Tank['plan']>['what'];
const hurtOf = (t: Tank): number => Math.max(0, kindOf(t.kind!).boss!.hits - (t.hits ?? 0));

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
const DO: Record<What, (w: World, t: Tank, k: Kind) => void> = {
  burst: (w, t, k) => shoot(w, t, k, t.horn),
  fan: (w, t, k) => { const { shells: n, spread } = BOSSES.giant; for (let i = 0; i < n; i++) shoot(w, t, k, t.horn + (i / (n - 1) - 0.5) * spread); },
  star: (w, t, k) => { for (let i = 0; i < BOSSES.fort.star; i++) shoot(w, t, k, t.horn + (i / BOSSES.fort.star) * Math.PI * 2, 0); },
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
    t.plan.next = k.gun.gap;
    if (--t.plan.left <= 0) { const what = t.plan.what; delete t.plan; t.cool = pause; done?.(what); }
    return;
  }
  if (t.cool > 0 || w.time < 1.5) return;
  const next = pick(t.attacks ?? 0, aimed);
  if (!next) return;
  t.attacks = (t.attacks ?? 0) + 1;
  t.plan = { ...next, next: 0 };
  t.wind = k.wind! * (next.what === 'burst' ? 1 : 1.35);
  w.events.push(['warn', t.x, t.y, t.id]);
}
/** think() with the ways of a large one, which are only worked out when it asks for them */
function lumber(w: World, t: Tank, k: Kind, through: boolean): Input {
  const now = t.steer - TICK <= 0;
  return think(w, t, k, now ? wideFlow(w, through) : w.flow, false, undefined, now && through ? w.grid.map((c) => (c === SUGAR ? EMPTY : c)) : undefined);
}

export function thinkGiant(w: World, t: Tank, k: Kind): Input {
  const horn = t.horn, out = lumber(w, t, k, true), hurt = hurtOf(t), g = BOSSES.giant;
  attacks(w, t, k, horn, out, Math.max(1, k.gun.cooldown - hurt * g.hurry), (n, aimed) => {
    if (hurt >= g.fan && n % 2) return { what: 'fan', left: 1 };
    return aimed ? { what: 'burst', left: 1 + Math.min(3, hurt) } : null;
  });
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
  const horn = t.horn, out = lumber(w, t, k, false);
  attacks(w, t, k, horn, out, k.gun.cooldown, (_, aimed) => (aimed ? { what: 'burst', left: k.gun.burst } : null));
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
  const horn = t.horn, out = think(w, t, k), foes = playersOf(w);
  attacks(w, t, k, horn, out, k.gun.cooldown, (n, aimed) => {
    if (n % 3 === 2) return { what: 'star', left: 1 };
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
  const hurt = hurtOf(t), third = Math.floor((hurt * 3) / k.boss!.hits);
  attacks(w, t, k, horn, out, Math.max(1, k.gun.cooldown - third * 0.3), () => ({ what: 'burst', left: k.gun.burst }), () => { t.open = g.open; });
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
