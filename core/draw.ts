/** Draws one frame of the game on a canvas: a desk at night, tin beetles with a key on their back, books, sugar and ink. No files, everything is painted here. */
import { KIND_IDS, KINDS, MINE, PLAYER, type KindId } from './content';
import { MAGAZINE_FADE, minesLeft, shotsLeft, type Frame, type TankFrame } from './frame';
import { BOOK, COLS, INK, ROWS, SUGAR } from './map';
import type { Event, EventName } from './world';

type G = CanvasRenderingContext2D;
/** Border of the desk in tiles, and how high books and sugar are */
const EDGE = 0.55, LIFT = 0.36;
const LINE = '#120f1c', TIN = '#c9ced6';
const COVERS = ['#8a3340', '#2e5c84', '#8c6a2a', '#3f6d4e', '#5d4a86', '#a04f2c'];
/** Pixels per tile of what stays on the desk */
const MARKS = 32;

/** Rounded corners: roundRect() is missing in old browsers */
function rr(g: G, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function oval(g: G, x: number, y: number, rx: number, ry: number, fill: string | null, line = 0, rot = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, 7);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (line) { g.lineWidth = line; g.strokeStyle = LINE; g.stroke(); }
}
/** f > 0 lighter, f < 0 darker */
export function tint(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16), to = f > 0 ? 255 : 0, k = Math.abs(f);
  return `rgb(${[16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - k) + to * k)).join(',')})`;
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const turn = (a: number, b: number, t: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const chance = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

// ---- what a player has left

/** Around a player: one place for every shell, clockwise from the top, and below it a bottle cap for every mine. They do not turn with
 * the beetle. flash: seconds that every place and then every cap still flashes. */
function magazine(g: G, x: number, y: number, color: string, shots: number, mines: number, flash: readonly number[]): void {
  const place = (Math.PI * 2) / PLAYER.most, r = 0.79, white = (i: number): number => Math.min(1, (flash[i] ?? 0) / MAGAZINE_FADE);
  const shine = (now: number): void => { if (!now) return; g.globalAlpha = now; g.strokeStyle = '#fff'; g.stroke(); g.globalAlpha = 1; };
  g.lineCap = 'butt';
  for (let i = 0; i < PLAYER.most; i++) {
    const now = white(i), full = i < shots, from = -Math.PI / 2 + i * place + 0.09, to = from + place - 0.18, wide = (full ? 0.12 : 0.085) + now * 0.06;
    g.beginPath(); g.arc(x, y, r, from - 0.03, to + 0.03); g.lineWidth = wide + 0.05; g.strokeStyle = LINE; g.stroke();
    g.beginPath(); g.arc(x, y, r, from, to); g.lineWidth = wide; g.strokeStyle = full ? color : tint(color, -0.65); g.stroke();
    shine(now);
  }
  for (let i = 0; i < PLAYER.mines; i++) {
    const now = white(PLAYER.most + i), full = i < mines, size = 0.14 * (1 + now * 0.35), cx = x + (i - (PLAYER.mines - 1) / 2) * 0.34, cy = y + 1.07;
    g.beginPath();
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, out = k % 2 ? size * 0.86 : size; g.lineTo(cx + Math.cos(a) * out, cy + Math.sin(a) * out); }
    g.closePath();
    if (full) { g.fillStyle = LINE; g.fill(); oval(g, cx, cy, size * 0.76, size * 0.76, '#e2452c'); oval(g, cx, cy, size * 0.34, size * 0.34, '#ffd9a0'); }
    g.beginPath(); g.arc(cx, cy, size * 0.72, 0, 7);
    if (!full) { g.lineWidth = 0.07; g.strokeStyle = LINE; g.stroke(); g.lineWidth = 0.035; g.strokeStyle = '#8a3327'; g.stroke(); }
    shine(now);
  }
}

// ---- beetles

