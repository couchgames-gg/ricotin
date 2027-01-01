/**
 * The course of things: setting up, starting, keeping and going on with a game of either mode, who sits where, and what a
 * visit of a lobby changes about all of that.
 */
import { BATTLE } from '../core/content';
import { after, createRun } from '../core/run';
import { Sound } from '../core/sound';
import { changeShield } from '../core/shield';
import { pick, unpick } from '../core/upgrades';
import type { Lobby } from '../sdk/connect';
import { PAGE, goneAt, mixed, reopened, seatFor, toAsk } from './sorting';
import { dressUp } from './coats';
import { fullscreen } from './fullscreen';
import { campaign, coreOf, fight, frameOf, isOver, joinBattle, rests, roundEnds, seatCount, steerByBot, type Game, type Mode } from './game';
import { Desk, Pad, forgetPresses, type Device } from './input';
import { forgetScreen, hush, justShown, warn } from './layer';
import { Visit } from './lobby';
import { Online } from './online';
import { paint, pushFrame, stage } from './picture';
import { BATTLE_SEATS, CAMPAIGN_SEATS, coatOf, follow, problem, restore, tankOf, toBattle, toRun } from './setup-model';
import type { Actions, State } from './state';
import { VERSION, gameOf, keyOf, readSaved, store, type Saved } from './store';
import { names, setLanguage, t } from './texts';
import { Touch } from './touch';
import { whoAt } from './ready';
import { battleResult, manned, newMatch, reached, regroup, remember, resultOf, type Change } from './visit';

export const query = new URLSearchParams(location.search);
const first = Math.max(1, Number(query.get('mission')) || 1);
/** ?bot: the campaign plays itself and nothing is saved */
export const bot = query.has('bot');
const seed = (): number => Number(query.get('seed')) || (Date.now() >>> 0);

export const sound = new Sound();
sound.mute(store.get<boolean>('muted') ?? false);
export const desk = new Desk((x, y) => stage?.toDesk(x, y) ?? { x: 0, y: 0 });
export const thumbs = new Touch();
/** Keyboard or fingers, whichever somebody at the device itself used last */
export const atScreen = (): Device => (thumbs.active ? thumbs : desk);
export const pads = new Map<number, Pad>();
export function padAt(index: number): Pad {
  const pad = pads.get(index) ?? new Pad(index);
  pads.set(index, pad);
  return pad;
}

/** The game behind the title, which plays itself */
export const demoGame = (seedOf = Date.now()): Game => campaign(createRun(seedOf, 2, 100, 5, undefined, { upgrades: false }));

const game = demoGame();
export const S: State = {
  screen: 'title', seats: [], owners: [], kinds: [], asks: [], game, frame: frameOf(game), old: { campaign: null, battle: null }, visit: null, online: null,
  mode: 'campaign', setup: restore(store.get('setup')), asking: false, lost: false, steering: false, cursors: new Map(), ready: new Set(), leaving: new Set(),
  no3d: false, fps: store.get<boolean>('fps') === true, muted: sound.muted,
};

/** A visit keeps its games under keys of its own, those of somebody playing alone are never touched by it */
let base = '';
let match = '', played: string[] = [], reported = '';
let sides: NonNullable<Saved['sides']> = {};
/** Who of the visit was there when the group was looked at last */
let here: ReadonlySet<string> = new Set();
/** Something of the lobby lies over the game. byLobby: the pause is its doing */
export let covered = false;
let byLobby = false;
/** Something has happened since the game was saved. A tab that only shows it never writes over another one. */
export let dirty = false;
export const touch = (): void => { dirty = true; };
/** Newcomers who have been told that there is no room */
const noRoom = new Set<string>();

export const present = (): Device[] => S.seats.filter((d): d is Device => !!d);
export const inGame = (): boolean => S.screen === 'play' || S.screen === 'pause';
export const inMenu = (): boolean => !!S.online?.blocked || S.screen !== 'play' || rests(S.game) || coreOf(S.game).phase === 'pick';
/** In a visit: nobody is there who could go on with this game */
export const nobodyPlays = (): boolean => !!S.visit && inGame() && !isOver(S.game) && !(S.game.mode === 'campaign' ? manned(S.owners, here) : here.size);
export const awake = (): ReadonlySet<string> => here;
/** Whose device leads through the menus: that of the first seat, in a visit that of the host if they can press something */
export function leader(): Device | null {
  if (S.online) return S.online.leader();
  const v = S.visit;
  return v ? v.device(v.leader()) : S.seats[0] ?? null;
}

