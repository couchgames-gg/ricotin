/**
 * An online game for the page, in the place of its local Game. No DOM: the socket is handed in (socket.ts has the one of the
 * browser). Reconnecting and reading snapshots follow Rotbox (src/net/client.ts).
 *
 *   const game = new GameClient({ connect: webSocketConnect(ownAddress(location)), visit, seats, group });
 *     visit: start.visit. seats: [{ person, key }] of this device. group: { revision, host, people: [{ id, here, choosing? }] }.
 *     groupOf() below makes both out of what the lobby says.
 *
 * Every animation frame:
 *   game.input(seat, input)   the Input of core for each own seat, as main.ts builds it. fire and mine: true once for a press
 *                             (or as long as fire is held), it is kept until it has been sent.
 *   const f = game.frame()    the Frame to draw, null while there is no game. Its events are those since the last call, so
 *                             sound and rumble get each once. Own tanks and missiles are predicted.
 *
 * Read at any time:
 *   game.state    'connecting' | 'playing' (in the room, whether in the setup or in a game) | 'lost' | 'version' | 'full'
 *   game.why      with 'lost': 'moved' or 'key' if it will not try again, else null. With 'version' load the page anew.
 *   game.room     RoomNews: stage, mode, setup, leader, people, owners, kept. null until connected.
 *   game.seats    own seats of the running game: [{ person, seat }]
 *   game.leads    whether this device has the leader
 *
 * Choices: choose(person, tank, team) in the setup, pick(seat, index) for upgrades. Wishes of the leader: settings(mode, setup), start(), pause(on), again(), stop(), resume(mode).
 * group(group) whenever the lobby says a new one. onNews(): room or state changed. onResult(result): hand it to
 * lobby.result(). onRefused(): a battle with these teams cannot start. close() at the end.
 */
import { TICK } from '../core/content';
import type { Frame } from '../core/frame';
import { angleDiff, still, type Event, type Input, type World } from '../core/world';
import type { Mode } from '../app/game';
import type { Setup } from '../app/setup-model';
import type { TankId, TeamId } from '../core/roster';
import type { Result, Start } from '../sdk/contract';
import { Playback } from './playback';
import { predicted, predictionOf, predictStep, type Predicted } from './predict';
import { encodeInput, quantize, toDevice, type Claim, type Group, type No, type RoomNews, type SeatInput, type ToServer } from './protocol';
import { decodeSnapshot, frameOfParts, type Slow, type Snapshot } from './snapshot';
import { VERSION } from './version';

export interface Socket { send(data: string | Uint8Array<ArrayBuffer>): void; close(): void }
export interface SocketHandlers { open(): void; message(data: string | ArrayBuffer): void; close(): void }
export type Connect = (handlers: SocketHandlers) => Socket;
export type State = 'connecting' | 'playing' | 'lost' | 'version' | 'full';

export interface ClientOptions {
  connect: Connect;
  visit: string;
  seats: Claim[];
  group: Group;
  version?: string;
  /** Milliseconds */
  now?: () => number;
  later?: (fn: () => void, ms: number) => void;
}

/** What the lobby says, in the form that the server takes */
export const groupOf = (g: Start['group']): Group =>
  ({ revision: g.revision, host: g.host, people: g.people.slice(0, 16).map(({ id, here, choosing }) => ({ id, here, ...(choosing && { choosing }) })) });

/** Milliseconds until the next try, longer every time */
const RETRY = [500, 1000, 2000, 4000];
/** A difference of more than so many tiles is not smoothed: it is another place */
const SNAP = 1;
/** Inputs that wait for their answer, at most */
const PENDING = 90;

interface Own { world: World | null; off: { x: number; y: number; hull: number; horn: number } }
interface Sent { seq: number; at: number; seats: SeatInput[]; moving: boolean }

export class GameClient {
  state: State = 'connecting';
  why: No | null = null;
  room: RoomNews | null = null;
  /** How far the prediction was off, in tiles: of the last snapshot, the worst so far, the sum and how often */
  readonly correction = { last: 0, most: 0, sum: 0, count: 0 };
  /** Seconds from sending an input until its answer is here */
  delay = 0.05;
  onNews: () => void = () => {};
  onResult: (result: Result) => void = () => {};
  onRefused: () => void = () => {};