interface Shape { rx: number; ry: number; /** Below the shell, turned with the body */ under?: (g: G, c: string) => void; /** On top of the shell */ over?: (g: G, c: string) => void; legs?: false }
const wing = (g: G, c: string, side: number, long: number, wide: number, a: number): void => { g.globalAlpha *= 0.85; oval(g, -0.12, side * 0.3, long, wide, c, 0.03, side * a); g.globalAlpha /= 0.85; };
const jaw = (g: G, side: number, size: number): void => {
  g.beginPath(); g.moveTo(0.36, side * 0.12); g.quadraticCurveTo(0.42 + size, side * 0.42, 0.5 + size, side * 0.06);
  g.lineWidth = 0.09; g.strokeStyle = LINE; g.stroke();
};
const stripes = (g: G, at: readonly number[], color: string): void => {
  g.strokeStyle = color; g.lineWidth = 0.08;
  for (const x of at) { const h = 0.33 * Math.sqrt(Math.max(0, 1 - (x / 0.46) ** 2)); g.beginPath(); g.moveTo(x, -h); g.lineTo(x, h); g.stroke(); }
};
const base = (g: G, corners: number, r: number, c: string): void => {
  g.beginPath();
  for (let i = 0; i < corners; i++) { const a = (i / corners) * Math.PI * 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fillStyle = c; g.fill(); g.lineWidth = 0.05; g.strokeStyle = LINE; g.stroke();
};
const SHAPES: Partial<Record<KindId | 'player', Shape>> & { crank: Shape } = {
  player: { rx: 0.45, ry: 0.37, over: (g) => { for (const [x, y] of [[-0.2, 0.18], [0.1, 0.22], [-0.2, -0.18], [0.1, -0.22]] as const) oval(g, x, y, 0.065, 0.065, LINE); } },
  tack: { rx: 0.34, ry: 0.34, legs: false, under: (g) => base(g, 24, 0.47, '#8d8578') },
  crank: { rx: 0.44, ry: 0.35, over: (g) => stripes(g, [0], LINE) },
  crumb: { rx: 0.4, ry: 0.4, over: (g) => { for (let i = 0; i < 5; i++) oval(g, Math.cos(i * 1.26) * 0.25, Math.sin(i * 1.26) * 0.25, 0.05, 0.05, '#fff3d6'); } },
  needle: { rx: 0.52, ry: 0.24 },
  trio: { rx: 0.43, ry: 0.36, over: (g) => stripes(g, [-0.24, -0.02, 0.2], '#ffd9d0') },
  prism: { rx: 0.31, ry: 0.31, legs: false, under: (g, c) => base(g, 6, 0.5, tint(c, -0.45)) },
  hornet: { rx: 0.48, ry: 0.29, under: (g) => { wing(g, '#e9f3ff', 1, 0.36, 0.14, 0.5); wing(g, '#e9f3ff', -1, 0.36, 0.14, 0.5); }, over: (g) => stripes(g, [-0.28, -0.08, 0.12], LINE) },
  moth: { rx: 0.4, ry: 0.2, under: (g, c) => { for (const s of [1, -1]) { wing(g, tint(c, -0.15), s, 0.4, 0.24, 0.7); oval(g, -0.2, s * 0.36, 0.08, 0.08, LINE); } } },
  stag: { rx: 0.47, ry: 0.38, under: (g) => { jaw(g, 1, 0.26); jaw(g, -1, 0.26); }, over: (g) => stripes(g, [-0.02], '#b89cff') },
};

/** One beetle around 0/0, in tiles. walked moves the legs, time the key. */
export function beetle(g: G, who: KindId | 'player', color: string, hull: number, horn: number, walked: number, time: number): void {
  const s = SHAPES[who] ?? SHAPES.crank;
  g.save();
  g.rotate(hull);
  if (s.legs !== false) {
    g.strokeStyle = LINE; g.lineWidth = 0.07; g.lineCap = 'round';
    for (const side of [1, -1])
      for (let i = 0; i < 3; i++) {
        const swing = Math.sin(walked * 9 + i * Math.PI + (side > 0 ? 0 : Math.PI)) * 0.1, x = 0.24 - i * 0.24;
        g.beginPath(); g.moveTo(x, side * s.ry * 0.6); g.lineTo(x + swing * 0.6, side * (s.ry + 0.1)); g.lineTo(x + swing + (1 - i) * 0.06, side * (s.ry + 0.19)); g.stroke();
      }
  }
  s.under?.(g, color);
  oval(g, s.rx * 0.86, 0, 0.15, 0.17, tint(color, -0.5), 0.045);
  for (const side of [1, -1]) oval(g, s.rx * 0.86 + 0.07, side * 0.09, 0.045, 0.045, '#fff');
  const shell = g.createRadialGradient(-0.08, -0.12, 0.03, 0, 0, 0.5);
  shell.addColorStop(0, tint(color, 0.5)); shell.addColorStop(0.35, color); shell.addColorStop(1, tint(color, -0.4));
  g.beginPath(); g.ellipse(0, 0, s.rx, s.ry, 0, 0, 7); g.fillStyle = shell; g.fill();
  g.lineWidth = 0.05; g.strokeStyle = LINE; g.stroke();
  g.lineWidth = 0.025; g.beginPath(); g.moveTo(-s.rx, 0); g.lineTo(s.rx * 0.7, 0); g.stroke();
  s.over?.(g, color);
  // The key turns while they are wound up, which is always
  const w = Math.abs(Math.cos(time * 3)) * 0.13 + 0.03;
  g.fillStyle = '#e6c15a'; g.strokeStyle = LINE; g.lineWidth = 0.03;
  g.fillRect(-s.rx - 0.1, -0.025, 0.14, 0.05);
  for (const side of [1, -1]) oval(g, -s.rx - 0.13, side * w, 0.055, w * 0.8, '#e6c15a', 0.03);
  g.restore();
  g.save();
  g.rotate(horn);
  rr(g, 0.05, -0.075, 0.6, 0.15, 0.04); g.fillStyle = tint(color, -0.15); g.fill(); g.lineWidth = 0.045; g.strokeStyle = LINE; g.stroke();
  rr(g, 0.55, -0.105, 0.13, 0.21, 0.04); g.fillStyle = TIN; g.fill(); g.stroke();
  oval(g, 0, 0, 0.19, 0.19, tint(color, 0.18), 0.045);
  oval(g, -0.05, -0.06, 0.06, 0.05, 'rgba(255,255,255,.65)');
  g.restore();
}

// ---- the desk

interface Box { c: number; r: number; w: number; h: number; what: number }
/** Puts tiles of the same kind together, so that five of them are one book. Sugar stays in cubes. */
function boxesOf(grid: string): Box[] {
  const used = new Set<number>(), out: Box[] = [], is = (c: number, r: number, what: number) => c < COLS && r < ROWS && Number(grid[r * COLS + c]) === what && !used.has(r * COLS + c);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const what = Number(grid[r * COLS + c]);
      if (!what || used.has(r * COLS + c)) continue;
      let w = 1, h = 1;
      if (what !== SUGAR) {
        while (is(c + w, r, what)) w++;
        const row = () => Array.from({ length: w }, (_, i) => is(c + i, r + h, what)).every(Boolean);
        while (row()) h++;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) used.add((r + y) * COLS + c + x);
      out.push({ c, r, w, h, what });
    }
  return out;
}
function book(g: G, b: Box): void {
  const color = COVERS[(b.c * 3 + b.r * 5 + b.w) % COVERS.length]!, { c, r, w, h } = b, m = 0.04;
  rr(g, c + m, r + h - LIFT - 0.1, w - 2 * m, LIFT + 0.08, 0.06); g.fillStyle = tint(color, -0.45); g.fill();
  g.fillStyle = '#e9dfc6'; g.fillRect(c + 0.1, r + h - LIFT + 0.03, w - 0.2, LIFT - 0.14);
  g.fillStyle = 'rgba(90,70,50,.35)'; for (let i = 0; i < 3; i++) g.fillRect(c + 0.1, r + h - LIFT + 0.07 + i * 0.065, w - 0.2, 0.018);
  rr(g, c + m, r - LIFT + m, w - 2 * m, h - m, 0.08);
  const top = g.createLinearGradient(c, r - LIFT, c + w, r + h); top.addColorStop(0, tint(color, 0.16)); top.addColorStop(1, tint(color, -0.12));
  g.fillStyle = top; g.fill(); g.lineWidth = 0.04; g.strokeStyle = LINE; g.stroke();
  rr(g, c + 0.16, r - LIFT + 0.16, w - 0.32, h - 0.32, 0.05); g.lineWidth = 0.03; g.strokeStyle = 'rgba(255,226,150,.55)'; g.stroke();
  const long = w >= h, cx = c + w / 2, cy = r + h / 2 - LIFT, l = Math.min(1.2, Math.max(w, h) * 0.4);
  g.fillStyle = 'rgba(255,226,150,.7)';
  for (const o of [-0.09, 0.05]) { if (long) g.fillRect(cx - l / 2, cy + o, o > 0 ? l * 0.7 : l, 0.05); else g.fillRect(cx + o, cy - l / 2, 0.05, o > 0 ? l * 0.7 : l); }
}
function sugar(g: G, { c, r }: Box): void {
  const m = 0.05;
  rr(g, c + m, r + 1 - LIFT - 0.1, 1 - 2 * m, LIFT + 0.07, 0.07); g.fillStyle = '#a9b4cc'; g.fill();
  rr(g, c + m, r - LIFT + m, 1 - 2 * m, 1 - m, 0.1); g.fillStyle = '#f4f6fb'; g.fill(); g.lineWidth = 0.035; g.strokeStyle = '#6f7a94'; g.stroke();
  for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#d5dcea' : '#fff'; g.fillRect(c + 0.15 + chance(c * 9 + r * 31 + i) * 0.68, r - LIFT + 0.15 + chance(c * 17 + r * 7 + i) * 0.7, 0.06, 0.06); }
}
function ink(g: G, b: Box): void {
  const dark = '#0b1030', rim = 'rgba(127,149,255,.55)', edge: [number, number, number][] = [];
  const round = 2 * (b.w + b.h) * 2;
  for (let i = 0; i < round; i++) {
    const at = (i / round) * 2 * (b.w + b.h);
    const [x, y] = at < b.w ? [at, 0] : at < b.w + b.h ? [b.w, at - b.w] : at < 2 * b.w + b.h ? [2 * b.w + b.h - at, b.h] : [0, 2 * (b.w + b.h) - at];
    const r = 0.14 + chance(i * 7 + b.c * 3 + b.r) * 0.14;
    edge.push([b.c + Math.min(b.w - 0.2, Math.max(0.2, x)), b.r + Math.min(b.h - 0.2, Math.max(0.2, y)), r]);
  }
  // First the wet rim all around, then the middle covers its inner half
  for (const [x, y, r] of edge) oval(g, x, y, r + 0.05, r + 0.05, rim);
  for (const [x, y, r] of edge) oval(g, x, y, r, r, dark);
  rr(g, b.c + 0.1, b.r + 0.1, b.w - 0.2, b.h - 0.2, 0.3); g.fillStyle = dark; g.fill();
  for (let i = 0; i < 5; i++) {
    const side = i % 2 ? -0.3 : b.w + 0.3, y = b.r + chance(i * 11 + b.c) * b.h;
    oval(g, b.c + side + (chance(i * 5 + b.r) - 0.5) * 0.2, y, 0.05 + chance(i) * 0.05, 0.05 + chance(i + 3) * 0.04, dark);
  }
  // The lamp in the wet ink
  g.beginPath(); g.arc(b.c + 0.62, b.r + 0.62, 0.34, Math.PI * 1.05, Math.PI * 1.6); g.lineWidth = 0.09; g.lineCap = 'round'; g.strokeStyle = 'rgba(160,180,255,.55)'; g.stroke();
  oval(g, b.c + 0.82, b.r + 0.3, 0.045, 0.045, 'rgba(160,180,255,.55)');
}
function mat(g: G): void {
  const e = EDGE;
  rr(g, -e, -e, COLS + 2 * e, ROWS + 2 * e, 0.4); g.fillStyle = '#c7b98f'; g.fill(); g.lineWidth = 0.08; g.strokeStyle = LINE; g.stroke();
  g.fillStyle = '#3a3226';
  for (let i = 0; i <= COLS * 2; i++) { const l = i % 2 ? 0.12 : 0.24; g.fillRect(i / 2 - 0.015, -e + 0.06, 0.03, l); g.fillRect(i / 2 - 0.015, ROWS + e - 0.06 - l, 0.03, l); }
  for (let i = 0; i <= ROWS * 2; i++) { const l = i % 2 ? 0.12 : 0.24; g.fillRect(-e + 0.06, i / 2 - 0.015, l, 0.03); g.fillRect(COLS + e - 0.06 - l, i / 2 - 0.015, l, 0.03); }
  g.fillStyle = '#23655f'; g.fillRect(0, 0, COLS, ROWS);
  g.fillStyle = 'rgba(255,255,255,.035)'; for (let r = 0; r < ROWS; r++) for (let c = r % 2; c < COLS; c += 2) g.fillRect(c, r, 1, 1);
  g.strokeStyle = 'rgba(190,240,225,.16)'; g.lineWidth = 0.025;
  g.beginPath(); for (let c = 0; c <= COLS; c++) { g.moveTo(c, 0); g.lineTo(c, ROWS); } for (let r = 0; r <= ROWS; r++) { g.moveTo(0, r); g.lineTo(COLS, r); } g.stroke();
  g.strokeStyle = 'rgba(190,240,225,.28)'; g.lineWidth = 0.04;
  g.beginPath(); g.arc(COLS / 2, ROWS / 2, 5, 0, 7); g.moveTo(0, 0); g.lineTo(ROWS, ROWS); g.moveTo(COLS, 0); g.lineTo(COLS - ROWS, ROWS); g.stroke();
  g.lineWidth = 0.1; g.strokeStyle = 'rgba(0,0,0,.45)'; g.strokeRect(0, 0, COLS, ROWS);
}

