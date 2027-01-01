/**
 * The look lab: look.html. Real gameplay under the present rules in one of two looks, to be compared. Not part of the game.
 * The address holds what is shown: look.html?look=kit&view=close&tank=tiger&mission=9&at=6
 */
import './lab.css';
import {
  CylinderGeometry, DirectionalLight, HemisphereLight, TorusGeometry, Group, Mesh, MeshStandardMaterial,
  MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer, type Light,
} from 'three';
import { fullscreen, keepEscape } from '../app/fullscreen';
import { Desk, Pad, connectedPads, forgetPresses, listen, type Intent } from '../app/input';
import { PARTS, TICK, type PartId, type Parts } from '../core/content';
import { demo } from '../core/demo';
import { takeFrame, type Frame } from '../core/frame';
import { COLS, ROWS } from '../core/map';
import { createRun, isOver, stepRun, type Run } from '../core/run';
import { AIM_Y, applyView, fitView, unproject, type View } from '../scene/camera';
import type { Around, Moment, Part, Pose } from '../scene/parts';
import { dress } from './dress';
import { createGameEffects } from './effects';
import { TANKS, type Setting, type TankId, type TankShape } from './kit';
import { settings } from './settings';
import { makeShape } from './shapes';
import { createTanks, tankMap } from './tanks';
import { german, t, type PageLook, type ViewId } from './texts';

/** The looks of this page, the first one is the usual one */
const LOOKS: readonly PageLook[] = ['table', 'kit'];
const COLORS = ['#3d9bff', '#ff5d5d', '#58cf6b', '#c77dff'];
const MISSIONS = [1, 9, 18, 20], VIEWS: ViewId[] = ['game', 'close', 'show'];
/** Where the run starts when the address does not say: past the first card */
const START = 4.5, SEED = 3, SLOW = 0.25;
const PANEL = 232;
const PIXELS = 2560 * 1440;

// ---- state, kept in the address

const q = new URLSearchParams(location.search);
const num = (key: string, or: number): number => { const v = Number(q.get(key) ?? NaN); return Number.isFinite(v) ? v : or; };
const oneOf = <T extends string>(list: readonly T[], v: string | null, or: T): T => list.find((x) => x === v) ?? or;
const HOME = { close: { yaw: 0.55, pitch: 0.58, far: 3 }, show: { yaw: 0.6, pitch: 0.32, far: 2.7 } };
function builtOf(said: string | null): Parts | undefined {
  if (!said || !/^[0-3]{5}g?$/.test(said)) return undefined;
  return { ...(Object.fromEntries(PARTS.map((id, i) => [id, Number(said[i])])) as Record<PartId, number>), ...(said[3] !== '0' && { way: said.endsWith('g') ? 'grenades' as const : 'rockets' as const }) };
}
const view = oneOf(VIEWS, q.get('view'), 'game');
const state = {
  // By name, or by the number of the key. Anything else, such as a look that is gone, shows the first one.
  look: oneOf<PageLook>(LOOKS, q.get('look'), LOOKS[num('look', 1) - 1] ?? 'table'),
  view,
  tank: oneOf<TankId>(TANKS, q.get('tank'), 'sherman'),
  mission: Math.max(1, Math.min(100, Math.round(num('mission', 9)))),
  paused: q.has('at'),
  slow: q.get('slow') === '1',
  hidden: q.get('hide') === '1',
  drive: false,
  /** How far the own tank is built up, in the order of PARTS: look.html?view=show&built=12310. With a g at the end grenades instead of rockets. */
  built: builtOf(q.get('built')),
  orbit: { close: { ...HOME.close }, show: { ...HOME.show } },
};
if (view !== 'game') {
  const o = state.orbit[view];
  Object.assign(o, { yaw: num('yaw', o.yaw), pitch: num('pitch', o.pitch), far: num('far', o.far) });
}

function address(): string {
  const p = new URLSearchParams({ look: state.look, view: state.view, tank: state.tank, mission: String(state.mission) });
  if (state.paused) p.set('at', String(Math.round(time * 10) / 10));
  if (state.slow) p.set('slow', '1');
  if (q.get('built')) p.set('built', q.get('built')!);
  if (state.hidden) p.set('hide', '1');
  if (state.view !== 'game') {
    const o = state.orbit[state.view], home = HOME[state.view];
    for (const k of ['yaw', 'pitch', 'far'] as const) if (Math.abs(o[k] - home[k]) > 0.01) p.set(k, o[k].toFixed(2));
  }
  return `?${p}`;
}

