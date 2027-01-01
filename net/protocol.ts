/**
 * What travels between a device and the server. No DOM in here, both sides use it.
 *
 * Wishes and news that are rare are JSON texts. Inputs (60 a second) and snapshots (20 a second) are binary, see also
 * snapshot.ts. Everything that comes from a device is checked here before anything looks at it: what is wrong is null.
 *
 * What the contract of the lobby (docs/platform.md) proves, and what it does not:
 * - visit is long and random. Whoever knows it belongs to the group, so it opens the room. Nothing is signed: the server
 *   cannot ask the lobby, and somebody who makes up an id only gets an empty room of their own (rooms are limited).
 * - key is secret, one per person and visit, the same on all devices of this person. The server keeps the first one that
 *   comes with a person and gives their seat only to somebody with it. It does not prove who somebody is: a member of the
 *   group who is quicker could bring a key of their own for somebody who has not arrived yet.
 * - the list of people, who is host and the revision are only what a device says. A member could lie about them. Among
 *   friends that is accepted; the server takes a newer list only from somebody who was in the room's list and still is.
 * Names, colours and figures never come here: every page has them from the lobby.
 */
import type { Setup } from '../app/setup-model';
import { restore } from '../app/setup-model';
import type { Mode } from '../app/game';
import { COATS, type Coat } from '../core/content';
import { TANK_IDS, TEAM_IDS, type TankId, type TeamId } from '../core/roster';
import type { Result } from '../sdk/contract';
import type { Input } from '../core/world';
import { Reader, TAU, Writer } from './wire';

/** A snapshot every so many steps: 20 a second */
export const SNAPSHOT_TICKS = 3;
/** As many as couchgame.json takes, and MOST in app/visit.ts. A campaign has fewer seats, see app/setup-model.ts. */
export const PEOPLE = 8;
/** Longest message of a device in bytes */
export const LONGEST = 4096;
/** A group of the lobby is small, this is only against nonsense */
const GROUP = 16;

/** Somebody who sits at a device */
export interface Claim { person: string; key: string }
export interface Member { id: string; here: boolean; choosing?: true }
export interface Group { revision: number; host: string; people: Member[] }
export type Stage = 'setup' | 'play' | 'pause';

export type ToServer =
  | { t: 'hi'; v: string; visit: string; seats: Claim[]; group: Group }
  /** Updated seats and group of this device without reconnecting */
  | { t: 'seats'; seats: Claim[]; group: Group }
  | { t: 'group'; group: Group }
  /** In the setup: what a person at this device has picked for themselves */
  | { t: 'choice'; person: string; tank: TankId; team?: TeamId; coat?: Coat }
  /** On the page before a game: a person at this device is ready, or takes that back */
  | { t: 'ready'; person: string; on: boolean }
  /** The leader only, as are pause, again, stop and resume, and start as long as somebody is not ready */
  | { t: 'settings'; mode: Mode; setup: Setup; open?: boolean }
  | { t: 'start' }
  | { t: 'pause'; on: boolean }
  | { t: 'again' }
  /** At the end of the campaign, see core/finale.ts. To stop there is the same as stop. */
  | { t: 'after'; what: 'skip' | 'endless' }
  /** Back to the setup, the game is kept */
  | { t: 'stop' }
  | { t: 'resume'; mode: Mode }
  | { t: 'pick'; seat: number; index: number }
  /** Takes the last choice back */
  | { t: 'unpick'; seat: number };

/** full: no room for you. key: somebody else has this seat. moved: another page of yours has taken it. */
export type No = 'full' | 'key' | 'moved' | 'version' | 'broken';

export type Refused = 'setup' | 'many';

