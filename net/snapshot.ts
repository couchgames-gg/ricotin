/**
 * A Frame of core/frame.ts on the wire, in two parts. Slow: what changes a few times a minute (phase, lives, map, offers),
 * sent as JSON only when it differs from the last one. Fast: what moves, as bytes, 20 times a second. Every snapshot has
 * the events since the one before, so each of them arrives once; a connection that breaks loses those of the gap.
 */
import { HIDDEN, WAITING, WARNING, type BattleFrame, type Frame, type PickFrame, type TankFrame } from '../core/frame';
import type { Build } from '../core/content';
import type { Event, EventName } from '../core/world';
import { Reader, Writer } from './wire';

export type Slow = Pick<Frame, 'phase' | 'mission' | 'last' | 'lives' | 'foes' | 'grid' | 'crew' | 'kit' | 'difficulty' | 'out' | 'boxes' | 'bosses' | 'shield' | 'honours'> & {
  battle?: Omit<BattleFrame, 'left' | 'close'>;
  pick?: Omit<PickFrame, 'time'>;
  /** By seat: what its tank is built to, for the prediction */
  builds: Build[];
  /** By seat: tanks destroyed */
  kills?: number[];
};
/** What the frame does not say, but the page needs to carry shells on by itself. In the order of the shells. */
export interface Flight { speed: number; left: number }
export interface Fast {
  /** Step of the room's clock */
  tick: number;
  /** Goes up with every new map: nothing moves smoothly from one into the next */
  epoch: number;
  t: number;
  pickTime: number;
  closeIn: number;
  close: number;
  tanks: TankFrame[];
  /** Ids */
  armoured: number[];
  /** Once for every further hit that a shield holds, at most SPARE */
  spare: number[];
  steering: number[];
  /** By tank id: where a slow turret is meant to point */
  wanted: [id: number, angle: number][];
  /** By tank id: how far its rocket has loaded, 0 to 1 in hundredths */
  loaded: [id: number, part: number][];
  shells: Frame['shells'];
  flights: Flight[];
  mines: Frame['mines'];
  rockets: NonNullable<Frame['rockets']>;
  lobs: NonNullable<Frame['lobs']>;
  aiming: NonNullable<Frame['aiming']>;
}
export interface Snapshot extends Fast { ack: number; events: Event[] }

export function slowOf(f: Frame, builds: Build[], kills: number[] = []): Slow {
  const { phase, mission, last, lives, foes, grid, crew, kit, difficulty, out, boxes, bosses, battle, pick, shield, honours } = f;
  const out_: Slow = { phase, mission, last, lives, foes, grid, crew, kit, difficulty, out, builds, kills, ...(boxes && { boxes }), ...(bosses && { bosses }), ...(shield && { shield }), ...(honours && { honours }) };
  if (battle) { const { left: _left, close: _close, ...rest } = battle; out_.battle = rest; }
  if (pick) { const { time: _time, ...rest } = pick; out_.pick = rest; }
  return out_;
}

export function fastOf(f: Frame, tick: number, epoch: number, flights: Flight[]): Fast {
  const wanted: [number, number][] = [];
  f.wanted?.forEach((a, seat) => { if (a !== null && f.tanks.some((t) => t[0] === 100 + seat)) wanted.push([100 + seat, a]); });
  const loaded: [number, number][] = [];
  f.loaded?.forEach((part, seat) => { if (part !== null && f.tanks.some((t) => t[0] === 100 + seat)) loaded.push([100 + seat, part]); });
  return {
    tick, epoch, t: f.t, pickTime: f.pick?.time ?? 0, closeIn: f.battle?.left ?? 0, close: f.battle?.close ?? 0,
    tanks: f.tanks, armoured: f.armoured ?? [], spare: f.spare ?? [], steering: f.steering ?? [], wanted, loaded, shells: f.shells, flights, mines: f.mines, rockets: f.rockets ?? [], lobs: f.lobs ?? [], aiming: f.aiming ?? [],
  };
}

