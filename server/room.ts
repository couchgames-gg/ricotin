/**
 * One visit of the lobby. The room owns the game and is the only one that steps it, so it goes on whoever disconnects.
 * Seats, joining, leaving and results are those of a visit on one screen (app/visit.ts, app/game.ts); the course of things
 * follows app/session.ts. The shape is that of the zombie game Rotbox (server/room.ts). No network in here: a test brings
 * its own Link.
 */
import { BATTLE } from '../core/content';
import { buildAt, pick } from '../core/upgrades';
import { still, type Event, type Input, type World } from '../core/world';
import {
  campaign, coreOf, fight, frameOf, isOver, joinBattle, roundEnds, steerByBot, step, worldOf, type Game, type Mode,
} from '../app/game';
import { fresh, problem, tankOf, teamOf, toBattle, toRun, type Setup } from '../app/setup-model';
import { battleResult, newMatch, reached, regroup, resultOf, sweep, type Member } from '../app/visit';
import type { Result } from '../sdk/contract';
import { PEOPLE, SNAPSHOT_TICKS, type Claim, type Group, type InputMessage, type No, type RoomNews, type Stage, type ToDevice, type ToServer } from '../net/protocol';
import { encodeFast, encodeSnapshot, fastOf, slowOf, type Flight } from '../net/snapshot';

/** What a room needs of a connection */
export interface Link {
  send(data: string | Uint8Array<ArrayBuffer>): void;
  /** Bytes that wait to be sent */
  readonly backlog: number;
  close(): void;
}

/** Steps somebody may be gone, for a reload, before a bot takes over in a battle and their tank no longer counts in a campaign */
export const AWAY = 5 * 60;
/** Steps without an input after which a tank stops */
const SILENT = 30;
/** Devices in one room: everybody may look on with a second one */
const DEVICES = 8;
/** People whose key is remembered */
const KEYS = 16;
/** Waiting bytes from which snapshots are left out, and from which the device is let go */
const SLOW_LINE = 32 * 1024, DEAD_LINE = 256 * 1024;

interface Device {
  link: Link;
  people: string[];
  queue: InputMessage[];
  last: InputMessage | null;
  ack: number;
  silent: number;
  /** The shortest the queue has been lately, and for how many steps that was watched */
  spare: number;
  watched: number;
  /** Events that wait for the next snapshot that goes out */
  events: Event[];
  slow: string;
  news: string;
}
interface Kept { game: Game; owners: string[]; match: string; played: string[]; sides: Record<string, string> }

export interface RoomOptions { seed(): number }

export class Room {
  game: Game | null = null;
  stage: Stage = 'setup';
  mode: Mode = 'campaign';
  setup: Setup = fresh();
  owners: string[] = [];
  /** In the setup: the leader is on the setup page */
  private open = false;

  private readonly devices = new Map<Link, Device>();
  private readonly keys = new Map<string, string>();
  private group: Group = { revision: -1, host: '', people: [] };
  /** Step since which somebody has not been reachable */
  private readonly gone = new Map<string, number>();
  private kept: Partial<Record<Mode, Kept>> = {};
  private match = '';
  private reported = '';
  private played: string[] = [];
  private sides: Record<string, string> = {};
  private result: Result | null = null;
  private tick = 0;
  private epoch = 0;
  private world: World | null = null;
  /** A snapshot is due although nothing moves */
  private dirty = false;

  constructor(private readonly options: RoomOptions) {}

  /** Nobody is connected */
  get empty(): boolean { return !this.devices.size; }
  /** A seat has been taken at some time */
  get used(): boolean { return this.keys.size > 0; }
  /** So many people would lose something if the server ended now */
  get playing(): number {
    return this.game && !isOver(this.game) ? Array.from(this.devices.values()).reduce((n, d) => n + d.people.length, 0) : 0;
  }
  has(link: Link): boolean { return this.devices.has(link); }

  // ---- who is there