// ---- the page

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>('field'), panel = el('panel'), reveal = el<HTMLButtonElement>('reveal'), facts = el('facts'), errorBox = el('errors'), statusBox = el('status'), fpsBox = el('fps');
document.documentElement.lang = german ? 'de' : 'en';

const said = new Set<string>();
/** A short line about something that does not work, once each */
function complain(look: PageLook | null, text: string): void {
  if (said.has(text)) return;
  said.add(text);
  const line = document.createElement('p');
  line.textContent = text;
  line.dataset.look = look ?? '';
  errorBox.append(line);
}
const why = (error: unknown): string => String(error instanceof Error ? error.message : error).slice(0, 160);

// ---- the looks

/** Seconds of the simulation that have been shown */
let time = 0;
/** Seen from near, the dots of the aim would be large balls in front of the tank */
const NO_AIMS = new Set<number>();
const around: Around = { colors: () => COLORS, aims: () => (state.view === 'close' ? NO_AIMS : null), shake: (s) => { shake = Math.max(shake, s); }, low: () => false };
let shake = 0;

interface Shown { scene: Scene; key: Light | null; home: Home | null; exposure: number }
/** Where the shadows of the sun were, before they were drawn closer around one tank */
interface Home { from: number[]; to: number[]; box: number[] }
interface LookStage extends Shown {
  id: PageLook;
  parts: Part[];
  tanks: Part;
  /** Made when the showcase is opened */
  show: (Shown & { spin: Group; tank: TankId; part: Part; facts: TankShape['facts'] }) | null;
  dead: boolean;
}

const stages: LookStage[] = [];

function lit(scene: Scene, setting: Setting): { key: Light; home: Home | null } {
  scene.background = setting.background;
  scene.fog = setting.fog;
  const { objects, key } = setting.lights();
  scene.add(...objects);
  if (!key.parent) scene.add(key);
  key.castShadow = true;
  if (!(key instanceof DirectionalLight)) return { key, home: null };
  const c = key.shadow.camera;
  return { key, home: { from: key.position.toArray(), to: key.target.position.toArray(), box: [c.left, c.right, c.top, c.bottom] } };
}

/** Draws the shadows of the sun around one spot, for a camera that is near. Without a spot: as the setting has them. */
function focus(shown: Shown, at: { x: number; z: number } | null, span = 3.5): void {
  const { key, home } = shown;
  if (!(key instanceof DirectionalLight) || !home) return;
  const [fx, fy, fz] = home.from as [number, number, number], [tx, ty, tz] = home.to as [number, number, number];
  const dx = at ? at.x - tx : 0, dz = at ? at.z - tz : 0, c = key.shadow.camera;
  key.position.set(fx + dx, fy, fz + dz);
  key.target.position.set(tx + dx, ty, tz + dz);
  key.target.updateMatrixWorld();
  const [left, right, top, bottom] = (at ? [-span, span, span, -span] : home.box) as [number, number, number, number];
  if (c.left === left && c.top === top) return;
  Object.assign(c, { left, right, top, bottom });
  c.updateProjectionMatrix();
}

function makeLook(id: PageLook): LookStage {
  const scene = new Scene(), made = settings[id](), tankOf = tankMap(() => state.tank);
  // In the view of the game a tank is a few dozen pixels long
  const tanks = createTanks(id, { shape: (tank, built) => makeShape(tank, 1, built), coarse: (tank, built) => makeShape(tank, 0.5, built), partsOf: () => state.built, far: () => state.view === 'game', dress, tankOf })(around);
  const parts = [made.field(around), tanks, createGameEffects(id, tankOf)(around)];
  for (const p of parts) scene.add(p.group);
  return { id, scene, ...lit(scene, made), exposure: made.exposure, parts, tanks, show: null, dead: false };
}

