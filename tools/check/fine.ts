/**
 * What looks wrong and is fine, and what is wrong and known. Every row is for one event of tools/check/happens.ts and as narrow as what
 * is really there: a limit that is wide enough for everything finds nothing. The check says so when a row is not needed any more.
 */
import type { Exception, Rule } from 'couchgames-sdk/check';

type Row = Omit<Extract<Exception, { on: string }>, 'kind' | 'id' | 'rule' | 'on' | 'reason'>;
const row = (rule: Rule, kinds: string, on: string, reason: string, more: Row = {}): Exception[] => kinds.split(', ').map((kind) => ({ rule, kind, on, reason, ...more }));
/** Right away, in the next pictures */
const NOW = { within: 0.05 };
/** Everything that goes along with a tank */
const TANK = 'hull, turret, barrel, armour, number, shot';

const MEANT = [
  ...row('suddenly-there', 'shell, rocket, missile', 'is fired', 'it comes out of the barrel behind a flash', NOW),
  ...row('suddenly-gone', 'shell, rocket, missile', 'hits', 'sparks and smoke take its place', { ...NOW, before: 0.3 }),
  ...row('suddenly-gone', 'shell', 'is in a blast', 'the blast takes it along', { ...NOW, before: 0.3 }),
  ...row('suddenly-there', 'mine', 'is laid', 'it comes out from under the tank', NOW),
  ...row('suddenly-gone', 'mine', 'goes off', 'the blast takes its place', NOW),
  ...row('suddenly-gone', 'stack', 'is blown away', 'loose cubes take its place', NOW),
  ...row('suddenly-gone', TANK, 'is destroyed', 'it comes apart in a flash', NOW),
  ...row('suddenly-gone', 'armour', 'loses its armour', 'two halves of it fly off', NOW),
  ...row('suddenly-gone', 'hull, turret, barrel', 'hides', 'a Moth is only seen when it shoots', NOW),
  ...row('suddenly-there', 'hull, turret, barrel', 'shows itself', 'a Moth is only seen when it shoots', NOW),
  ...row('suddenly-there', 'cube, wreck, chip', 'is thrown', 'it flies out of a flash', NOW),
  ...row('jump', 'shell', 'bounces', 'it flies on in another direction', { ...NOW, mostTurn: 181 }),
  ...row('jump', 'shot', 'shoots or loads', 'the place of a shell in the ring flashes and grows when it is used or filled', { most: 0.15 }),
  ...row('back-and-forth', 'shot', 'shoots or loads', 'somebody who shoots at a wall right in front has the shell back at once, again and again', { before: 0.25, most: 0.07 }),
  ...row('suddenly-gone', 'number', 'is alone', 'nobody is left to be told apart from', NOW),
  ...row('suddenly-there', 'warning, closed', 'closes in', 'it is announced, and then it begins', NOW),
  ...row('suddenly-gone', 'warning', 'closes in', 'it is announced, and then it begins', NOW),
  ...row('back-and-forth', 'picture', 'shakes', 'a blast shakes the camera', { before: 0.05, within: 0.6, most: 20 }),
];

/** Real faults that nobody has repaired yet, each with limits just above what is really there. Whoever does takes the row out, the check asks for it. */
const KNOWN = [
  ...row('jump', 'wreck', 'lands', 'known: a piece that comes to rest lies flat at once, however it was turned', { before: 0.12, within: 0.05, mostTurn: 181 }),
  ...row('jump', 'cube, chip', 'lands', 'known: the same, and one that is inside of a block or touches its edge from below jumps onto its top', { before: 0.12, within: 0.05, most: 0.125, mostTurn: 181 }),
  ...row('suddenly-gone', 'closed', 'is decided', 'known: the closed part of the field is open again as soon as the round is decided', NOW),
  ...row('back-and-forth', 'hull, turret, barrel, number, shot', 'dithers', 'known: a bot between two places it wants to be at drives to and fro in every step', { before: 0.35, within: 0.3, most: 0.06 }),
  ...row('back-and-forth', 'hull, armour', 'wavers', 'known: a bot between two ways turns left and right in every step', { before: 0.35, within: 0.3, mostTurn: 10 }),
];

export const EXCEPTIONS: readonly Exception[] = [...MEANT, ...KNOWN];
