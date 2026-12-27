/** Everything flat on the desk, painted on canvases: wood, cutting mat, cloth, pages, sugar, ink and the dark around the blocks */
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { BOOK, COLS, INK, ROWS, SUGAR } from '../core/map';
import { EDGE } from './parts';

type G = CanvasRenderingContext2D;
/** What the desk gets lost in */
export const DARK = '#17111f';
/** The wooden desk reaches from -WOOD.x to COLS + WOOD.x, and the same for the rows */
export const WOOD = { x: 17, z: 13.5 } as const;
/** How far the floor picture reaches beyond the tiles */
export const RIM = 0.5;

const chance = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

function sheet(w: number, h: number): { canvas: HTMLCanvasElement; g: G } {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return { canvas, g: canvas.getContext('2d')! };
}
export function texture(canvas: HTMLCanvasElement, repeat = false): CanvasTexture {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
function rr(g: G, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function dot(g: G, x: number, y: number, rx: number, ry: number, fill: string): void {
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fillStyle = fill; g.fill();
}
/** Darkens towards the edges. mid: how much at the middle distance, out: at the far one */
function lamp(g: G, x: number, y: number, near: number, far: number, color: string, stops: readonly [number, number][]): void {
  const k = g.createRadialGradient(x, y, near, x, y, far);
  for (const [at, alpha] of stops) k.addColorStop(at, `rgba(${color},${alpha})`);
  g.fillStyle = k; g.fillRect(x - far * 2, y - far * 2, far * 4, far * 4);
}

export function paintWood(px: number): HTMLCanvasElement {
  const wide = COLS + 2 * WOOD.x, deep = ROWS + 2 * WOOD.z, s = px / wide, { canvas, g } = sheet(px, Math.round(deep * s));
  g.scale(s, s); g.translate(WOOD.x, WOOD.z);
  const plank = 3.4;
  for (let i = 0, z = -WOOD.z; z < ROWS + WOOD.z; i++, z += plank) {
    g.fillStyle = ['#4a2c22', '#432720', '#503024', '#46291f'][i % 4]!;
    g.fillRect(-WOOD.x, z, wide, plank);
    // Grain: long waves, some darker, some lighter
    for (let k = 0; k < 34; k++) {
      const n = i * 41 + k, base = z + chance(n) * plank, sway = 0.04 + chance(n + 1) * 0.14, phase = chance(n + 2) * 7;
      g.beginPath();
      for (let x = -WOOD.x; x <= COLS + WOOD.x; x += 1.5) g.lineTo(x, base + Math.sin(x * 0.23 + phase) * sway);
      g.lineWidth = 0.02 + chance(n + 3) * 0.07;
      g.strokeStyle = k % 3 ? 'rgba(20,8,8,.22)' : 'rgba(210,140,90,.10)';
      g.stroke();
    }
    g.fillStyle = 'rgba(10,4,6,.6)'; g.fillRect(-WOOD.x, z, wide, 0.07);
    g.fillRect(chance(i * 13) * COLS, z, 0.06, plank);
  }
  // Where a mug of cocoa has stood
  g.lineWidth = 0.09; g.strokeStyle = 'rgba(25,10,8,.35)';
  g.beginPath(); g.arc(25.4, -0.6, 1.15, 0.4, 5.9); g.stroke();
  // The mat rests on the wood
  for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,.12)'; rr(g, -EDGE - i * 0.07, -EDGE - i * 0.05, COLS + 2 * EDGE + i * 0.16, ROWS + 2 * EDGE + i * 0.16, 0.45 + i * 0.07); g.fill(); }
  // The lamp stands above the mat, further out everything is night
  g.translate(COLS / 2, ROWS * 0.4);
  g.scale(1.35, 1);
  lamp(g, 0, 0, 5, 19, '23,17,31', [[0, 0], [0.35, 0.3], [0.65, 0.72], [1, 1]]);
  return canvas;
}

export function paintMat(px: number): HTMLCanvasElement {
  const e = EDGE, wide = COLS + 2 * e, deep = ROWS + 2 * e, s = px / wide, { canvas, g } = sheet(px, Math.round(deep * s));
  g.scale(s, s); g.translate(e, e);
  g.fillStyle = '#b3a57c'; g.fillRect(-e, -e, wide, deep);
  g.fillStyle = '#332c22';
  for (let i = 0; i <= COLS * 4; i++) { const l = i % 4 === 0 ? 0.24 : i % 2 ? 0.08 : 0.15; g.fillRect(i / 4 - 0.012, -e + 0.1, 0.024, l); g.fillRect(i / 4 - 0.012, ROWS + e - 0.1 - l, 0.024, l); }
  for (let i = 0; i <= ROWS * 4; i++) { const l = i % 4 === 0 ? 0.24 : i % 2 ? 0.08 : 0.15; g.fillRect(-e + 0.1, i / 4 - 0.012, l, 0.024); g.fillRect(COLS + e - 0.1 - l, i / 4 - 0.012, l, 0.024); }
  g.fillStyle = '#21605a'; g.fillRect(0, 0, COLS, ROWS);
  g.fillStyle = 'rgba(255,255,255,.03)'; for (let r = 0; r < ROWS; r++) for (let c = r % 2; c < COLS; c += 2) g.fillRect(c, r, 1, 1);
  // Grain of the rubber and old cuts
  for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.09)'; g.fillRect(chance(i) * COLS, chance(i + 0.5) * ROWS, 0.035, 0.035); }
  g.lineWidth = 0.014;
  for (let i = 0; i < 26; i++) {
    const x = 1 + chance(i * 3 + 1) * (COLS - 2), y = 1 + chance(i * 3 + 2) * (ROWS - 2), a = chance(i * 3) * 7, l = 0.25 + chance(i * 7) * 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.4);
    g.strokeStyle = 'rgba(200,245,230,.13)'; g.stroke();
  }
  g.strokeStyle = 'rgba(190,240,225,.15)'; g.lineWidth = 0.025;
  g.beginPath(); for (let c = 0; c <= COLS; c++) { g.moveTo(c, 0); g.lineTo(c, ROWS); } for (let r = 0; r <= ROWS; r++) { g.moveTo(0, r); g.lineTo(COLS, r); } g.stroke();
  g.strokeStyle = 'rgba(190,240,225,.24)'; g.lineWidth = 0.04;
  g.beginPath(); g.arc(COLS / 2, ROWS / 2, 5, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(0, 0); g.lineTo(ROWS, ROWS); g.moveTo(COLS, 0); g.lineTo(COLS - ROWS, ROWS); g.stroke();
  g.lineWidth = 0.09; g.strokeStyle = 'rgba(0,0,0,.45)'; g.strokeRect(0, 0, COLS, ROWS);
  g.lineWidth = 0.06; g.strokeStyle = 'rgba(30,20,10,.55)'; rr(g, -e + 0.07, -e + 0.07, wide - 0.14, deep - 0.14, 0.34); g.stroke();
  // The lamp: warm in the middle, the corners a little darker
  lamp(g, COLS / 2, ROWS * 0.4, 1, 16, '255,214,140', [[0, 0.09], [0.6, 0], [1, 0]]);
  lamp(g, COLS / 2, ROWS * 0.4, 6, 15, '10,6,28', [[0, 0], [1, 0.42]]);
  return canvas;
}

