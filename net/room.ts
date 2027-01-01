/**
 * One visit of the lobby, as a Game of couchgames-sdk/net: it runs on the server or in the page of one of the devices,
 * and moves between them with save() and load(). Seats, joining, leaving and results are those of a visit on one screen
 * (app/visit.ts, app/game.ts); the course of things follows app/session.ts. No network and no DOM in here.
 */
import { deckOf, type Deck } from '../core/battle';
import { NONE_KNOWN, newInputs, type Data, type Game as NetGame, type Known, type Out, type Rules } from 'couchgames-sdk/net';
import { BATTLE, TICK, type Coat } from '../core/content';
import { after } from '../core/run';
import { changeShield } from '../core/shield';
import { renew } from '../core/run';
import { buildAt, pick, unpick } from '../core/upgrades';
import { still, type Event, type Input, type World } from '../core/world';
import {
  campaign, coreOf, fight, frameOf, isOver, joinBattle, rests, roundEnds, steerByBot, step, worldOf, type Game, type Mode,
} from '../app/game';
import { coatOf, follow, fresh, problem, restore, seatsOf, tankOf, teamOf, toBattle, toRun, type Setup } from '../app/setup-model';
import { battleResult, manned, newMatch, reached, regroup, resultOf, sweep, type Member } from '../app/visit';
import type { Result } from '../sdk/contract';
import { digestOf } from './digest';
import {
  PEOPLE, SNAPSHOT_TICKS, decodeInput, parseGroup, parseHello, toServer,
  type Claim, type Group, type InputMessage, type No, type RoomNews, type Stage, type ToDevice, type ToServer,
} from './protocol';
import { encodeFast, encodeSnapshot, fastOf, slowOf, type Flight } from './snapshot';

/** Steps somebody may be gone, for a reload, before a bot takes over in a battle and their tank no longer counts in a campaign */
export const AWAY = 5 * 60;
/** Steps without an input after which a tank stops */
const SILENT = 30;
/** Devices in one room: as many as people, and some whose people have just gone */
const DEVICES = 12;
/** People whose key digest is remembered */
const KEYS = 32;
/** Waiting bytes from which snapshots are left out */
const SLOW_LINE = 32 * 1024;
/** Maximum saved state size in bytes */
export const MOST_STATE = 512 * 1024;
/** Maximum places in a room (includes disconnected places kept briefly by the SDK) */
const PLACES = 24;

interface Device {
  place: number;
  here: boolean;
  moved: boolean;
  people: string[];
  known: Known;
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
interface SavedDevice { place: number; here: boolean; moved: boolean; people: string[]; ack: number; known: Known; silent: number }
interface SavedRoom {
  v: 1;
  stage: Stage;
  mode: Mode;
  setup: Setup;
  owners: string[];
  open: boolean;
  /** Missing in a room of before */
  ready?: string[];
  maps?: Deck;
  keys: [string, string][];
  group: Group;
  gone: [string, number][];
  kept: Partial<Record<Mode, Kept>>;
  game: Game | null;
  match: string;
  reported: string;
  played: string[];
  sides: Record<string, string>;
  result: Result | null;
  tick: number;
  epoch: number;
  idleTicks: number;
  devices: SavedDevice[];
}

export interface RoomOptions { seed(): number }

const defaultSeed = (): number => Math.floor(Math.random() * (2 ** 31 - 1)) + 1;
const encoder = new TextEncoder(), decoder = new TextDecoder();
const isDigest = (v: unknown): v is string => typeof v === 'string' && /^[\da-f]{32}$/.test(v);
const isStage = (v: unknown): v is Stage => v === 'setup' || v === 'play' || v === 'pause';
const isMode = (v: unknown): v is Mode => v === 'campaign' || v === 'battle';
const isKnown = (v: unknown): v is Known => !!v && typeof v === 'object' && Number.isSafeInteger((v as Known).page) && Number.isSafeInteger((v as Known).n);

function isGame(v: unknown): v is Game {
  if (!v || typeof v !== 'object') return false;
  const g = v as Partial<Game>;
  if (g.mode === 'campaign') return !!(g.run && typeof g.run === 'object' && g.run.world && Array.isArray(g.run.seats));
  if (g.mode === 'battle') return !!(g.battle && typeof g.battle === 'object' && g.battle.world && Array.isArray(g.battle.seats));
  return false;
}

export function rules(options: Partial<RoomOptions> = {}): Rules {
  const seed = options.seed ?? defaultSeed;
  return { make: (out) => new Room(out, { seed }), step: TICK * 1000, places: PLACES, state: MOST_STATE };
}

export class Room implements NetGame {
  game: Game | null = null;
  stage: Stage = 'setup';
  mode: Mode = 'campaign';
  setup: Setup = fresh();
  owners: string[] = [];
  /** In the setup: the leader is on the setup page */
  private open = false;
  /** Who is ready on that page */
  private ready = new Set<string>();
  /** What the last battle has left of the maps */
  private maps = deckOf(null);