  /** A device sits down, or says again who sits at it. Refused: nothing has changed. */
  join(link: Link, seats: readonly Claim[], group: Group): No | null {
    if (seats.some((s) => this.keys.has(s.person) && this.keys.get(s.person) !== s.key)) return 'key';
    const taken = (d: Device) => d.link !== link && d.people.some((p) => seats.some((s) => s.person === p));
    const others = Array.from(this.devices.values()).filter((d) => d.link !== link);
    if (others.filter((d) => !taken(d)).length >= DEVICES) return 'full';
    if (this.keys.size + seats.filter((s) => !this.keys.has(s.person)).length > KEYS) return 'full';
    // The newest page of a person counts
    for (const d of others.filter(taken)) {
      d.people = d.people.filter((p) => !seats.some((s) => s.person === p));
      if (d.people.length) continue;
      this.devices.delete(d.link);
      this.tell(d, { t: 'no', why: 'moved' });
      d.link.close();
    }
    for (const s of seats) this.keys.set(s.person, s.key);
    const d: Device = { link, people: seats.map((s) => s.person), queue: [], last: null, ack: 0, silent: 0, spare: Infinity, watched: 0, events: [], slow: '', news: '' };
    this.devices.set(link, d);
    this.regroup(group, d);
    if (this.result) this.tell(d, { t: 'result', result: this.result });
    this.dirty = true;
    this.announce();
    if (this.stage === 'pause') this.send();
    return null;
  }

  leave(link: Link): void {
    if (!this.devices.delete(link)) return;
    this.announce();
  }

  private reachable(id: string): boolean {
    const p = this.group.people.find((x) => x.id === id);
    return !!p && p.here && !p.choosing && Array.from(this.devices.values()).some((d) => d.people.includes(id));
  }
  /** There, or gone for only a moment */
  private present(id: string): boolean {
    if (this.reachable(id)) { this.gone.delete(id); return true; }
    const since = this.gone.get(id) ?? this.tick;
    this.gone.set(id, since);
    return this.group.people.some((p) => p.id === id) && this.tick - since < AWAY;
  }
  private members(): Member[] {
    return this.group.people.slice(0, PEOPLE).map(({ id, choosing }) => ({ id, here: this.present(id), ...(choosing && { choosing }) }));
  }
  private leader(): string {
    const { host, people } = this.group;
    return this.reachable(host) ? host : people.find((p) => this.reachable(p.id))?.id ?? host;
  }

  /** A newer list from a device of somebody who was in the last one and is in this one, as long as there is such a device */
  private regroup(group: Group, from: Device): void {
    if (group.revision <= this.group.revision) return;
    const before = new Set(this.group.people.map((p) => p.id)), after = new Set(group.people.map((p) => p.id));
    const trusted = (d: Device) => d.people.some((p) => before.has(p) && after.has(p));
    const knows = (d: Device) => d !== from && d.people.some((p) => before.has(p));
    if (!trusted(from) && Array.from(this.devices.values()).some(knows)) return;
    const here = new Set(Array.from(before).filter((id) => this.present(id)));
    this.group = group;
    for (const id of Array.from(this.gone.keys())) if (!after.has(id)) this.gone.delete(id);
    if (this.game && !isOver(this.game)) this.reseat(this.game, here);
    this.dirty = true;
  }

  /** Brings the seats of a running game up to date with the group */
  private reseat(g: Game, before: ReadonlySet<string>): void {
    if (g.mode === 'campaign') {
      for (const id of regroup(g.run, this.owners, this.members(), before).joined) this.played = Array.from(new Set([...this.played, id]));
      return;
    }
    // Who has left gets a bot in their place, who has come waits for the end of the round
    this.owners.forEach((id, i) => {
      if (!id || this.group.people.some((p) => p.id === id)) return;
      this.owners[i] = '';
      steerByBot(g.battle, i, true);
    });
  }

