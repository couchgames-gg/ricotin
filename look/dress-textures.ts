/** Everything the materials of look/dress.ts paint for themselves: tiling noise, the reflections of a room and the decals */
import {
  CanvasTexture, DataTexture, EquirectangularReflectionMapping, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, type Texture,
} from 'three';
import type { TankId } from './kit';

const SIZE = 256;

/** A fixed row of chance numbers, so that a tank looks the same every time */
function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sum of value noise of several grids that all fit the texture a whole number of times, then spread evenly over 0 to 1 */
function channel(out: Uint8Array, offset: number, cells: readonly number[], seed: number): void {
  const sum = new Float32Array(SIZE * SIZE), random = dice(seed);
  let gain = 1;
  for (const n of cells) {
    const grid = Float32Array.from({ length: n * n }, random);
    // Where every column falls in the grid, the same for every row
    const low = new Int32Array(SIZE), high = new Int32Array(SIZE), mix = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i++) {
      const at = (i * n) / SIZE, a = Math.floor(at), f = at - a;
      low[i] = a;
      high[i] = (a + 1) % n;
      mix[i] = f * f * (3 - 2 * f);
    }
    for (let y = 0; y < SIZE; y++) {
      const top = low[y]! * n, bottom = high[y]! * n, fy = mix[y]!;
      for (let x = 0; x < SIZE; x++) {
        const a = low[x]!, b = high[x]!, fx = mix[x]!;
        const u = grid[top + a]! + (grid[top + b]! - grid[top + a]!) * fx, v = grid[bottom + a]! + (grid[bottom + b]! - grid[bottom + a]!) * fx;
        sum[y * SIZE + x]! += (u + (v - u) * fy) * gain;
      }
    }
    gain *= 0.6;
  }
  // Evenly spread: then a threshold in the shader says how much of a surface is covered
  let min = Infinity, max = -Infinity;
  for (const v of sum) { min = Math.min(min, v); max = Math.max(max, v); }
  const BINS = 2048, count = new Float32Array(BINS), bin = (v: number): number => Math.min(BINS - 1, ((v - min) / (max - min)) * BINS | 0);
  for (const v of sum) count[bin(v)]!++;
  for (let i = 1; i < BINS; i++) count[i]! += count[i - 1]!;
  for (let i = 0; i < sum.length; i++) out[i * 4 + offset] = Math.round((count[bin(sum[i]!)]! / sum.length) * 255);
}

/** r: grain of a few pixels, g: patches, b: large clouds, a: small spots */
export function noiseTexture(): DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  channel(data, 0, [128, 64], 11);
  channel(data, 1, [16, 32, 64], 23);
  channel(data, 2, [4, 8, 16, 32], 37);
  channel(data, 3, [48, 96], 41);
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** A dim room with a bright window and a warm lamp, only to give metal and satin paint something to mirror */
export function roomTexture(): Texture {
  const w = 64, h = 32, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // Row 0 is the floor
      const up = y / (h - 1), around = x / w;
      const spot = (a: number, u: number, size: number): number => Math.exp(-(((Math.min(Math.abs(around - a), 1 - Math.abs(around - a)) * 2) ** 2 + (up - u) ** 2) / size));
      const window = spot(0.15, 0.75, 0.02), lamp = spot(0.65, 0.85, 0.012);
      const base = 45 + 120 * up * up;
      data.set([base * 1.02 + 200 * window + 230 * lamp, base + 205 * window + 190 * lamp, base * 1.04 + 215 * window + 130 * lamp].map((v) => Math.min(255, v)).concat(255), (y * w + x) * 4);
    }
  const t = new DataTexture(data, w, h, RGBAFormat);
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

type Pen = CanvasRenderingContext2D;
type Line = readonly (readonly [number, number])[];
/** Stencil digits on a field 6 wide and 10 high */
const DIGITS: Record<string, Line[]> = {
  '1': [[[1.2, 2.4], [3.6, 0], [3.6, 10]]],
  '2': [[[0.4, 2.2], [1.8, 0], [4.4, 0], [5.6, 1.6], [5.6, 3.4], [0.4, 10], [5.8, 10]]],
  '3': [[[0.4, 0], [5.4, 0], [2.6, 3.9], [4.4, 3.9], [5.7, 5.6], [5.7, 8.2], [4.2, 10], [1.8, 10], [0.3, 8.4]]],
  '4': [[[4.4, 10], [4.4, 0], [0.2, 6.8], [6, 6.8]]],
  '5': [[[5.4, 0], [0.8, 0], [0.6, 4.3], [4.2, 4.1], [5.7, 5.8], [5.7, 8.2], [4.2, 10], [1.6, 10], [0.3, 8.6]]],
  '7': [[[0.2, 0], [5.8, 0], [2.2, 10]]],
};

function digits(g: Pen, text: string, x: number, y: number, high: number, layers: readonly (readonly [color: string, width: number])[]): void {
  const unit = high / 10, step = 8.4 * unit, left = x - (step * text.length - 2.4 * unit) / 2;
  g.lineCap = 'square';
  g.lineJoin = 'miter';
  for (const [color, width] of layers) {
    g.strokeStyle = color;
    g.lineWidth = width * unit;
    [...text].forEach((c, i) => {
      for (const line of DIGITS[c] ?? []) {
        g.beginPath();
        line.forEach(([px, py], j) => {
          const to = [left + i * step + px * unit, y - high / 2 + py * unit] as const;
          if (j) g.lineTo(...to);
          else g.moveTo(...to);
        });
        g.stroke();
      }
    });
  }
}

function star(g: Pen, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5, d = i % 2 ? r * 0.382 : r;
    g.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d);
  }
  g.closePath();
  g.fill();
}

function plus(g: Pen, x: number, y: number, long: number, wide: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(x - long / 2, y - wide / 2, long, wide);
  g.fillRect(x - wide / 2, y - long / 2, wide, long);
}

/** What is on each half of the sheet, each half a square of side h around x/y */
const SHEETS: Record<TankId, (g: Pen, h: number) => void> = {
  sherman: (g, h) => {
    digits(g, '14', h / 2, h / 2, h * 0.5, [['#e9e6d8', 1.7]]);
    star(g, h * 1.5, h * 0.53, h * 0.46, '#e9e6d8');
  },
  t34: (g, h) => {
    digits(g, '217', h / 2, h / 2, h * 0.44, [['#e9e6da', 1.6]]);
    star(g, h * 1.5, h * 0.53, h * 0.47, '#e9e6da');
    star(g, h * 1.5, h * 0.53, h * 0.38, '#a8231c');
  },
  tiger: (g, h) => {
    digits(g, '131', h / 2, h / 2, h * 0.46, [['#e9e6da', 2.8], ['#1b1a18', 1.3]]);
    plus(g, h * 1.5, h / 2, h * 0.86, h * 0.4, '#e9e6da');
    plus(g, h * 1.5, h / 2, h * 0.86, h * 0.22, '#151412');
  },
};

/** Left half the turret number, right half the national sign, transparent around. Without a page (tests) an empty sheet. */
export function decalTexture(id: TankId): Texture {
  if (typeof document === 'undefined') {
    const empty = new DataTexture(new Uint8Array(8), 2, 1, RGBAFormat);
    empty.needsUpdate = true;
    return empty;
  }
  const h = 256, canvas = document.createElement('canvas');
  canvas.width = h * 2;
  canvas.height = h;
  SHEETS[id](canvas.getContext('2d')!, h);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
