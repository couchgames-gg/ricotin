/**
 * An online game for the page, in the place of its local Game, built on couchgames-sdk/net.
 * No DOM: the connection factory is handed in (socket.ts has the one of the browser).
 * Whoever is best placed computes (the server, or a local desktop page via WebRTC LAN / STUN / hybrid relay).
 */
import { Inputs, type Net, type NetError, type OpenOptions, type SessionEvents } from 'couchgames-sdk/net';
import { TICK, type Coat } from '../core/content';
import type { AimFrame, Frame } from '../core/frame';
import { angleDiff, still, type Event, type Input, type World } from '../core/world';
import type { Mode } from '../app/game';
import type { Setup } from '../app/setup-model';
import type { TankId, TeamId } from '../core/roster';
import type { Result, Start } from '../sdk/contract';
import { Playback } from './playback';
import { predicted, predictionOf, predictStep, type Predicted } from './predict';
import { encodeInput, quantize, toDevice, type Claim, type Group, type No, type Refused, type RoomNews, type SeatInput, type ToServer } from './protocol';
import { decodeSnapshot, frameOfParts, type Slow, type Snapshot } from './snapshot';
import { VERSION } from './version';

export interface ConnectOptions { build: string; direct: boolean; score?: number }
export type Connect = (into: OpenOptions['into'], hello: unknown, events: SessionEvents, options: ConnectOptions) => Net;
export type State = 'connecting' | 'playing' | 'lost' | 'version' | 'full';

export interface ClientOptions {
  connect: Connect;
  visit: string;
  seats: Claim[];
  group: Group;
  version?: string;
  direct?: boolean;
  score?: number;
  /** Milliseconds */
  now?: () => number;
  later?: (fn: () => void, ms: number) => void;
}

/** What the lobby says, in the form that the room takes */
export const groupOf = (g: Start['group']): Group =>
  ({ revision: g.revision, host: g.host, people: g.people.slice(0, 16).map(({ id, here, choosing }) => ({ id, here, ...(choosing && { choosing }) })) });

/** Milliseconds until the next try, longer every time */
const RETRY = [500, 1000, 2000, 4000];
/** A difference of more than so many tiles is not smoothed: it is another place */
const SNAP = 1;
/** Inputs that wait for their answer, at most */
const PENDING = 90;