  private admit(g: Game): void {
    if (g.mode !== 'battle' || !roundEnds(g.battle, BATTLE.end)) return;
    this.group.people.slice(0, PEOPLE).forEach(({ id }, nth) => {
      if (this.owners.includes(id)) return;
      const at = joinBattle(g.battle, tankOf(this.setup, 'battle', nth));
      if (at < 0) return;
      this.owners = g.battle.seats.map((_, i) => (i === at ? id : this.owners[i] ?? ''));
      this.sides[id] = g.battle.seats[at]!.crew.team!;
      this.played = Array.from(new Set([...this.played, id]));
    });
  }

  // ---- what devices wish

  receive(link: Link, message: Exclude<ToServer, { t: 'hi' }>): void {
    const d = this.devices.get(link);
    if (!d) return;
    switch (message.t) {
      case 'group': this.regroup(message.group, d); break;
      case 'pick': this.choose(d, message.seat, message.index); break;
      case 'choice': this.prefer(d, message); break;
      default: {
        if (!d.people.includes(this.leader())) return;
        this.lead(d, message);
      }
    }
    this.announce();
    if (this.dirty && this.stage === 'pause') this.send();
  }

  private choose(d: Device, seat: number, index: number): void {
    const owner = this.owners[seat];
    if (!this.game || this.stage !== 'play' || !owner || !d.people.includes(owner)) return;
    pick(coreOf(this.game), seat, index);
  }

  /** The tank and team of a person go where the setup has them: by their place in the group */
  private prefer(d: Device, { person, tank, team }: Extract<ToServer, { t: 'choice' }>): void {
    const nth = this.group.people.slice(0, PEOPLE).findIndex((p) => p.id === person);
    if (this.stage !== 'setup' || nth < 0 || !d.people.includes(person)) return;
    const set = <T>(list: T[], value: T, other: (i: number) => T): T[] =>
      Array.from({ length: Math.max(list.length, nth + 1) }, (_, i) => (i === nth ? value : list[i] ?? other(i)));
    const s = this.setup, key = this.mode === 'campaign' ? 'tanks' : 'battleTanks';
    this.setup = { ...s, [key]: set(s[key], tank, () => 'sherman'), ...(team && { teams: set(s.teams, team, (i) => teamOf(s, i)) }) };
  }

  private lead(d: Device, m: Extract<ToServer, { t: 'settings' | 'start' | 'pause' | 'again' | 'stop' | 'resume' }>): void {
    switch (m.t) {
      case 'settings':
        if (this.stage !== 'setup') return;
        this.mode = m.mode;
        this.setup = this.withChoices(m.setup, d);
        this.open = !!m.open;
        return;
      case 'start': if (this.stage === 'setup') this.start(d, this.mode); return;
      case 'again': if (this.game && isOver(this.game)) this.start(d, this.game.mode); return;
      case 'pause':
        if (!this.game || isOver(this.game) || this.stage === 'setup') return;
        this.stage = m.on ? 'pause' : 'play';
        for (const x of this.devices.values()) x.queue = [];
        this.dirty = true;
        return;
      case 'stop': this.stop(); return;
      case 'resume': if (this.stage === 'setup') this.goOn(m.mode); return;
    }
  }

  /** Everybody chooses their own tank and team: what the leader sends does not change those of other devices */
  private withChoices(next: Setup, leading: Device): Setup {
    const out: Setup = { ...next, tanks: next.tanks.slice(), battleTanks: next.battleTanks.slice(), teams: next.teams.slice() };
    this.group.people.slice(0, PEOPLE).forEach(({ id }, nth) => {
      if (leading.people.includes(id)) return;
      const keep = <T>(into: T[], from: readonly T[], fill: (i: number) => T): void => {
        const value = from[nth];
        if (value === undefined) return;
        for (let i = into.length; i < nth; i++) into[i] = fill(i);
        into[nth] = value;
      };
      keep(out.tanks, this.setup.tanks, () => 'sherman');
      keep(out.battleTanks, this.setup.battleTanks, () => 'sherman');
      keep(out.teams, this.setup.teams, (i) => teamOf(out, i));
    });
    return out;
  }

