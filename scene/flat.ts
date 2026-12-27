/**
 * The flat picture, for browsers without WebGL 2 and for those who like it better: the same strategy table seen from straight
 * above, with the same map and simple tanks. What does not move is painted once.
 */
import { ARMOUR_FRONT, KIND_IDS, MINE, ROCKET } from '../core/content';
import { kitOf, loadedOf, minesLeft, shotsLeft, MAGAZINE_FADE, type Frame, type TankFrame } from '../core/frame';
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { TANK_OF, type Crew, type TankId } from '../core/roster';
import { drawFlag } from '../look/flags';
import { LOAD, MISSILE, placeAngle, UPRIGHT, warning } from '../look/plain';
import { EDGE, type Room } from './parts';

type G = CanvasRenderingContext2D;

/** Outline of a tank from above, in tiles: length and width of the hull, the turret (length, width, where it sits), the gun beyond it */
interface Outline { long: number; wide: number; turret: readonly [long: number, wide: number, at: number]; round: number; gun: number; thick: number; paint: string }
const OUTLINES: Record<TankId, Outline> = {
  sherman: { long: 0.72, wide: 0.46, turret: [0.34, 0.3, 0.02], round: 0.15, gun: 0.3, thick: 0.07, paint: '#6b5126' },
  t34: { long: 0.76, wide: 0.5, turret: [0.34, 0.28, 0.1], round: 0.1, gun: 0.36, thick: 0.065, paint: '#29633a' },
  tiger: { long: 0.86, wide: 0.56, turret: [0.4, 0.36, 0], round: 0.14, gun: 0.46, thick: 0.08, paint: '#59616c' },
  panzer3: { long: 0.66, wide: 0.44, turret: [0.3, 0.28, 0], round: 0.05, gun: 0.2, thick: 0.055, paint: '#6b6f73' },
  panzer4: { long: 0.72, wide: 0.44, turret: [0.34, 0.28, -0.02], round: 0.04, gun: 0.36, thick: 0.06, paint: '#8a7340' },
  panther: { long: 0.86, wide: 0.52, turret: [0.34, 0.28, -0.04], round: 0.08, gun: 0.54, thick: 0.055, paint: '#a0683a' },
  churchill: { long: 0.9, wide: 0.48, turret: [0.3, 0.3, 0.04], round: 0.03, gun: 0.22, thick: 0.07, paint: '#3a4534' },
  cromwell: { long: 0.74, wide: 0.46, turret: [0.34, 0.32, 0], round: 0.01, gun: 0.3, thick: 0.06, paint: '#848a52' },
  kv1: { long: 0.82, wide: 0.54, turret: [0.42, 0.36, -0.02], round: 0.05, gun: 0.28, thick: 0.08, paint: '#31513f' },
};
const DARK = '#17100a', RED = '#c4170c';
/** Seconds an explosion is seen */
const LASTS = 0.5;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const turn = (a: number, b: number, t: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

function box(g: G, x: number, y: number, w: number, h: number, r: number, fill: string, line = 0): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (!line) return;
  g.lineWidth = line;
  g.strokeStyle = DARK;
  g.stroke();
}
function dot(g: G, x: number, y: number, r: number, fill: string): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

/** A tank at 0/0 that looks along +x. Its turret is turned by `aim` against the hull. */
export function tank(g: G, id: TankId, hull: number, horn: number, seat: string | null): void {
  const o = OUTLINES[id], [long, wide, at] = o.turret, track = o.wide * 0.27;
  g.save();
  g.rotate(hull);
  for (const side of [-1, 1]) {
    const y = side * (o.wide / 2) - (side < 0 ? 0 : track);
    box(g, -o.long / 2, y, o.long, track, track * 0.3, '#2e2a26', 0.035);
    g.fillStyle = '#655d53';
    for (let x = -o.long / 2 + 0.05; x < o.long / 2 - 0.05; x += 0.09) g.fillRect(x, y + 0.02, 0.03, track - 0.04);
  }
  box(g, -o.long / 2 + 0.03, -o.wide / 2 + track * 0.75, o.long - 0.06, o.wide - track * 1.5, 0.04, o.paint, 0.03);
  g.translate(at, 0);
  g.rotate(horn - hull);
  box(g, 0, -o.thick / 2, long / 2 + o.gun, o.thick, o.thick * 0.2, o.paint, 0.028);
  box(g, -long / 2, -wide / 2, long, wide, o.round, o.paint, 0.04);
  // A lighter roof, or the colour of the player
  box(g, -long * 0.3, -wide * 0.3, long * 0.6, wide * 0.6, o.round * 0.6, seat ?? 'rgba(255,255,255,.14)', seat ? 0.028 : 0);
  g.restore();
}

