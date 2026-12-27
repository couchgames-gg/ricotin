/** Ricotin on its own page: title, seats at this screen, pause, and the run that is kept when the page is closed. */
import './style.css';
import { TICK, sealFor } from '../core/content';
import { demo } from '../core/demo';
import { takeFrame, type Frame } from '../core/frame';
import { createRun, foesLeft, isOver, stepRun, type Phase, type Run } from '../core/run';
import { Sound } from '../core/sound';
import { makeStage, type AnyStage } from '../scene/make';
import { Focus, type Direction } from './focus';
import { fullscreen, keepEscape } from './fullscreen';
import { Desk, Pad, connectedPads, forgetPresses, listen, type Device, type Intent } from './input';
import { t } from './texts';

const COLORS = ['#3d9bff', '#ff5d5d', '#58cf6b', '#c77dff'];
const el = (id: string) => document.getElementById(id)!;
const canvas = el('desk') as HTMLCanvasElement, hud = el('hud'), layer = el('layer');
const query = new URLSearchParams(location.search), first = Math.max(1, Number(query.get('mission')) || 1), bot = query.has('bot');

const store = {
  raw: (key: string): string | null => { try { return localStorage.getItem(`ricotin.${key}`); } catch { return null; } },
  get: <T>(key: string): T | null => { try { return JSON.parse(store.raw(key) ?? 'null') as T | null; } catch { return null; } },
  set: (key: string, value: unknown): void => { try { localStorage.setItem(`ricotin.${key}`, JSON.stringify(value)); } catch { /* private window */ } },
};
/** Raise it when a saved run no longer fits */
const VERSION = 1;
/** open: the run was on the screen when it was saved. owners: the device of every seat. */
interface Saved { version: number; run: Run; open?: boolean; owners?: string[] }

function readSaved(): Saved | null {
  const s = store.get<Saved>('run');
  if (s?.version === VERSION && !isOver(s.run)) return s;
  // What cannot be read is put aside, a new run must not write over it
  const raw = store.raw('run');
  if (raw && raw !== 'null' && s?.version !== VERSION) store.set('run.backup', raw);
  return null;
}

/** null while the picture is being made. Everything else goes on, only a running game waits for it. */
let stage: AnyStage | null = null;
/** 3D unless the address or the menu says otherwise. Where there is no WebGL 2, makeStage() falls back by itself. */
let flat = query.has('flat') || (!query.has('3d') && store.get<boolean>('flat') === true);
const sound = new Sound();
sound.mute(store.get<boolean>('muted') ?? false);
const toggleSound = (): void => { sound.mute(!sound.muted); store.set('muted', sound.muted); };
const desk = new Desk((x, y) => stage?.toDesk(x, y) ?? { x: 0, y: 0 }), pads = new Map<number, Pad>();

let mode: 'title' | 'play' | 'pause' = 'title';
/** On the title: who has joined. In a run: who sits on which seat, null where nobody does. */
let seats: (Device | null)[] = [];
let owners: string[] = [];
let run = createRun(Date.now(), 2, 100, 5);
let frame: Frame = takeFrame(run);
let old = readSaved();
/** Something has happened since the run was saved. A tab that only shows it never writes over another one. */
let dirty = false;
let asking = false, lost = false;

const seed = () => Number(query.get('seed')) || (Date.now() >>> 0);
const present = (): Device[] => seats.filter((d): d is Device => !!d);

function keep(): void {
  if (mode === 'title' || bot || !dirty) return;
  dirty = false;
  owners = run.seats.map((_, i) => seats[i]?.id ?? owners[i] ?? '');
  old = isOver(run) ? null : { version: VERSION, run, open: true, owners };
  store.set('run', old);
}

/** Gives a device a free seat of the run, its own from before if it is still there */
function claim(d: Device): boolean {
  if (seats.includes(d)) return false;
  const free = (i: number) => i >= 0 && i < run.seats.length && !seats[i];
  const own = owners.indexOf(d.id);
  const at = free(own) ? own : run.seats.findIndex((_, i) => free(i));
  if (at < 0) return false;
  seats[at] = d;
  run.seats[at]!.active = true;
  dirty = true;
  return true;
}