  private readonly devices = new Map<number, Device>();
  /** Person id -> SHA-256 digest of their secret lobby key, never the raw key */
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
  private tickCount = 0;
  private epoch = 0;
  private world: World | null = null;
  /** A snapshot is due although nothing moves */
  private dirty = false;
  private idleTicks = 0;

  constructor(private readonly out: Out, private readonly options: RoomOptions = { seed: defaultSeed }) {}

  /** So many people would lose something if the server ended now */
  get playingCount(): number {
    return this.game && !rests(this.game) ? Array.from(this.devices.values()).filter((d) => d.here).reduce((n, d) => n + d.people.length, 0) : 0;
  }
  get playing(): boolean { return this.playingCount > 0; }
  /** Quiet moments where nobody notices a short handoff: menus, pause, card, upgrade pick, round end, game over */
  get quiet(): boolean {
    if (this.stage !== 'play' || !this.game || isOver(this.game)) return true;
    return coreOf(this.game).phase !== 'play';
  }
  get idle(): number { return this.idleTicks; }

  // ---- couchgames-sdk/net Game contract

  join(place: number, hello: unknown): boolean | string {
    const parsed = parseHello(hello);
    if (!parsed) return 'key';
    const no = this.seatPlace(place, parsed.seats, parsed.group);
    if (no === 'full') return false;
    if (no) return no;
    this.idleTicks = 0;
    return true;
  }

  here(place: number): void {
    const d = this.devices.get(place);
    if (!d) return;
    d.here = true;
    this.idleTicks = 0;
    if (d.moved) { this.tell(d, { t: 'no', why: 'moved' }); return; }
    // A change of who computes may have happened: send everything fresh
    d.news = '';
    d.slow = '';
    this.announce();
    if (this.result) this.tell(d, { t: 'result', result: this.result });
    if (this.game && this.stage !== 'setup') this.sendOne(d);
  }

  away(place: number): void {
    const d = this.devices.get(place);
    if (!d) return;
    d.here = false;
    this.announce();
  }

  leave(place: number): void {
    if (!this.devices.delete(place)) return;
    this.announce();
  }

  message(place: number, data: Data, quick: boolean): void {
    const d = this.devices.get(place);
    if (!d || d.moved) return;
    this.idleTicks = 0;
    if (typeof data !== 'string') {
      if (quick) {
        const news = newInputs(data, d.known);
        if (!news) return;
        d.known = news.known;
        for (const one of news.inputs) {
          const input = decodeInput(one);
          if (input) this.pushInput(d, input);
        }
        return;
      }
      const input = decodeInput(data);
      if (input) this.pushInput(d, input);
      return;
    }
    const m = toServer(data);
    if (!m || m.t === 'hi') return;
    this.handle(d, m);
  }

  tick(): void {
    this.step();
  }

