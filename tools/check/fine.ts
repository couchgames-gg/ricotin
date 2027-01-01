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
  ...row('suddenly-there', 'grenade, ring', 'is lobbed', 'it leaves its barrel behind smoke, and everybody sees at once where it comes down', NOW),
  ...row('suddenly-there', 'riser', 'is lobbed', 'the rocket of a boss leaves its tube behind a flash, one tube after the other', { ...NOW, within: 0.45 }),
  ...row('suddenly-gone', 'grenade, ring', 'comes down', 'the blast takes its place', { ...NOW, before: 0.3 }),
  ...row('suddenly-there', 'sight', 'aims a grenade', 'the button of the launcher is down', NOW),
  ...row('suddenly-gone', 'sight', 'lets go', 'the grenade is on its way, and the ring of that takes its place', NOW),
  ...row('suddenly-gone', 'shell', 'is in a blast', 'the blast takes it along', { ...NOW, before: 0.3 }),
  ...row('suddenly-there', 'mine', 'is laid', 'it comes out from under the tank', NOW),
  ...row('suddenly-gone', 'mine', 'goes off', 'the blast takes its place', NOW),
  ...row('suddenly-gone', 'stack', 'is blown away', 'loose cubes take its place', NOW),
  ...row('suddenly-gone', TANK, 'is destroyed', 'it comes apart in a flash', NOW),
  ...row('suddenly-gone', 'armour', 'loses its armour', 'two halves of it fly off', NOW),
  ...row('suddenly-gone', 'hull, turret, barrel', 'hides', 'a Moth is only seen when it shoots', NOW),
  ...row('suddenly-there', 'hull, turret, barrel', 'shows itself', 'a Moth is only seen when it shoots', NOW),
  ...row('suddenly-gone', 'shield', 'is destroyed', 'it goes with its tank', NOW),
  ...row('suddenly-there', 'sign, line', 'announces', 'a red ring says that an attack is about to come', NOW),
  ...row('suddenly-gone', 'sign, line', 'announces', 'the attack that was announced begins', NOW),
  ...row('suddenly-gone', 'top', 'is destroyed', 'it goes with its tank', NOW),
  ...row('suddenly-gone', 'top', 'has something in the air', 'the missile of a Kite has left its rail', NOW),
  ...row('suddenly-there', 'top', 'has something in the air', 'the next missile is put on the rail', NOW),
  ...row('suddenly-gone', 'post', 'waits or wakes up', 'it has noticed somebody', NOW),
  ...row('suddenly-gone', 'shield', 'opens or closes', 'a mine has blown the plates of the fortress open', NOW),
  ...row('suddenly-there', 'shield', 'opens or closes', 'the plates of the fortress close again', NOW),
  ...row('suddenly-there', 'box', 'drops or is fetched', 'a supply tank has lost it', NOW),
  ...row('suddenly-gone', 'box', 'drops or is fetched', 'somebody has fetched it', NOW),
  ...row('suddenly-there', 'hull, turret, barrel, post', 'arrives', 'the general has called them to the field', NOW),
  ...row('suddenly-there', 'cube, wreck, chip', 'is thrown', 'it flies out of a flash', NOW),
  ...row('suddenly-there', 'paper', 'salutes', 'it begins to fall high above the table, where nobody looks', { within: 2.5 }),
  ...row('jump', 'shell', 'bounces', 'it flies on in another direction', { ...NOW, mostTurn: 181 }),
  ...row('jump', 'shot', 'shoots or loads', 'the place of a shell in the ring flashes and grows when it is used or filled', { most: 0.15 }),
  ...row('jump', 'barrel', 'recoils', 'it is thrown back by its own shot', { ...NOW, most: 0.1 }),
  ...row('suddenly-gone', 'number', 'is alone', 'nobody is left to be told apart from', NOW),
  ...row('suddenly-there', 'warning, closed', 'closes in', 'it is announced, and then it begins', NOW),
  ...row('suddenly-gone', 'warning', 'closes in', 'it is announced, and then it begins', NOW),
  ...row('back-and-forth', 'picture', 'shakes', 'a blast shakes the camera', { before: 0.05, within: 0.6, most: 20 }),
];

/** Real faults that nobody has repaired yet, each with limits just above what is really there. Whoever does takes the row out, the check asks for it. None at the moment. */
const KNOWN: Exception[] = [];

export const EXCEPTIONS: readonly Exception[] = [...MEANT, ...KNOWN];