/** Beetles without anybody to steer them leave the desk, as long as somebody stays on it */
function bench(): void {
  const manned = run.world.tanks.some((x) => x.alive && x.seat >= 0 && seats[x.seat]);
  run.seats.forEach((s, i) => {
    if (seats[i]) return;
    s.active = false;
    const tank = run.world.tanks.find((x) => x.seat === i);
    if (manned && tank) tank.alive = false;
  });
  frame = takeFrame(run);
  stage?.push(frame, performance.now());
}

function goOn(): void {
  if (!present().length) claim(desk);
  bench();
  mode = 'play';
  lost = false;
  dirty = true;
  forgetPresses();
  keep();
}
function fresh(): void {
  const who = present();
  seats = who.length ? who : [desk];
  desk.freshAim();
  owners = [];
  run = createRun(seed(), seats.length, 100, first);
  mode = 'play';
  asking = lost = false;
  dirty = true;
  shown = '';
  forgetPresses();
  keep();
}
function open(saved: Saved): void {
  const who = present();
  run = saved.run;
  owners = saved.owners ?? [];
  seats = run.seats.map(() => null);
  who.forEach(claim);
  mode = 'pause';
  asking = false;
  frame = takeFrame(run);
  stage?.push(frame, performance.now());
}
function resume(): void {
  if (!old) return fresh();
  open(old);
  if (!present().length) claim(desk);
  dirty = true;
  // With seats to spare the pause stays, so that the others can take them
  if (seats.length === run.seats.length && run.seats.every((_, i) => seats[i])) return goOn();
  forgetPresses();
  keep();
}
const startTitle = (): void => (old ? resume() : fresh());
function toTitle(): void {
  dirty = true;
  keep();
  if (old) store.set('run', (old = { ...old, open: false }));
  seats = present();
  mode = 'title';
  lost = false;
  run = createRun(Date.now(), 2, 100, 5);
}
function sit(d: Device): void { if (!seats.includes(d) && seats.length < COLORS.length) { seats.push(d); sound.unlock(); } }

// ---- the picture

async function picture(on: HTMLCanvasElement): Promise<void> {
  const made = await makeStage(on, COLORS, () => ({ left: 0, right: 0, top: 46, bottom: 0 }), { flat });
  // What has happened in the frame has been seen and heard already
  made.push({ ...frame, events: [] }, performance.now());
  flat = made.flat;
  stage = made;
  // For the browser tests: asking the canvas for its context would give it one
  document.body.dataset.view = flat ? 'flat' : '3d';
}
/** A canvas only ever has one kind of context: the other picture gets a fresh one. The run is not touched. */
function switchView(): void {
  if (!stage) return;
  const was = stage, next = was.element.cloneNode(false) as HTMLCanvasElement, want = !was.flat;
  stage = null;
  delete document.body.dataset.view;
  was.dispose();
  // Browsers only allow a few of these at a time
  if (!was.flat) was.element.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  was.element.replaceWith(next);
  flat = want;
  store.set('flat', want);
  void picture(next).then(() => { if (!want && flat) warn(t.no3d); });
}

// ---- the screens

const toast = el('toast');
let toastTimer = 0;
function warn(text: string): void {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, 5000);
}
const toggleFull = (): void => fullscreen(() => warn(t.noFullscreen));
const isFull = (): boolean => !!document.fullscreenElement;
const fullButton = (): HTMLButtonElement => button(t.full(isFull()), toggleFull, 'full', true);