export function keep(): void {
  if (S.online || !inGame() || bot || !dirty) return;
  dirty = false;
  const { mode } = S.game, over = isOver(S.game);
  if (!S.visit) {
    S.kinds = all().map((i) => (S.seats[i] ? kindOf(S.seats[i]!) : S.kinds[i] ?? ''));
    S.owners = all().map((i) => S.seats[i]?.id ?? S.owners[i] ?? '');
  }
  const now: Saved = {
    version: VERSION, ...(S.game.mode === 'campaign' ? { run: S.game.run } : { battle: S.game.battle }),
    open: true, owners: S.owners, ...(!S.visit && { kinds: S.kinds, page: PAGE }), ...(S.visit && { match, played, sides, told: reported === match }),
  };
  // Which maps have been there counts for the next battle as well
  if (S.game.mode === 'battle' && S.game.battle.deck) store.set('maps', S.game.battle.deck);
  S.old[mode] = over ? null : now;
  store.set(keyOf(base, mode), S.visit ? now : S.old[mode]);
}
/** The game of a mode is no longer the one on the screen */
function putAway(mode: Mode): void {
  const old = S.old[mode];
  if (!old) return;
  S.old[mode] = { ...old, open: false };
  store.set(keyOf(base, mode), S.old[mode]);
}

/** Shows what has changed on the table without time passing */
export function retake(): void {
  S.frame = frameOf(S.game);
  pushFrame(S.frame);
}

/** Once for every match of a visit: at its end, or when a campaign that counts as won is left */
export function report(leaving = false): void {
  if (!S.visit || S.online || !inGame() || reported === match) return;
  const g = S.game;
  if (!isOver(g) && !(leaving && g.mode === 'campaign' && reached(g.run))) return;
  // Marked first: a result that the lobby refuses must not be sent again with every picture
  reported = match;
  S.visit.lobby.result(g.mode === 'campaign' ? resultOf(g.run, match, played) : battleResult(g.battle, match, sides));
  dirty = true;
  keep();
}

// ---- who sits where

/** A seat that a person can have: every one of a campaign, in a battle those that are not a bot's own */
const forPeople = (i: number): boolean => S.game.mode === 'campaign' || !!S.owners[i];
const all = (): number[] => Array.from({ length: seatCount(S.game) }, (_, i) => i);
const kindOf = (d: Device): string => (d instanceof Pad ? d.kind : '');
export const freeSeats = (): number => (S.visit ? 0 : all().filter((i) => !S.seats[i] && forPeople(i)).length);

/** Gives a device a free seat of the game, its own from before if it is still there. answers: somebody was asked for and has pressed. */
export function claim(d: Device, answers = false): boolean {
  if (S.seats.includes(d)) return false;
  const free = (i: number): boolean => i >= 0 && i < seatCount(S.game) && !S.seats[i] && forPeople(i);
  const kind = kindOf(d), at = seatFor(d.id, kind, { owners: all().map((i) => S.owners[i] ?? ''), kinds: S.kinds }, free, S.asks, answers);
  if (at < 0) return false;
  S.seats[at] = d;
  S.owners[at] = d.id;
  S.kinds[at] = kind;
  S.asks = S.asks.filter((i) => i !== at);
  if (S.game.mode === 'campaign') S.game.run.seats[at]!.active = true;
  else steerByBot(S.game.battle, at, false);
  dirty = true;
  return true;
}

/**
 * Somebody who played with the keyboard goes on with their fingers, or the other way round: the seat comes along. So the two
 * are never two people, others join with controllers.
 */
export function handOver(to: Device): void {
  const at = S.seats.indexOf(to === thumbs ? desk : thumbs);
  if (!S.visit && at >= 0 && !S.seats.includes(to)) {
    const was = S.seats[at]!.id;
    if (S.ready.delete(was)) S.ready.add(to.id);
    if (S.setup.who) S.setup.who = S.setup.who.map((id) => (id === was ? to.id : id));
    S.seats[at] = to;
  }
}