export interface RoomNews {
  stage: Stage;
  mode: Mode;
  setup: Setup;
  /** Person who leads through the menus */
  leader: string;
  /** Who is there, by the server's knowledge */
  people: { id: string; here: boolean }[];
  /** Person of every seat of the game, '' for none */
  owners: string[];
  /** Games that can be gone on with */
  kept: Record<Mode, boolean>;
  /** The mission and the round of the kept games, 0 for none */
  keptAt: Record<Mode, number>;
  /** In the stage setup: the leader is on the setup page, otherwise on the title */
  open: boolean;
  /** Who is ready on that page */
  ready: string[];
}
export type ToDevice =
  | ({ t: 'room' } & RoomNews)
  /** The part of the frames that changes rarely, see snapshot.ts */
  | { t: 'slow'; slow: unknown }
  | { t: 'result'; result: Result }
  /** A wish that cannot be done: a battle with these teams cannot start, or there are too many people for a campaign */
  | { t: 'refused'; why: Refused }
  | { t: 'no'; why: No };

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWhole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;
const isLike = (v: unknown, form: RegExp): v is string => typeof v === 'string' && form.test(v);
// The same forms as in sdk/contract.ts
const ID = /^[a-zA-Z0-9-]{1,40}$/, SECRET = /^[\w-]{16,100}$/, BUILD = /^[\w.-]{1,80}$/;

function list<T>(v: unknown, most: number, check: (one: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > most) return null;
  const out: T[] = [];
  for (const one of v as unknown[]) {
    const ok = check(one);
    if (ok === null) return null;
    out.push(ok);
  }
  return out;
}
const unique = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

const claim = (v: unknown): Claim | null => (isObject(v) && isLike(v.person, ID) && isLike(v.key, SECRET) ? { person: v.person, key: v.key } : null);
const member = (v: unknown): Member | null =>
  (isObject(v) && isLike(v.id, ID) && typeof v.here === 'boolean' ? { id: v.id, here: v.here, ...(v.choosing === true && { choosing: true as const }) } : null);
function group(v: unknown): Group | null {
  if (!isObject(v) || !isWhole(v.revision, 0, Number.MAX_SAFE_INTEGER) || !isLike(v.host, ID)) return null;
  const people = list(v.people, GROUP, member);
  return people && unique(people.map((p) => p.id)) ? { revision: v.revision, host: v.host, people } : null;
}
export const parseGroup = group;
export function parseHello(v: unknown): { seats: Claim[]; group: Group } | null {
  if (!isObject(v)) return null;
  const seats = list(v.seats, PEOPLE, claim), g = group(v.group);
  if (!seats?.length || !g || !unique(seats.map((s) => s.person)) || !seats.every((s) => g.people.some((p) => p.id === s.person))) return null;
  return { seats, group: g };
}
const isMode = (v: unknown): v is Mode => v === 'campaign' || v === 'battle';

const PARSE: Record<ToServer['t'], (v: Fields) => ToServer | null> = {
  hi: (v) => {
    const seats = list(v.seats, PEOPLE, claim), g = group(v.group);
    if (!seats?.length || !g || !isLike(v.v, BUILD) || !isLike(v.visit, SECRET)) return null;
    if (!unique(seats.map((s) => s.person)) || !seats.every((s) => g.people.some((p) => p.id === s.person))) return null;
    return { t: 'hi', v: v.v, visit: v.visit, seats, group: g };
  },
  seats: (v) => { const h = parseHello(v); return h && { t: 'seats', ...h }; },
  choice: (v) => {
    const { person, tank, team, coat } = v;
    if (!isLike(person, ID) || !TANK_IDS.includes(tank as TankId) || (team !== undefined && !TEAM_IDS.includes(team as TeamId))) return null;
    if (coat !== undefined && !COATS.includes(coat as Coat)) return null;
    return { t: 'choice', person, tank: tank as TankId, ...(team !== undefined && { team: team as TeamId }), ...(coat !== undefined && { coat: coat as Coat }) };
  },
  ready: (v) => (isLike(v.person, ID) && typeof v.on === 'boolean' ? { t: 'ready', person: v.person, on: v.on } : null),
  group: (v) => { const g = group(v.group); return g && { t: 'group', group: g }; },
  // restore() keeps only what the game knows
  settings: (v) => (isMode(v.mode) && isObject(v.setup) ? { t: 'settings', mode: v.mode, setup: restore(v.setup), ...(v.open === true && { open: true }) } : null),
  start: () => ({ t: 'start' }),
  pause: (v) => (typeof v.on === 'boolean' ? { t: 'pause', on: v.on } : null),
  after: (v) => (v.what === 'skip' || v.what === 'endless' ? { t: 'after', what: v.what } : null),
  again: () => ({ t: 'again' }),
  stop: () => ({ t: 'stop' }),
  resume: (v) => (isMode(v.mode) ? { t: 'resume', mode: v.mode } : null),
  pick: (v) => (isWhole(v.seat, 0, 7) && isWhole(v.index, 0, 15) ? { t: 'pick', seat: v.seat, index: v.index } : null),
  unpick: (v) => (isWhole(v.seat, 0, 7) ? { t: 'unpick', seat: v.seat } : null),
};