  save(): Uint8Array {
    const saved: SavedRoom = {
      v: 1, stage: this.stage, mode: this.mode, setup: this.setup, owners: this.owners, open: this.open, ready: Array.from(this.ready), maps: this.maps,
      keys: Array.from(this.keys), group: this.group, gone: Array.from(this.gone), kept: this.kept, game: this.game,
      match: this.match, reported: this.reported, played: this.played, sides: this.sides, result: this.result,
      tick: this.tickCount, epoch: this.epoch, idleTicks: this.idleTicks,
      devices: Array.from(this.devices.values(), (d) => ({
        place: d.place, here: d.here, moved: d.moved, people: d.people, ack: d.ack, known: d.known, silent: d.silent,
      })),
    };
    return encoder.encode(JSON.stringify(saved));
  }

  load(state: Uint8Array): void {
    const raw: unknown = JSON.parse(decoder.decode(state));
    if (!raw || typeof raw !== 'object') throw new Error('bad room state');
    const s = raw as Partial<SavedRoom>;
    if (s.v !== 1 || !isStage(s.stage) || !isMode(s.mode) || typeof s.open !== 'boolean') throw new Error('bad room header');
    if (!Number.isSafeInteger(s.tick) || (s.tick as number) < 0 || !Number.isSafeInteger(s.epoch) || (s.epoch as number) < 0) throw new Error('bad room clock');
    if (!Number.isSafeInteger(s.idleTicks) || (s.idleTicks as number) < 0) throw new Error('bad idle count');
    if (!Array.isArray(s.owners) || !s.owners.every((x) => typeof x === 'string')) throw new Error('bad owners');
    if (!Array.isArray(s.played) || !s.played.every((x) => typeof x === 'string')) throw new Error('bad played');
    if (!s.sides || typeof s.sides !== 'object' || Array.isArray(s.sides)) throw new Error('bad sides');
    if (!Array.isArray(s.keys) || s.keys.length > KEYS || !s.keys.every((k) => Array.isArray(k) && k.length === 2 && typeof k[0] === 'string' && isDigest(k[1]))) throw new Error('bad keys');
    if (!Array.isArray(s.gone) || !s.gone.every((g) => Array.isArray(g) && g.length === 2 && typeof g[0] === 'string' && Number.isSafeInteger(g[1]))) throw new Error('bad gone');
    const group = s.group && s.group.revision === -1 && s.group.host === '' && Array.isArray(s.group.people) && !s.group.people.length ? s.group : parseGroup(s.group);
    if (!group) throw new Error('bad group');
    if (s.game !== null && !isGame(s.game)) throw new Error('bad game');
    if (!s.kept || typeof s.kept !== 'object' || Array.isArray(s.kept)) throw new Error('bad kept');
    for (const k of Object.values(s.kept)) if (k && (!isGame(k.game) || !Array.isArray(k.owners))) throw new Error('bad kept game');
    if (!Array.isArray(s.devices) || s.devices.length > PLACES) throw new Error('bad devices');
    const devices = new Map<number, Device>();
    for (const d of s.devices) {
      if (!d || typeof d !== 'object' || !Number.isSafeInteger(d.place) || d.place <= 0 || !Array.isArray(d.people) || !d.people.every((p) => typeof p === 'string')) throw new Error('bad device');
      if (!Number.isSafeInteger(d.ack) || d.ack < 0 || !Number.isSafeInteger(d.silent) || d.silent < 0 || !isKnown(d.known)) throw new Error('bad device counters');
      devices.set(d.place, {
        place: d.place, here: d.here === true, moved: d.moved === true, people: d.people, ack: d.ack, known: d.known, silent: d.silent,
        queue: [], last: null, spare: Infinity, watched: 0, events: [], slow: '', news: '',
      });
    }
    this.stage = s.stage;
    this.mode = s.mode;
    this.setup = restore(s.setup);
    this.owners = s.owners;
    this.open = s.open;
    this.ready = new Set(Array.isArray(s.ready) ? s.ready.filter((id) => group.people.some((p) => p.id === id)) : []);
    this.maps = deckOf(s.maps);
    this.keys.clear();
    for (const [k, v] of s.keys) this.keys.set(k, v);
    this.group = group;
    this.gone.clear();
    for (const [k, v] of s.gone) this.gone.set(k, v);
    this.kept = s.kept;
    this.game = s.game ?? null;
    // A room from before tanks were built up part by part
    for (const g of [this.game, this.kept.campaign?.game]) if (g?.mode === 'campaign') renew(g.run);
    this.match = typeof s.match === 'string' ? s.match : '';
    this.reported = typeof s.reported === 'string' ? s.reported : '';
    this.played = s.played;
    this.sides = s.sides;
    this.result = s.result ?? null;
    this.tickCount = s.tick!;
    this.epoch = s.epoch!;
    this.idleTicks = s.idleTicks!;
    this.world = this.game ? worldOf(this.game) : null;
    this.dirty = true;
    this.devices.clear();
    for (const [id, d] of devices) this.devices.set(id, d);
  }

