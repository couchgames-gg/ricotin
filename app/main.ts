/**
 * The page of Ricotin: what runs in every picture. The course of things is in session.ts, what devices do in the menus in
 * menus.ts, the screens in screens.ts, setup.ts and pick.ts. Opened in the frame of a lobby it is a visit of that lobby: its
 * people have their seats already, see lobby.ts and visit.ts.
 */
import './style.css';
import './look.css';
import './build.css';
import { TICK } from '../core/content';
import { demo } from '../core/demo';
import { award } from './coats';
import { connect, type Lobby } from '../sdk/connect';
import { hooks } from './dom';
import { kitOf, loadedOf, minesLeft } from '../core/frame';
import { blind } from '../scene/blind';
import { coreOf, frameOf, inputOf, isOver, rests, step, worldOf } from './game';
import { Pad, connectedPads, type Device } from './input';
import { drawFps } from './fps';
import { drawBoss } from './boss';
import type { Sign } from './hold';
import { drawHud } from './hud';
import { drawNames } from './names';
import { compact, layer, say, show } from './layer';
import { busy } from './lobby';
import { cursorOf, drawCursors, followHolds, handle, listenToKeys } from './menus';
import { buildKey, buildScreen, forgetBuilding, isBuilding } from './build';
import { forgetShelves, pickKey, pickScreen, updateThreads } from './pick';
import { announce, paint, picture, pushFrame, stage } from './picture';
import { clearShowcase, showcase, turntable } from './preview';
import { askScreen, cardScreen, endScreen, lapScreen, medalScreen, pauseKey, pauseScreen, sortScreen, titleKey, titleScreen } from './screens';
import {
  S, act, admit, atScreen, awake, bot, covered, demoGame, desk, enterAlone, enterVisit, freeSeats, handOver, inGame, inMenu, keep, leader,
  padAt, pads, report, retake, sound, thumbs, togglePause, touch, unplugged,
} from './session';
import { setupKey, setupScreen } from './setup';
import type { State } from './state';
import { store } from './store';
import { t } from './texts';
import { keepSounding } from './sounding';
import { manned, sweep } from './visit';
import type { Readiness } from './touch';

const canvas = document.getElementById('desk') as HTMLCanvasElement, way = document.getElementById('way') as HTMLButtonElement;
hooks.press = () => sound.unlock();

/** As long as no controller is there to say what is printed on it */
const XBOX: Device['labels'] = { fire: 'RT', mine: 'LT', ok: 'A', back: 'B', start: 'Start', more: 'R3', placed: true };
/** Whose buttons the texts name: one that has joined, otherwise one that is plugged in */
const labels = (): Device['labels'] => (S.seats.find((x): x is Pad => x instanceof Pad) ?? pads.values().next().value)?.labels ?? XBOX;

/** On the button that begins: that of whoever leads, the key as long as there is no controller */
const sign = (): Sign => {
  const lead = leader(), has = lead && lead !== thumbs ? lead.labels : pads.size ? labels() : desk.labels;
  return { text: has.ok, lower: !!has.placed };
};

// ---- the screens

function playing(): void {
  const f = S.frame;
  switch (f.phase) {
    // Online the game can be there before the word of who sits where
    case 'card': return show(`card ${f.mission} ${f.lives} ${f.foes} ${f.battle?.map} ${S.visit?.revision} ${JSON.stringify(S.online?.client.seats)}`, () => cardScreen(S));
    case 'pick': {
      if (!f.pick) return show('', () => []);
      const at = (seat: number) => cursorOf(`pick${seat}`);
      if (isBuilding(S)) return show(`pick ${buildKey(S, at)}`, () => buildScreen(S, act, at, (seat, index) => S.cursors.set(`pick${seat}`, index)));
      return show(`pick ${pickKey(S, at)}`, () => pickScreen(S, act, at));
    }
    case 'clear': return say('clear', f.battle?.taker ? t.roundTo(t.teams[f.battle.taker]) : t.clear);
    case 'down': return say('down', f.battle ? t.draw : t.down);
    case 'finale': return f.honours ? show(`end medals ${S.visit?.revision} ${S.online?.key()}`, () => medalScreen(S, act)) : show(`lap ${S.online?.key()}`, () => lapScreen(S, act));
    case 'won':
    case 'over': return show(`end ${S.visit?.revision} ${S.online?.key()}`, () => endScreen(S, act));
    default: return show('', () => []);
  }
}