/** One tank on a turntable in the light of the look */
function showroom(stage: LookStage): NonNullable<LookStage['show']> {
  if (stage.show?.tank === state.tank) return stage.show;
  stage.show?.part.dispose();
  const made = stage.show ? null : settings[stage.id]();
  const scene = stage.show?.scene ?? new Scene(), spin = new Group();
  let key = stage.show?.key ?? null, home = stage.show?.home ?? null;
  if (made) {
    ({ key, home } = lit(scene, made));
    scene.fog = null;
    // The light of the field is high up and far away: a tank on show gets some from the front as well
    const soft = new DirectionalLight('#fff1de', 0.9);
    soft.position.set(COLS / 2 + 3, 2.5, ROWS / 2 + 5);
    soft.target.position.set(COLS / 2, 0.2, ROWS / 2);
    scene.add(soft, soft.target, new HemisphereLight('#dfe4f0', '#5a4634', 0.7));
    const stand = new Mesh(new CylinderGeometry(0.85, 0.9, 0.09, 96), new MeshStandardMaterial({ color: '#57473a', roughness: 0.6 }));
    const rim = new Mesh(new TorusGeometry(0.85, 0.008, 8, 160).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#c9a45c', roughness: 0.35, metalness: 0.7 }));
    rim.position.set(COLS / 2, 0, ROWS / 2);
    scene.add(rim);
    stand.position.set(COLS / 2, -0.045, ROWS / 2);
    stand.receiveShadow = true;
    const table = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: stage.id === 'kit' ? '#6b5a48' : '#453629', roughness: 0.9 }));
    table.position.set(COLS / 2, -0.09, ROWS / 2);
    table.receiveShadow = true;
    scene.add(stand, table);
  }
  stage.show?.spin.removeFromParent();
  spin.position.set(COLS / 2, 0, ROWS / 2);
  const tank = state.tank, part = createTanks(stage.id, { shape: (id, built) => makeShape(id, 1, built), partsOf: () => state.built, dress, tankOf: () => tank, marks: false, size: 1 })(around);
  spin.add(part.group);
  scene.add(spin);
  const info = makeShape(tank).facts;
  return (stage.show = { scene, key, home, exposure: stage.exposure, spin, tank, part, facts: info });
}

// ---- the run

let run: Run, prev: Frame, frame: Frame, rounds = 0;

function deliver(clean: boolean): void {
  for (const stage of stages) guard(stage, () => stage.parts.forEach((p) => p.push(frame, clean)));
}
/** An error in one look stops that one and leaves the other alone */
function guard(stage: LookStage, what: () => void): void {
  if (stage.dead) return;
  try { what(); } catch (error) {
    console.error(error);
    stage.dead = true;
    complain(stage.id, t.broken(t.looks[stage.id], why(error)));
  }
}

function newRun(): void {
  // Whoever drives is alone: a partner that plays by itself would win before they have aimed
  run = createRun(SEED + rounds, state.drive ? 1 : 2, 100, state.mission);
  prev = frame = takeFrame(run);
  deliver(true);
  skipCard();
}
function tick(): void {
  if (isOver(run)) { rounds++; newRun(); }
  run.seats.forEach((_, i) => { if (i > 0 || !state.drive) demo(run, i); });
  stepRun(run);
  const was = frame;
  prev = was;
  frame = takeFrame(run);
  // The lab stays with the mission that was chosen
  if (run.mission !== state.mission) { rounds++; newRun(); return; }
  const clean = frame.phase === 'card' && was.phase !== 'card';
  if (clean) prev = frame;
  deliver(clean);
}
/** The mission card is not shown here, so its seconds are not waited for */
function skipCard(): void {
  for (let i = 0; i < 400 && run.phase === 'card'; i++) {
    stepRun(run);
    prev = frame = takeFrame(run);
    deliver(false);
  }
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const turn = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
function poses(k: number): Pose[] {
  const old = new Map(prev.tanks.map((x) => [x[0], x]));
  return frame.tanks.map((now) => {
    const [id, who, , , , , flags] = now, o = old.get(id) ?? now, near = Math.hypot(o[2] - now[2], o[3] - now[3]) < 1.5 ? k : 1;
    return { id, who, x: lerp(o[2], now[2], near), z: lerp(o[3], now[3], near), hull: turn(o[4], now[4], near), horn: turn(o[5], now[5], near), hidden: !!(flags & 1) };
  });
}
function moment(k: number, dt: number): Moment { return { frame, prev, k, dt, time, poses: poses(k) }; }
function updateAll(k: number, dt: number): void {
  const m = moment(k, dt);
  for (const stage of stages) guard(stage, () => stage.parts.forEach((p) => p.update(m)));
}
/** One step with its picture, for running ahead */
function ahead(seconds: number): void {
  for (let i = 0, n = Math.round(seconds / TICK); i < n; i++) {
    tick();
    time += TICK;
    updateAll(1, TICK);
  }
}
function restart(): void {
  rounds = 0;
  time = 0;
  newRun();
  if (!state.drive) ahead(START);
}

// ---- panel

const groups: (() => void)[] = [];
/** Marks what is chosen */
function refresh(): void {
  groups.forEach((f) => f());
  panel.hidden = state.hidden;
  reveal.hidden = !state.hidden;
  facts.hidden = state.view !== 'show';
  for (const line of Array.from(errorBox.children) as HTMLElement[]) line.hidden = !!line.dataset.look && line.dataset.look !== state.look;
  history.replaceState(null, '', address());
}
function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', css = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.textContent = text;
  if (css) e.className = css;
  return e;
}
function button(text: () => string, press: () => void, pressed?: () => boolean): HTMLButtonElement {
  const b = make('button');
  b.type = 'button';
  // Or Space and Enter would press it again while driving
  b.onclick = () => { b.blur(); press(); refresh(); };
  groups.push(() => {
    b.textContent = text();
    if (pressed) b.setAttribute('aria-pressed', String(pressed()));
  });
  return b;
}
const section = (title: string, css: string, ...content: HTMLElement[]): void => {
  const box = make('div', '', css);
  box.append(...content);
  panel.append(make('h2', title), box);
};