  // ---- who is there

  private seatPlace(place: number, seats: readonly Claim[], group: Group): No | null {
    const digests = seats.map((s) => ({ person: s.person, digest: digestOf(s.key) }));
    if (digests.some((s) => this.keys.has(s.person) && this.keys.get(s.person) !== s.digest)) return 'key';
    const taken = (d: Device) => d.place !== place && !d.moved && d.people.some((p) => seats.some((s) => s.person === p));
    const others = Array.from(this.devices.values()).filter((d) => d.place !== place && !d.moved);
    if (others.filter((d) => !taken(d)).length >= DEVICES) return 'full';
    if (this.keys.size + seats.filter((s) => !this.keys.has(s.person)).length > KEYS) return 'full';
    // The newest page of a person counts
    for (const d of others.filter(taken)) {
      d.people = d.people.filter((p) => !seats.some((s) => s.person === p));
      if (d.people.length) continue;
      d.moved = true;
      this.tell(d, { t: 'no', why: 'moved' });
    }
    for (const s of digests) this.keys.set(s.person, s.digest);
    const existing = this.devices.get(place);
    const d: Device = existing
      ? Object.assign(existing, { people: seats.map((s) => s.person), moved: false, news: '', slow: '' })
      : { place, here: false, moved: false, people: seats.map((s) => s.person), known: NONE_KNOWN, queue: [], last: null, ack: 0, silent: 0, spare: Infinity, watched: 0, events: [], slow: '', news: '' };
    this.devices.set(place, d);
    this.regroup(group, d);
    this.dirty = true;
    return null;
  }