/** Back into what the page draws */
export function frameOfParts(s: Slow, f: Fast, events: Event[]): Frame {
  const { builds: _builds, kills: _kills, battle, pick, ...rest } = s;
  const wanted = f.wanted.length ? (s.crew ?? []).map((_, seat) => f.wanted.find(([id]) => id === 100 + seat)?.[1] ?? null) : null;
  const loaded = f.loaded.length ? (s.crew ?? []).map((_, seat) => f.loaded.find(([id]) => id === 100 + seat)?.[1] ?? null) : null;
  return {
    ...rest, t: f.t, tanks: f.tanks, shells: f.shells, mines: f.mines, rockets: f.rockets, armoured: f.armoured, steering: f.steering, events,
    ...(f.spare.length && { spare: f.spare }),
    ...(f.lobs.length && { lobs: f.lobs }),
    ...(f.aiming.length && { aiming: f.aiming }),
    ...(wanted && { wanted }),
    ...(loaded && { loaded }),
    ...(pick && { pick: { ...pick, time: f.pickTime } }),
    ...(battle && { battle: { ...battle, left: f.closeIn, close: f.close } }),
  };
}

const EVENTS: readonly EventName[] = ['shot', 'dart', 'bounce', 'puff', 'boom', 'crumble', 'dead', 'mine', 'rocket', 'go', 'clear', 'down', 'life', 'warn', 'hurt', 'wake', 'box', 'lob'];
const SNAPSHOT = 2;
/** Of the byte with the shells left, which never are as many as 63: the two upper bits are the further hits of the shield */
const SPARE = 3;

/** The part that is the same for every device */
export function encodeFast(f: Fast): Uint8Array<ArrayBuffer> {
  const w = new Writer();
  w.u32(f.tick);
  w.u16(f.epoch);
  w.u32(Math.round(f.t * 100));
  w.cents(f.pickTime);
  w.cents(f.closeIn);
  w.cents(f.close);
  w.u8(f.tanks.length);
  for (const t of f.tanks) {
    const [id, who, x, y, hull, horn, state, shots, mines] = t, wanted = f.wanted.find((v) => v[0] === id), loaded = f.loaded.find((v) => v[0] === id);
    w.u16(id);
    w.i8(who);
    w.u8((state & HIDDEN ? 1 : 0) | (state & WAITING ? 64 : 0) | (state & WARNING ? 128 : 0) | (f.armoured.includes(id) ? 2 : 0) | (f.steering.includes(id) ? 4 : 0) | (shots === undefined ? 0 : 8) | (wanted ? 16 : 0) | (loaded ? 32 : 0));
    w.cents(x);
    w.cents(y);
    w.angle(hull);
    w.angle(horn);
    if (shots !== undefined) { w.u8(Math.min(63, shots) | (Math.min(SPARE, f.spare.filter((v) => v === id).length) << 6)); w.u8(mines ?? 0); }
    if (wanted) w.angle(wanted[1]);
    if (loaded) w.u8(Math.round(loaded[1] * 100));
  }
  const shells = Math.min(255, f.shells.length);
  w.u8(shells);
  for (let i = 0; i < shells; i++) {
    const [id, x, y, angle, dart] = f.shells[i]!, flight = f.flights[i]!;
    w.u16(id);
    w.cents(x);
    w.cents(y);
    w.angle(angle);
    w.cents(flight.speed);
    w.u8((dart << 6) | Math.max(0, Math.min(63, flight.left)));
  }
  w.u8(f.mines.length);
  for (const [id, x, y, flash] of f.mines.slice(0, 255)) { w.u16(id); w.cents(x); w.cents(y); w.u8(flash); }
  w.u8(f.rockets.length);
  for (const [id, x, y, angle, seat, left] of f.rockets.slice(0, 255)) { w.u16(id); w.cents(x); w.cents(y); w.angle(angle); w.i8(seat); w.cents(left); }
  const lobs = f.lobs.slice(0, 255);
  w.u8(lobs.length);
  for (const [id, x, y, fx, fy, left, of, reach, owner, above] of lobs) {
    w.u16(id); w.cents(x); w.cents(y); w.cents(fx); w.cents(fy); w.flight(left); w.flight(of); w.cents(reach); w.i16(owner); w.u8(above);
  }
  w.u8(f.aiming.length);
  for (const [id, x, y, reach, held] of f.aiming) { w.u16(id); w.cents(x); w.cents(y); w.cents(reach); w.flight(held); }
  return w.bytes();
}

