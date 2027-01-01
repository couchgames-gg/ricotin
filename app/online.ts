/**
 * A visit in which everybody has the whole game on their own device. The server runs it, this page sends what its people
 * press and shows what comes back. What the menus ask for becomes a wish to the server, and the screens follow the room.
 */
import { GameClient, groupOf } from '../net/client';
import type { RoomNews } from '../net/protocol';
import type { Slow } from '../net/snapshot';
import { ownAddress, webSocketConnect } from '../net/socket';
import { VERSION } from '../net/version';
import type { ShieldWay } from '../core/shield';
import { still, type Input } from '../core/world';
import { award, dressUp } from './coats';
import { button, h } from './dom';
import { isOver, rests, type Game, type Mode } from './game';
import { forgetPresses, type Device } from './input';
import { forgetScreen, justShown, warn } from './layer';
import type { Visit } from './lobby';
import { standIn } from './online-model';
import { feltTray, initLook } from './parts';
import { paint, pushFrame, stage, toPage } from './picture';
import { allReady } from './ready';
import { BATTLE_SEATS, coatOf, follow, problem, seatsOf, restore, tankOf, teamOf } from './setup-model';
import { colorOf, type State } from './state';
import { store } from './store';
import { t } from './texts';
import type { Touch } from './touch';
import { reached } from './visit';

/** Milliseconds: a short gap in the line is not worth a word, and after a long one there is a way back */
const HUSH = 700, GIVE_UP = 6000;
/** So long the result of a campaign that is left is waited for */
const LAST_WORD = 1000;
const RELOADED = 'ricotin.reloaded';

export interface Hooks { sound: { play(f: State['frame'], running?: boolean): void; unlock(): void }; demoGame(): Game; covered(): boolean }
interface Trouble { key: string; text: string }

export class Online {
  readonly client: GameClient;
  /** The menu of somebody who does not lead: the game goes on behind it */
  menu = false;
  private news: RoomNews | null = null;
  private table: Slow | null = null;
  private readonly inputs = new Map<number, Input>();
  private readonly marks: HTMLElement[] = [];
  private since = performance.now();
  /** The setup of this device goes to the room the first time its leader opens one */
  private seeded = false;
  private sent = '';
  private afterResult: (() => void) | null = null;
  private people: Map<string, string>;

  constructor(private readonly s: State, private readonly v: Visit, private readonly thumbs: Touch, private readonly hooks: Hooks) {
    const { lobby } = v;
    this.people = this.names();
    const direct = store.get<boolean>('direct') !== false;
    this.client = new GameClient({ connect: webSocketConnect(ownAddress(location)), visit: lobby.start.visit, seats: this.claims(), group: groupOf(lobby.group), direct });
    this.client.onResult = (result) => {
      if (result.match !== this.sent) lobby.result(result);
      this.sent = result.match;
      this.afterResult?.();
    };
    this.client.onRefused = (why) => warn(why === 'many' ? t.upToFour : t.problem.teams);
    lobby.on('group', () => this.regrouped());
    if (lobby.seats.some((x) => x.input === 'touch')) thumbs.use(true);
    Object.assign(window, {
      __online: () => ({
        room: this.client.room, slow: this.client.table, now: this.client.latest,
        computes: this.client.computes, relayed: this.client.relayed, way: this.client.way,
      }),
    });
  }

  private claims() { return this.v.lobby.seats.map(({ person, key }) => ({ person, key })); }
  private names(): Map<string, string> { return new Map(this.v.people.map((p) => [p.id, p.name])); }

  private regrouped(): void {
    this.v.update();
    this.client.group(groupOf(this.v.lobby.group), this.claims());
    this.sortSetup();
    const now = this.names();
    const said = [
      ...Array.from(this.people).filter(([id]) => !now.has(id)).map(([, name]) => t.departed(name)),
      ...Array.from(now).filter(([id]) => !this.people.has(id) && this.inGame).map(([, name]) => (this.v.fits(this.s.game.mode) ? t.joins(name) : t.looksOn(name))),
    ];
    this.people = now;
    if (said.length) warn(said.join(' '));
    this.seat();
    paint(this.s);
    forgetScreen();
  }

  // ---- who is who