  private start(d: Device, mode: Mode): void {
    const ids = this.group.people.slice(0, PEOPLE).map((p) => p.id);
    if (!ids.length) return;
    if (mode === 'battle' && problem(this.setup, ids.length)) { this.tell(d, { t: 'refused', why: 'setup' }); return; }
    this.putAway();
    delete this.kept[mode];
    const seed = this.options.seed();
    this.game = mode === 'campaign' ? campaign(toRun(seed, ids.length, this.setup)) : fight(toBattle(seed, ids.length, this.setup));
    const g = this.game;
    this.mode = mode;
    this.owners = Array.from({ length: coreOf(g).seats.length }, (_, i) => ids[i] ?? '');
    this.match = newMatch();
    this.played = ids;
    this.sides = {};
    if (g.mode === 'battle') ids.forEach((id, i) => { this.sides[id] = g.battle.seats[i]!.crew.team!; });
    this.gone.clear();
    this.begin();
  }

  private begin(): void {
    this.stage = 'play';
    this.open = false;
    this.result = null;
    this.world = null;
    this.dirty = true;
    for (const d of this.devices.values()) { d.queue = []; d.last = null; d.events = []; d.slow = ''; }
  }

  private putAway(): void {
    const g = this.game;
    if (!g) return;
    this.report(true);
    if (isOver(g)) delete this.kept[g.mode];
    else this.kept[g.mode] = { game: g, owners: this.owners, match: this.match, played: this.played, sides: this.sides };
    this.game = null;
    this.owners = [];
  }
  private stop(): void {
    this.putAway();
    this.stage = 'setup';
    this.open = false;
    this.result = null;
  }
  private goOn(mode: Mode): void {
    const kept = this.kept[mode];
    if (!kept) return;
    this.putAway();
    delete this.kept[mode];
    ({ game: this.game, owners: this.owners, match: this.match, played: this.played, sides: this.sides } = kept);
    this.mode = mode;
    this.begin();
    // Who was there then may be gone, and others may have come
    this.reseat(this.game!, new Set(this.owners));
  }

  /** Once for every match: at its end, or when a campaign that counts as won is left */
  private report(leaving = false): void {
    const g = this.game;
    if (!g || this.reported === this.match) return;
    if (!isOver(g) && !(leaving && g.mode === 'campaign' && reached(g.run))) return;
    this.reported = this.match;
    this.result = g.mode === 'campaign' ? resultOf(g.run, this.match, this.played) : battleResult(g.battle, this.match, this.sides as Parameters<typeof battleResult>[2]);
    for (const d of this.devices.values()) this.tell(d, { t: 'result', result: this.result });
  }

  // ---- time

  input(link: Link, message: InputMessage): void {
    const d = this.devices.get(link);
    if (!d || this.stage !== 'play' || message.seq <= (d.queue[d.queue.length - 1]?.seq ?? d.ack)) return;
    d.queue.push(message);
    // A flood: only the newest are of use
    if (d.queue.length > 60) d.queue.shift();
  }

  /** One input of every device for every step, so that page and server calculate the same steps */
  private collect(d: Device, g: Game): void {
    const presses = new Map<number, { fire: boolean; mine: boolean }>();
    const note = (m: InputMessage) => m.seats.forEach(({ seat, input }) => {
      const p = presses.get(seat);
      presses.set(seat, { fire: input.fire || !!p?.fire, mine: input.mine || !!p?.mine });
    });
    const skip = () => { const m = d.queue.shift()!; d.ack = m.seq; note(m); };
    // Too much has piled up: skip ahead, but no press is lost
    while (d.queue.length > 6) skip();
    // After a hiccup the queue stays full and every input waits in it: what was never needed for a whole second goes
    d.spare = Math.min(d.spare, d.queue.length);
    if (++d.watched >= 60) {
      for (let n = d.spare - 2; n > 0; n--) skip();
      d.watched = 0;
      d.spare = Infinity;
    }
    const m = d.queue.shift();
    if (m) { d.ack = m.seq; d.last = m; d.silent = 0; note(m); } else d.silent++;
    const core = coreOf(g), playing = core.phase === 'play';
    for (const { seat, input } of d.last?.seats ?? []) {
      const s = core.seats[seat], owner = this.owners[seat];
      if (!s || !owner || !d.people.includes(owner) || d.silent > SILENT) continue;
      const p = m && presses.get(seat);
      // Only while it counts, otherwise the click that closes a card is the first shot
      s.input = { mx: input.mx, my: input.my, aim: input.aim ?? s.input.aim, fire: playing && !!p?.fire, mine: playing && !!p?.mine } satisfies Input;
    }
  }

