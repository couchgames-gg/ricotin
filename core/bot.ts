/**
 * A bot at a seat: its tactics (tactics.ts) within the limits of its level, and the guided missile (rocket-bot.ts). It knows
 * nothing that is not on the screen.
 */
import { profileOf, type BotLevel } from './content';
import { flying, launching } from './rocket-bot';
import { noticed, tactics } from './tactics';
import { rocketOf, still, type Input, type Tank, type World } from './world';

/** middle: steps to the middle of the field. close: tiles the field has closed in, negative while there is time left. */
export function botInput(w: World, t: Tank, level: BotLevel, _steps: readonly number[], middle: readonly number[], close: number): Input {
  const p = profileOf(level);
  if (rocketOf(w, t.id)) {
    const steered = { ...still(), ...flying(w, t, level, noticed(w, t, p)) };
    // Back at the wheel it looks for a way at once
    if (steered.mine && t.tac) t.tac.planIn = t.tac.goIn = 0;
    return steered;
  }
  const out = tactics(w, t, p, middle, close);
  if (launching(w, t, level)) out.mine = true;
  return out;
}