export function encodeSnapshot(ack: number, events: readonly Event[], fast: Uint8Array): Uint8Array<ArrayBuffer> {
  const w = new Writer();
  w.u8(SNAPSHOT);
  w.u32(ack);
  const n = Math.min(65535, events.length);
  w.u16(n);
  for (let i = 0; i < n; i++) {
    const [name, x, y, id, size] = events[i]!;
    w.u8(EVENTS.indexOf(name));
    w.i16(Math.round(x * 100));
    w.i16(Math.round(y * 100));
    w.i16(id);
    w.cents(size ?? 0);
  }
  w.append(fast);
  return w.bytes();
}

/** null: broken */
export function decodeSnapshot(data: Uint8Array): Snapshot | null {
  try {
    const r = new Reader(data);
    if (r.u8() !== SNAPSHOT) return null;
    const ack = r.u32(), events: Event[] = [];
    for (let n = r.u16(); n > 0; n--) {
      const name = EVENTS[r.u8()], x = r.i16() / 100, y = r.i16() / 100, id = r.i16(), size = r.cents();
      if (!name) return null;
      events.push(size ? [name, x, y, id, size] : [name, x, y, id]);
    }
    const s: Snapshot = {
      ack, events, tick: r.u32(), epoch: r.u16(), t: r.u32() / 100, pickTime: r.cents(), closeIn: r.cents(), close: r.cents(),
      tanks: [], armoured: [], spare: [], steering: [], wanted: [], loaded: [], shells: [], flights: [], mines: [], rockets: [], lobs: [], aiming: [],
    };
    for (let n = r.u8(); n > 0; n--) {
      const id = r.u16(), who = r.i8(), flags = r.u8();
      const tank: TankFrame = [id, who, r.cents(), r.cents(), r.angle(), r.angle(), (flags & 1 ? HIDDEN : 0) | (flags & 64 ? WAITING : 0) | (flags & 128 ? WARNING : 0)];
      if (flags & 2) s.armoured.push(id);
      if (flags & 4) s.steering.push(id);
      if (flags & 8) {
        const shots = r.u8();
        tank.push(shots & 63, r.u8());
        for (let more = shots >> 6; more > 0; more--) s.spare.push(id);
      }
      if (flags & 16) s.wanted.push([id, r.angle()]);
      if (flags & 32) s.loaded.push([id, Math.min(100, r.u8()) / 100]);
      s.tanks.push(tank);
    }
    for (let n = r.u8(); n > 0; n--) {
      const id = r.u16(), x = r.cents(), y = r.cents(), angle = r.angle(), speed = r.cents(), bits = r.u8();
      s.shells.push([id, x, y, angle, bits >> 6]);
      s.flights.push({ speed, left: bits & 63 });
    }
    for (let n = r.u8(); n > 0; n--) s.mines.push([r.u16(), r.cents(), r.cents(), r.u8()]);
    for (let n = r.u8(); n > 0; n--) s.rockets.push([r.u16(), r.cents(), r.cents(), r.angle(), r.i8(), r.cents()]);
    for (let n = r.u8(); n > 0; n--) s.lobs.push([r.u16(), r.cents(), r.cents(), r.cents(), r.cents(), r.flight(), r.flight(), r.cents(), r.i16(), r.u8()]);
    for (let n = r.u8(); n > 0; n--) s.aiming.push([r.u16(), r.cents(), r.cents(), r.cents(), r.flight()]);
    return r.left ? null : s;
  } catch { return null; }
}