/** Everybody keeps their tank and team, whoever has come or gone */
function sortSetup(): void { S.setup = follow(S.setup, S.visit ? S.visit.people.map((p) => p.id) : S.seats.map((_, i) => whoAt(S, i))); }

/** On the title and in the setup */
export function sit(d: Device): boolean {
  const most = S.screen === 'setup' && S.mode === 'campaign' ? CAMPAIGN_SEATS : BATTLE_SEATS;
  if (S.visit || S.seats.includes(d) || S.seats.length >= most) return false;
  S.seats.push(d);
  if (S.screen === 'setup') sortSetup();
  sound.unlock();
  return true;
}
function standUp(id: string): void {
  S.leaving.delete(id);
  S.ready.delete(id);
  S.cursors.delete(id);
  if (!S.visit) { S.seats = S.seats.filter((d) => d?.id !== id); sortSetup(); }
}

/**
 * Seats without anybody to steer them, as long as somebody stays: in a campaign the tank leaves the table, in a battle a
 * bot takes it over.
 */
function bench(): void {
  const g = S.game;
  if (g.mode === 'battle') S.owners.forEach((owner, i) => { if (owner && !S.seats[i]) steerByBot(g.battle, i, true); });
  else {
    const { run } = g, manned = run.world.tanks.some((x) => x.alive && x.seat >= 0 && S.seats[x.seat]);
    run.seats.forEach((s, i) => {
      if (S.seats[i]) return;
      s.active = false;
      const tank = run.world.tanks.find((x) => x.seat === i);
      // The last lap is for everybody who was there, whoever still has a controller
      if (manned && tank && run.phase !== 'finale') tank.alive = false;
    });
  }
  retake();
}

// ---- from screen to screen

function play(): void {
  S.screen = 'play';
  S.lost = S.asking = false;
  dirty = true;
  forgetPresses();
  keep();
}
export function goOn(): void {
  if (S.online) return S.online.goOn();
  // First everybody has to have their own tank
  if (S.asks.length) return;
  // The host may be one of those who look on
  if (nobodyPlays()) return;
  if (!S.visit && !present().length) claim(atScreen());
  bench();
  play();
}
export function togglePause(): void {
  if (S.online) return S.online.togglePause();
  if (S.screen === 'pause') return goOn();
  if (S.screen !== 'play' || rests(S.game)) return;
  S.screen = 'pause';
  dirty = true;
  keep();
}

function openSetup(mode: Mode): void {
  if (S.online) return S.online.openSetup(mode);
  if (S.visit && !S.visit.fits(mode)) mode = 'battle';
  if (inGame()) toTitle();
  S.mode = mode;
  S.screen = 'setup';
  S.asking = false;
  S.cursors.clear();
  S.ready.clear();
  S.leaving.clear();
  if (S.visit) S.seats = S.visit.people.map((p) => S.visit!.device(p.id));
  S.seats = present().slice(0, mode === 'campaign' ? CAMPAIGN_SEATS : BATTLE_SEATS);
  // Whoever clicked here plays: a controller has joined with its press already
  if (!S.seats.length) S.seats = [atScreen()];
  sortSetup();
  dressUp(S.setup, mode, S.seats.map((_, i) => i));
  forgetPresses();
}

/** Seats and owners of a game that has just been made, the people first */
function seatEverybody(who: Device[]): void {
  const n = seatCount(S.game), v = S.visit;
  S.owners = Array.from({ length: n }, (_, i) => (v ? v.people[i]?.id ?? '' : who[i]?.id ?? ''));
  S.kinds = [];
  S.asks = [];
  S.seats = Array.from({ length: n }, (_, i) => (v ? (S.owners[i] ? v.device(S.owners[i]!) : null) : who[i] ?? null));
}

