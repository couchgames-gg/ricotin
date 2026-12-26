/** Ricotin on its own page: title, seats at this screen, pause, and the run that is kept when the page is closed. */
import './style.css';
import { TICK, sealFor } from '../core/content';
import { demo } from '../core/demo';
import { Stage } from '../core/draw';
import { takeFrame, type Frame } from '../core/frame';
import { createRun, foesLeft, isOver, stepRun, type Phase, type Run } from '../core/run';
import { Sound } from '../core/sound';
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

const stage = new Stage(canvas, COLORS, () => ({ left: 0, right: 0, top: 46, bottom: 0 }));
const sound = new Sound();
sound.mute(store.get<boolean>('muted') ?? false);
const toggleSound = (): void => { sound.mute(!sound.muted); store.set('muted', sound.muted); };
const desk = new Desk((x, y) => stage.toDesk(x, y)), pads = new Map<number, Pad>();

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
  stage.push(frame, performance.now());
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
  stage.push(frame, performance.now());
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

// ---- the screens

let shown = '', screen = '', shownAt = 0, focusAt = 0, steering = false;
const buttons = (): HTMLButtonElement[] => Array.from(layer.querySelectorAll('button'));
function move(step: number): void {
  const list = buttons(), at = list.indexOf(document.activeElement as HTMLButtonElement);
  steering = true;
  if (!list.length) return;
  focusAt = at < 0 ? 0 : (at + step + list.length) % list.length;
  list[focusAt]!.focus();
}
/** A on a controller. Not at once, so that a shot that was meant for an enemy does not press anything. */
function press(): void {
  if (performance.now() - shownAt < 500) return;
  const list = buttons(), at = list.indexOf(document.activeElement as HTMLButtonElement);
  steering = true;
  (list[at] ?? list[0])?.click();
}

function button(text: string, onPress: () => void, second = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  if (second) b.className = 'second';
  b.onclick = () => { sound.unlock(); b.blur(); onPress(); };
  return b;
}
function enter(key: string): boolean {
  if (key === shown) return false;
  shown = key;
  const name = key.split(' ')[0]!;
  if (name !== screen) { screen = name; shownAt = performance.now(); focusAt = 0; }
  return true;
}
function show(key: string, ...content: (HTMLElement | [tag: string, text: string, css?: string])[]): void {
  if (!enter(key)) return;
  layer.replaceChildren();
  if (!content.length) return;
  const box = document.createElement('div');
  box.className = 'box';
  for (const c of content) {
    if (c instanceof HTMLElement) { box.append(c); continue; }
    const e = document.createElement(c[0]);
    e.textContent = c[1]; e.className = c[2] ?? '';
    box.append(e);
  }
  layer.append(box);
  const list = buttons();
  if (steering) list[Math.min(focusAt, list.length - 1)]?.focus();
}
function say(key: string, text: string): void {
  if (!enter(key)) return;
  const e = document.createElement('div');
  e.className = 'say'; e.textContent = text;
  layer.replaceChildren(e);
}

function title(): void {
  if (asking && old) {
    show(`ask ${old.run.mission}`, ['h2', t.sure], ['p', t.gone(old.run.mission)], button(t.keep, () => { asking = false; }), button(t.restart, fresh, true));
    return;
  }
  const best = store.get<number>('best') ?? 0, seal = sealFor(best), joined = seats.length;
  show(`title ${joined} ${old?.run.mission} ${best}`, ['h1', 'Ricotin'], ['p', t.claim], ['p', joined ? t.seats(joined) : t.join],
    ...(old ? [button(t.resume(old.run.mission), resume)] : []),
    button(t.start, () => { if (old) { asking = true; focusAt = 0; return; } fresh(); }, !!old),
    ['p', t.how, 'dim'], ['p', t.careful, 'dim'], ...(best ? [['p', [t.best(best), ...(seal ? [t.seal[seal]] : [])].join(', '), 'dim'] as [string, string, string]] : []));
}
const LAYERS: Partial<Record<Phase, () => void>> = {
  card: () => show(`card ${run.mission} ${run.lives} ${foesLeft(run)}`, ['h2', `${t.mission} ${run.mission}`], ['p', t.foes(foesLeft(run))], ['p', `${t.lives}: ${run.lives}`]),
  clear: () => say('clear', t.clear),
  down: () => say('down', t.down),
  won: () => end(t.won),
  over: () => end(t.over),
};
const end = (text: string): void => show('end', ['h2', text], ['p', t.overAt(run.mission)], ...run.seats.map((s, i): [string, string] => ['p', `${i + 1}: ${s.kills} ${t.kills}`]),
  button(t.start, fresh), button(t.quit, toTitle, true));