  private socket: Socket | null = null;
  private ended = false;
  private tries = 0;
  private slow: Slow | null = null;
  private snapshot: Snapshot | null = null;
  private readonly playback = new Playback();
  private events: Event[] = [];
  private readonly wanted = new Map<number, Input>();
  private readonly own = new Map<number, Own>();
  private pending: Sent[] = [];
  private seq = 0;
  private behind = 0;
  private last: number | null = null;
  private claims: Claim[];
  private people: Group;
  private readonly now: () => number;
  private readonly later: (fn: () => void, ms: number) => void;

  constructor(private readonly options: ClientOptions) {
    this.claims = options.seats;
    this.people = options.group;
    this.now = options.now ?? (() => performance.now());
    this.later = options.later ?? ((fn, ms) => { setTimeout(fn, ms); });
    this.open();
  }

  get seats(): { person: string; seat: number }[] {
    const owners = this.room?.owners ?? [];
    return this.claims.map(({ person }) => ({ person, seat: owners.indexOf(person) })).filter((s) => s.seat >= 0);
  }
  /** What changes rarely in the frames of the running game, a new object each time it does */
  get table(): Slow | null { return this.slow; }
  get leads(): boolean { return !!this.room && this.claims.some((c) => c.person === this.room!.leader); }

  /** The lobby has a new group. seats: if who sits at this device has changed, which takes a new hello. */
  group(group: Group, seats?: Claim[]): void {
    this.people = group;
    const changed = !!seats && seats.map((s) => s.person).join() !== this.claims.map((s) => s.person).join();
    if (seats) this.claims = seats;
    if (changed) this.socket?.close();
    else this.send({ t: 'group', group });
  }
  settings(mode: Mode, setup: Setup, open = false): void { this.send({ t: 'settings', mode, setup, ...(open && { open }) }); }
  start(): void { this.send({ t: 'start' }); }
  pause(on: boolean): void { this.send({ t: 'pause', on }); }
  again(): void { this.send({ t: 'again' }); }
  stop(): void { this.send({ t: 'stop' }); }
  resume(mode: Mode): void { this.send({ t: 'resume', mode }); }
  pick(seat: number, index: number): void { this.send({ t: 'pick', seat, index }); }
  /** In the setup: the tank, and in a battle the team, of a person at this device */
  choose(person: string, tank: TankId, team?: TeamId): void { this.send({ t: 'choice', person, tank, ...(team && { team }) }); }

  input(seat: number, input: Input): void {
    const before = this.wanted.get(seat);
    this.wanted.set(seat, { ...input, aim: input.aim ?? before?.aim ?? null, fire: input.fire || !!before?.fire, mine: input.mine || !!before?.mine });
  }

  close(): void {
    this.ended = true;
    this.socket?.close();
  }

  /** Call once for every picture */
  frame(): Frame | null {
    const now = this.now(), dt = this.last === null ? 0 : Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    for (this.behind += dt; this.behind >= TICK; this.behind -= TICK) this.tick();
    const slow = this.slow, newest = this.snapshot;
    if (!slow || !newest || !this.room || this.room.stage === 'setup') return null;
    // After a win or a loss the world stands still as well, although the game goes on
    const running = this.room.stage === 'play' && slow.phase === 'play';
    const view = this.playback.view(now / 1000, running ? Math.max(0, this.delay - 0.025) : -1, Array.from(slow.grid, Number));
    if (!view) return null;
    for (const [seat, own] of this.own) {
      const tank = view.tanks.find((t) => t[0] === 100 + seat);
      if (!own.world || !tank) continue;
      const p = predicted(own.world);
      tank[2] = p.x + own.off.x;
      tank[3] = p.y + own.off.y;
      tank[4] = p.hull + own.off.hull;
      tank[5] = p.horn + own.off.horn;
      const rocket = running && p.rocket && view.rockets.find((r) => r[0] === p.rocket!.id);
      if (rocket) { rocket[1] = p.rocket!.x; rocket[2] = p.rocket!.y; rocket[3] = p.rocket!.angle; rocket[5] = p.rocket!.left; }
    }
    const events = this.events;
    this.events = [];
    return frameOfParts(slow, { ...newest, ...view }, events);
  }

  /** One step of 1/60 s: send what is pressed, and drive the own tanks by it */
  private tick(): void {
    if (this.state !== 'playing' || this.room?.stage !== 'play') return;
    const seats = this.seats.map(({ seat }): SeatInput => ({ seat, input: quantize(this.wanted.get(seat) ?? still()) }));
    if (!seats.length) return;
    for (const w of this.wanted.values()) w.fire = w.mine = false;
    const moving = this.slow?.phase === 'play';
    const sent: Sent = { seq: ++this.seq, at: this.now(), seats, moving };
    this.socket?.send(encodeInput(sent));
    this.pending.push(sent);
    if (this.pending.length > PENDING) this.pending.shift();
    for (const { seat, input } of seats) {
      const own = this.own.get(seat);
      if (!own) continue;
      if (own.world && moving) predictStep(own.world, seat, input);
      for (const k of ['x', 'y', 'hull', 'horn'] as const) own.off[k] *= 0.85;
    }
  }