/** Seconds the two halves of a broken plate fly off */
const BREAK = 0.6;
/** Marks of bots are so much fainter and thinner than those of people */
const QUIET = 0.5;

/** A piece of the plate before the hull, or all of it: from and to are angles against the hull */
function plate(g: G, x: number, y: number, hull: number, from: number, to: number): void {
  for (const [wide, style] of [[0.11, DARK], [0.07, '#b9d4f2']] as const) {
    g.lineWidth = wide; g.strokeStyle = style;
    g.beginPath(); g.arc(x, y, 0.56, hull + from, hull + to); g.stroke();
  }
}

/** A small wire guided rocket from above, at 0/0, nose along +x, or its sign beside a tank */
function missile(g: G, color: string, hollow = false): void {
  g.beginPath();
  MISSILE.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = hollow ? DARK : color; g.fill();
  g.lineWidth = hollow ? 0.035 : 0.045; g.strokeStyle = hollow ? color : DARK; g.stroke();
}

/** The sign of the straight rocket beside a tank, at 0/0 */
function upright(g: G, color: string, hollow = false): void {
  g.beginPath();
  UPRIGHT.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = hollow ? DARK : color; g.fill();
  g.lineWidth = hollow ? 0.035 : 0.045; g.strokeStyle = hollow ? color : DARK; g.stroke();
}

/** The round sign of a person's rocket below the tank, see LOAD. ready: seconds it still flashes */
function loadSign(g: G, x: number, y: number, color: string, second: 'rocket' | 'straight', loaded: number, ready: number): void {
  const now = ready > 0 ? Math.abs(Math.sin((ready / LOAD.flash) * Math.PI * 3)) : 0, { r, band } = LOAD;
  g.save();
  g.translate(x, y + LOAD.z);
  if (ready > 0) {
    g.beginPath(); g.arc(0, 0, r * (1.2 + (1 - ready / LOAD.flash) * 1.1), 0, Math.PI * 2);
    g.lineWidth = 0.045; g.strokeStyle = '#ffffff'; g.stroke();
  }
  g.scale(1 + now * 0.35, 1 + now * 0.35);
  dot(g, 0, 0, r + 0.035, DARK);
  if (loaded >= 1) {
    dot(g, 0, 0, r, now > 0.5 ? '#ffffff' : color);
    g.beginPath(); g.arc(0, 0, r + 0.03, 0, Math.PI * 2);
    g.lineWidth = 0.035; g.strokeStyle = '#ffffff'; g.stroke();
  } else {
    // The dim track, and on it what has loaded, paler than the sign so that it stands out
    for (const [share, style, alpha] of [[1, color, 0.25], [loaded, color, 1], [loaded, '#ffffff', 0.45]] as const) {
      g.globalAlpha = alpha;
      g.beginPath(); g.arc(0, 0, r - band / 2, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2);
      g.lineWidth = band; g.strokeStyle = style; g.stroke();
    }
    g.globalAlpha = 0.75;
  }
  g.scale(1.15, 1.15);
  if (second === 'rocket') g.rotate(-Math.PI / 2);
  (second === 'straight' ? upright : missile)(g, loaded >= 1 ? DARK : color, loaded < 1);
  g.restore();
}

/** A straight rocket in flight, nose along +x: olive body, red nose, fins and a flame that flickers */
function straightRocket(g: G, flicker: number): void {
  for (const [long, wide, fill] of [[0.34 + flicker, 0.09, '#ff6a12'], [0.19 + flicker, 0.055, '#ffe27a']] as const) {
    g.beginPath(); g.moveTo(-0.22, -wide); g.lineTo(-0.22 - long, 0); g.lineTo(-0.22, wide); g.closePath();
    g.fillStyle = fill; g.fill();
  }
  g.fillStyle = DARK;
  for (const side of [-1, 1]) { g.beginPath(); g.moveTo(-0.07, 0); g.lineTo(-0.2, side * 0.17); g.lineTo(-0.26, side * 0.17); g.lineTo(-0.22, 0); g.closePath(); g.fill(); }
  box(g, -0.24, -0.075, 0.46, 0.15, 0.03, '#59603f', 0.04);
  g.beginPath(); g.moveTo(0.21, -0.075); g.quadraticCurveTo(0.32, -0.06, 0.36, 0); g.quadraticCurveTo(0.32, 0.06, 0.21, 0.075); g.closePath();
  g.fillStyle = '#c4170c'; g.fill(); g.lineWidth = 0.035; g.strokeStyle = DARK; g.stroke();
}

