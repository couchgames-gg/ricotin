/**
 * The 3D picture with the public surface of Stage in core/draw.ts: a desk at night under one lamp. The parts (desk, beetles,
 * effects) bring the models, this brings the camera, the light and the moments between two frames.
 */
import { BasicShadowMap, Color, HemisphereLight, Mesh, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, SpotLight, WebGLRenderer, type Material } from 'three';
import type { Room } from '../core/draw';
import type { Frame } from '../core/frame';
import { COLS, ROWS } from '../core/map';
import { createBeetles } from './beetles';
import { AIM_Y, applyView, fitView, project, unproject, type View } from './camera';
import { createDesk } from './desk';
import { createEffects } from './effects';
import type { Around, Part, Pose } from './parts';

/** At most so many real pixels */
const PIXELS = 2560 * 1440;
/** A picture that takes longer than this, in ms, is too slow */
const SLOW = 24;
/** Pictures that are measured at a time, and how many at the start and after a step do not count */
const SAMPLES = 90, SETTLE = 60;
/** What gets cheaper, step by step. There is no way back up. */
const FULL = 0, FEWER_PIXELS = 1, ROUGH_SHADOWS = 2, NO_SHADOWS = 3;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const turn = (a: number, b: number, t: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class Stage3D {
  /** Seats whose aim is shown as a dotted line, all if it is null */
  aims: ReadonlySet<number> | null = null;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly lamp = new SpotLight('#ffdca8', 2.9, 0, Math.PI / 3, 0.75, 0);
  private readonly parts: Part[];
  private prev: Frame | null = null;
  private next: Frame | null = null;
  private at = 0;
  private gap = 1000 / 60;
  private last = 0;
  private shake = 0;
  private walked = new Map<number, { d: number; x: number; y: number }>();
  private view: View | null = null;
  private viewKey = '';
  private size = '';
  private level = FULL;
  private samples: number[] = [];
  private skip = SETTLE;
  private slow = 0;
  /** The median before the last step, to see whether it has helped */
  private before = 0;
  private settled = false;

  /** colors: of the players by seat. room: pixels at the edges that belong to something else. */
  constructor(private readonly canvas: HTMLCanvasElement, public colors: readonly string[], public room: () => Room = () => ({ left: 0, right: 0, top: 0, bottom: 0 })) {
    const around: Around = {
      colors: () => this.colors,
      aims: () => this.aims,
      shake: (seconds) => { this.shake = Math.max(this.shake, seconds); },
      low: () => this.level >= NO_SHADOWS,
    };
    // The parts come first: if one of them fails, the canvas has not been touched yet
    this.parts = [createDesk, createBeetles, createEffects].map((make) => make(around));
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color('#17111f');
    this.light();
    for (const p of this.parts) this.scene.add(p.group);
    // three.js restores its own state; without this the browser would never give the context back
    canvas.addEventListener('webglcontextlost', this.lost);
    canvas.addEventListener('webglcontextrestored', this.restored);
  }

  private light(): void {
    const { lamp } = this, s = lamp.shadow;
    lamp.position.set(COLS / 2 - 3, 16, ROWS / 2 - 3);
    lamp.target.position.set(COLS / 2, 0, ROWS / 2);
    lamp.castShadow = true;
    s.mapSize.set(2048, 2048);
    // The shadow map only covers the desk, not the whole cone of the lamp
    s.focus = 0.82; s.radius = 3; s.bias = -0.0004; s.normalBias = 0.02;
    s.camera.near = 8; s.camera.far = 40;
    this.scene.add(lamp, lamp.target, new HemisphereLight('#93a6ff', '#3a2b40', 1.15));
  }

  push(f: Frame, now: number): void {
    // A new desk is a clean one. After a beetle is down the same desk goes on, with what lies on it
    const was = this.next, other = !!was && (f.mission !== was.mission || (f.phase === 'card' && was.phase !== 'card' && was.phase !== 'down'));
    if (other) { this.walked.clear(); this.shake = 0; }
    const wait = now - this.at;
    if (wait > 0 && wait < 250) this.gap = lerp(this.gap, Math.max(16, wait), 0.15);
    this.prev = was && !other ? was : f;
    this.next = f;
    this.at = now;
    for (const p of this.parts) p.push(f, other);
  }

  /** From pixels of the page to the desk, at the height where shells fly */
  toDesk(x: number, y: number): { x: number; y: number } {
    const view = this.fit(), box = this.canvas.getBoundingClientRect(), k = view.width / Math.max(1, box.width);
    const at = unproject(view, (x - box.left) * k, (y - box.top) * k, AIM_Y);
    return { x: at.x, y: at.z };
  }
  /** From the desk to pixels of the page. toDesk is the way back at height 0.25. */
  toScreen(column: number, row: number, height = 0): { x: number; y: number } {
    const view = this.fit(), box = this.canvas.getBoundingClientRect(), k = Math.max(1, box.width) / view.width;
    const at = project(view, column, height, row);
    return { x: box.left + at.x * k, y: box.top + at.y * k };
  }
  /** Roughly how many CSS pixels one tile has in the middle of the desk */
  tileSize(): number { const view = this.fit(); return view.focal / view.distance; }

  private fit(): View {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, e = this.room(), key = [w, h, e.left, e.right, e.top, e.bottom].join();
    if (!this.view || key !== this.viewKey) { this.view = fitView(w, h, e); this.viewKey = key; }
    return this.view;
  }

  private resize(view: View): void {
    const base = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(PIXELS / (view.width * view.height)));
    const ratio = this.level >= FEWER_PIXELS ? Math.min(1, base * 0.75) : base, size = `${view.width} ${view.height} ${ratio}`;
    if (size === this.size) return;
    this.size = size;
    this.renderer.setDrawingBufferSize(view.width, view.height, ratio);
  }

  private poses(f: Frame, prev: Frame, k: number): Pose[] {
    const old = new Map(prev.tanks.map((t) => [t[0], t]));
    return f.tanks.map((t) => {
      const [id, who, , , , , flags] = t, o = old.get(id) ?? t, near = Math.hypot(o[2] - t[2], o[3] - t[3]) < 1.5 ? k : 1;
      const x = lerp(o[2], t[2], near), z = lerp(o[3], t[3], near);
      let way = this.walked.get(id);
      if (!way) this.walked.set(id, (way = { d: 0, x, y: z }));
      const d = Math.hypot(x - way.x, z - way.y);
      way.x = x; way.y = z;
      if (d <= 1) way.d += d;
      return { id, who, x, z, hull: turn(o[4], t[4], near), horn: turn(o[5], t[5], near), walked: way.d, hidden: flags === 1 };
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
    if (!held) this.measure(since);
    this.resize(view);
    this.shake = Math.max(0, this.shake - dt);
    const jolt = held ? 0 : this.shake * (view.focal / view.distance) * 0.35;
    applyView(this.camera, view, (Math.random() - 0.5) * jolt, (Math.random() - 0.5) * jolt);
    const moment = { frame: f, prev, k, dt, time, poses: this.poses(f, prev, k) };
    for (const p of this.parts) p.update(moment);
    this.renderer.render(this.scene, this.camera);
  }

  /** Watches the time between two pictures and makes them cheaper when it stays too long */
  private measure(ms: number): void {
    if (this.settled || ms <= 0 || ms > 250) return;
    if (this.skip > 0) { this.skip--; return; }
    if (this.samples.push(ms) < SAMPLES) return;
    const median = this.samples.sort((a, b) => a - b)[SAMPLES >> 1]!;
    this.samples = [];
    this.slow = median > SLOW ? this.slow + 1 : 0;
    if (this.slow < 2) return;
    // A screen that only shows 30 pictures a second looks slow and stays so: then nothing else is given up
    if (this.level > FULL && median < 36 && Math.abs(median - this.before) < 1.5) { this.settled = true; return; }
    this.before = median;
    this.slow = 0;
    this.skip = SETTLE;
    this.step(this.level + 1);
  }
  private step(level: number): void {
    this.level = level;
    this.settled = level >= NO_SHADOWS;
    const { shadow } = this.lamp;
    if (level === ROUGH_SHADOWS) {
      shadow.mapSize.set(1024, 1024);
      shadow.map?.dispose();
      shadow.map = null;
      this.renderer.shadowMap.type = BasicShadowMap;
      this.scene.traverse((o) => { if (o instanceof Mesh) for (const m of ([] as Material[]).concat(o.material)) m.needsUpdate = true; });
    }
    if (level >= NO_SHADOWS) this.lamp.castShadow = false;
  }

  private readonly lost = (e: Event): void => e.preventDefault();
  private readonly restored = (): void => { this.samples = []; this.skip = SETTLE; this.slow = 0; };

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    this.canvas.removeEventListener('webglcontextrestored', this.restored);
    for (const p of this.parts) p.dispose();
    this.lamp.dispose();
    this.renderer.dispose();
  }
}