// ---- everything together

interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; grow: number; color: string; glow: boolean }
export interface Room { left: number; right: number; top: number; bottom: number }

export class Stage {
  private readonly g: G;
  private readonly marks = document.createElement('canvas');
  private readonly m: G;
  private readonly desk = document.createElement('canvas');
  private prev: Frame | null = null;
  private next: Frame | null = null;
  private at = 0;
  private gap = 1000 / 60;
  private last = 0;
  private bits: Bit[] = [];
  private shake = 0;
  private grid = '';
  private boxes: Box[] = [];
  /** Books and sugar, painted once: the picture, where it goes in pixels, and how far down it reaches in tiles */
  private sprites: { image: HTMLCanvasElement; x: number; y: number; foot: number }[] = [];
  private rings: { x: number; y: number; t: number }[] = [];
  private scale = 0;
  /** The desk with everything that stays on it */
  private readonly under: G;
  private ox = 0;
  private oy = 0;
  private walked = new Map<number, { d: number; x: number; y: number; mark: number }>();
  /** By player: shells and mines left as last drawn, and the seconds every place and cap still flashes */
  private magazines = new Map<number, { shots: number; mines: number; flash: number[] }>();
  /** Seats whose aim is shown as a dotted line, all if it is null */
  aims: ReadonlySet<number> | null = null;