function start(sure = false): void {
  if (S.online) return S.online.start(sure);
  const mode = S.screen === 'setup' ? S.mode : S.game.mode, v = S.visit;
  if (v && !v.fits(mode)) return openSetup('battle');
  if (v) S.seats = v.people.map((p) => v.device(p.id));
  else if (!present().length) S.seats = [atScreen()];
  sortSetup();
  const who = present().slice(0, mode === 'campaign' ? CAMPAIGN_SEATS : BATTLE_SEATS);
  if (mode === 'battle' && problem(S.setup, who.length)) { if (S.screen !== 'setup') openSetup(mode); return; }
  if (!sure && S.old[mode]) { S.mode = mode; S.asking = true; return; }
  // The end of the one before has been seen
  if (inGame()) report(true);
  putAway(mode === 'campaign' ? 'battle' : 'campaign');
  S.game = mode === 'campaign' ? campaign(toRun(seed(), who.length, S.setup, first)) : fight(toBattle(seed(), who.length, S.setup, undefined, store.get('maps')));
  desk.freshAim();
  thumbs.freshAim();
  seatEverybody(who);
  if (v) {
    played = v.people.map((p) => p.id);
    match = newMatch();
    sides = {};
    if (S.game.mode === 'battle') for (const [i, id] of S.owners.entries()) if (id) sides[id] = S.game.battle.seats[i]!.crew.team!;
    noRoom.clear();
  }
  S.screen = 'play';
  paint(S);
  retake();
  play();
}

function seatPeople(v: Visit): void {
  S.seats = all().map((i) => (S.owners[i] ? v.device(S.owners[i]!) : null));
  played = Array.from(new Set([...played, ...S.owners.filter(Boolean)]));
}
function tell(v: Visit, { joined, left, waiting = [] }: Change): void {
  const news = [...left.map((id) => t.departed(v.name(id))), ...joined.map((id) => t.joins(v.name(id))), ...(waiting.length ? [t.looksOn(names(waiting.map((id) => v.name(id))))] : [])];
  if (news.length) warn(news.join(' '));
}

/** Somebody of a visit who has left gets a bot in their place; who has come is told and waits for the next round */
function regroupBattle(v: Visit, before: ReadonlySet<string>): Change {
  const g = S.game as Extract<Game, { mode: 'battle' }>, change: Change = { joined: [], left: [] };
  S.owners.forEach((id, i) => {
    if (!id || v.person(id)) return;
    change.left.push(id);
    S.owners[i] = '';
    steerByBot(g.battle, i, true);
  });
  change.joined = v.people.map((p) => p.id).filter((id) => !S.owners.includes(id) && !before.has(id));
  return change;
}

/** Everybody who waits to come into a battle does so now that a round has ended */
export function admit(): void {
  const v = S.visit, g = S.game;
  if (!v || g.mode !== 'battle' || !roundEnds(g.battle, BATTLE.end)) return;
  v.people.forEach(({ id, name }, nth) => {
    if (S.owners.includes(id)) return;
    const at = joinBattle(g.battle, tankOf(S.setup, 'battle', nth), coatOf(S.setup, nth));
    if (at < 0) {
      if (!noRoom.has(id)) warn(t.noRoom(name));
      noRoom.add(id);
      return;
    }
    S.owners = all().map((i) => (i === at ? id : S.owners[i] ?? ''));
    sides[id] = g.battle.seats[at]!.crew.team!;
    seatPeople(v);
    paint(S);
    dirty = true;
  });
}

function open(saved: Saved): void {
  const who = present(), v = S.visit;
  S.game = gameOf(saved);
  S.owners = saved.owners ?? [];
  S.seats = all().map(() => null);
  S.screen = 'pause';
  S.asking = false;
  if (v) {
    match = saved.match ?? newMatch();
    reported = saved.told ? match : '';
    played = saved.played ?? [];
    sides = saved.sides ?? {};
    // A finished game stays as it was
    if (!isOver(S.game)) {
      tell(v, S.game.mode === 'campaign' ? regroup(S.game.run, S.owners, v.people, new Set(S.owners)) : regroupBattle(v, new Set()));
      dirty = true;
    }
    seatPeople(v);
    if (isOver(S.game)) S.screen = 'play';
  } else {
    ({ owners: S.owners, kinds: S.kinds } = reopened(S.owners, saved.kinds, saved.page));
    S.asks = isOver(S.game) ? [] : toAsk(S);
    // Who is known already sits down, whoever is asked for presses again
    for (const d of who) claim(d);
  }
  paint(S);
  retake();
}
function resume(mode: Mode): void {
  if (S.online) return S.online.resume(mode);
  const old = S.old[mode];
  if (!old) return openSetup(mode);
  if (S.visit && !S.visit.fits(mode)) return openSetup('battle');
  putAway(mode === 'campaign' ? 'battle' : 'campaign');
  open(old);
  // Everybody has their seat already
  if (S.visit) return goOn();
  if (!S.asks.length && !present().length) claim(atScreen());
  dirty = true;
  // So does it until everybody has their controller. With seats to spare the pause stays, so that the others can take them
  if (!S.asks.length && !freeSeats()) return goOn();
  forgetPresses();
  keep();
}