const actions = {
  look: (look: PageLook): void => { state.look = look; },
  view: (to: ViewId): void => {
    state.view = to;
    if (to !== 'game') state.drive = false;
  },
  pause: (): void => { state.paused = !state.paused; },
  slow: (): void => { state.slow = !state.slow; },
  hide: (): void => { state.hidden = !state.hidden; },
  full: (): void => fullscreen(() => complain(null, t.noFullscreen)),
  drive: (): void => {
    state.drive = !state.drive;
    if (!state.drive) { restart(); return; }
    state.view = 'game';
    state.paused = false;
    desk.freshAim();
    forgetPresses();
    restart();
  },
};

const note = make('textarea');
const NOTE_KEY = 'ricotin.look.note';
function copy(done: HTMLElement): void {
  const text = [
    'Ricotin look lab',
    `${t.look}: ${LOOKS.indexOf(state.look) + 1} ${t.looks[state.look]}`,
    `${t.view}: ${t.views[state.view]}`,
    `${t.tank}: ${t.tanks[state.tank]}`,
    `${t.mission}: ${state.mission}`,
    note.value.trim(),
    location.origin + location.pathname + address(),
  ].join('\n');
  const byHand = (): void => {
    const area = make('textarea');
    area.value = text;
    panel.append(area);
    area.select();
    const ok = document.execCommand('copy');
    if (ok) area.remove();
    done.textContent = ok ? t.copied : t.select;
  };
  if (!navigator.clipboard) return byHand();
  navigator.clipboard.writeText(text).then(() => { done.textContent = t.copied; }, byHand);
}

function buildPanel(): void {
  panel.append(make('h1', t.title));
  section(t.look, 'list', ...LOOKS.map((look, i) => button(() => `${i + 1}  ${t.looks[look]}`, () => actions.look(look), () => state.look === look)));
  const hint = make('p', '', 'hint');
  groups.push(() => { hint.textContent = state.view === 'game' ? (state.drive ? t.driving : '') : t.orbit; });
  section(`${t.view} (C)`, 'row', ...VIEWS.map((v) => button(() => t.views[v], () => actions.view(v), () => state.view === v)));
  section(t.tank, 'row', ...TANKS.map((tank) => button(() => t.tanks[tank], () => { state.tank = tank; }, () => state.tank === tank)));
  section(t.mission, 'row', ...MISSIONS.map((m) => button(() => String(m), () => { state.mission = m; restart(); }, () => state.mission === m)));
  section('', 'list',
    button(() => (state.paused ? t.go : t.pause), actions.pause, () => state.paused),
    button(() => t.slow, actions.slow, () => state.slow),
    button(() => t.drive, actions.drive, () => state.drive),
    button(() => t.full, actions.full),
    button(() => t.hide, actions.hide));
  panel.append(hint);
  try { note.value = localStorage.getItem(NOTE_KEY) ?? ''; } catch { /* private window */ }
  note.placeholder = t.note;
  note.oninput = () => { try { localStorage.setItem(NOTE_KEY, note.value); } catch { /* private window */ } };
  const send = make('button', t.copy);
  send.type = 'button';
  send.onclick = () => { send.blur(); copy(send); window.setTimeout(() => { send.textContent = t.copy; }, 3000); };
  section(t.note, 'list', note, send);
  statusBox.textContent = t.hit;
  reveal.textContent = t.show;
  reveal.onclick = () => { reveal.blur(); actions.hide(); refresh(); };
}