/** A repeating weave for book cloth: nearly white, the colour comes from the mesh */
export function paintCloth(): HTMLCanvasElement {
  const n = 128, { canvas, g } = sheet(n, n);
  g.fillStyle = '#eee'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < n; i += 3) {
    g.fillStyle = `rgba(0,0,0,${0.03 + chance(i) * 0.09})`; g.fillRect(0, i, n, 1);
    g.fillStyle = `rgba(255,255,255,${0.1 + chance(i + 1) * 0.5})`; g.fillRect(i, 0, 1, n);
  }
  for (let i = 0; i < 500; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.55)'; g.fillRect(chance(i * 2) * n, chance(i * 2 + 1) * n, 2, 2); }
  return canvas;
}
/** The cut side of the pages, stacked from bottom to top */
export function paintPages(): HTMLCanvasElement {
  const { canvas, g } = sheet(128, 64);
  g.fillStyle = '#efe4c8'; g.fillRect(0, 0, 128, 64);
  for (let y = 2; y < 64; y += 7) { g.fillStyle = `rgba(110,85,55,${0.35 + chance(y) * 0.3})`; g.fillRect(0, y, 128, 2); }
  return canvas;
}
/** Pressed crystals: fine and bright, or it looks like stone */
export function paintSugar(): HTMLCanvasElement {
  const n = 128, { canvas, g } = sheet(n, n);
  g.fillStyle = '#f3f4f8'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 1500; i++) { g.fillStyle = ['#ffffff', '#ffffff', '#c9d0e4', '#dfe3ee'][i % 4]!; g.fillRect(chance(i * 2) * (n - 2), chance(i * 2 + 1) * (n - 2), 2, 2); }
  return canvas;
}

interface Box { c: number; r: number; w: number; h: number }