function toTitle(): void {
  if (S.online) return S.online.toTitle();
  if (inGame()) {
    const { mode } = S.game;
    // It was about the game that is left, and would lie over the buttons
    hush();
    // Whoever leaves the end of the campaign has had enough, and that is a run that is won
    if (S.game.mode === 'campaign') after(S.game.run, 'enough');
    report(true);
    dirty = true;
    keep();
    putAway(mode);
    // The finished game of a visit has been shown
    if (S.visit && !S.old[mode]) store.set(keyOf(base, mode), null);
    S.seats = S.visit ? [] : present();
    S.screen = 'title';
    S.game = demoGame();
    paint(S);
    retake();
  }
  S.screen = 'title';
  S.asks = [];
  S.lost = S.asking = false;
  forgetPresses();
  forgetScreen();
}

/** What has been chosen, and what the tank is with it, is there at once and not only with the next step */
function chosen(): void {
  const { pick: now, kit } = frameOf(S.game);
  dirty = true;
  S.frame = { ...S.frame, pick: now, kit };
}
export const act: Actions = {
  openSetup, start, resume, toTitle, goOn, standUp,
  changed: () => (S.online ? S.online.changed() : store.set('setup', S.setup)),
  shield: (way) => {
    if (S.online) return S.online.shield(way);
    S.setup.shield = way;
    store.set('setup', S.setup);
    changeShield(coreOf(S.game), way);
    dirty = true;
    retake();
    keep();
  },
  sort: () => {
    if (S.visit || S.screen !== 'pause') return;
    keep();
    ({ owners: S.owners, kinds: S.kinds, asks: S.asks } = mixed(S));
    for (const i of S.asks) S.seats[i] = null;
    S.lost = false;
    forgetPresses();
  },
  absent: () => {
    const at = S.asks[0];
    if (at === undefined) return;
    // Their seat is for whoever wants it, but it is no longer one that is recognised
    S.owners[at] = goneAt(at);
    S.asks = S.asks.slice(1);
    dirty = true;
    forgetPresses();
  },
  after: (what) => {
    if (S.online) return S.online.after(what);
    if (S.screen !== 'play' || S.game.mode !== 'campaign' || !after(S.game.run, what)) return;
    dirty = true;
    retake();
    keep();
  },
  toggleSound: () => { sound.mute(!sound.muted); S.muted = sound.muted; store.set('muted', sound.muted); },
  toggleFps: () => { S.fps = !S.fps; store.set('fps', S.fps); },
  toggleDirect: () => { S.online?.toggleDirect(); },
  toggleFull: () => fullscreen(() => warn(t.noFullscreen)),
  leave: () => {
    if (S.online) return S.online.leave();
    report(true);
    keep();
    S.visit?.lobby.leave();
  },
  choose: (seat, index) => {
    if (S.online) return S.online.choose(seat, index);
    // A stray shot must not choose
    if (justShown() || S.screen !== 'play' || !pick(coreOf(S.game), seat, index)) return;
    S.cursors.delete(`pick${seat}`);
    chosen();
  },
  unchoose: (seat) => {
    if (S.online) return S.online.unchoose(seat);
    if (justShown() || S.screen !== 'play' || !unpick(coreOf(S.game), seat)) return;
    chosen();
  },
  ready: (seat, on) => {
    const id = whoAt(S, seat);
    if (S.screen !== 'setup' || !id) return;
    if (on) S.ready.add(id); else S.ready.delete(id);
    S.online?.ready(id, on);
  },
};

/** A controller that is gone frees its seat and stops the game */
export function unplugged(pad: Pad): void {
  S.leaving.delete(pad.id);
  S.ready.delete(pad.id);
  pads.delete(pad.index);
  if (!inGame()) { S.seats = S.seats.filter((d) => d !== pad); if (S.screen === 'setup') sortSetup(); return; }
  const at = S.seats.indexOf(pad);
  if (at < 0) return;
  keep();
  S.seats[at] = null;
  if (isOver(S.game)) return;
  S.lost = true;
  if (S.screen === 'play') togglePause();
}