  /** Takes the server's state for the own tanks and drives the inputs again that it has not seen yet */
  private reconcile(s: Snapshot): void {
    const answered = this.pending.find((p) => p.seq === s.ack);
    if (answered) this.delay += (Math.min(1, (this.now() - answered.at) / 1000) - this.delay) * 0.1;
    this.pending = this.pending.filter((p) => p.seq > s.ack);
    const slow = this.slow!, mine = this.seats.map((x) => x.seat);
    for (const seat of Array.from(this.own.keys())) if (!mine.includes(seat)) this.own.delete(seat);
    for (const seat of mine) {
      const own = this.own.get(seat) ?? { world: null, off: { x: 0, y: 0, hull: 0, horn: 0 } };
      this.own.set(seat, own);
      const before: Predicted | null = own.world && predicted(own.world), build = slow.builds[seat];
      own.world = build ? predictionOf(s, slow.grid, seat, build) : null;
      if (!own.world) continue;
      if (slow.phase === 'play' && this.room?.stage === 'play') for (const p of this.pending) {
        const i = p.seats.find((x) => x.seat === seat);
        if (i && p.moving) predictStep(own.world, seat, i.input);
      }
      if (!before) continue;
      const after = predicted(own.world), far = Math.hypot(before.x - after.x, before.y - after.y);
      if (far > SNAP) { own.off = { x: 0, y: 0, hull: 0, horn: 0 }; continue; }
      const c = this.correction;
      c.last = far;
      c.most = Math.max(c.most, far);
      c.sum += far;
      c.count++;
      own.off.x += before.x - after.x;
      own.off.y += before.y - after.y;
      own.off.hull += angleDiff(before.hull, after.hull);
      own.off.horn += angleDiff(before.horn, after.horn);
    }
  }

  private send(message: ToServer): void {
    if (this.state === 'playing') this.socket?.send(JSON.stringify(message));
  }

  private become(state: State, why: No | null = null): void {
    this.state = state;
    this.why = why;
    this.onNews();
  }

  private open(): void {
    if (this.ended) return;
    const socket: Socket = this.options.connect({
      open: () => socket.send(JSON.stringify({ t: 'hi', v: this.options.version ?? VERSION, visit: this.options.visit, seats: this.claims, group: this.people } satisfies ToServer)),
      message: (data) => { if (socket === this.socket && !this.ended) this.receive(data); },
      close: () => {
        if (this.ended || socket !== this.socket) return;
        this.forget();
        if (this.state !== 'connecting') this.become('lost');
        this.later(() => this.open(), RETRY[Math.min(this.tries++, RETRY.length - 1)]!);
      },
    });
    this.socket = socket;
  }

  private forget(): void {
    this.slow = null;
    this.snapshot = null;
    this.pending = [];
    this.own.clear();
    this.playback.clear();
  }

  private receive(data: string | ArrayBuffer): void {
    if (typeof data !== 'string') {
      const s = decodeSnapshot(new Uint8Array(data));
      if (!s || !this.slow) return;
      this.events.push(...s.events);
      // Nobody has asked for a long time: what is old is not played all at once
      if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
      this.snapshot = s;
      this.playback.push(s, this.now() / 1000);
      this.reconcile(s);
      return;
    }
    const m = toDevice(data);
    if (!m) return;
    switch (m.t) {
      case 'room': {
        const { t: _t, ...news } = m;
        if (news.stage === 'setup') this.forget();
        if (news.stage !== this.room?.stage) this.pending = [];
        this.room = news;
        this.tries = 0;
        this.become('playing');
        break;
      }
      case 'slow': this.slow = m.slow as Slow; break;
      case 'result': this.onResult(m.result); break;
      case 'refused': this.onRefused(); break;
      case 'no': this.refused(m.why); break;
    }
  }

  private refused(why: No): void {
    // A broken room is made anew when we come back, the close that follows does that
    if (why === 'broken') return;
    this.ended = true;
    this.socket?.close();
    const state: Record<Exclude<No, 'broken'>, State> = { full: 'full', version: 'version', key: 'lost', moved: 'lost' };
    this.become(state[why], why);
  }
}