function pause(): void {
  const free = run.seats.filter((_, i) => !seats[i]).length;
  show(`pause ${sound.muted} ${free} ${lost}`, ['h2', t.pause],
    ...(lost ? [['p', t.lost] as [string, string]] : []), ...(free ? [['p', t.free(free)] as [string, string]] : []),
    button(t.go, goOn), button(t.sound(!sound.muted), toggleSound, true), button(t.quit, toTitle, true));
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
  const onButton = document.activeElement instanceof HTMLButtonElement;
  const keys: Record<string, () => void> = {
    Escape: () => (asking ? back() : togglePause()), KeyP: togglePause, KeyM: toggleSound,
    Enter: () => { if (!onButton && inMenu()) START[mode](); },
    ArrowUp: () => { if (inMenu()) move(-1); }, ArrowLeft: () => { if (inMenu()) move(-1); },
    ArrowDown: () => { if (inMenu()) move(1); }, ArrowRight: () => { if (inMenu()) move(1); },
  };
  keys[code]?.();
}, () => { if (!steering) return; steering = false; (document.activeElement as HTMLElement | null)?.blur(); });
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

/** true: the press has been used to sit down */
function join(d: Device, i: Intent): boolean {
  if (!(i.fire || i.ok) || seats.includes(d)) return false;
  if (mode === 'title') { sit(d); return seats.includes(d); }
  return !isOver(run) && claim(d);
}

function menu(d: Device, i: Intent): void {
  // Whoever holds a controller needs to see which button is theirs
  if (i.start || i.ok || i.step || (d !== desk && i.fire)) steering = true;
  if (i.start) {
    // Start is a way to sit down as well, otherwise the own beetle would stay behind
    if (mode === 'title') sit(d);
    if (mode !== 'title' && !isOver(run)) claim(d);
    START[mode]();
    return;
  }
  if (join(d, i) || !inMenu()) return;
  if (i.step) move(i.step);
  if (i.ok) press();
  if (i.back) back();
}

function readDevices(): void {
  for (const pad of Array.from(pads.values())) if (!pad.there) unplugged(pad);
  for (const index of connectedPads()) if (!pads.has(index)) pads.set(index, new Pad(index));
  for (const d of [desk, ...pads.values()]) {
    const seat = seats.indexOf(d), me = run.world.tanks.find((x) => x.seat === seat && x.alive) ?? null, i = d.read(mode === 'play' ? me : null);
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
    if (mode === 'pause') continue;
    if (mode === 'title' || bot) run.seats.forEach((_, i) => demo(run, i));
    const over = isOver(run);
    stepRun(run);
    frame = takeFrame(run);
    stage.push(frame, now);
    if (mode === 'title') { if (isOver(run) || run.mission > 5) run = createRun(Date.now(), 2, 100, 5); continue; }
    dirty ||= !over;
    sound.play(frame);
    if (run.phase === 'clear' && run.mission > (store.get<number>('best') ?? 0) && !bot) store.set('best', run.mission);
  }
  if (now - kept > 250) { kept = now; if (mode === 'play') keep(); }
  document.body.classList.toggle('play', mode === 'play');
  const layers = { title, pause, play: LAYERS[run.phase] ?? (() => show('')) };
  layers[mode]();
  drawHud();
  sound.music(mode === 'play' ? frame : null);
  stage.draw(now);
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