const SCREENS = {
  title: () => show(`title ${titleKey(S, labels())}`, () => titleScreen(S, act, labels())),
  setup: () => {
    if (S.asking) return show(`ask ${S.mode}`, () => askScreen(S, act));
    const lead = leader(), at = lead ? Math.max(0, S.seats.indexOf(lead)) : S.online?.ownCard() ?? 0;
    show(`setup ${setupKey(S)} ${at} ${labels().ok} ${sign().text}`, () => setupScreen(S, act, labels().ok, at, sign()));
  },
  pause: () => {
    if (S.asks.length) {
      const back = pads.size ? labels().back : '';
      return show(`sort${S.asks[0]} ${JSON.stringify([S.asks, S.seats.map((d) => !!d), back])}`, () => sortScreen(S, act, back));
    }
    const free = freeSeats(), ok = labels().ok;
    show(`pause ${pauseKey(S, free, ok)}`, () => pauseScreen(S, act, free, ok));
  },
  play: playing,
};

/**
 * In a visit, while a game is on: a small way to the menu, where the way back to the lobby is. It sits beside the field,
 * no key and no controller press it, and a click on it is not a shot.
 */
function drawWay(): void {
  // The controls for the fingers have a pause button of their own
  const on = !!S.visit && S.screen === 'play' && !rests(S.game) && !(S.online && thumbs.active && !S.online.looksOn);
  if (way.hidden === on) way.hidden = !on;
  if (on && way.textContent !== t.menu) way.textContent = t.menu;
}
way.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
way.addEventListener('click', () => { sound.unlock(); way.blur(); togglePause(); });

// ---- input

/** Where the mouse aims from: the own tank, or the rocket while it is steered */
function from(seat: number) {
  const rocket = S.frame.rockets?.find((r) => r[4] === seat);
  if (rocket) return { x: rocket[1], y: rocket[2] };
  if (S.online) {
    const own = S.frame.tanks.find((x) => x[1] === -1 - seat);
    return own ? { x: own[2], y: own[3] } : null;
  }
  return worldOf(S.game).tanks.find((x) => x.seat === seat && x.alive) ?? null;
}

/** Steered like a tank (core/shield.ts), up is not up on the screen: a gun that nobody aims looks where the hull does. null: it looks where the stick points, as does a missile. */
function ahead(seat: number): number | null {
  if (S.frame.shield !== 'tank' || S.frame.rockets?.some((r) => r[4] === seat)) return null;
  return S.frame.tanks.find((x) => x[1] === -1 - seat)?.[4] ?? null;
}

/** Devices whose fire is held, and since when: a press that was meant as a shot, and not for a menu */
const firing = new Map<Device, number>();
/** Milliseconds: a press that is shorter is exactly one shot. A tank reloads in 140, as long as an ordinary press takes. */
const HOLD = 250;

function readDevices(): void {
  // In a visit the lobby says who has left, and a controller keeps its place in the list
  if (!S.visit) for (const pad of Array.from(pads.values())) if (!pad.there) unplugged(pad);
  for (const index of connectedPads()) padAt(index);
  // In a visit on one screen the keyboard's use is asked about by the lobby, and there are no touch controls anyway
  if ((!S.visit || S.online) && desk.takeUsed()) thumbs.use(false);
  handOver(atScreen());
  for (const d of S.visit ? S.visit.all() : [desk, thumbs, ...pads.values()]) {
    const seat = S.seats.indexOf(d), i = d.read(S.screen === 'play' && stage && seat >= 0 ? from(seat) : null);
    // Read and thrown away, so that nothing waits until the lobby is gone
    if (covered || (S.visit && !S.visit.held(d))) continue;
    if (d instanceof Pad && busy(i)) thumbs.use(false);
    // The buttons that confirm and go back in menus are fire and the second weapon as well: a press that a menu has taken is no shot
    const menu = inMenu(), phase = coreOf(S.game).phase;
    handle(d, { dir: i.dir, ok: i.ok, back: i.back, start: i.start, more: i.more, fire: i.fire, oking: i.oking, starting: i.starting });
    const to = seat >= 0 && inGame() ? (S.online ? S.online.inputFor(seat) : inputOf(S.game, seat)) : undefined;
    const shoots = S.screen === 'play' && !menu && !!to && (phase === 'ready' || phase === 'play');
    if (!shoots || !i.firing) firing.delete(d);
    // How long the second weapon is held says how far a grenade goes
    if (to) to.held = phase === 'play' && S.screen === 'play' && !menu && i.mining;
    if (S.screen !== 'play' || menu || !to || bot) continue;
    if (shoots && i.fire && i.firing) firing.set(d, performance.now());
    to.mx = i.mx; to.my = i.my;
    if (i.aim !== null) to.aim = (i.faces ? ahead(seat) : null) ?? i.aim;
    // Only while it counts, otherwise the click that closes a card is the first shot
    if (phase === 'play') { to.fire ||= i.fire || performance.now() - (firing.get(d) ?? Infinity) >= HOLD; to.mine ||= i.mine; }
  }
}