  get leads(): boolean { return this.client.state === 'playing' && this.client.leads; }
  get leaderName(): string { return this.v.name(this.client.room?.leader ?? ''); }
  /** The device that goes through the menus, null if the leader is elsewhere */
  leader(): Device | null {
    const id = this.client.room?.leader;
    return id && this.local(id) ? this.v.device(id) : null;
  }
  /** The keyboard at this device is the hand of the person who plays with it, the menus know them by their own device */
  as(d: Device): Device {
    const { seats } = this.v.lobby;
    const mine = seats.find((x) => x.input === 'keyboard') ?? (seats.length === 1 ? seats[0] : undefined);
    return d.id === 'keys' && mine ? this.v.device(mine.person) : d;
  }
  local(person: string): boolean { return this.v.lobby.seats.some((x) => x.person === person); }
  /** The card of the setup that the selection starts on */
  ownCard(): number { return Math.max(0, this.v.people.findIndex((p) => this.local(p.id))); }
  /** The seat that the fingers play, -1 for none */
  touchSeat(): number {
    const mine = this.v.lobby.seats.find((x) => x.input === 'touch') ?? this.v.lobby.seats[0];
    return mine ? this.s.owners.indexOf(mine.person) : -1;
  }
  /** Whoever plays at this device looks on: the campaign is full, or the round has begun without them */
  get looksOn(): boolean { return this.inGame && !isOver(this.s.game) && !!this.client.room && !this.v.lobby.seats.some((x) => this.s.owners.includes(x.person)); }
  private get inGame(): boolean { return this.s.screen === 'play' || this.s.screen === 'pause'; }
  get paused(): boolean { return this.client.room?.stage === 'pause'; }
  /** The room goes on, also behind the menu of somebody who does not lead */
  get running(): boolean { return this.inGame && this.client.state === 'playing' && this.client.room?.stage === 'play'; }
  /** Everything that changes what a screen offers */
  key(): string {
    const r = this.client.room;
    return JSON.stringify([this.leads, r?.leader, r?.stage, r?.open, r?.keptAt, this.menu, this.client.directAllowed]);
  }
  toggleDirect(): void {
    const next = !this.client.directAllowed;
    store.set('direct', next);
    this.client.allowDirect(next);
  }
  netStatus(): { computes: 'server' | 'page' | 'me'; relayed: boolean; way: number | null } {
    return { computes: this.client.computes, relayed: this.client.relayed, way: this.client.way };
  }

  // ---- wishes

  /** Everybody keeps their tank and team, also until the room knows who has come or gone */
  private sortSetup(): void { this.s.setup = follow(this.s.setup, this.v.people.map((p) => p.id)); }
  private settings(open: boolean): void { this.client.settings(this.s.mode, this.s.setup, open); }
  openSetup(mode: Mode): void {
    if (!this.leads) return;
    if (!this.v.fits(mode)) mode = 'battle';
    if (this.inGame) this.client.stop();
    if (!this.seeded) this.s.setup = restore(store.get('setup'));
    this.sortSetup();
    this.seeded = true;
    this.s.mode = mode;
    dressUp(this.s.setup, mode, this.cards());
    this.s.asking = false;
    this.settings(true);
    forgetPresses();
  }
  start(sure: boolean): void {
    const s = this.s, mode = s.screen === 'setup' ? s.mode : s.game.mode;
    // When nobody is waited for, anybody begins
    if (!this.leads && !(s.screen === 'setup' && allReady(s) && !s.old[mode])) return;
    if (!this.v.fits(mode)) return this.openSetup('battle');
    if (this.inGame) {
      if (isOver(s.game)) this.client.again();
      return;
    }
    if (mode === 'battle' && problem(s.setup, Math.min(this.v.people.length, BATTLE_SEATS))) { if (s.screen !== 'setup') this.openSetup(mode); return; }
    if (!sure && s.old[mode]) { s.mode = mode; s.asking = true; return; }
    s.asking = false;
    this.client.start();
  }
  resume(mode: Mode): void {
    if (!this.s.old[mode] || !this.v.fits(mode)) return this.openSetup(mode);
    if (this.leads) this.client.resume(mode);
  }
  toTitle(): void {
    this.menu = false;
    this.s.asking = false;
    if (!this.leads) return;
    if (this.inGame) this.client.stop();
    else this.settings(false);
    forgetPresses();
  }
  after(what: 'skip' | 'endless'): void { if (this.leads) this.client.after(what); }
  goOn(): void {
    this.menu = false;
    if (this.paused && this.leads) this.client.pause(false);
    forgetPresses();
  }
  togglePause(): void {
    if (this.s.screen === 'pause') return this.goOn();
    if (this.s.screen !== 'play' || rests(this.s.game)) return;
    if (this.leads) this.client.pause(true);
    else this.menu = true;
    forgetPresses();
  }
  /** The setup has been changed here: the leader sends all of it, everybody else what is theirs */
  changed(): void {
    const { s, v } = this;
    if (this.leads) {
      store.set('setup', s.setup);
      this.settings(true);
      return;
    }
    v.people.forEach((p, nth) => {
      if (this.local(p.id)) this.client.choose(p.id, tankOf(s.setup, s.mode, nth), s.mode === 'battle' ? teamOf(s.setup, nth) : undefined, coatOf(s.setup, nth));
    });
  }
  /** In the pause: the room takes nothing else out of it then */
  shield(way: ShieldWay): void {
    if (!this.leads || !this.paused) return;
    const setup = { ...this.s.setup, shield: way };
    store.set('setup', setup);
    this.client.settings(this.s.game.mode, setup);
  }
  choose(seat: number, index: number): void {
    if (!justShown() && this.s.screen === 'play') this.client.pick(seat, index);
  }
  unchoose(seat: number): void {
    if (!justShown() && this.s.screen === 'play') this.client.unpick(seat);
  }
  ready(person: string, on: boolean): void { this.client.ready(person, on); }
  /** Who can press something, by what the room knows */
  here(): Set<string> { return new Set(this.client.room?.people.filter((p) => p.here).map((p) => p.id)); }
  /** Back to the lobby. A campaign that counts as won is stopped first, so that it is reported. */
  leave(): void {
    const g = this.s.game, { lobby } = this.v;
    if (!this.leads || !this.inGame || g.mode !== 'campaign' || isOver(g) || !reached(g.run)) return lobby.leave();
    const go = (): void => { this.afterResult = null; clearTimeout(timer); lobby.leave(); };
    const timer = setTimeout(go, LAST_WORD);
    this.afterResult = go;
    this.client.stop();
  }