let shown = '', screen = '', shownAt = 0, steering = false, newScreen = false;
const buttons = (): HTMLButtonElement[] => Array.from(layer.querySelectorAll('button'));
const focus = new Focus(buttons, { wrap: true });
function move(dir: Direction): void {
  steering = true;
  focus.move(dir);
}
/** A screen has just come up: fire keys and A wait, so that a shot that was meant for an enemy does not press anything */
const justShown = (): boolean => performance.now() - shownAt < 500;
/** Presses the selected button. Where nothing is shown as selected, it is the first one. */
function press(): void {
  (steering ? focus.current : buttons()[0])?.click();
}

/** id: keeps the selection on the button when its text changes */
function button(text: string, onPress: () => void, id: string, second = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.dataset.id = id;
  if (second) b.className = 'second';
  b.onclick = () => { sound.unlock(); b.blur(); onPress(); };
  return b;
}
function enter(key: string): boolean {
  if (key === shown) return false;
  shown = key;
  const name = key.split(' ')[0]!;
  if (name !== screen) { screen = name; shownAt = performance.now(); newScreen = true; }
  return true;
}
function show(key: string, ...content: (HTMLElement | [tag: string, text: string, css?: string])[]): void {
  if (!enter(key)) return;
  layer.replaceChildren();
  if (!content.length) return;
  const box = document.createElement('div');
  box.className = `box ${screen}`;
  for (const c of content) {
    if (c instanceof HTMLElement) { box.append(c); continue; }
    const e = document.createElement(c[0]);
    e.textContent = c[1]; e.className = c[2] ?? '';
    box.append(e);
  }
  layer.append(box);
  if (newScreen) focus.reset();
  else focus.update();
  newScreen = false;
}
function say(key: string, text: string): void {
  if (!enter(key)) return;
  const e = document.createElement('div');
  e.className = 'say'; e.textContent = text;
  layer.replaceChildren(e);
}

function title(): void {
  if (asking && old) {
    show(`ask ${old.run.mission}`, ['h2', t.sure], ['p', t.gone(old.run.mission)], button(t.keep, () => { asking = false; }, 'keep'), button(t.restart, fresh, 'restart', true));
    return;
  }
  const best = store.get<number>('best') ?? 0, seal = sealFor(best), joined = seats.length;
  const labels = padInUse()?.labels ?? XBOX;
  show(`title ${joined} ${old?.run.mission} ${best} ${isFull()} ${Object.values(labels).join()}`, ['h1', 'Ricotin'], ['p', t.claim], ['p', joined ? t.seats(joined) : t.join(labels.ok)],
    ...(old ? [button(t.resume(old.run.mission), resume, 'resume')] : []),
    button(t.start, () => { if (old) { asking = true; return; } fresh(); }, 'new', !!old),
    fullButton(),
    ['p', t.how, 'dim'], ['p', t.howPad(labels), 'dim'], ['p', t.careful, 'dim'], ...(best ? [['p', [t.best(best), ...(seal ? [t.seal[seal]] : [])].join(', '), 'dim'] as [string, string, string]] : []));
}
/** As long as no controller is there to say what is printed on it */
const XBOX: Device['labels'] = { fire: 'RT', mine: 'LT', ok: 'A', back: 'B', start: 'Start' };
/** Whose buttons the texts name: one that has joined, otherwise one that is plugged in */
const padInUse = (): Pad | undefined => seats.find((x): x is Pad => x instanceof Pad) ?? pads.values().next().value;
const LAYERS: Partial<Record<Phase, () => void>> = {
  card: () => show(`card ${run.mission} ${run.lives} ${foesLeft(run)}`, ['h2', `${t.mission} ${run.mission}`], ['p', t.foes(foesLeft(run))], ['p', `${t.lives}: ${run.lives}`]),
  clear: () => say('clear', t.clear),
  down: () => say('down', t.down),
  won: () => end(t.won),
  over: () => end(t.over),
};
const end = (text: string): void => show('end', ['h2', text], ['p', t.overAt(run.mission)], ...run.seats.map((s, i): [string, string] => ['p', `${i + 1}: ${s.kills} ${t.kills}`]),
  button(t.start, fresh, 'new'), button(t.quit, toTitle, 'quit', true));
