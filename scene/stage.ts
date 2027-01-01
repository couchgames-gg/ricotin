/**
 * The 3D picture: a strategy table with miniature tanks under one hanging lamp. The parts (field, tanks, effects) and the
 * lights are those of look/, this brings the camera and the moments between two frames.
 */
import { Group, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer, type Light, type LightShadow } from 'three';
import { KIND_IDS } from '../core/content';
import { BOOK, COLS, EMPTY, INK, ROWS, SUGAR } from '../core/map';
import { HIDDEN, WARNING, type Frame } from '../core/frame';
import { TANK_OF, TEAM_IDS, type Crew, type TankId } from '../core/roster';
import { dress } from '../look/dress';
import { createGameEffects } from '../look/effects';
import { createFinale } from '../look/finale';
import { createFoes } from '../look/foes';
import { createClosing } from '../look/closing';
import { tableSetting } from '../look/setting-table';
import { makeShape } from '../look/shapes';
import { createTanks } from '../look/tanks';
import { AIM_Y, applyView, fitView, project, unproject, type View } from './camera';
import { Pace } from './pace';
import type { Around, Part, Pose, Room } from './parts';

/** At most so many real pixels */
const PIXELS = 2560 * 1440;
/** What gets cheaper, step by step. None of these needs a program to be compiled again, and there is no way back up. */
const ROUGH_SHADOWS = 1, FEWER_PIXELS = 2, NO_SHADOWS = 3;