  // ---- every picture

  /** What the pressed things of a seat are written into, until send() */
  inputFor(seat: number): Input {
    const known = this.inputs.get(seat) ?? still();
    this.inputs.set(seat, known);
    return known;
  }
  send(): void {
    const playing = this.s.screen === 'play' && !this.hooks.covered();
    for (const { seat } of this.client.seats) {
      const i = this.inputFor(seat);
      if (!playing) Object.assign(i, { mx: 0, my: 0, fire: false, mine: false, held: false });
      this.client.input(seat, { ...i });
      i.fire = i.mine = false;
    }
  }

  /** Brings the page up to date with the room */
  update(): void {
    if (this.client.state === 'playing') {
      this.since = performance.now();
      forgetReload();
    }
    if (this.client.room !== this.news) this.follow();
    const frame = this.client.frame();
    if (frame) this.show(frame);
    this.screen(!!frame);
    this.mark();
  }

  /** Places in the group of those who are at this device */
  private cards(): number[] { return this.v.people.flatMap((p, nth) => (this.local(p.id) ? [nth] : [])); }

  private follow(): void {
    const room = this.client.room;
    if (!room) return;
    const { s } = this, opens = room.stage === 'setup' && room.open && !(this.news?.stage === 'setup' && this.news.open);
    if (room.stage !== this.news?.stage) this.menu = false;
    if (room.stage !== 'setup') s.asking = false;
    this.news = room;
    s.setup = room.setup;
    this.sortSetup();
    s.ready = new Set(room.ready);
    if (!s.asking) s.mode = room.mode;
    s.old = {
      campaign: room.keptAt.campaign ? { run: { mission: room.keptAt.campaign } } : null,
      battle: room.keptAt.battle ? { battle: { round: room.keptAt.battle } } : null,
    } as unknown as State['old'];
    this.seat();
    // Whoever leads has done it with opening it
    if (opens && !this.leads && dressUp(s.setup, room.mode, this.cards())) this.changed();
  }

  /** Only the people of this device have a device here */
  private seat(): void {
    const { s, v } = this, room = this.client.room;
    if (!room) return;
    if (room.stage === 'setup') {
      s.owners = [];
      s.seats = room.open ? v.people.slice(0, seatsOf(room.mode)).map((p) => v.device(p.id)) : [];
      return;
    }
    s.owners = room.owners;
    s.seats = room.owners.map((id) => (id && this.local(id) ? v.device(id) : null));
  }