/** The controls for the fingers, over a running game only */
function drawThumbs(): void {
  const seat = S.online ? S.online.touchSeat() : S.seats.indexOf(thumbs), on = S.screen === 'play' && !S.frame.pick && !rests(S.game) && !covered && !S.online?.looksOn;
  const flying = S.frame.rockets?.some((r) => r[4] === seat);
  const own = Math.max(0, seat);
  thumbs.show(on, flying ? 'detonate' : kitOf(S.frame, own).second ?? 'mine', flying ? { state: '' } : readiness(own));
}
function readiness(seat: number): Readiness {
  const loaded = loadedOf(S.frame, seat), tank = S.frame.tanks.find((t) => t[1] === -1 - seat);
  if (loaded !== null) return loaded >= 1 ? { state: 'ready' } : { state: 'wait', loaded };
  return { state: tank && !minesLeft(tank) ? 'empty' : '' };
}

/** Somebody has become ready: the pencil, as when an improvement is taken */
let ready = 0;
function soundReady(): void {
  if (S.screen === 'setup' && S.ready.size > ready) sound.tick();
  ready = S.ready.size;
}

// ---- time

let last = performance.now(), behind = 0, kept = last, awarded: State['game'] | null = null;

/** One step of the game behind the menus or of the one that is played */
function tick(): void {
  const g = S.game;
  if (g.mode === 'campaign' && (!inGame() || bot)) g.run.seats.forEach((_, i) => demo(g.run, i));
  const over = isOver(g), here = awake();
  if (inGame()) {
    admit();
    if (S.visit && g.mode === 'campaign' && manned(S.owners, here)) sweep(g.run, (i) => here.has(S.owners[i] ?? ''));
  }
  step(g);
  S.frame = frameOf(g);
  pushFrame(S.frame, last - (behind - TICK) * 1000, S.screen === 'setup');
  if (!inGame()) {
    if (isOver(g) || S.frame.mission > 5) S.game = demoGame();
    return;
  }
  if (!over) touch();
  sound.play(S.frame);
  // The medals are out, now or before the page was loaded again: this device keeps what its tanks have earned
  if (S.frame.honours && awarded !== g && !bot) { awarded = g; award(S.frame, S.frame.honours.map((x) => x.seat)); }
  // One shot each: a player's tank that is gone has been hit
  for (const [name, , , id] of S.frame.events) if (name === 'dead' && id >= 100) S.seats[id - 100]?.rumble(0.7, 160);
  if (g.mode === 'campaign' && g.run.phase === 'clear' && g.run.mission > (store.get<number>('best') ?? 0) && !bot) store.set('best', g.run.mission);
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  const passed = now - last;
  behind = Math.min(0.1, behind + (now - last) / 1000);
  last = now;
  readDevices();
  // A finger selects nothing: what a tap has given the focus is not marked
  if (thumbs.active) S.steering = false;
  for (; behind >= TICK; behind -= TICK) {
    // Online the server makes the steps of a game, the page only those of the one behind the menus
    if (S.online && inGame()) continue;
    // Nobody plays what they cannot see yet
    if (S.screen === 'pause' || (S.screen === 'play' && !stage)) continue;
    tick();
  }
  if (now - kept > 250) { kept = now; if (S.screen === 'play') keep(); }
  report();
  S.online?.send();
  S.online?.update();
  const picking = S.screen === 'play' && S.frame.phase === 'pick' && !!S.frame.pick;
  document.body.classList.toggle('play', S.screen === 'play' && !S.frame.pick && !rests(S.game));
  document.body.classList.toggle('pick', picking);
  document.body.classList.toggle('setup', S.screen === 'setup');
  document.body.classList.toggle('mouse', desk.mouseAims);
  document.body.classList.toggle('steer', S.steering);
  // Several at one device look at it from further away, unless it is in a hand
  if (S.online) document.body.classList.toggle('couch', S.visit!.lobby.seats.length > 1 && !compact.matches);
  // On a phone a menu lies over the line at the top, which would shine through
  // The card of a mission says itself what the bars at the top do: on a phone there is no room for both
  document.body.classList.toggle('boxed', S.screen === 'pause' || (S.screen === 'play' && ((S.frame.phase === 'card' && !S.frame.battle) || !!S.frame.pick || isOver(S.game) || !!S.frame.honours)));
  const wall = S.online?.wall();
  if (wall) show(wall.key, wall.content);
  else SCREENS[S.screen]();
  drawCursors();
  followHolds(passed);
  soundReady();
  if (S.frame.phase !== 'pick') { forgetShelves(); forgetBuilding(); }
  if (!blind) {
    if (S.screen === 'setup') turntable(layer, now);
    if (picking) {
      if (showcase(layer, now)) updateThreads(layer);
    } else clearShowcase();
  }
  drawHud(S);
  drawBoss(S);
  drawNames(S);
  drawWay();
  drawThumbs();
  if (!(S.online ? S.online.running : S.screen === 'play')) sound.rest();
  if (!covered) sound.music(S.screen === 'play' ? S.frame : null);
  stage?.draw(now);
  drawFps(S.fps, now, S.online?.netStatus());
}