/** The rim of one puddle: points around the box with round corners, pulled in by different amounts, more where the noise is slow */
function puddle(g: G, b: Box, grow: number): void {
  const r = 0.42, sx = b.w - 2 * r, sz = b.h - 2 * r, arc = (Math.PI / 2) * r, round = 2 * (sx + sz) + 4 * arc, steps = Math.round(round * 3.5);
  // Clockwise from the upper edge: each side and the quarter circle after it, with where they start and point to
  const sides = [
    { long: sx, x: b.c + r, z: b.r, dx: 1, dz: 0, cx: b.c + b.w - r, cz: b.r + r },
    { long: sz, x: b.c + b.w, z: b.r + r, dx: 0, dz: 1, cx: b.c + b.w - r, cz: b.r + b.h - r },
    { long: sx, x: b.c + b.w - r, z: b.r + b.h, dx: -1, dz: 0, cx: b.c + r, cz: b.r + b.h - r },
    { long: sz, x: b.c, z: b.r + b.h - r, dx: 0, dz: -1, cx: b.c + r, cz: b.r + r },
  ];
  const seed = b.c * 3.1 + b.r * 1.7;
  const point = (at: number): [number, number] => {
    const inset = 0.07 + 0.045 * Math.sin((at / round) * Math.PI * 14 + seed) + 0.035 * Math.sin((at / round) * Math.PI * 26 + seed * 5) - grow;
    for (let i = 0; i < 4; i++) {
      const s = sides[i]!, nx = s.dz, nz = -s.dx;
      if (at <= s.long) return [s.x + s.dx * at - nx * inset, s.z + s.dz * at - nz * inset];
      at -= s.long;
      if (at <= arc) { const a = ((i - 1) * Math.PI) / 2 + at / r; return [s.cx + Math.cos(a) * (r - inset), s.cz + Math.sin(a) * (r - inset)]; }
      at -= arc;
    }
    return [sides[0]!.x, sides[0]!.z + inset];
  };
  const pts = Array.from({ length: steps }, (_, i) => point((i / steps) * round));
  const half = (i: number): [number, number] => { const a = pts[i % steps]!, z = pts[(i + 1) % steps]!; return [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2]; };
  g.beginPath();
  g.moveTo(...half(steps - 1));
  for (let i = 0; i < steps; i++) g.quadraticCurveTo(...pts[i]!, ...half(i));
  g.closePath();
}

function ink(g: G, grid: string, boxes: readonly Box[]): void {
  if (!boxes.length) return;
  const wet = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < COLS && r < ROWS && Number(grid[r * COLS + c]) === INK;
  const all = (grow: number, fill: string): void => {
    g.fillStyle = fill;
    for (const b of boxes) { puddle(g, b, grow); g.fill(); }
  };
  all(0.07, 'rgba(6,8,20,.4)');
  all(0.025, '#4a57a8');
  all(-0.03, '#0a0c24');
  // Puddles that touch run into each other
  g.fillStyle = '#0a0c24';
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (!wet(c, r)) continue;
      if (wet(c + 1, r)) g.fillRect(c + 0.6, r + 0.2, 0.8, 0.6);
      if (wet(c, r + 1)) g.fillRect(c + 0.2, r + 0.6, 0.6, 0.8);
    }
  g.lineCap = 'round';
  for (const b of boxes) {
    // The window of the room and the lamp, mirrored in the wet
    const sheen = g.createLinearGradient(b.c, b.r, b.c + b.w, b.r + b.h);
    sheen.addColorStop(0.1, 'rgba(120,140,255,0)'); sheen.addColorStop(0.32, 'rgba(120,140,255,.28)'); sheen.addColorStop(0.55, 'rgba(120,140,255,0)');
    g.fillStyle = sheen; puddle(g, b, -0.12); g.fill();
    const x = b.c + 0.62, y = b.r + 0.62;
    g.strokeStyle = 'rgba(214,224,255,.9)'; g.lineWidth = 0.1;
    g.beginPath(); g.arc(x, y, 0.33, Math.PI * 1.05, Math.PI * 1.55); g.stroke();
    dot(g, x + 0.2, y - 0.31, 0.05, 0.045, 'rgba(230,236,255,.95)');
    g.strokeStyle = 'rgba(150,168,255,.45)'; g.lineWidth = 0.06;
    g.beginPath(); g.arc(b.c + b.w - 0.65, b.r + b.h - 0.65, 0.34, Math.PI * 0.1, Math.PI * 0.45); g.stroke();
    // A few drops that jumped out
    for (let i = 0; i < 3; i++) {
      const n = b.c * 17 + b.r * 5 + i * 3.3, x = b.c + (i % 2 ? -0.06 - chance(n + 3) * 0.22 : b.w + 0.06 + chance(n + 4) * 0.22), y = b.r + 0.2 + chance(n) * (b.h - 0.4);
      if (wet(Math.floor(x), Math.floor(y))) continue;
      dot(g, x, y, 0.045 + chance(n + 1) * 0.035, 0.04 + chance(n + 2) * 0.03, '#0a0c24');
    }
  }
}

/** The floor picture: the dark at the foot of every block, and the ink. Painted anew when something is gone. */
export function paintFloor(canvas: HTMLCanvasElement, grid: string, inks: readonly Box[]): void {
  const g = canvas.getContext('2d')!, s = canvas.width / (COLS + 2 * RIM);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.setTransform(s, 0, 0, s, RIM * s, RIM * s);
  // All blocks in one path per step, so that neighbours do not darken each other twice
  g.fillStyle = 'rgba(2,8,12,.11)';
  for (let k = 1; k <= 4; k++) {
    const o = k * 0.05;
    g.beginPath();
    for (let i = 0; i < grid.length; i++) {
      const what = Number(grid[i]);
      if (what === BOOK || what === SUGAR) g.rect((i % COLS) - o + 0.04, Math.floor(i / COLS) - o + 0.06, 1 + 2 * o, 1 + 2 * o);
    }
    g.fill();
  }
  ink(g, grid, inks);
}

export const floorSheet = (px: number): HTMLCanvasElement => sheet(px, Math.round((px * (ROWS + 2 * RIM)) / (COLS + 2 * RIM))).canvas;