  /** colors: of the players by seat. room: pixels at the edges that belong to something else. */
  constructor(private readonly canvas: HTMLCanvasElement, public colors: readonly string[], public room: () => Room = () => ({ left: 0, right: 0, top: 0, bottom: 0 })) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.under = this.desk.getContext('2d', { alpha: false })!;
    this.marks.width = COLS * MARKS; this.marks.height = ROWS * MARKS;
    this.m = this.marks.getContext('2d')!;
  }

  push(f: Frame, now: number): void {
    // A new desk is a clean one. After a beetle is down the same desk goes on, with what lies on it
    const was = this.next, other = !!was && (f.mission !== was.mission || (f.phase === 'card' && was.phase !== 'card' && was.phase !== 'down'));
    if (other) { this.m.clearRect(0, 0, this.marks.width, this.marks.height); this.walked.clear(); this.magazines.clear(); this.bits = []; this.rings = []; this.grid = ''; }
    const wait = now - this.at;
    if (wait > 0 && wait < 250) this.gap = lerp(this.gap, Math.max(16, wait), 0.15);
    this.prev = was && !other ? was : f;
    this.next = f;
    this.at = now;
    for (const e of f.events) this.happen(e, f);
  }
  /** From pixels of the page to the desk */
  toDesk(x: number, y: number): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect(), k = this.canvas.width / Math.max(1, box.width);
    return { x: ((x - box.left) * k - this.ox) / this.scale, y: ((y - box.top) * k - this.oy) / this.scale };
  }

  private colorOf(who: number): string { return who < 0 ? this.colors[(-1 - who) % this.colors.length]! : KINDS[KIND_IDS[who]!].color; }
  private spray(n: number, x: number, y: number, o: { speed: number; life: number; size: number; colors: readonly string[]; grow?: number; glow?: boolean }): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, v = o.speed * (0.3 + Math.random() * 0.7), life = o.life * (0.6 + Math.random() * 0.4);
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: o.size * (0.6 + Math.random() * 0.6), grow: o.grow ?? 0, color: o.colors[i % o.colors.length]!, glow: !!o.glow });
    }
  }
  private happen([name, x, y, id]: Event, f: Frame): void {
    const smoke = ['#d9dde6', '#aeb4c2'], fire = ['#fff2b0', '#ffb43c', '#ff6a2a'];
    const show: Partial<Record<EventName, () => void>> = {
      shot: () => this.spray(5, x, y, { speed: 1.2, life: 0.3, size: 0.12, colors: smoke, grow: 0.3 }),
      dart: () => this.spray(9, x, y, { speed: 2, life: 0.25, size: 0.13, colors: fire, glow: true }),
      bounce: () => this.spray(6, x, y, { speed: 3, life: 0.2, size: 0.06, colors: ['#fff6c8'], glow: true }),
      puff: () => this.spray(9, x, y, { speed: 1.6, life: 0.35, size: 0.13, colors: smoke, grow: 0.4 }),
      crumble: () => this.spray(12, x, y, { speed: 3, life: 0.6, size: 0.12, colors: ['#fff', '#d5dcea'] }),
      boom: () => { this.shake = 0.35; this.rings.push({ x, y, t: 0 }); this.spray(40, x, y, { speed: 6, life: 0.5, size: 0.4, colors: fire, grow: 0.5, glow: true }); this.spray(20, x, y, { speed: 3, life: 0.9, size: 0.35, colors: smoke, grow: 0.7 }); this.soot(x, y); },
      dead: () => {
        const was = [...(this.prev?.tanks ?? []), ...f.tanks].find((t) => t[0] === id), color = was ? this.colorOf(was[1]) : TIN;
        this.shake = 0.25;
        this.spray(22, x, y, { speed: 5, life: 0.45, size: 0.28, colors: fire, grow: 0.3, glow: true });
        this.spray(16, x, y, { speed: 5, life: 0.8, size: 0.13, colors: [color, TIN, '#e6c15a'] });
        this.spring(x, y, color);
      },
    };
    show[name]?.();
  }
  /** Paints in tiles onto what stays: kept for the next time the desk is painted, and at once onto the one that is shown */
  private stain(paint: (g: G) => void): void {
    for (const [g, s, x, y] of [[this.m, MARKS, 0, 0], [this.under, this.scale, this.ox, this.oy]] as const) {
      if (!s) continue;
      g.save(); g.setTransform(s, 0, 0, s, x, y); paint(g); g.restore();
    }
  }
  /** What is left of a beetle: a spring in its colour */
  private spring(x: number, y: number, color: string): void {
    const turned = Math.random() * 7;
    this.stain((g) => {
      g.translate(x, y); g.rotate(turned); g.lineCap = 'round';
      for (const [w, c] of [[0.15, LINE], [0.08, color]] as const) {
        g.beginPath();
        for (let i = 0; i <= 60; i++) { const a = i * 0.33, r = 0.06 + i * 0.0068; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        g.lineTo(0.62, 0.3); g.lineWidth = w; g.strokeStyle = c; g.stroke();
      }
    });
  }
  private soot(x: number, y: number): void {
    this.stain((g) => {
      const k = g.createRadialGradient(x, y, 0, x, y, 1.5);
      k.addColorStop(0, 'rgba(10,8,14,.55)'); k.addColorStop(1, 'rgba(10,8,14,0)');
      g.fillStyle = k; g.fillRect(x - 1.5, y - 1.5, 3, 3);
    });
  }
  /** Little feet leave little marks */
  private walk(t: TankFrame, x: number, y: number, hull: number): number {
    let s = this.walked.get(t[0]);
    if (!s) this.walked.set(t[0], (s = { d: 0, x, y, mark: 0 }));
    const d = Math.hypot(x - s.x, y - s.y);
    s.x = x; s.y = y;
    if (d > 1) return s.d;
    s.d += d;
    if (s.d - s.mark > 0.2) {
      s.mark = s.d;
      this.stain((g) => {
        g.fillStyle = 'rgba(8,24,26,.17)';
        for (const side of [1, -1]) { const a = hull + (side * Math.PI) / 2; g.fillRect(x + Math.cos(a) * 0.36 - 0.035, y + Math.sin(a) * 0.36 - 0.035, 0.07, 0.07); }
      });
    }
    return s.d;
  }

  private fit(f: Frame): void {
    const c = this.canvas, k = Math.min(2, window.devicePixelRatio || 1), w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k);
    const resized = c.width !== w || c.height !== h;
    if (resized) { c.width = w; c.height = h; }
    const e = this.room(), tall = ROWS + 2 * EDGE + 0.2, wide = COLS + 2 * EDGE + 0.2;
    const s = Math.max(1, Math.min((w - (e.left + e.right) * k) / wide, (h - (e.top + e.bottom) * k) / tall));
    this.ox = e.left * k + (w - (e.left + e.right) * k - COLS * s) / 2;
    this.oy = e.top * k + (h - (e.top + e.bottom) * k - ROWS * s) / 2;
    if (!resized && s === this.scale && f.grid === this.grid) return;
    if (f.grid !== this.grid) this.boxes = boxesOf(f.grid);
    this.grid = f.grid; this.scale = s;
    this.desk.width = Math.max(1, w); this.desk.height = Math.max(1, h);
    const g = this.under;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const room = g.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, w * 0.7);
    room.addColorStop(0, '#2b2138'); room.addColorStop(1, '#0d0a15');
    g.fillStyle = room; g.fillRect(0, 0, w, h);
    g.translate(this.ox, this.oy); g.scale(s, s);
    mat(g);
    for (const b of this.boxes) {
      if (b.what === INK) { ink(g, b); continue; }
      g.fillStyle = 'rgba(0,0,0,.32)'; rr(g, b.c + 0.12, b.r + 0.1, b.w + 0.06, b.h + 0.04, 0.1); g.fill();
    }
    g.drawImage(this.marks, 0, 0, COLS, ROWS);
    // The lamp stands above the middle, the corners stay dark. It lights the desk, what moves on it stays clear
    g.setTransform(1, 0, 0, 1, 0, 0);
    const lx = this.ox + COLS * s * 0.5, ly = this.oy + ROWS * s * 0.42, lamp = g.createRadialGradient(lx, ly, s * 4, lx, ly, s * 15);
    lamp.addColorStop(0, 'rgba(255,214,140,.10)'); lamp.addColorStop(0.45, 'rgba(60,40,60,.10)'); lamp.addColorStop(1, 'rgba(8,5,22,.62)');
    g.fillStyle = lamp; g.fillRect(0, 0, w, h);
    this.sprites = this.boxes.filter((b) => b.what !== INK).map((b) => this.sprite(b));
  }
  private sprite(b: Box): { image: HTMLCanvasElement; x: number; y: number; foot: number } {
    const s = this.scale, x = Math.round(this.ox + (b.c - 0.1) * s), y = Math.round(this.oy + (b.r - LIFT - 0.1) * s), image = document.createElement('canvas');
    image.width = Math.ceil((b.w + 0.2) * s) + 1; image.height = Math.ceil((b.h + LIFT + 0.2) * s) + 1;
    const g = image.getContext('2d')!;
    g.setTransform(s, 0, 0, s, this.ox - x, this.oy - y);
    (b.what === BOOK ? book : sugar)(g, b);
    return { image, x, y, foot: b.r + b.h };
  }

  draw(now: number): void {
    const { g, next: f, prev } = this;
    if (!f || !prev) return;
    this.fit(f);
    // Without new pictures (pause) everything holds still
    const held = now - this.at > 250, dt = held ? 0 : Math.max(0, Math.min(0.05, (now - this.last) / 1000)), time = (held ? this.at : now) / 1000;
    const k = Math.min(1, (now - this.at) / this.gap), s = this.scale;
    this.last = now;
    this.shake = Math.max(0, this.shake - dt);
    const jolt = held ? 0 : this.shake * s * 0.35, jx = Math.round((Math.random() - 0.5) * jolt), jy = Math.round((Math.random() - 0.5) * jolt);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.desk, jx, jy);
    g.setTransform(s, 0, 0, s, this.ox + jx, this.oy + jy);

    const old = new Map(prev.tanks.map((t) => [t[0], t]));
    const tanks = f.tanks.map((t) => { const o = old.get(t[0]) ?? t, near = Math.hypot(o[2] - t[2], o[3] - t[3]) < 1.5 ? k : 1; return { t, x: lerp(o[2], t[2], near), y: lerp(o[3], t[3], near), hull: turn(o[4], t[4], near), horn: turn(o[5], t[5], near) }; });
    this.drawMines(f, time);
    for (const { x, y, t } of tanks) {
      if (t[6]) continue;
      oval(g, x + 0.08, y + 0.12, 0.5, 0.43, 'rgba(0,0,0,.35)');
    }
    this.drawAims(tanks);

    const things: [number, () => void][] = this.sprites.map((p): [number, () => void] => [p.foot, () => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(p.image, p.x + jx, p.y + jy); g.restore(); }]);
    for (const { t, x, y, hull, horn } of tanks) {
      const walked = this.walk(t, x, y, hull);
      if (t[6]) continue;
      things.push([y, () => { g.save(); g.translate(x, y); g.scale(1.12, 1.12); beetle(g, t[1] < 0 ? 'player' : KIND_IDS[t[1]]!, this.colorOf(t[1]), hull, horn, walked, time + t[0]); g.restore(); }]);
    }
    for (const [, show] of things.sort((a, b) => a[0] - b[0])) show();
    // Over books and sugar: what is left can always be counted
    this.drawMagazines(tanks, dt);
    this.drawShells(f, prev, k, dt);
    this.drawBits(dt);
    this.drawRings(dt);
  }

  /** How far an explosion has reached */
  private drawRings(dt: number): void {
    const { g } = this;
    this.rings = this.rings.filter((r) => (r.t += dt) < 0.4);
    for (const r of this.rings) {
      const out = 1 - (1 - r.t / 0.4) ** 3;
      g.beginPath(); g.arc(r.x, r.y, MINE.blast * out, 0, 7);
      g.globalAlpha = 1 - r.t / 0.4;
      g.fillStyle = 'rgba(255,180,60,.22)'; g.fill();
      g.lineWidth = 0.14; g.strokeStyle = '#ffe9a8'; g.stroke();
    }
    g.globalAlpha = 1;
  }

  private drawMagazines(tanks: readonly { t: TankFrame; x: number; y: number }[], dt: number): void {
    for (const { t, x, y } of tanks) {
      if (t[1] >= 0 || t[6]) continue;
      const shots = shotsLeft(t), mines = minesLeft(t), m = this.magazines.get(t[0]) ?? { shots, mines, flash: new Array<number>(PLAYER.most + PLAYER.mines).fill(0) };
      this.magazines.set(t[0], m);
      for (let i = Math.min(shots, m.shots); i < Math.max(shots, m.shots); i++) m.flash[i] = MAGAZINE_FADE + dt;
      for (let i = Math.min(mines, m.mines); i < Math.max(mines, m.mines); i++) m.flash[PLAYER.most + i] = MAGAZINE_FADE + dt;
      m.shots = shots;
      m.mines = mines;
      for (let i = 0; i < m.flash.length; i++) m.flash[i] = Math.max(0, m.flash[i]! - dt);
      magazine(this.g, x, y, this.colorOf(t[1]), shots, mines, m.flash);
    }
  }
  private drawAims(tanks: readonly { t: TankFrame; x: number; y: number; horn: number }[]): void {
    const { g } = this;
    for (const { t, x, y, horn } of tanks) {
      const seat = -1 - t[1];
      if (t[1] >= 0 || (this.aims && !this.aims.has(seat))) continue;
      g.fillStyle = this.colorOf(t[1]);
      for (let i = 0; i < 9; i++) { g.globalAlpha = 0.75 - i * 0.075; const d = 1 + i * 0.42; g.beginPath(); g.arc(x + Math.cos(horn) * d, y + Math.sin(horn) * d, 0.055, 0, 7); g.fill(); }
      g.globalAlpha = 1;
    }
  }
  private drawMines(f: Frame, time: number): void {
    const { g } = this;
    for (const [, x, y, flash] of f.mines) {
      const on = flash && Math.sin(time * 26) > 0;
      // A bottle cap with something in it
      oval(g, x + 0.05, y + 0.07, 0.29, 0.27, 'rgba(0,0,0,.35)');
      for (let i = 0; i < 14; i++) oval(g, x + Math.cos(i * 0.449) * 0.25, y + Math.sin(i * 0.449) * 0.25, 0.055, 0.055, on ? '#ff5b3a' : '#a33a2c');
      oval(g, x, y, 0.23, 0.23, on ? '#fff0c4' : '#d8452e', 0.035);
      oval(g, x, y, 0.09, 0.09, on ? '#ff5b3a' : '#ffd9a0');
    }
  }
  private drawShells(f: Frame, prev: Frame, k: number, dt: number): void {
    const { g } = this, old = new Map(prev.shells.map((s) => [s[0], s]));
    for (const s of f.shells) {
      const o = old.get(s[0]) ?? s, x = lerp(o[1], s[1], k), y = lerp(o[2], s[2], k), dart = s[4] > 0, large = s[4] === 2 ? 1.5 : 0.85;
      if (Math.random() < dt * (dart ? 70 : 25)) this.bits.push({ x: x - Math.cos(s[3]) * 0.15, y: y - Math.sin(s[3]) * 0.15, vx: 0, vy: 0, life: 0.35, max: 0.35, size: dart ? 0.13 * large : 0.08, grow: 0.25, color: dart ? '#ff9a3c' : '#c9ced6', glow: dart });
      g.save();
      g.translate(x, y); g.rotate(s[3]);
      if (dart) { g.scale(large, large); oval(g, -0.2, 0, 0.2, 0.06, '#ffb43c'); g.beginPath(); g.moveTo(0.24, 0); g.lineTo(-0.14, 0.1); g.lineTo(-0.14, -0.1); g.closePath(); g.fillStyle = large > 1 ? '#d2261a' : '#fff2d0'; g.fill(); g.lineWidth = 0.035; g.strokeStyle = LINE; g.stroke(); }
      else { oval(g, 0, 0, 0.17, 0.11, '#eef1f6', 0.04); oval(g, 0.02, -0.03, 0.08, 0.03, '#fff'); }
      g.restore();
    }
  }
  private drawBits(dt: number): void {
    const { g } = this;
    this.bits = this.bits.filter((b) => (b.life -= dt) > 0);
    for (const b of this.bits) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 1 - 3 * dt; b.vy *= 1 - 3 * dt; b.size += b.grow * dt;
      g.globalAlpha = Math.min(1, (b.life / b.max) * 1.2) * (!b.grow ? 1 : b.glow ? 0.7 : 0.5);
      g.globalCompositeOperation = b.glow ? 'lighter' : 'source-over';
      g.beginPath(); g.arc(b.x, b.y, b.size, 0, 7); g.fillStyle = b.color; g.fill();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}
