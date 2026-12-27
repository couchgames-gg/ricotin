/** How often a bot gets out of the way of a shell that is aimed well from six tiles away */
import { ARENAS } from '../core/arenas';
import { closed, createBattle, stepBattle } from '../core/battle';
import { MUZZLE, TICK, type BotLevel } from '../core/content';
import { COLS, ROWS, flow, stopsShell, stopsTank } from '../core/map';
import { OLD, oldInput, type OldLevel } from './old-bot';

/** still: it has been standing until the shot, so what is measured is its reaction. Else it has been driving as it likes. */
export function dodges(level: BotLevel, old: boolean, trials: number, still = true): number {
  let survived = 0, done = 0;
  for (let seed = 1; done < trials; seed++) {
    const b = createBattle(seed, { wins: 1e9, reward: 'none', map: seed % ARENAS.length, seats: [{ tank: 'sherman', team: 'germany', bot: !old, level }, { tank: 'sherman', team: 'usa', bot: false }] });
    while (b.phase !== 'play') { b.t = 99; stepBattle(b); }
    const w = b.world, me = w.tanks[0]!, it = w.tanks[1]!;
    let s = seed * 2654435761;
    const rand = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    // Two places six tiles apart with nothing between
    let found = false;
    for (let k = 0; k < 400 && !found; k++) {
      const x = 1 + rand() * (COLS - 2), y = 1 + rand() * (ROWS - 2), a = rand() * Math.PI * 2, fx = x + Math.cos(a) * 6, fy = y + Math.sin(a) * 6;
      if (fx < 0.6 || fy < 0.6 || fx > COLS - 0.6 || fy > ROWS - 0.6 || stopsTank(w.grid, x, y) || stopsTank(w.grid, fx, fy)) continue;
      found = true;
      for (let d = 0; d <= 6; d += 0.2) for (const o of [-0.3, 0, 0.3]) if (stopsShell(w.grid, x + Math.cos(a) * d - Math.sin(a) * o, y + Math.sin(a) * d + Math.cos(a) * o)) found = false;
      if (found) { Object.assign(me, { x, y, horn: rand() * 6.28, hull: rand() * 6.28 }); Object.assign(it, { x: fx, y: fy }); }
    }
    if (!found) continue;
    // The shooter cannot be hurt, and the bot has a moment to get going
    const step = (): void => {
      it.guard = 9; it.cool = 9;
      if (old && me.alive) b.seats[0]!.input = oldInput(w, me, level as OldLevel, flow(w.grid, [it]), b.middle, closed(b));
      stepBattle(b);
      for (const [name, , , id] of b.events) if (name === 'shot' && id === 100 && old) me.cool += OLD[level as OldLevel].rest;
      b.events = [];
    };
    const home = { x: me.x, y: me.y }, from = { x: it.x, y: it.y };
    for (let i = 0; i < 1.5 / TICK; i++) { step(); Object.assign(it, from); if (still) Object.assign(me, home, { vx: 0, vy: 0 }); }
    if (!me.alive || b.phase !== 'play') continue;
    // Still in the open and about six tiles away, else this is not the shot that is asked about
    const d = Math.hypot(me.x - it.x, me.y - it.y);
    let clear = Math.abs(d - 6) < 1.5 && Math.hypot(me.x - home.x, me.y - home.y) < 4;
    for (let u = 0.5; u < d; u += 0.3) if (stopsShell(w.grid, it.x + ((me.x - it.x) * u) / d, it.y + ((me.y - it.y) * u) / d)) clear = false;
    if (!clear) continue;
    let when = 0;
    for (let i = 0; i < 3; i++) when = (Math.hypot(me.x + me.vx * when - it.x, me.y + me.vy * when - it.y) - MUZZLE) / 5;
    const a = Math.atan2(me.y + me.vy * when - it.y, me.x + me.vx * when - it.x), id = w.nextId++;
    w.shells.push({ id, owner: it.id, x: it.x + Math.cos(a) * MUZZLE, y: it.y + Math.sin(a) * MUZZLE, vx: Math.cos(a) * 5, vy: Math.sin(a) * 5, left: 0, dart: false, born: w.time });
    // Getting out of the way only: its own shells are gone and no new one comes
    w.shells = w.shells.filter((q) => q.id === id);
    for (let i = 0; i < 1.5 / TICK && me.alive; i++) { me.cool = 9; step(); Object.assign(it, from); if (!w.shells.some((q) => q.id === id)) break; }
    done++;
    if (me.alive) survived++;
  }
  return survived / done;
}