  private reachable(id: string): boolean {
    const p = this.group.people.find((x) => x.id === id);
    return !!p && p.here && !p.choosing && Array.from(this.devices.values()).some((d) => d.here && !d.moved && d.people.includes(id));
  }
  /** There, or gone for only a moment */
  private present(id: string): boolean {
    if (this.reachable(id)) { this.gone.delete(id); return true; }
    const since = this.gone.get(id) ?? this.tickCount;
    this.gone.set(id, since);
    return this.group.people.some((p) => p.id === id) && this.tickCount - since < AWAY;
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
    const knows = (d: Device) => d !== from && !d.moved && d.people.some((p) => before.has(p));
    if (!trusted(from) && Array.from(this.devices.values()).some(knows)) return;
    const here = new Set(Array.from(before).filter((id) => this.present(id)));
    this.group = group;
    this.setup = follow(this.setup, this.ids());
    for (const id of Array.from(this.ready)) if (!after.has(id)) this.ready.delete(id);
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
      const at = joinBattle(g.battle, tankOf(this.setup, 'battle', nth), coatOf(this.setup, nth));
      if (at < 0) return;
      this.owners = g.battle.seats.map((_, i) => (i === at ? id : this.owners[i] ?? ''));
      this.sides[id] = g.battle.seats[at]!.crew.team!;
      this.played = Array.from(new Set([...this.played, id]));
    });
  }

  // ---- what devices wish

  private handle(d: Device, message: Exclude<ToServer, { t: 'hi' }>): void {
    switch (message.t) {
      case 'seats': {
        const no = this.seatPlace(d.place, message.seats, message.group);
        if (no) { this.tell(d, { t: 'no', why: no }); return; }
        break;
      }
      case 'group': this.regroup(message.group, d); break;
      case 'pick': this.choose(d, message.seat, message.index); break;
      case 'unpick': if (this.steers(d, message.seat)) unpick(coreOf(this.game!), message.seat); break;
      case 'choice': this.prefer(d, message); break;
      case 'ready':
        if (this.stage !== 'setup' || !this.open || !d.people.includes(message.person)) return;
        if (message.on) this.ready.add(message.person); else this.ready.delete(message.person);
        break;
      // When nobody is waited for, anybody begins
      case 'start': if (this.stage === 'setup' && (d.people.includes(this.leader()) || this.allReady())) this.start(d, this.mode); break;
      default: {
        if (!d.people.includes(this.leader())) return;
        this.lead(d, message);
      }
    }
    this.announce();
    if (this.dirty && this.stage === 'pause') this.send();
  }

  private choose(d: Device, seat: number, index: number): void {
    if (this.steers(d, seat)) pick(coreOf(this.game!), seat, index);
  }
  /** A seat of somebody at this device, in a game that goes on */
  private steers(d: Device, seat: number): boolean {
    const owner = this.owners[seat];
    return !!this.game && this.stage === 'play' && !!owner && d.people.includes(owner);
  }
  /** Everybody who can press something is ready, and somebody is */
  private allReady(): boolean {
    const here = this.group.people.slice(0, PEOPLE).filter((p) => this.reachable(p.id));
    return this.open && here.length > 0 && here.every((p) => this.ready.has(p.id));
  }

  /** The tank and team of a person go where the setup has them: by their place in the group, which follow() keeps in order */
  private prefer(d: Device, { person, tank, team, coat }: Extract<ToServer, { t: 'choice' }>): void {
    const nth = this.group.people.slice(0, PEOPLE).findIndex((p) => p.id === person);
    if (this.stage !== 'setup' || nth < 0 || !d.people.includes(person)) return;
    const set = <T>(list: T[], value: T, other: (i: number) => T): T[] =>
      Array.from({ length: Math.max(list.length, nth + 1) }, (_, i) => (i === nth ? value : list[i] ?? other(i)));
    const s = this.setup, key = this.mode === 'campaign' ? 'tanks' : 'battleTanks';
    this.setup = { ...s, [key]: set(s[key], tank, () => 'sherman'), ...(team && { teams: set(s.teams, team, (i) => teamOf(s, i)) }), ...((coat || s.coats) && { coats: set<Coat | null>(s.coats ?? [], coat ?? null, () => null) }) };
  }

  private lead(d: Device, m: Extract<ToServer, { t: 'settings' | 'pause' | 'again' | 'after' | 'stop' | 'resume' }>): void {
    switch (m.t) {
      case 'settings':
        // In a pause the way to have the shield can be changed, and only that
        if (this.stage === 'pause' && this.game) {
          this.setup = { ...this.setup, shield: m.setup.shield };
          changeShield(coreOf(this.game), m.setup.shield);
          this.dirty = true;
        }
        if (this.stage !== 'setup') return;
        this.mode = m.mode;
        this.setup = this.withChoices(m.setup, d);
        // Whoever comes to the page again is not ready yet
        if (!m.open || !this.open) this.ready.clear();
        this.open = !!m.open;
        return;
      case 'again': if (this.game && isOver(this.game)) this.start(d, this.game.mode); return;
      case 'after':
        if (this.stage === 'play' && this.game?.mode === 'campaign' && after(this.game.run, m.what)) this.dirty = true;
        return;
      case 'pause':
        if (!this.game || rests(this.game) || this.stage === 'setup') return;
        this.stage = m.on ? 'pause' : 'play';
        for (const x of this.devices.values()) x.queue = [];
        this.dirty = true;
        return;
      case 'stop': this.stop(); return;
      case 'resume': if (this.stage === 'setup') this.goOn(d, m.mode); return;
    }
  }

  private ids(): string[] { return this.group.people.slice(0, PEOPLE).map((p) => p.id); }
  /** Everybody chooses their own tank and team: what the leader sends does not change those of other devices */
  private withChoices(next: Setup, leading: Device): Setup {
    // Its page may know the group in another order
    const mine = follow(next, this.ids()), out: Setup = { ...mine, tanks: mine.tanks.slice(), battleTanks: mine.battleTanks.slice(), teams: mine.teams.slice() };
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
      if (this.setup.coats || out.coats) keep((out.coats = (out.coats ?? []).slice()), Array.from({ length: PEOPLE }, (_, i) => coatOf(this.setup, i)), () => null);
    });
    return out;
  }

  /** A campaign must not leave somebody out who is there when it begins */
  private tooMany(d: Device, mode: Mode): boolean {
    if (this.group.people.length <= seatsOf(mode)) return false;
    this.tell(d, { t: 'refused', why: 'many' });
    return true;
  }
  private start(d: Device, mode: Mode): void {
    const ids = this.group.people.slice(0, PEOPLE).map((p) => p.id);
    if (!ids.length || this.tooMany(d, mode)) return;
    if (mode === 'battle' && problem(this.setup, ids.length)) { this.tell(d, { t: 'refused', why: 'setup' }); return; }
    this.putAway();
    delete this.kept[mode];
    const seed = this.options.seed();
    this.game = mode === 'campaign' ? campaign(toRun(seed, ids.length, this.setup)) : fight(toBattle(seed, ids.length, this.setup, undefined, this.maps));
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
    this.ready.clear();
    this.result = null;
    this.world = null;
    this.dirty = true;
    for (const d of this.devices.values()) { d.queue = []; d.last = null; d.events = []; d.slow = ''; }
  }

  private putAway(): void {
    const g = this.game;
    if (!g) return;
    if (g.mode === 'battle' && g.battle.deck) this.maps = g.battle.deck;
    this.report(true);
    if (isOver(g)) delete this.kept[g.mode];
    else this.kept[g.mode] = { game: g, owners: this.owners, match: this.match, played: this.played, sides: this.sides };
    this.game = null;
    this.owners = [];
  }
  private stop(): void {
    // Whoever leaves the end of the campaign has had enough, and that is a run that is won
    if (this.game?.mode === 'campaign') after(this.game.run, 'enough');
    this.putAway();
    this.stage = 'setup';
    this.open = false;
    this.result = null;
  }
  private goOn(d: Device, mode: Mode): void {
    const kept = this.kept[mode];
    if (!kept || this.tooMany(d, mode)) return;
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
    for (const d of this.devices.values()) if (d.here && !d.moved) this.tell(d, { t: 'result', result: this.result });
  }

  // ---- time

  private pushInput(d: Device, message: InputMessage): void {
    if (this.stage !== 'play' || message.seq <= (d.queue[d.queue.length - 1]?.seq ?? d.ack)) return;
    d.queue.push(message);
    if (d.queue.length > 60) d.queue.shift();
  }

  /** One input of every device for every step, so that page and host calculate the same steps */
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
      s.input = { mx: input.mx, my: input.my, aim: input.aim ?? s.input.aim, fire: playing && !!p?.fire, mine: playing && !!p?.mine, ...(playing && input.held && { held: true }) } satisfies Input;
    }
  }

  step(): void {
    const g = this.game;
    if (!g || this.stage !== 'play') { this.idleTicks++; return; }
    // Nobody is there: everything waits
    if (!this.group.people.some((p) => this.reachable(p.id))) { this.idleTicks++; return; }
    // Those who only look on cannot play it: it waits for somebody who has a tank
    if (g.mode === 'campaign' && !isOver(g) && !this.owners.some((id) => id && this.reachable(id))) { this.idleTicks++; return; }
    this.tickCount++;
    const over = isOver(g), core = coreOf(g), here = new Set(this.group.people.map((p) => p.id).filter((id) => this.present(id)));
    if (g.mode === 'battle' && !over) this.owners.forEach((id, i) => { if (id) steerByBot(g.battle, i, !here.has(id)); });
    this.admit(g);
    if (g.mode === 'campaign' && manned(this.owners, here)) sweep(g.run, (i) => here.has(this.owners[i] ?? ''));
    // Nothing that was pressed stays pressed for somebody who does not send
    this.owners.forEach((id, i) => { const s = core.seats[i]; if (id && s && !this.reachable(id)) s.input = still(); });
    for (const d of this.devices.values()) {
      if (!d.here || d.moved) continue;
      if (d.silent >= SILENT) for (const id of d.people) { const s = core.seats[this.owners.indexOf(id)]; if (s) s.input = still(); }
      this.collect(d, g);
    }
    step(g);
    if (!over) this.report();
    if (this.tickCount % SNAPSHOT_TICKS === 0) { this.send(); this.announce(); }
  }

  // ---- sending

  private tell(d: Device, message: ToDevice): void { this.out.send(d.place, JSON.stringify(message)); }

  private missionOf(g: Game): number { return g.mode === 'campaign' ? g.run.mission : g.battle.round; }

  news(): RoomNews {
    return {
      stage: this.stage, mode: this.mode, setup: this.setup, leader: this.leader(),
      people: this.group.people.map(({ id }) => ({ id, here: this.reachable(id) })),
      owners: this.owners, kept: { campaign: !!this.kept.campaign, battle: !!this.kept.battle }, open: this.open, ready: Array.from(this.ready),
      keptAt: { campaign: this.kept.campaign ? this.missionOf(this.kept.campaign.game) : 0, battle: this.kept.battle ? this.missionOf(this.kept.battle.game) : 0 },
    };
  }
  /** Who is there and what is set, to everybody who does not know it yet */
  private announce(): void {
    const text = JSON.stringify({ t: 'room', ...this.news() } satisfies ToDevice);
    for (const d of this.devices.values()) if (d.here && !d.moved && d.news !== text) { d.news = text; this.out.send(d.place, text); }
  }

  private pack(): { slow: string; fast: Uint8Array<ArrayBuffer>; events: Event[] } | null {
    const g = this.game;
    if (!g) return null;
    const world = worldOf(g);
    if (world !== this.world) { this.world = world; this.epoch = (this.epoch + 1) & 65535; }
    const flights = world.shells.map((s): Flight => ({ speed: Math.hypot(s.vx, s.vy), left: s.left }));
    const frame = frameOf(g), core = coreOf(g);
    const builds = core.seats.map((_, i) => world.tanks.find((t) => t.seat === i)?.build ?? buildAt(core, i));
    const slow = JSON.stringify({ t: 'slow', slow: slowOf(frame, builds, core.seats.map((s) => s.kills)) } satisfies ToDevice);
    const fast = encodeFast(fastOf(frame, this.tickCount, this.epoch, flights));
    return { slow, fast, events: frame.events };
  }

  private sendOne(d: Device): void {
    const packed = this.pack();
    if (!packed || !d.here || d.moved) return;
    if (d.slow !== packed.slow) { d.slow = packed.slow; this.out.send(d.place, packed.slow); }
    this.out.send(d.place, encodeSnapshot(d.ack, d.events, packed.fast), true);
    d.events = [];
  }

  private send(): void {
    const packed = this.pack();
    if (!packed) return;
    this.dirty = false;
    for (const d of this.devices.values()) {
      if (!d.here || d.moved) continue;
      d.events.push(...packed.events);
      if (d.events.length > 500) d.events.splice(0, d.events.length - 500);
      // Events stay queued until the line is free again
      if (this.out.backlog(d.place) > SLOW_LINE) continue;
      if (d.slow !== packed.slow) { d.slow = packed.slow; this.out.send(d.place, packed.slow); }
      this.out.send(d.place, encodeSnapshot(d.ack, d.events, packed.fast), true);
      d.events = [];
    }
  }
}