let factsOf = '';
function writeFacts(shown: NonNullable<LookStage['show']>): void {
  const f = shown.facts, key = shown.tank + f.name;
  if (key === factsOf) return;
  factsOf = key;
  const n = (v: number, unit: string): string => `${v.toLocaleString(german ? 'de' : 'en')} ${unit}`;
  const list = make('dl');
  for (const [term, value] of [[t.country, f.country], [t.year, String(f.year)], [t.length, n(f.length, 'm')], [t.width, n(f.width, 'm')], [t.height, n(f.height, 'm')], [t.weight, n(f.tons, 't')], [t.gun, f.gun]] as const)
    list.append(make('dt', term), make('dd', value));
  facts.replaceChildren(make('h3', f.name), list);
}

// ---- input

// Before listen(): what is typed into the note or clicked in the panel is not meant for the game
for (const type of ['keydown', 'keyup'] as const)
  addEventListener(type, (e) => { if ((e.target as Element | null)?.closest?.('textarea')) e.stopImmediatePropagation(); }, true);
for (const type of ['mousedown', 'contextmenu'] as const) panel.addEventListener(type, (e) => e.stopPropagation());

const desk = new Desk((x, y) => {
  const at = unproject(gameView, x, y, AIM_Y);
  return { x: at.x, y: at.z };
});
const pads = new Map<number, Pad>();

const press: Partial<Record<string, () => void>> = {
  Digit1: () => actions.look('table'), Digit2: () => actions.look('kit'),
  KeyC: () => actions.view(VIEWS[(VIEWS.indexOf(state.view) + 1) % VIEWS.length]!),
  KeyP: actions.pause, Space: () => { if (!state.drive) actions.pause(); },
  KeyL: actions.slow, KeyH: actions.hide, KeyF: actions.full, KeyT: actions.drive,
  F3: () => { fpsBox.hidden = !fpsBox.hidden; },
};
listen((code) => {
  const what = press[code];
  if (!what) return;
  what();
  refresh();
}, () => {});

const held = new Set<string>();
addEventListener('keydown', (e) => {
  if (e.code === 'F3') e.preventDefault();
  if (!e.ctrlKey && !e.metaKey) held.add(e.code);
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());

const orbit = () => (state.view === 'game' ? null : state.orbit[state.view]);
function turnBy(yaw: number, pitch: number, zoom: number): void {
  const o = orbit();
  if (!o) return;
  o.yaw += yaw;
  o.pitch = Math.max(0.05, Math.min(1.4, o.pitch + pitch));
  o.far = Math.max(1.3, Math.min(9, o.far * zoom));
}
const pointers = new Map<number, { x: number; y: number }>();
canvas.addEventListener('pointerdown', (e) => {
  (document.activeElement as HTMLElement | null)?.blur();
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const was = pointers.get(e.pointerId);
  if (!was) return;
  const now = { x: e.clientX, y: e.clientY }, other = Array.from(pointers).find(([id]) => id !== e.pointerId)?.[1];
  pointers.set(e.pointerId, now);
  if (!other) return turnBy((was.x - now.x) * 0.008, (now.y - was.y) * 0.006, 1);
  const before = Math.hypot(was.x - other.x, was.y - other.y), after = Math.hypot(now.x - other.x, now.y - other.y);
  if (after > 1) turnBy(0, 0, before / after);
});
for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, (e) => { pointers.delete(e.pointerId); refresh(); });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); turnBy(0, 0, Math.exp(Math.sign(e.deltaY) * 0.1)); }, { passive: false });

function keysOrbit(dt: number): void {
  const is = (...codes: string[]): number => (codes.some((c) => held.has(c)) ? 1 : 0);
  turnBy((is('ArrowRight') - is('ArrowLeft')) * dt * 1.6, (is('ArrowUp') - is('ArrowDown')) * dt, Math.exp((is('Minus', 'NumpadSubtract') - is('Equal', 'NumpadAdd', 'BracketRight', 'Slash')) * dt));
}