  step(): void {
    const g = this.game;
    if (!g || this.stage !== 'play') return;
    // Nobody is there: everything waits
    if (!this.group.people.some((p) => this.reachable(p.id))) return;
    this.tick++;
    const over = isOver(g), core = coreOf(g), here = new Set(this.group.people.map((p) => p.id).filter((id) => this.present(id)));
    if (g.mode === 'battle' && !over) this.owners.forEach((id, i) => { if (id) steerByBot(g.battle, i, !here.has(id)); });
    this.admit(g);
    if (g.mode === 'campaign' && here.size) sweep(g.run, (i) => here.has(this.owners[i] ?? ''));
    // Nothing that was pressed stays pressed for somebody who does not send
    this.owners.forEach((id, i) => { const s = core.seats[i]; if (id && s && !this.reachable(id)) s.input = still(); });
    for (const d of this.devices.values()) {
      if (d.silent >= SILENT) for (const id of d.people) { const s = core.seats[this.owners.indexOf(id)]; if (s) s.input = still(); }
      this.collect(d, g);
    }
    step(g);
    if (!over) this.report();
    if (this.tick % SNAPSHOT_TICKS === 0) { this.send(); this.announce(); }
  }

  // ---- sending

  private tell(d: Device, message: ToDevice): void { d.link.send(JSON.stringify(message)); }

  private missionOf(g: Game): number { return g.mode === 'campaign' ? g.run.mission : g.battle.round; }

  news(): RoomNews {
    return {
      stage: this.stage, mode: this.mode, setup: this.setup, leader: this.leader(),
      people: this.group.people.map(({ id }) => ({ id, here: this.reachable(id) })),
      owners: this.owners, kept: { campaign: !!this.kept.campaign, battle: !!this.kept.battle }, open: this.open,
      keptAt: { campaign: this.kept.campaign ? this.missionOf(this.kept.campaign.game) : 0, battle: this.kept.battle ? this.missionOf(this.kept.battle.game) : 0 },
    };
  }
  /** Who is there and what is set, to everybody who does not know it yet */
  private announce(): void {
    const text = JSON.stringify({ t: 'room', ...this.news() } satisfies ToDevice);
    for (const d of this.devices.values()) if (d.news !== text) { d.news = text; d.link.send(text); }
  }

  private send(): void {
    const g = this.game;
    if (!g) return;
    this.dirty = false;
    const world = worldOf(g);
    if (world !== this.world) { this.world = world; this.epoch = (this.epoch + 1) & 65535; }
    const flights = world.shells.map((s): Flight => ({ speed: Math.hypot(s.vx, s.vy), left: s.left }));
    // Takes the events with it
    const frame = frameOf(g), core = coreOf(g);
    const builds = core.seats.map((_, i) => world.tanks.find((t) => t.seat === i)?.build ?? buildAt(core, i));
    const slow = JSON.stringify({ t: 'slow', slow: slowOf(frame, builds, core.seats.map((s) => s.kills)) } satisfies ToDevice);
    const fast = encodeFast(fastOf(frame, this.tick, this.epoch, flights));
    for (const d of this.devices.values()) {
      d.events.push(...frame.events);
      if (d.events.length > 500) d.events.splice(0, d.events.length - 500);
      if (d.link.backlog > DEAD_LINE) { d.link.close(); continue; }
      // Events stay queued until the line is free again
      if (d.link.backlog > SLOW_LINE) continue;
      if (d.slow !== slow) { d.slow = slow; d.link.send(slow); }
      d.link.send(encodeSnapshot(d.ack, d.events, fast));
      d.events = [];
    }
  }
}