listenToKeys();
thumbs.attach(document.getElementById('hud')!);
addEventListener('pointerdown', () => sound.unlock());
addEventListener('pagehide', keep);
document.addEventListener('visibilitychange', () => { if (document.hidden && !S.online && S.screen === 'play') { togglePause(); keep(); } });

/**
 * In a frame the lobby may take seconds to answer, or there is none: the title and a game that plays itself are shown
 * meanwhile. Nothing can be pressed and nothing is saved, the game of whoever this turns out to be is not touched.
 */
let booted = false;
function wait(now: number): void {
  if (booted) return;
  requestAnimationFrame(wait);
  behind = Math.min(0.1, behind + (now - last) / 1000);
  last = now;
  for (; behind >= TICK; behind -= TICK) tick();
  show('wait', () => ['h1', 'p', 'p'].map((tag, i) => {
    const e = document.createElement(tag);
    e.textContent = ['Ricotin', t.claim, t.waiting][i]!;
    if (i === 2) e.className = 'dim';
    return e;
  }));
  stage?.draw(now);
}
/** null: there is no lobby, the page is on its own */
function boot(lobby: Lobby | null): void {
  booted = true;
  // Another table: nothing of the game that was shown meanwhile is left on it
  if (framed) stage?.push({ ...S.frame, mission: -1, events: [] }, performance.now());
  if (lobby) {
    enterVisit(lobby);
    // At a screen for all, the corner at the top right belongs to the lobby, see style.css
    document.body.classList.add(S.online ? 'online' : 'visit');
    if (!S.online) document.body.classList.add('couch');
    keepSounding(() => sound.unlock(), () => !document.hidden);
  } else enterAlone();
  last = performance.now();
  requestAnimationFrame(loop);
  if (!framed) void picture(S, canvas);
  else {
    paint(S);
    retake();
  }
  announce(() => S.visit?.lobby.ready());
}
const framed = window.parent !== window;
// Says hello to a lobby right away, before the picture is made. Outside of a frame the answer is there at once.
const lobbied = connect();
if (framed) {
  requestAnimationFrame(wait);
  void picture(S, canvas);
}
void lobbied.then(boot);