function pause(): void {
  const free = run.seats.filter((_, i) => !seats[i]).length;
  const ok = padInUse()?.labels.ok ?? XBOX.ok;
  show(`pause ${sound.muted} ${free} ${lost} ${isFull()} ${ok} ${flat}`, ['h2', t.pause],
    ...(lost ? [['p', t.lost] as [string, string]] : []), ...(free ? [['p', t.free(free, ok)] as [string, string]] : []),
    button(t.go, goOn, 'go'), button(t.sound(!sound.muted), toggleSound, 'sound', true), button(t.view(flat), switchView, 'view', true), fullButton(), button(t.quit, toTitle, 'quit', true));
}

let hudText = '';
function drawHud(): void {
  const html = mode === 'title' ? '' : `<span>${t.mission}<b>${run.mission}</b></span><span>${t.lives}<b>${run.lives}</b></span><span>${t.left}<b>${foesLeft(run)}</b></span>${run.seats.map((s, i) => `<span class="seat"><i style="background:${COLORS[i]}"></i>${t.kills}<b>${s.kills}</b></span>`).join('')}`;
  if (html !== hudText) hud.innerHTML = hudText = html;
}

// ---- input

const inMenu = (): boolean => mode !== 'play' || isOver(run);
function togglePause(): void {
  if (mode === 'pause') return goOn();
  if (mode !== 'play' || isOver(run)) return;
  mode = 'pause';
  dirty = true;
  keep();
}
const START = { title: (): void => { asking = false; startTitle(); }, pause: goOn, play: (): void => (isOver(run) ? fresh() : togglePause()) };
function back(): void {
  if (mode === 'pause') return goOn();
  asking = false;
}

listen((code) => {
  sound.unlock();
  const keys: Record<string, () => void> = { Escape: () => (asking ? back() : togglePause()), KeyP: togglePause, KeyM: toggleSound, KeyF: toggleFull };
  keys[code]?.();
}, () => { steering = false; (document.activeElement as HTMLElement | null)?.blur(); });

/** Space and J are fire as well: somebody without a beetle takes one with them, where others sit already or a seat is free */
function sitsWithFire(): boolean {
  if (seats.includes(desk)) return false;
  if (mode === 'title') return seats.length > 0;
  return mode === 'pause' && run.seats.some((_, i) => !seats[i]);
}
const fireKey = (): void => { if (!justShown() && !sitsWithFire()) press(); };
const WAYS: Partial<Record<string, Direction>> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const CONFIRM: Partial<Record<string, () => void>> = { Enter: press, NumpadEnter: press, Space: fireKey, KeyJ: fireKey };
// After listen(): what a button does forgets the press, so the key that confirms never fires as well
addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || !inMenu()) return;
  const way = WAYS[ev.code], confirm = CONFIRM[ev.code];
  if (way) move(way);
  if (!confirm) return;
  // Or the browser presses a button that has the focus a second time
  ev.preventDefault();
  if (!ev.repeat) confirm();
});
// Firefox presses a focused button when Space is let go
addEventListener('keyup', (ev) => { if (ev.code === 'Space') ev.preventDefault(); });
/** Whoever goes through the buttons with Tab */
layer.addEventListener('focusin', (ev) => { steering = true; focus.set(ev.target as HTMLElement); });
/** Escape or the browser has ended fullscreen, not F or the button: a running game waits */
keepEscape(() => { if (mode === 'play' && !isOver(run)) togglePause(); });
addEventListener('pointerdown', () => sound.unlock());
addEventListener('pagehide', keep);
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') { togglePause(); keep(); } });

/** A controller that is gone frees its seat and stops the game */
function unplugged(pad: Pad): void {
  pads.delete(pad.index);
  if (mode === 'title') { seats = seats.filter((d) => d !== pad); return; }
  const at = seats.indexOf(pad);
  if (at < 0) return;
  keep();
  seats[at] = null;
  if (isOver(run)) return;
  lost = true;
  if (mode === 'play') togglePause();
}