interface Shown { t: TankFrame; x: number; y: number; hull: number; horn: number }
interface Blast { x: number; y: number; t: number; size: number; color: string }
/** A splinter or a loose cube that flies off */
interface Chip { x: number; y: number; vx: number; vy: number; t: number; color: string }
/** What is remembered about the marks of one tank */
interface Kept { shots: number; mines: number; t: number; armoured: boolean; broke: number; /** Seconds the rocket that has just become ready still flashes */ ready: number }

export class FlatStage {
  readonly flat = true;
  /** Seats whose aim is shown as a dotted line, all if it is null */
  aims: ReadonlySet<number> | null = null;
  private readonly g: G;
  private readonly under = document.createElement('canvas');
  /** What stays on the map, in tiles of its own */
  private readonly stains = document.createElement('canvas');
  private prev: Frame | null = null;
  private next: Frame | null = null;
  private at = 0;
  private gap = 1000 / 60;
  private last = 0;
  private shake = 0;
  private painted = '';
  private blasts: Blast[] = [];
  private flashes = new Map<number, Kept>();
  private chips: Chip[] = [];
  /** The way each rocket has come, two numbers each, for its wire */
  private readonly wires = new Map<number, number[]>();
  /** Where the smoke of each straight rocket begins: where it was first seen, or where it has bounced last */
  private readonly trails = new Map<number, { x: number; y: number; angle: number }>();

  constructor(readonly element: HTMLCanvasElement, public colors: readonly string[], public room: () => Room = () => ({ left: 0, right: 0, top: 0, bottom: 0 })) {
    this.g = element.getContext('2d', { alpha: false })!;
    this.stains.width = COLS * 48;
    this.stains.height = ROWS * 48;
  }