export function toServer(text: string): ToServer | null {
  if (text.length > LONGEST) return null;
  try {
    const v: unknown = JSON.parse(text);
    return isObject(v) && typeof v.t === 'string' && Object.prototype.hasOwnProperty.call(PARSE, v.t) ? PARSE[v.t as ToServer['t']](v) : null;
  } catch { return null; }
}

const KINDS: readonly ToDevice['t'][] = ['room', 'slow', 'result', 'refused', 'no'];
/** The server is our own, so this only guards against what is no message at all */
export function toDevice(text: string): ToDevice | null {
  try {
    const v: unknown = JSON.parse(text);
    return isObject(v) && KINDS.includes(v.t as ToDevice['t']) ? (v as unknown as ToDevice) : null;
  } catch { return null; }
}

// ---- inputs

export interface SeatInput { seat: number; input: Input }
export interface InputMessage { seq: number; seats: SeatInput[] }
const INPUT = 1;
const axis = (v: number): number => Math.round(Math.max(-1, Math.min(1, v || 0)) * 127);
const turn = (a: number): number => Math.round((((a % TAU) + TAU) % TAU) / TAU * 65536) & 65535;

/** Rounds like the wire does, so that prediction and server calculate with the same numbers */
export function quantize(i: Input): Input {
  const a = i.aim === null || !Number.isFinite(i.aim) ? null : (turn(i.aim) / 65536) * TAU;
  return { mx: axis(i.mx) / 127, my: axis(i.my) / 127, aim: a === null || a <= Math.PI ? a : a - TAU, fire: i.fire, mine: i.mine, ...(i.held && { held: true }) };
}

export function encodeInput({ seq, seats }: InputMessage): Uint8Array<ArrayBuffer> {
  const w = new Writer();
  w.u8(INPUT);
  w.u32(seq);
  w.u8(seats.length);
  for (const { seat, input } of seats) {
    const aims = input.aim !== null && Number.isFinite(input.aim);
    w.u8(seat);
    w.i8(axis(input.mx));
    w.i8(axis(input.my));
    w.u8((input.fire ? 1 : 0) | (input.mine ? 2 : 0) | (aims ? 4 : 0) | (input.held ? 8 : 0));
    w.angle(aims ? input.aim! : 0);
  }
  return w.bytes();
}

export function decodeInput(data: Uint8Array): InputMessage | null {
  try {
    const r = new Reader(data);
    if (r.u8() !== INPUT) return null;
    const seq = r.u32(), n = r.u8(), seats: SeatInput[] = [];
    if (n > PEOPLE || r.left !== n * 6) return null;
    for (let k = 0; k < n; k++) {
      const seat = r.u8(), mx = r.i8() / 127, my = r.i8() / 127, flags = r.u8(), aim = r.angle();
      if (seat > 7 || Math.abs(mx) > 1 || Math.abs(my) > 1 || flags > 15) return null;
      seats.push({ seat, input: { mx, my, aim: flags & 4 ? aim : null, fire: !!(flags & 1), mine: !!(flags & 2), ...(flags & 8 && { held: true }) } });
    }
    return unique(seats.map((s) => String(s.seat))) ? { seq, seats } : null;
  } catch { return null; }
}