/**
 * true: the press has been used to sit down. In menus a controller joins with the button that confirms, not with fire:
 * on a Nintendo controller the lower button is fire and goes back.
 */
function join(d: Device, i: Intent): boolean {
  const asks = d === desk ? i.fire : i.ok || (i.fire && !inMenu());
  if (!asks || seats.includes(d)) return false;
  if (mode === 'title') { sit(d); return seats.includes(d); }
  return !isOver(run) && claim(d);
}

function menu(d: Device, i: Intent): void {
  // Whoever holds a controller needs to see which button is theirs
  if (i.start || i.ok || i.dir || (d !== desk && i.fire)) steering = true;
  if (i.start) {
    // Start is a way to sit down as well, otherwise the own beetle would stay behind
    if (mode === 'title') sit(d);
    if (mode !== 'title' && !isOver(run)) claim(d);
    START[mode]();
    return;
  }
  if (join(d, i) || !inMenu()) return;
  if (i.dir) move(i.dir);
  if (i.ok && !justShown()) press();
  if (i.back) back();
}

function readDevices(): void {
  for (const pad of Array.from(pads.values())) if (!pad.there) unplugged(pad);
  for (const index of connectedPads()) if (!pads.has(index)) pads.set(index, new Pad(index));
  for (const d of [desk, ...pads.values()]) {
    const seat = seats.indexOf(d), me = run.world.tanks.find((x) => x.seat === seat && x.alive) ?? null, i = d.read(mode === 'play' && stage ? me : null);
    const was = mode;
    menu(d, i);
    const to = run.seats[seat]?.input;
    if (mode !== 'play' || was !== 'play' || !to || bot) continue;
    to.mx = i.mx; to.my = i.my;
    if (i.aim !== null) to.aim = i.aim;
    // Only while it counts, otherwise the click that closes a card is the first shot
    if (run.phase === 'play') { to.fire ||= i.fire; to.mine ||= i.mine; }
  }
}

let last = performance.now(), behind = 0, kept = last;
function loop(now: number): void {
  requestAnimationFrame(loop);
  behind = Math.min(0.1, behind + (now - last) / 1000);
  last = now;
  readDevices();
  for (; behind >= TICK; behind -= TICK) {
    // Nobody plays what they cannot see yet
    if (mode === 'pause' || (mode === 'play' && !stage)) continue;
    if (mode === 'title' || bot) run.seats.forEach((_, i) => demo(run, i));
    const over = isOver(run);
    stepRun(run);
    frame = takeFrame(run);
    stage?.push(frame, now);
    if (mode === 'title') { if (isOver(run) || run.mission > 5) run = createRun(Date.now(), 2, 100, 5); continue; }
    dirty ||= !over;
    sound.play(frame);
    // One shot each: a player's beetle that is gone has been hit
    for (const [name, , , id] of frame.events) if (name === 'dead' && id >= 100) seats[id - 100]?.rumble(0.7, 160);
    if (run.phase === 'clear' && run.mission > (store.get<number>('best') ?? 0) && !bot) store.set('best', run.mission);
  }
  if (now - kept > 250) { kept = now; if (mode === 'play') keep(); }
  document.body.classList.toggle('play', mode === 'play');
  document.body.classList.toggle('mouse', desk.mouseAims);
  document.body.classList.toggle('steer', steering);
  const layers = { title, pause, play: LAYERS[run.phase] ?? (() => show('')) };
  layers[mode]();
  drawHud();
  sound.music(mode === 'play' ? frame : null);
  stage?.draw(now);
}

function start(): void {
  if (bot) {
    run = createRun(seed(), 2, 100, first);
    seats = [desk, null];
    mode = 'play';
    return;
  }
  if (!old || old.open === false || query.has('mission')) return;
  // The page was reloaded in the middle of a run: it is all still there, and it waits
  open(old);
  if (!owners.length || owners.includes(desk.id)) claim(desk);
  dirty = false;
}
start();
requestAnimationFrame(loop);
void picture(canvas);