  push(f: Frame, now: number): void {
    // A new mission has a clean table. After a player is down the same one goes on, with what lies on it
    const was = this.next, other = !!was && (f.mission !== was.mission || (f.phase === 'card' && was.phase !== 'card' && was.phase !== 'down'));
    if (other) {
      this.stains.getContext('2d')!.clearRect(0, 0, this.stains.width, this.stains.height);
      this.blasts = [];
      this.flashes.clear();
      this.wires.clear();
      this.trails.clear();
      this.chips = [];
      this.shake = 0;
    }
    const wait = now - this.at;
    if (wait > 0 && wait < 250) this.gap = lerp(this.gap, Math.max(16, wait), 0.15);
    this.prev = was && !other ? was : f;
    this.next = f;
    this.at = now;
    for (const [name, x, y, id, size] of f.events) {
      // Only a rocket says how far its charge reaches, and it is a small one
      if (name === 'boom' && size !== undefined) { this.blasts.push({ x, y, t: 0, size, color: '#e8861c' }); this.shake = Math.max(this.shake, 0.12); this.stain(x, y, size * 0.45, false); this.splinters(f, x, y, size); continue; }
      // A rocket leaves its rail without the flash of a gun
      if (name === 'dart' || name === 'rocket') { this.blasts.push({ x, y, t: 0.25, size: 0.4, color: '#c9c5bb' }); continue; }
      if (name === 'boom') { this.blasts.push({ x, y, t: 0, size: id >= 100 ? kitOf(f, id - 100).blast : MINE.blast, color: '#e8861c' }); this.shake = 0.3; this.stain(x, y, 0.7, false); }
      if (name === 'dead') { this.blasts.push({ x, y, t: 0, size: 0.8, color: '#ff7a18' }); this.shake = 0.2; this.stain(x, y, 0.4, true); }
      if (name === 'bounce' || name === 'puff' || name === 'crumble') this.blasts.push({ x, y, t: 0, size: name === 'crumble' ? 0.6 : 0.3, color: name === 'crumble' ? '#d9ae6e' : '#f08a00' });
      if (name === 'shot') this.blasts.push({ x, y, t: 0.25, size: 0.3, color: '#ffffff' });
    }
  }
  /** Chips off every wall the circle of a rocket reaches, and a few off the thing itself */
  private splinters(f: Frame, x: number, y: number, reach: number): void {
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6, c = Math.floor(x + Math.cos(a) * reach * 0.7), r = Math.floor(y + Math.sin(a) * reach * 0.7);
      const what = c >= 0 && r >= 0 && c < COLS && r < ROWS ? Number(f.grid[r * COLS + c]) : 0;
      if (what !== BOOK && what !== SUGAR && i % 3) continue;
      const v = 1 + Math.random() * 1.8;
      this.chips.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, color: what === SUGAR ? '#e6c48a' : what === BOOK ? '#8a4a2a' : '#4c5238' });
    }
  }
  /** A burnt spot, and where a tank was destroyed a cross in red grease pencil */
  private stain(x: number, y: number, size: number, cross: boolean): void {
    const g = this.stains.getContext('2d')!;
    g.setTransform(48, 0, 0, 48, 0, 0);
    dot(g, x, y, size, 'rgba(60,35,10,.22)');
    dot(g, x, y, size * 0.55, 'rgba(40,22,8,.28)');
    if (!cross) return;
    g.strokeStyle = RED; g.lineWidth = 0.09; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x - 0.28, y - 0.28); g.lineTo(x + 0.28, y + 0.28); g.moveTo(x + 0.28, y - 0.28); g.lineTo(x - 0.28, y + 0.28);
    g.stroke();
  }

  /** CSS pixels: the size of a tile and where the field begins */
  private place(): { s: number; ox: number; oy: number } {
    const e = this.room(), w = this.element.clientWidth - e.left - e.right, h = this.element.clientHeight - e.top - e.bottom;
    const s = Math.max(1, Math.min(w / (COLS + 2 * EDGE + 0.2), h / (ROWS + 2 * EDGE + 0.2)));
    return { s, ox: e.left + (w - COLS * s) / 2, oy: e.top + (h - ROWS * s) / 2 };
  }
  /** From pixels of the page to the table */
  toDesk(x: number, y: number): { x: number; y: number } {
    const { s, ox, oy } = this.place(), at = this.element.getBoundingClientRect();
    return { x: (x - at.left - ox) / s, y: (y - at.top - oy) / s };
  }
  toScreen(column: number, row: number): { x: number; y: number } {
    const { s, ox, oy } = this.place(), at = this.element.getBoundingClientRect();
    return { x: at.left + ox + column * s, y: at.top + oy + row * s };
  }
  tileSize(): number { return this.place().s; }

  /** The table with its map and everything that only changes with the grid */
  private background(grid: string, k: number): void {
    const { s, ox, oy } = this.place(), w = this.element.width, h = this.element.height, key = [w, h, s, ox, oy, grid].join();
    if (key === this.painted) return;
    this.painted = key;
    this.under.width = w;
    this.under.height = h;
    const g = this.under.getContext('2d', { alpha: false })!;
    g.fillStyle = '#14100d';
    g.fillRect(0, 0, w, h);
    g.setTransform(s * k, 0, 0, s * k, ox * k, oy * k);
    box(g, -EDGE, -EDGE, COLS + 2 * EDGE, ROWS + 2 * EDGE, 0.25, '#4a2a17', 0.06);
    box(g, -0.12, -0.12, COLS + 0.24, ROWS + 0.24, 0.05, '#d9cda8', 0.04);
    g.strokeStyle = 'rgba(90,70,40,.22)';
    g.lineWidth = 0.02;
    g.beginPath();
    for (let c = 0; c <= COLS; c++) { g.moveTo(c, 0); g.lineTo(c, ROWS); }
    for (let r = 0; r <= ROWS; r++) { g.moveTo(0, r); g.lineTo(COLS, r); }
    g.stroke();
    // A river and a road, so that it reads as a map
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(70,120,170,.28)'; g.lineWidth = 0.35;
    g.beginPath(); g.moveTo(0, ROWS * 0.7); g.bezierCurveTo(COLS * 0.3, ROWS * 0.35, COLS * 0.55, ROWS, COLS, ROWS * 0.55); g.stroke();
    g.strokeStyle = 'rgba(150,80,40,.28)'; g.lineWidth = 0.14;
    g.beginPath(); g.moveTo(COLS * 0.2, 0); g.bezierCurveTo(COLS * 0.3, ROWS * 0.6, COLS * 0.7, ROWS * 0.2, COLS * 0.85, ROWS); g.stroke();
    for (let i = 0; i < grid.length; i++) this.tile(g, Number(grid[i]), i % COLS, Math.floor(i / COLS), grid);
  }
  private tile(g: G, what: number, c: number, r: number, grid: string): void {
    const same = (dc: number, dr: number): boolean => c + dc >= 0 && c + dc < COLS && r + dr >= 0 && r + dr < ROWS && Number(grid[(r + dr) * COLS + c + dc]) === what;
    if (what === INK) {
      g.fillStyle = '#22345c';
      g.fillRect(c, r, 1, 1);
      g.fillStyle = 'rgba(255,255,255,.16)';
      g.fillRect(c + 0.2, r + 0.28, 0.45, 0.06);
      return;
    }
    if (what === SUGAR) {
      for (const [x, y] of [[0.06, 0.06], [0.52, 0.06], [0.06, 0.52], [0.52, 0.52]] as const) box(g, c + x, r + y, 0.42, 0.42, 0.06, '#e6c48a', 0.035);
      return;
    }
    if (what !== BOOK) return;
    g.fillStyle = '#6b3620';
    g.fillRect(c, r, 1, 1);
    g.fillStyle = 'rgba(255,220,170,.14)';
    g.fillRect(c, r + 0.14, 1, 0.07);
    g.fillRect(c, r + 0.62, 1, 0.05);
    // An outline around the whole block, not around every tile
    g.strokeStyle = DARK;
    g.lineWidth = 0.07;
    g.beginPath();
    for (const [dc, dr, x0, y0, x1, y1] of [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]] as const) {
      if (same(dc, dr)) continue;
      g.moveTo(c + x0, r + y0);
      g.lineTo(c + x1, r + y1);
    }
    g.stroke();
  }

  private crewOf(f: Frame, who: number): { id: TankId; seat: string | null; crew: Crew | undefined } {
    if (who >= 0) return { id: TANK_OF[KIND_IDS[who]!], seat: null, crew: undefined };
    const crew = f.crew?.[-1 - who];
    return { id: crew?.tank ?? 'sherman', seat: this.colors[(-1 - who) % this.colors.length] ?? '#ffffff', crew };
  }

  draw(now: number): void {
    const { g, next: f, prev } = this;
    if (!f || !prev) return;
    const c = this.element, k = Math.min(2, window.devicePixelRatio || 1), w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (!w || !h) return;
    // Without new pictures (pause) everything holds still
    const held = now - this.at > 250, dt = held ? 0 : Math.max(0, Math.min(0.05, (now - this.last) / 1000)), time = (held ? this.at : now) / 1000;
    const mix = Math.min(1, (now - this.at) / this.gap);
    this.last = now;
    this.background(f.grid, k);
    this.shake = Math.max(0, this.shake - dt);
    const { s, ox, oy } = this.place(), jolt = held ? 0 : this.shake * s * 0.3, jx = (Math.random() - 0.5) * jolt, jy = (Math.random() - 0.5) * jolt;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.under, jx * k, jy * k);
    g.setTransform(s * k, 0, 0, s * k, (ox + jx) * k, (oy + jy) * k);
    g.drawImage(this.stains, 0, 0, COLS, ROWS);

    this.closed(f, time);
    for (const [, x, y, flash] of f.mines) {
      const on = !!flash && Math.sin(time * 24) > 0;
      dot(g, x + 0.04, y + 0.05, 0.25, 'rgba(0,0,0,.3)');
      dot(g, x, y, 0.25, '#4c5238'); dot(g, x, y, 0.17, on ? '#ff5b3a' : '#6b7250'); dot(g, x, y, 0.07, '#e0b93a');
    }
    const old = new Map(prev.tanks.map((t) => [t[0], t]));
    const tanks = f.tanks.filter((t) => !t[6]).map((t): Shown => {
      const o = old.get(t[0]) ?? t, near = Math.hypot(o[2] - t[2], o[3] - t[3]) < 1.5 ? mix : 1;
      return { t, x: lerp(o[2], t[2], near), y: lerp(o[3], t[3], near), hull: turn(o[4], t[4], near), horn: turn(o[5], t[5], near) };
    });
    this.drawAims(tanks);
    for (const shown of tanks) {
      const { id, seat, crew } = this.crewOf(f, shown.t[1]);
      g.save();
      g.translate(shown.x, shown.y);
      dot(g, 0.07, 0.09, 0.4, 'rgba(40,25,5,.22)');
      tank(g, id, shown.hull, shown.horn, seat);
      g.restore();
      // Upright, whichever way the tank points: a flag on its side reads as another one
      if (crew?.team) drawFlag(g, crew.team, shown.x + 0.2, shown.y + 0.18, 0.42, 0.28);
    }
    this.drawRockets(f, prev, mix, tanks, time);
    this.drawShells(f, prev, mix, time);
    this.drawBlasts(dt);
    this.drawMarks(f, tanks, dt);
  }

  /** What has closed in on a battle: outside of it a tank is lost. Before that the rim of the field beats. */
  private closed(f: Frame, time: number): void {
    const { g } = this, by = f.battle?.close ?? 0;
    if (by <= 0) {
      if (!warning(f)) return;
      g.strokeStyle = RED; g.lineWidth = 0.3;
      g.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(time * 5));
      g.strokeRect(0.15, 0.15, COLS - 0.3, ROWS - 0.3);
      g.globalAlpha = 1;
      return;
    }
    g.save();
    g.beginPath();
    g.rect(0, 0, COLS, ROWS);
    // The other way round: what is left is cut out
    g.moveTo(by, by); g.lineTo(by, ROWS - by); g.lineTo(COLS - by, ROWS - by); g.lineTo(COLS - by, by); g.closePath();
    g.clip();
    g.fillStyle = 'rgba(184,10,5,.3)';
    g.fillRect(0, 0, COLS, ROWS);
    g.strokeStyle = 'rgba(184,10,5,.8)'; g.lineWidth = 0.1;
    g.beginPath();
    for (let x = -ROWS; x < COLS; x += 0.45) { g.moveTo(x, ROWS); g.lineTo(x + ROWS, 0); }
    g.stroke();
    g.restore();
    g.strokeStyle = '#8f0a05'; g.lineWidth = 0.14;
    g.strokeRect(by, by, Math.max(0, COLS - 2 * by), Math.max(0, ROWS - 2 * by));
  }
  private drawAims(tanks: readonly Shown[]): void {
    const { g } = this, f = this.next!;
    for (const { t, x, y, horn } of tanks) {
      const seat = -1 - t[1];
      // Whoever steers a rocket cannot fire
      if (t[1] >= 0 || (this.aims && !this.aims.has(seat)) || f.steering?.includes(t[0])) continue;
      const color = this.colors[seat % this.colors.length] ?? '#ffffff', bot = !!f.crew?.[seat]?.bot, thin = bot ? 0.6 : 1;
      // Where the player points while the slow turret is still on its way there
      const to = f.wanted?.[seat];
      if (to !== undefined && to !== null && Math.abs(Math.atan2(Math.sin(to - horn), Math.cos(to - horn))) > 0.06) {
        g.globalAlpha = 0.5;
        // A dark rim, or yellow would be lost on the paper
        for (const d of [1.9, 2.25]) { dot(g, x + Math.cos(to) * d, y + Math.sin(to) * d, 0.08, DARK); dot(g, x + Math.cos(to) * d, y + Math.sin(to) * d, 0.052, color); }
      }
      g.globalAlpha = bot ? QUIET : 1;
      for (let i = 0; i < (bot ? 6 : 9); i++) { const d = 0.9 + i * 0.4; dot(g, x + Math.cos(horn) * d, y + Math.sin(horn) * d, 0.075 * thin, DARK); dot(g, x + Math.cos(horn) * d, y + Math.sin(horn) * d, 0.05 * thin, color); }
      g.globalAlpha = 1;
    }
  }
  /** Each rocket with the wire back to its tank, its flame and around it the time it has left */
  private drawRockets(f: Frame, prev: Frame, k: number, tanks: readonly Shown[], time: number): void {
    const { g } = this, list = f.rockets ?? [];
    for (const id of this.wires.keys()) if (!list.some((r) => r[0] === id)) this.wires.delete(id);
    list.forEach((r, i) => {
      const [id, , , angle, seat, left] = r, o = prev.rockets?.find((p) => p[0] === id) ?? r;
      const x = lerp(o[1], r[1], k), y = lerp(o[2], r[2], k), color = this.colors[seat % this.colors.length] ?? '#ffffff';
      const c = Math.cos(angle), q = Math.sin(angle), tx = x - c * 0.22, ty = y - q * 0.22;
      let bends = this.wires.get(id);
      if (!bends) {
        const from = tanks.find((s) => s.t[0] === f.steering?.[i]);
        this.wires.set(id, (bends = from ? [from.x, from.y] : [x, y]));
      }
      const last = bends.length - 2;
      if (bends.length < 128 && Math.hypot(tx - bends[last]!, ty - bends[last + 1]!) > 0.4) bends.push(tx, ty);
      g.beginPath();
      g.moveTo(bends[0]!, bends[1]!);
      for (let n = 2; n < bends.length; n += 2) g.lineTo(bends[n]!, bends[n + 1]!);
      g.lineTo(tx, ty);
      g.lineWidth = 0.04; g.strokeStyle = color; g.lineJoin = 'round'; g.stroke();
      // Bright what is left, a trace of what has passed
      const top = -Math.PI / 2;
      for (const [to, alpha] of [[1, 0.25], [left / ROCKET.life, 1]] as const) {
        g.globalAlpha = alpha;
        for (const [wide, style] of [[0.12, DARK], [0.07, color]] as const) {
          g.lineWidth = wide; g.strokeStyle = style;
          g.beginPath(); g.arc(x, y, 0.42, top, top + Math.PI * 2 * Math.max(0, to)); g.stroke();
        }
      }
      g.globalAlpha = 1;
      g.save();
      g.translate(x, y);
      g.rotate(angle);
      const flicker = 0.06 * Math.sin(time * 53 + id);
      box(g, -0.62 - flicker, -0.025, 0.42 + flicker, 0.05, 0.025, 'rgba(255,190,80,.7)');
      dot(g, -0.25, 0, 0.09 + flicker * 0.5, '#ffc030');
      g.scale(1.15, 1.15);
      missile(g, color);
      g.restore();
    });
  }
  private drawShells(f: Frame, prev: Frame, k: number, time: number): void {
    const { g } = this, old = new Map(prev.shells.map((s) => [s[0], s]));
    for (const id of this.trails.keys()) if (!f.shells.some((s) => s[0] === id)) this.trails.delete(id);
    for (const s of f.shells) {
      const o = old.get(s[0]) ?? s, x = lerp(o[1], s[1], k), y = lerp(o[2], s[2], k), quick = s[4] === 1;
      if (quick) this.smoke(s[0], x, y, s[3]);
      g.save();
      g.translate(x, y);
      g.rotate(s[3]);
      if (quick) straightRocket(g, 0.07 * Math.sin(time * 47 + s[0]));
      else {
        box(g, -0.42, -0.03, 0.34, 0.06, 0.03, '#ff8420');
        box(g, -0.16, -0.08, 0.34, 0.16, 0.08, '#d9a441', 0.045);
      }
      g.restore();
    }
  }
  /** Puffs behind a straight rocket, wider and thinner the older they are */
  private smoke(id: number, x: number, y: number, angle: number): void {
    const { g } = this, c = Math.cos(angle), q = Math.sin(angle);
    let from = this.trails.get(id);
    if (!from || Math.abs(Math.sin((angle - from.angle) / 2)) > 0.02) this.trails.set(id, (from = { x, y, angle }));
    const way = Math.hypot(x - from.x, y - from.y);
    for (let back = 0.55, i = 0; back < Math.min(way, 3); back += 0.2, i++) {
      const wide = 0.07 + back * 0.05, aside = (i % 2 ? 0.03 : -0.03) * back;
      g.globalAlpha = 0.8 * (1 - back / 3.2);
      dot(g, x - c * back - q * aside, y - q * back + c * aside, wide + 0.02, '#8d877c');
      dot(g, x - c * back - q * aside, y - q * back + c * aside, wide, '#e4e0d6');
    }
    g.globalAlpha = 1;
  }
  private drawBlasts(dt: number): void {
    const { g } = this;
    this.chips = this.chips.filter((c) => (c.t += dt) < LASTS);
    for (const c of this.chips) {
      const way = c.t * (1 - c.t / LASTS / 2);
      box(g, c.x + c.vx * way - 0.06, c.y + c.vy * way - 0.06, 0.12, 0.12, 0.02, c.color, 0.025);
    }
    this.blasts = this.blasts.filter((b) => (b.t += dt) < LASTS);
    for (const b of this.blasts) {
      const out = 1 - (1 - b.t / LASTS) ** 3;
      g.globalAlpha = 1 - b.t / LASTS;
      g.beginPath(); g.arc(b.x, b.y, b.size * out, 0, Math.PI * 2);
      g.lineWidth = 0.12; g.strokeStyle = b.color; g.stroke();
      dot(g, b.x, b.y, b.size * out * 0.45, b.color);
    }
    g.globalAlpha = 1;
  }
  /** Shells and the second weapon around the players, on top of everything so that they can always be counted */
  private drawMarks(f: Frame, tanks: readonly Shown[], dt: number): void {
    const { g } = this, several = f.tanks.filter((t) => t[1] < 0).length > 1;
    for (const { t, x, y, hull } of tanks) {
      if (t[1] >= 0) continue;
      const seat = -1 - t[1], color = this.colors[seat % this.colors.length] ?? '#ffffff', load = kitOf(f, seat), bot = !!f.crew?.[seat]?.bot;
      const shots = shotsLeft(t), mines = minesLeft(t), held = !!f.armoured?.includes(t[0]), second = load.second ?? 'mine', rocket = second !== 'mine';
      const m = this.flashes.get(t[0]) ?? { shots, mines, t: 0, armoured: held, broke: 0, ready: 0 };
      if (rocket && m.mines === 0 && mines > 0) m.ready = LOAD.flash;
      m.ready = mines ? Math.max(0, m.ready - dt) : 0;
      if (m.shots !== shots || m.mines !== mines) m.t = MAGAZINE_FADE;
      if (m.armoured && !held) m.broke = BREAK;
      if (held) m.broke = 0;
      m.shots = shots; m.mines = mines; m.armoured = held; m.t = Math.max(0, m.t - dt);
      this.flashes.set(t[0], m);
      // People get the large round sign for their rocket, bots keep the small one
      const large = second !== 'mine' && !bot;
      const most = Math.max(1, load.shots, shots), places = large ? 0 : rocket ? 1 : Math.max(load.mines, mines), half = (Math.PI / most) - 0.09;
      const faint = bot ? QUIET : 1, thin = bot ? 0.6 : 1;
      for (let i = 0; i < most; i++) {
        const a = placeAngle(i, most), full = i < shots;
        for (const [wide, style] of [[0.11, DARK], [0.065, m.t ? '#ffffff' : color]] as const) {
          g.globalAlpha = (full ? 1 : 0.3) * faint;
          g.beginPath(); g.arc(x, y, 0.75, a - half, a + half);
          g.lineWidth = wide * thin; g.strokeStyle = style; g.stroke();
        }
      }
      g.globalAlpha = faint;
      for (let i = 0; i < places; i++) {
        const px = x + (i - (places - 1) / 2) * 0.3;
        if (rocket) {
          g.save();
          g.translate(px, y + 1.01);
          g.scale(thin === 1 ? 1 : 0.8, thin === 1 ? 1 : 0.8);
          (second === 'straight' ? upright : missile)(g, color, i >= mines);
          g.restore();
          continue;
        }
        dot(g, px, y + 1.01, 0.125 * (bot ? 0.8 : 1), DARK); dot(g, px, y + 1.01, 0.095 * (bot ? 0.8 : 1), color);
        if (i >= mines) dot(g, px, y + 1.01, 0.075 * (bot ? 0.8 : 1), DARK);
      }
      g.globalAlpha = 1;
      if (large) loadSign(g, x, y, color, second, loadedOf(f, seat) ?? mines, m.ready);
      g.globalAlpha = faint;
      if (held) plate(g, x, y, hull, -ARMOUR_FRONT, ARMOUR_FRONT);
      if (m.broke > 0) {
        const gone = 1 - m.broke / BREAK;
        m.broke -= dt;
        g.globalAlpha = faint * (1 - gone * gone);
        for (const side of [-1, 1]) {
          const middle = hull + (side * ARMOUR_FRONT) / 2;
          plate(g, x + Math.cos(middle) * gone * 0.4, y + Math.sin(middle) * gone * 0.4, hull + side * gone * 0.9, Math.min(0, side * ARMOUR_FRONT), Math.max(0, side * ARMOUR_FRONT));
        }
        g.globalAlpha = faint;
      }
      if (f.steering?.includes(t[0])) {
        // The crew steers: dashes all around, nothing is going on here
        g.setLineDash([0.17, 0.14]);
        for (const [wide, style] of [[0.085, DARK], [0.045, color]] as const) {
          g.lineWidth = wide; g.strokeStyle = style;
          g.beginPath(); g.arc(x, y, 0.5, 0, Math.PI * 2); g.stroke();
        }
        g.setLineDash([]);
      }
      g.globalAlpha = 1;
      if (!several) continue;
      // The number of the seat, for those who cannot tell the colours apart
      const size = bot ? 0.8 : 1;
      g.globalAlpha = faint;
      dot(g, x - 0.64, y - 0.64, 0.17 * size, DARK); dot(g, x - 0.64, y - 0.64, 0.145 * size, color);
      g.fillStyle = DARK; g.font = `bold ${0.26 * size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(seat + 1), x - 0.64, y - 0.625);
      g.globalAlpha = 1;
    }
  }
  dispose(): void { this.blasts = []; }
}