const NOBODY: ReadonlySet<number> = new Set();
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const turn = (a: number, b: number, t: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class Stage3D {
  /** Seats whose aim is shown as a dotted line, all if it is null */
  aims: ReadonlySet<number> | null = null;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly lamp: Light;
  private readonly lights = new Group();
  private readonly parts: Part[];
  private crew: readonly (Crew | undefined)[] = [];
  private kit: Frame['kit'];
  private prev: Frame | null = null;
  private next: Frame | null = null;
  private at = 0;
  private gap = 1000 / 60;
  private last = 0;
  private shake = 0;
  /** One blast after the other shakes less and less, or the picture would not come to rest in a barrage. 0: rested */
  private tired = 0;
  private view: View | null = null;
  private viewKey = '';
  private size = '';
  private readonly pace = new Pace(NO_SHADOWS);

  /** colors: of the players by seat. room: pixels at the edges that belong to something else. */
  private exposure = 1;
  constructor(private readonly canvas: HTMLCanvasElement, public colors: readonly string[], public room: () => Room = () => ({ left: 0, right: 0, top: 0, bottom: 0 })) {
    const around: Around = {
      colors: () => this.colors,
      // On the last lap nobody aims at anything
      aims: () => (this.next?.phase === 'finale' ? NOBODY : this.aims),
      shake: (seconds) => { this.shake = Math.max(this.shake, seconds * (1 - this.tired)); this.tired = Math.min(0.95, this.tired + seconds * 2); },
      low: () => this.pace.level >= NO_SHADOWS,
      // The parts are made before the renderer: what they have by then goes to the card with the first picture
      ready: (picture) => (this.renderer as WebGLRenderer | undefined)?.initTexture(picture),
    };
    const tankOf = (who: number): TankId => (who < 0 ? this.crew[-1 - who]?.tank ?? 'sherman' : TANK_OF[KIND_IDS[who]!]);
    const teamOf = (who: number) => (who < 0 ? this.crew[-1 - who]?.team ?? null : null);
    const setting = tableSetting();
    // In the picture of the game a tank is a few dozen pixels long: the light models are enough
    const tanks = createTanks('table', { shape: (id, built) => makeShape(id, 1, built), coarse: (id, built) => makeShape(id, 0.5, built), far: () => true, dress, tankOf, teamOf, partsOf: (who) => this.kit?.[-1 - who]?.parts, coatOf: (who) => (who < 0 ? this.crew[-1 - who]?.coat ?? null : null) });
    // The parts come first: if one of them fails, the canvas has not been touched yet
    this.parts = [setting.field(around), tanks(around), createGameEffects('table', tankOf)(around), createClosing(), createFoes(), createFinale()];
    const { objects, key } = setting.lights();
    this.lamp = key;
    this.lights.add(...objects);
    if (!key.parent) this.lights.add(key);
    key.castShadow = true;
    this.scene.background = setting.background;
    this.scene.fog = setting.fog;
    this.exposure = setting.exposure;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = this.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.add(this.lights);
    for (const p of this.parts) this.scene.add(p.group);
    // three.js restores its own state; without this the browser would never give the context back
    canvas.addEventListener('webglcontextlost', this.lost);
    canvas.addEventListener('webglcontextrestored', this.restored);
  }

  /**
   * Before the first picture: something of everything goes through the parts once, so that the graphics card has all programs
   * ready. Where it can, it builds them side by side, and nothing stops to build one when it is seen for the first time.
   */
  async prepare(): Promise<void> {
    const grid = Array.from({ length: COLS * ROWS }, (_, i) => [BOOK, SUGAR, INK][i] ?? EMPTY).join('');
    const nothing: Frame = { phase: 'card', t: 0, mission: 0, last: 0, lives: 0, foes: 0, grid: '0'.repeat(COLS * ROWS), tanks: [], shells: [], mines: [], events: [] };
    const all: Frame = {
      ...nothing, grid, tanks: [[1, -1, 5, 5, 0, 0, 0], [2, 0, 9, 5, 0, 0, 0], [6, KIND_IDS.indexOf('shield'), 12, 5, 0, 0, WARNING]], boxes: [[7, 11, 8]], shells: [[3, 7, 7, 0, 0]], mines: [[4, 8, 8, 0]],
      crew: [{ tank: 'sherman', team: TEAM_IDS[0]!, bot: false }], kit: [{ shots: 5, mines: 1, blast: 1, second: 'rocket', parts: { tracks: 1, gun: 2, loader: 3, second: 1, hull: 1, way: 'rockets' } }],
      rockets: [[5, 6, 7, 0, 0, 1]], lobs: [[8, 9, 9, 6, 6, 0.5, 1, 1.3, 100, 0]], aiming: [[1, 12, 9, 1.3, 0.5]], steering: [1], armoured: [1, 6],
    };
    this.crew = all.crew!;
    this.kit = all.kit;
    for (const p of this.parts) p.push(all, true);
    const view = this.fit();
    this.resize(view);
    applyView(this.camera, view, 0, 0);
    const moment = { frame: all, prev: all, k: 1, dt: 0, time: 0, poses: this.poses(all, all, 1) };
    for (const p of this.parts) p.update(moment);
    await this.renderer.compileAsync(this.scene, this.camera);
    // Once for real: the programs of the shadows, and pictures and shapes on their way to the card. Never seen.
    this.renderer.render(this.scene, this.camera);
    this.renderer.clear();
    this.crew = [];
    for (const p of this.parts) p.push(nothing, true);
    for (const p of this.parts) p.update({ ...moment, frame: nothing, prev: nothing, poses: [] });
  }

  push(f: Frame, now: number): void {
    // A new mission has a clean table, and so has every try. Only in a battle nobody has won it goes on with what lies there
    const was = this.next, other = !!was && (f.mission !== was.mission || (f.phase === 'finale' && was.phase !== 'finale') || (f.phase === 'card' && was.phase !== 'card' && (was.phase !== 'down' || !f.battle)));
    if (other) this.shake = this.tired = 0;
    this.crew = f.crew ?? [];
    this.kit = f.kit;
    const wait = now - this.at;
    if (wait > 0 && wait < 250) this.gap = lerp(this.gap, Math.max(16, wait), 0.15);
    this.prev = was && !other ? was : f;
    this.next = f;
    this.at = now;
    for (const p of this.parts) p.push(f, other);
  }

  /** From pixels of the page to the table, at the height where shells fly */
  toDesk(x: number, y: number): { x: number; y: number } {
    const view = this.fit(), box = this.canvas.getBoundingClientRect(), k = view.width / Math.max(1, box.width);
    const at = unproject(view, (x - box.left) * k, (y - box.top) * k, AIM_Y);
    return { x: at.x, y: at.z };
  }
  /** From the table to pixels of the page. toDesk is the way back at height 0.25. */
  toScreen(column: number, row: number, height = 0): { x: number; y: number } {
    const view = this.fit(), box = this.canvas.getBoundingClientRect(), k = Math.max(1, box.width) / view.width;
    const at = project(view, column, height, row);
    return { x: box.left + at.x * k, y: box.top + at.y * k };
  }
  /** Roughly how many CSS pixels one tile has in the middle of the table */
  tileSize(): number { const view = this.fit(); return view.focal / view.distance; }

  private fit(): View {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, e = this.room(), key = [w, h, e.left, e.right, e.top, e.bottom].join();
    if (!this.view || key !== this.viewKey) { this.view = fitView(w, h, e); this.viewKey = key; }
    return this.view;
  }

  private resize(view: View): void {
    const base = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(PIXELS / (view.width * view.height)));
    const ratio = this.pace.level >= FEWER_PIXELS ? Math.min(1, base * 0.75) : base, size = `${view.width} ${view.height} ${ratio}`;
    if (size === this.size) return;
    this.size = size;
    this.renderer.setDrawingBufferSize(view.width, view.height, ratio);
  }

  private poses(f: Frame, prev: Frame, k: number): Pose[] {
    const old = new Map(prev.tanks.map((t) => [t[0], t]));
    return f.tanks.map((t) => {
      const [id, who, , , , , flags] = t, o = old.get(id) ?? t, near = Math.hypot(o[2] - t[2], o[3] - t[3]) < 1.5 ? k : 1;
      const x = lerp(o[2], t[2], near), z = lerp(o[3], t[3], near);
      return { id, who, x, z, hull: turn(o[4], t[4], near), horn: turn(o[5], t[5], near), hidden: !!(flags & HIDDEN) };
    });
  }

  draw(now: number): void {
    const { next: f, prev } = this;
    if (!f || !prev) return;
    const view = this.fit();
    // Without new pictures (pause) everything holds still
    const held = now - this.at > 250, since = now - this.last, dt = held ? 0 : Math.max(0, Math.min(0.05, since / 1000)), time = (held ? this.at : now) / 1000;
    const k = Math.min(1, (now - this.at) / this.gap);
    this.last = now;
    if (this.pace.feed(held ? 0 : since, held || f.phase !== 'play')) this.cheaper(this.pace.level);
    this.resize(view);
    this.shake = Math.max(0, this.shake - dt);
    this.tired = Math.max(0, this.tired - dt * 0.6);
    const jolt = held ? 0 : this.shake * (view.focal / view.distance) * 0.35;
    applyView(this.camera, view, (Math.random() - 0.5) * jolt, (Math.random() - 0.5) * jolt);
    const moment = { frame: f, prev, k, dt, time, poses: this.poses(f, prev, k) };
    for (const p of this.parts) p.update(moment);
    this.renderer.render(this.scene, this.camera);
  }

  private cheaper(level: number): void {
    const shadow = (this.lamp as Light & { shadow: LightShadow }).shadow;
    if (level === ROUGH_SHADOWS) {
      shadow.mapSize.set(768, 768);
      shadow.map?.dispose();
      shadow.map = null;
    }
    if (level !== NO_SHADOWS) return;
    // Without the lamp casting, every program would be built anew: the shadows fade out and are not drawn again instead
    shadow.intensity = 0;
    shadow.autoUpdate = false;
  }

  private readonly lost = (e: Event): void => e.preventDefault();
  private readonly restored = (): void => {
    this.pace.again();
    // What the card held is gone, the shadows have to be drawn once more
    (this.lamp as Light & { shadow: LightShadow }).shadow.needsUpdate = true;
  };

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    this.canvas.removeEventListener('webglcontextrestored', this.restored);
    for (const p of this.parts) p.dispose();
    this.lights.traverse((o) => (o as Partial<Light>).dispose?.());
    this.renderer.dispose();
  }
}