function drive(): void {
  for (const index of connectedPads()) if (!pads.has(index)) pads.set(index, new Pad(index));
  const me = run.world.tanks.find((x) => x.seat === 0 && x.alive) ?? null, input = run.seats[0]?.input;
  let i: Intent = desk.read(me);
  for (const pad of Array.from(pads.values())) {
    if (!pad.there) { pads.delete(pad.index); continue; }
    const p = pad.read();
    if (p.start) { actions.pause(); refresh(); }
    if (p.mx || p.my || p.fire || p.mine || p.aim !== null) i = { ...p, fire: p.fire || i.fire, mine: p.mine || i.mine };
  }
  if (!state.drive || state.paused || !input) return;
  input.mx = i.mx;
  input.my = i.my;
  if (i.aim !== null) input.aim = i.aim;
  if (run.phase === 'play') { input.fire ||= i.fire; input.mine ||= i.mine; }
}

keepEscape(() => { if (!state.paused) { actions.pause(); refresh(); } });

// ---- the picture

let renderer: WebGLRenderer;
const camera = new PerspectiveCamera();
let gameView: View = fitView(1280, 720, { left: 0, right: 0, top: 46, bottom: 0 });

/** Pixels of the page that the panel covers */
function covered(): { right: number; bottom: number } {
  if (state.hidden) return { right: 0, bottom: 0 };
  const box = panel.getBoundingClientRect();
  return box.width < innerWidth * 0.8 ? { right: box.width || PANEL, bottom: 0 } : { right: 0, bottom: box.height };
}

let viewKey = '', size = '';
const followed = { x: COLS / 2, z: ROWS / 2, id: -1 };
function follow(m: Moment, dt: number): void {
  const mine = m.poses.find((p) => p.id === followed.id && p.who < 0) ?? m.poses.find((p) => p.who < 0) ?? m.poses[0];
  if (!mine) return;
  const jump = followed.id !== mine.id || dt <= 0, k = jump ? 1 : 1 - Math.exp(-dt * 6);
  followed.id = mine.id;
  followed.x += (mine.x - followed.x) * k;
  followed.z += (mine.z - followed.z) * k;
}

/** Sets the camera */
function aim(w: number, h: number): void {
  const room = covered(), freeW = Math.max(1, w - room.right), freeH = Math.max(1, h - room.bottom);
  if (state.view === 'game') {
    const top = state.hidden ? 10 : 46, key = [w, h, room.right, room.bottom, top].join();
    if (key !== viewKey) { viewKey = key; gameView = fitView(w, h, { left: 0, right: room.right, top, bottom: room.bottom }); }
    const jolt = state.paused ? 0 : shake * (gameView.focal / gameView.distance) * 0.35;
    applyView(camera, gameView, (Math.random() - 0.5) * jolt, (Math.random() - 0.5) * jolt);
    return;
  }
  const o = state.orbit[state.view], show = state.view === 'show';
  const x = show ? COLS / 2 : followed.x, z = show ? ROWS / 2 : followed.z, y = show ? 0.2 : 0.25;
  // A narrow picture needs more distance
  const far = o.far * Math.max(1, 1.3 / (freeW / freeH));
  camera.fov = show ? 30 : 36;
  camera.aspect = w / h;
  camera.near = 0.05;
  camera.far = 120;
  camera.position.set(x + Math.sin(o.yaw) * Math.cos(o.pitch) * far, y + Math.sin(o.pitch) * far, z + Math.cos(o.yaw) * Math.cos(o.pitch) * far);
  camera.lookAt(x, y, z);
  camera.setViewOffset(w, h, room.right / 2, room.bottom / 2, w, h);
  camera.updateProjectionMatrix();
}

const fullShadows = new Map<LookStage, { size: number; radius: number }>();
/**
 * In the view of the game a shadow is a few pixels wide and half the texels are enough, which saves about half a millisecond
 * a picture. The softness is measured in texels, so it goes down with them.
 */
function shadowSize(stage: LookStage, small: boolean): void {
  const shadow = (stage.key as DirectionalLight | null)?.shadow;
  if (!shadow) return;
  let full = fullShadows.get(stage);
  if (!full) fullShadows.set(stage, (full = { size: shadow.mapSize.x, radius: shadow.radius }));
  const size = small ? full.size / 2 : full.size;
  if (shadow.mapSize.x === size) return;
  shadow.mapSize.set(size, size);
  shadow.radius = (full.radius * size) / full.size;
  shadow.map?.dispose();
  shadow.map = null;
}