/** off: what is left of the last corrections. before: what was shown one step ago, null if there is no way from there. */
interface Own { world: World | null; off: { x: number; y: number; hull: number; horn: number }; before: Predicted | null; /** The ring of its launcher as it was shown last */ aim?: AimFrame }
/** The own tank as it is shown after the last step: the prediction, and what is left of the last corrections */
const shown = (world: World, { off }: Own): Predicted => {
  const p = predicted(world);
  return { x: p.x + off.x, y: p.y + off.y, hull: p.hull + off.hull, horn: p.horn + off.horn, rocket: p.rocket, aim: p.aim && [p.aim[0], p.aim[1] + off.x, p.aim[2] + off.y, p.aim[3], p.aim[4]] };
};
/** On the way from one step to the next, part: 0 to 1 */
function between(from: Predicted, to: Predicted, part: number): Predicted {
  const mix = (a: number, b: number): number => a + (b - a) * part, turn = (a: number, b: number): number => a + angleDiff(b, a) * part;
  const was = from.rocket, now = to.rocket;
  return {
    x: mix(from.x, to.x), y: mix(from.y, to.y), hull: turn(from.hull, to.hull), horn: turn(from.horn, to.horn),
    rocket: now && was?.id === now.id ? { id: now.id, x: mix(was.x, now.x), y: mix(was.y, now.y), angle: turn(was.angle, now.angle), left: mix(was.left, now.left) } : now,
    aim: from.aim && to.aim ? [to.aim[0], mix(from.aim[1], to.aim[1]), mix(from.aim[2], to.aim[2]), to.aim[3], mix(from.aim[4], to.aim[4])] : to.aim,
  };
}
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
  onRefused: (why: Refused) => void = () => {};

  private net: Net | null = null;
  private ended = false;
  private tries = 0;
  private direct: boolean;
  private slow: Slow | null = null;
  private snapshot: Snapshot | null = null;
  private readonly playback = new Playback();
  private readonly inputs = new Inputs();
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
    this.direct = options.direct ?? true;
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
  /** Latest decoded snapshot, for diagnostics and tests */
  get latest(): Snapshot | null { return this.snapshot; }
  get leads(): boolean { return !!this.room && this.claims.some((c) => c.person === this.room!.leader); }
  get computes(): Net['computes'] { return this.net?.computes ?? 'server'; }
  get relayed(): boolean { return this.net?.relayed ?? false; }
  get way(): number | null { return this.net?.way ?? null; }
  get directAllowed(): boolean { return this.direct; }

  allowDirect(on: boolean): void {
    this.direct = on;
    this.net?.allowDirect(on);
    this.onNews();
  }

  /** The lobby has a new group. seats: if who sits at this device has changed. */
  group(group: Group, seats?: Claim[]): void {
    this.people = group;
    const changed = !!seats && seats.map((s) => s.person).join() !== this.claims.map((s) => s.person).join();
    if (seats) this.claims = seats;
    if (changed) this.send({ t: 'seats', seats: this.claims, group });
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
  unpick(seat: number): void { this.send({ t: 'unpick', seat }); }
  ready(person: string, on: boolean): void { this.send({ t: 'ready', person, on }); }
  choose(person: string, tank: TankId, team?: TeamId, coat?: Coat | null): void { this.send({ t: 'choice', person, tank, ...(team && { team }), ...(coat && { coat }) }); }
  /** At the end of the campaign */
  after(what: 'skip' | 'endless'): void { this.send({ t: 'after', what }); }

  input(seat: number, input: Input): void {
    const before = this.wanted.get(seat);
    this.wanted.set(seat, { ...input, aim: input.aim ?? before?.aim ?? null, fire: input.fire || !!before?.fire, mine: input.mine || !!before?.mine });
  }

  close(): void {
    this.ended = true;
    const { net } = this;
    this.net = null;
    net?.leave();
  }

  /** Call once for every picture */
  frame(): Frame | null {
    const now = this.now(), dt = this.last === null ? 0 : Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    for (this.behind += dt; this.behind >= TICK; this.behind -= TICK) this.tick();
    const slow = this.slow, newest = this.snapshot;
    if (!slow || !newest || !this.room || this.room.stage === 'setup') return null;
    const mine = this.computes === 'me';
    // After a win or a loss the world stands still as well, although the game goes on
    const running = this.room.stage === 'play' && slow.phase === 'play';
    const view = this.playback.view(now / 1000, running ? Math.max(0, this.delay - 0.025) : -1, Array.from(slow.grid, Number), mine);
    if (!view) return null;
    // On the last lap nobody steers
    if (!mine && slow.phase !== 'finale') {
      for (const [seat, own] of this.own) {
        const tank = view.tanks.find((t) => t[0] === 100 + seat);
        if (!own.world || !tank) continue;
        // A screen shows more pictures than there are steps: without this it stands still in some of them
        const to = shown(own.world, own), p = own.before ? between(own.before, to, this.behind / TICK) : to;
        tank[2] = p.x;
        tank[3] = p.y;
        tank[4] = p.hull;
        tank[5] = p.horn;
        const rocket = running && p.rocket && view.rockets.find((r) => r[0] === p.rocket!.id);
        if (rocket) { rocket[1] = p.rocket!.x; rocket[2] = p.rocket!.y; rocket[3] = p.rocket!.angle; rocket[5] = p.rocket!.left; }
        // Let go, the ring stays where it was until the grenade is there
        const theirs = view.aiming.some((x) => x[0] === tank[0]), ring = p.aim ?? (theirs ? own.aim : undefined);
        own.aim = ring;
        view.aiming = view.aiming.filter((x) => x[0] !== tank[0]);
        if (ring) view.aiming.push(ring);
      }
    }
    const events = this.events;
    this.events = [];
    return frameOfParts(slow, { ...newest, ...view }, events);
  }

  /** One step of 1/60 s: send what is pressed, and drive the own tanks by it */
  private tick(): void {
    for (const own of this.own.values()) own.before = null;
    if (this.state !== 'playing' || this.room?.stage !== 'play') return;
    const seats = this.seats.map(({ seat }): SeatInput => ({ seat, input: quantize(this.wanted.get(seat) ?? still()) }));
    if (!seats.length) return;
    for (const w of this.wanted.values()) w.fire = w.mine = false;
    const moving = this.slow?.phase === 'play';
    const sent: Sent = { seq: ++this.seq, at: this.now(), seats, moving };
    this.net?.send(this.inputs.next(encodeInput(sent)), 'quick');
    this.pending.push(sent);
    if (this.pending.length > PENDING) this.pending.shift();
    if (this.computes === 'me') return;
    for (const { seat, input } of seats) {
      const own = this.own.get(seat);
      if (!own) continue;
      if (own.world) own.before = shown(own.world, own);
      if (own.world && moving) predictStep(own.world, seat, input);
      for (const k of ['x', 'y', 'hull', 'horn'] as const) own.off[k] *= 0.85;
    }
  }

  /** Takes the host's state for the own tanks and drives the inputs again that it has not seen yet */
  private reconcile(s: Snapshot): void {
    if (this.computes === 'me') {
      this.delay = 0;
      this.pending = this.pending.filter((p) => p.seq > s.ack);
      return;
    }
    const answered = this.pending.find((p) => p.seq === s.ack);
    if (answered) this.delay += (Math.min(1, (this.now() - answered.at) / 1000) - this.delay) * 0.1;
    this.pending = this.pending.filter((p) => p.seq > s.ack);
    const slow = this.slow!, mine = this.seats.map((x) => x.seat);
    for (const seat of Array.from(this.own.keys())) if (!mine.includes(seat)) this.own.delete(seat);
    for (const seat of mine) {
      const own = this.own.get(seat) ?? { world: null, off: { x: 0, y: 0, hull: 0, horn: 0 }, before: null };
      this.own.set(seat, own);
      const before: Predicted | null = own.world && predicted(own.world), build = slow.builds[seat];
      own.world = build ? predictionOf(s, slow.grid, seat, build, slow.shield) : null;
      if (!own.world) continue;
      if (slow.phase === 'play' && this.room?.stage === 'play') for (const p of this.pending) {
        const i = p.seats.find((x) => x.seat === seat);
        if (i && p.moving) predictStep(own.world, seat, i.input);
      }
      if (!before) continue;
      const after = predicted(own.world), far = Math.hypot(before.x - after.x, before.y - after.y);
      if (far > SNAP) { own.off = { x: 0, y: 0, hull: 0, horn: 0 }; own.before = null; continue; }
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
    if (this.state === 'playing') this.net?.send(JSON.stringify(message));
  }

  private become(state: State, why: No | null = null): void {
    this.state = state;
    this.why = why;
    this.onNews();
  }

  private open(): void {
    if (this.ended) return;
    const hello = { seats: this.claims, group: this.people };
    const ours = () => !this.ended && this.net === net;
    const net: Net = this.net = this.options.connect(
      { name: this.options.visit },
      hello,
      {
        message: (data) => { if (ours()) this.receive(data); },
        changed: () => { if (ours()) this.follow(net); },
        anew: () => { if (ours()) { this.pending = []; this.own.clear(); } },
        ended: (why, words) => { if (ours()) { this.net = null; this.onEnded(why, words); } },
      },
      { build: this.options.version ?? VERSION, direct: this.direct, score: this.options.score },
    );
  }

  private follow(net: Net): void {
    if (net.status === 'away') {
      this.forget();
      if (this.state !== 'connecting') this.become('lost');
      return;
    }
    if (net.status === 'on' && this.room && this.state === 'lost' && !this.why) {
      this.become('playing');
      return;
    }
    this.onNews();
  }

  private onEnded(code: NetError, words?: string): void {
    if (code === 'version') { this.ended = true; this.become('version'); return; }
    if (code === 'full' || code === 'busy') { this.ended = true; this.become('full'); return; }
    if (code === 'moved') { this.ended = true; this.become('lost', 'moved'); return; }
    if (code === 'refused' && words === 'key') { this.ended = true; this.become('lost', 'key'); return; }
    // A broken room or lost connection: reconnect automatically
    this.forget();
    if (this.state !== 'connecting') this.become('lost');
    this.later(() => this.open(), RETRY[Math.min(this.tries++, RETRY.length - 1)]!);
  }

  private forget(): void {
    this.slow = null;
    this.snapshot = null;
    this.pending = [];
    this.own.clear();
    this.playback.clear();
  }

  private receive(data: string | Uint8Array): void {
    if (typeof data !== 'string') {
      const s = decodeSnapshot(data);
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
      case 'refused': this.onRefused(m.why); break;
      case 'no': this.refused(m.why); break;
    }
  }

  private refused(why: No): void {
    if (why === 'broken') return;
    this.ended = true;
    const { net } = this;
    this.net = null;
    net?.leave();
    const state: Record<Exclude<No, 'broken'>, State> = { full: 'full', version: 'version', key: 'lost', moved: 'lost' };
    this.become(state[why], why);
  }
}