// ---- the visit

/** Somebody came, left, sleeps or is back, or plays with something else. A running game never ends because of that. */
function regrouped(v: Visit): void {
  const before = here;
  here = v.here();
  v.update();
  if (S.screen === 'setup') S.seats = v.people.map((p) => v.device(p.id));
  sortSetup();
  for (const id of Array.from(S.ready)) if (!v.person(id)) S.ready.delete(id);
  if (inGame() && !isOver(S.game)) {
    const change = S.game.mode === 'campaign' ? regroup(S.game.run, S.owners, v.people, before) : regroupBattle(v, before);
    seatPeople(v);
    retake();
    tell(v, change);
    dirty = true;
    S.lost = nobodyPlays();
    if (S.lost) {
      byLobby = false;
      if (S.screen === 'play') togglePause();
    }
    keep();
  } else if (inGame()) seatPeople(v);
  paint(S);
}
export function cover(on: boolean): void {
  if (on === covered) return;
  covered = on;
  forgetPresses();
  // Online the others go on playing, only nothing is sent from here meanwhile
  if (S.online) return;
  if (on) {
    byLobby = S.screen === 'play' && !isOver(S.game);
    if (byLobby) togglePause();
    return;
  }
  if (byLobby && S.screen === 'pause') goOn();
  byLobby = false;
}

function readOld(finished: boolean): void {
  for (const mode of ['campaign', 'battle'] as const) S.old[mode] = readSaved(keyOf(base, mode), mode, finished);
}
/** The game that was on the screen when the page was closed, if there is one */
const wasOpen = (): Saved | null => [S.old.campaign, S.old.battle].find((s) => s && s.open !== false) ?? null;

export function enterVisit(lobby: Lobby): void {
  const { visit: id, role, language, shared } = lobby.start;
  // Everybody reads a screen, so it speaks like the group
  setLanguage(role === 'screen' ? shared : language);
  const online = lobby.start.mode === 'own' && role === 'own';
  const v = (S.visit = new Visit(lobby, desk, pads, padAt, online ? thumbs : null));
  S.seats = [];
  if (online) {
    S.online = new Online(S, v, thumbs, { sound, demoGame: () => demoGame(), covered: () => covered });
    lobby.on('pause', ({ on }) => cover(on));
    lobby.on('pad', ({ person, buttons, axes }) => v.pressed(person, buttons, axes));
    cover(lobby.paused);
    return;
  }
  thumbs.off = true;
  thumbs.use(false);
  here = v.here();
  base = `visit.${id}`;
  const { visits, drop } = remember(store.get<string[]>('visits') ?? [], id);
  store.set('visits', visits);
  for (const old of drop) for (const key of [`visit.${old}`, `visit.${old}.battle`]) { store.remove(key); store.remove(`${key}.backup`); }
  // A finished game is kept too, so that a visit can show and report its end again after a reload
  readOld(true);
  lobby.on('group', () => regrouped(v));
  lobby.on('pause', ({ on }) => cover(on));
  lobby.on('pad', ({ person, buttons, axes }) => v.pressed(person, buttons, axes));
  const was = wasOpen();
  // The page was reloaded in the middle of a game: it is all still there, and it waits
  if (was) open(was);
  // A finished one is not offered to go on with
  for (const mode of ['campaign', 'battle'] as const) {
    const old = S.old[mode];
    if (old && isOver(gameOf(old))) S.old[mode] = null;
  }
  if (was) keep();
  cover(lobby.paused);
}

export function enterAlone(): void {
  readOld(false);
  if (bot) {
    S.game = campaign(createRun(seed(), 2, 100, first, undefined, { upgrades: false }));
    S.owners = [desk.id, ''];
    S.seats = [desk, null];
    S.screen = 'play';
    retake();
    return;
  }
  const was = wasOpen();
  if (!was || query.has('mission')) return;
  // The page was reloaded in the middle of a game: it is all still there, and it waits
  open(was);
  // A game of the fingers too: nobody has touched the screen yet, the first touch takes the seat over from the keyboard
  if (!S.owners.some(Boolean) || S.owners.includes(desk.id) || S.owners.includes(thumbs.id)) claim(desk);
  dirty = false;
}
