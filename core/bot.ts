/**
 * A bot at a seat: its tactics (tactics.ts) within the limits of its level, and the rockets. It knows nothing that is not on
 * the screen.
 */
import { TICK, profileOf, type BotLevel } from './content';
import { range, next } from './rng';
import { steering, worthFiring } from './rocket-bot';
import { tactics } from './tactics';
import { buildOf, rocketOf, still, type Input, type Tank, type World } from './world';

/** Near enough to a normal spread, from two even ones */
const wobble = (w: World): number => next(w) + next(w) - 1;

/** steps: to the closest foe, middle: to the middle of the field. close: tiles the field has closed in, negative while there is time left. */
export function botInput(w: World, t: Tank, level: BotLevel, _steps: readonly number[], middle: readonly number[], close: number): Input {
  const p = profileOf(level), rocket = rocketOf(w, t.id);
  if (rocket) {
    // Corrected a few times a second only, and a hand does not hold a course exactly
    if ((t.steer -= TICK) <= 0 || t.go === null) {
      t.steer = p.react * range(w, 0.6, 1);
      const to = steering(w, t, rocket);
      t.go = to === null ? null : to + wobble(w) * p.error * 4;
    }
    return { ...still(), aim: t.go };
  }
  const out = tactics(w, t, p, middle, close);
  if (mayLaunch(w, t, level)) out.mine = true;
  return out;
}

/** A few times a second. Only the best reach for it while they have a shot. */
function mayLaunch(w: World, t: Tank, level: BotLevel): boolean {
  if (level === 'easy' || buildOf(t).second !== 'rocket' || t.rocketIn || w.time < 1) return false;
  if ((level !== 'hard' && t.lock) || (Math.round(w.time / TICK) + t.seat * 7) % 20) return false;
  return worthFiring(w, t);
}
