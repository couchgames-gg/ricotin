/** What an improvement changes, as two values to read. No DOM in here. */
import { POST, STRAIGHT, UPGRADES, type Build, type UpgradeId } from '../core/content';

export type Value = { number: number; unit: '' | 's' } | { second: Build['second'] } | { armour: boolean };
const num = (number: number, unit: '' | 's' = ''): Value => ({ number: Math.round(number * 100) / 100, unit });
const OF: Record<UpgradeId, (b: Build) => Value> = {
  shell: (b) => num(b.shellSpeed), magazine: (b) => num(b.magazine), reload: (b) => num(b.cooldown, 's'), bounce: (b) => num(b.bounces),
  drive: (b) => num(b.speed), turn: (b) => num(b.turn), mine: (b) => num(b.mines), blast: (b) => num(b.mineRadius),
  rocket: (b) => ({ second: b.second }), straight: (b) => ({ second: b.second }), homing: (b) => num(b.rocketWait, 's'), armour: (b) => ({ armour: b.armour }),
  charge: (b) => num(b.mineRadius), loader: (b) => num((b.second === 'straight' ? STRAIGHT.wait : b.rocketWait) * (b.loader ?? 1), 's'), quiet: (b) => num(POST.sight * (b.quiet ?? 1)),
  breaker: (b) => ({ armour: !!b.breaker }), light: (b) => num(b.speed),
};
export const valuesOf = (id: UpgradeId, b: Build): [before: Value, after: Value] => [OF[id](b), OF[id](UPGRADES[id].up(b) ?? b)];