/** From near the marks would cover the tank: there they lie on the ground like paint and are fainter */
function marksNear(stage: LookStage, near: boolean): void {
  const rings = stage.tanks.group.getObjectByName('rings') as Mesh | undefined;
  const material = rings?.material as MeshBasicMaterial | undefined;
  if (!material) return;
  material.depthTest = near;
  material.opacity = near ? 0.55 : 1;
}

function render(shown: Shown, w: number, h: number): void {
  // Up to 2, and never more pixels than the game itself draws: a large picture stays at 60 a second
  const ratio = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(PIXELS / (w * h))), key = `${w} ${h} ${ratio}`;
  if (key !== size) {
    size = key;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
  }
  aim(w, h);
  renderer.toneMappingExposure = shown.exposure;
  renderer.info.reset();
  renderer.render(shown.scene, camera);
}

let last = 0, behind = 0, spin = 0, frames = 0, since = 0;
function loop(now: number): void {
  requestAnimationFrame(loop);
  const real = Math.max(0, Math.min(0.1, (now - (last || now)) / 1000));
  last = now;
  const dt = state.paused ? 0 : real * (state.slow ? SLOW : 1);
  if (state.view !== 'game') keysOrbit(real);
  drive();
  behind += dt;
  for (; behind >= TICK; behind -= TICK) { tick(); time += TICK; }
  shake = Math.max(0, shake - dt);
  const k = state.paused ? 1 : behind / TICK, m = moment(k, dt);
  updateAll(k, dt);
  follow(m, real);
  // For scripts/look.mjs and checks: where the tank of seat 0 is
  const me = run.world.tanks.find((x) => x.seat === 0 && x.alive);
  document.body.dataset.me = me ? `${me.x.toFixed(2)},${me.y.toFixed(2)}` : '';
  statusBox.hidden = !(state.drive && !run.world.tanks.some((x) => x.seat === 0 && x.alive));
  const stage = stages[LOOKS.indexOf(state.look)]!;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  guard(stage, () => {
    if (state.view !== 'show') {
      focus(stage, state.view === 'close' ? followed : null);
      marksNear(stage, state.view === 'close');
      shadowSize(stage, state.view === 'game');
      render(stage, w, h);
      return;
    }
    const shown = showroom(stage);
    writeFacts(shown);
    spin += dt * 0.35;
    // Starts with a look at the front and one side
    shown.spin.rotation.y = spin - 0.35;
    const still: Pose = { id: 1, who: -1, x: 0, z: 0, hull: 0, horn: 0, hidden: false };
    shown.part.update({ ...m, poses: [still] });
    focus(shown, { x: COLS / 2, z: ROWS / 2 }, 1.3);
    render(shown, w, h);
  });
  if (stage.dead) renderer.clear();
  measure(now);
}

function gpu(): string {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}
function measure(now: number): void {
  frames++;
  if (!since) since = now;
  if (now - since < 500) return;
  const fps = Math.round((frames * 1000) / (now - since));
  frames = 0;
  since = now;
  const { calls, triangles } = renderer.info.render;
  fpsBox.textContent = `${fps} fps, ${canvas.width} x ${canvas.height}, ${calls} draw calls, ${Math.round(triangles / 1000)}k triangles`;
  document.body.dataset.info = `${fpsBox.textContent}, ${gpu()}`;
}

async function start(): Promise<void> {
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    console.warn(error);
    complain(null, t.noGl);
    return;
  }
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  for (const id of LOOKS) {
    try { stages.push(makeLook(id)); } catch (error) {
      console.error(error);
      complain(id, t.broken(t.looks[id], why(error)));
      stages.push({ id, scene: new Scene(), key: null, home: null, exposure: 1, parts: [], tanks: null as never, show: null, dead: true });
    }
  }
  const at = num('at', 0);
  newRun();
  ahead(q.has('at') ? at : START);
  buildPanel();
  refresh();
  // Both looks get their shaders now, so that the first switch does not stall
  for (const stage of stages) void renderer.compileAsync(stage.scene, camera).catch(() => {});
  requestAnimationFrame((now) => {
    loop(now);
    requestAnimationFrame(() => { document.body.dataset.ready = '1'; });
  });
}
void start();