  private show(frame: State['frame']): void {
    const { s } = this, table = this.client.table!, begins = !this.inGame;
    if (table !== this.table) {
      this.table = table;
      s.game = standIn(table);
      paint(s);
    }
    // The tanks that are played here have won
    if (frame.honours && !s.frame.honours) award(frame, this.client.seats.map((x) => x.seat));
    s.frame = frame;
    // Another table: nothing of the game behind the menus stays on it
    if (begins) {
      stage?.push({ ...frame, mission: -1, events: [] }, performance.now());
      forgetPresses();
      this.thumbs.freshAim();
      this.inputs.clear();
    }
    // While it is paused nothing is pushed, so that the picture holds still
    if (begins || !this.paused) pushFrame(frame);
    this.hooks.sound.play(frame, !this.paused);
    if (table.phase === 'clear' && !table.battle && table.mission > (store.get<number>('best') ?? 0)) store.set('best', table.mission);
    for (const [name, , , id] of frame.events) if (name === 'dead' && id >= 100) s.seats[id - 100]?.rumble(0.7, 160);
  }

  private screen(playing: boolean): void {
    const { s } = this, room = this.client.room;
    if (!room) return;
    if (room.stage === 'setup') {
      if (this.inGame) {
        s.game = this.hooks.demoGame();
        this.table = null;
        paint(s);
        forgetPresses();
        forgetScreen();
      }
      s.screen = room.open ? 'setup' : 'title';
      return;
    }
    // A lost line keeps the last picture
    if (!playing) return;
    s.asking = false;
    s.screen = this.paused || this.menu ? 'pause' : 'play';
  }

  /** A sign above every tank that is played here */
  private mark(): void {
    const { s } = this, on = s.screen === 'play' && !s.frame.pick && !rests(s.game) && !!stage;
    const own = on ? this.client.seats.flatMap(({ seat }) => {
      const tank = s.frame.tanks.find((x) => x[1] === -1 - seat);
      return tank ? [{ seat, x: tank[2], y: tank[3] }] : [];
    }) : [];
    while (this.marks.length < own.length) {
      const mark = h('i', 'own-mark');
      document.body.append(mark);
      this.marks.push(mark);
    }
    this.marks.forEach((mark, i) => {
      const at = own[i];
      mark.hidden = !at;
      if (!at) return;
      const page = toPage(at.x, at.y - 0.75);
      mark.style.transform = `translate(${page.x}px, ${page.y}px)`;
      mark.style.borderTopColor = colorOf(s, at.seat);
    });
  }

  // ---- when there is no game to show

  /** null: all is well */
  private trouble(): Trouble | null {
    const { state, why, room } = this.client, waited = performance.now() - this.since;
    if (state === 'playing') return null;
    if (state === 'full') return { key: 'full', text: t.online.full };
    if (state === 'version') return reloadOnce() ? { key: 'reload', text: t.online.connecting } : { key: 'version', text: t.online.version };
    if (why === 'moved') return { key: 'moved', text: t.online.moved };
    if (why === 'key') return { key: 'key', text: t.online.key };
    if (waited > GIVE_UP) return { key: 'unreachable', text: t.online.unreachable };
    if (!room) return { key: 'connecting', text: t.online.connecting };
    return waited > HUSH ? { key: 'lost', text: t.online.lost } : null;
  }
  get blocked(): boolean { return !!this.trouble(); }
  /** The screen that says what is wrong, with the way back */
  wall(): { key: string; content: () => HTMLElement[] } | null {
    const bad = this.trouble();
    if (!bad) return null;
    const way = bad.key !== 'connecting' && bad.key !== 'reload';
    return {
      key: `net ${bad.key} ${t.lobby}`,
      content: () => {
        initLook();
        return [feltTray(h('h2', '', 'Ricotin'), h('p', 'mt-felt-sub', bad.text), ...(way ? [h('div', 'row mt-btn-row', button('lobby', () => this.v.lobby.leave(), 'mt-tile mt-btn', t.lobby))] : []))];
      },
    };
  }
}

/** Page and server are of different builds: once the page is loaded anew, a second time it says so instead */
let reloading = false;
function reloadOnce(): boolean {
  if (reloading) return true;
  try {
    if (sessionStorage.getItem(RELOADED) === VERSION) return false;
    sessionStorage.setItem(RELOADED, VERSION);
  } catch { return false; }
  reloading = true;
  location.reload();
  return true;
}
function forgetReload(): void {
  try { sessionStorage.removeItem(RELOADED); } catch { /* no storage, no reload either */ }
}
