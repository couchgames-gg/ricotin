/**
 * The paper map that lies on the table, drawn in code: a piece of an invented country without names, see land.ts for which one. It is
 * only a picture, so everything on it stays pale and thin: nothing may look as if a shell could bounce off it. tests/land.test.ts
 * holds every map to how well tanks, shells, mines and rings are seen on it.
 */
import { COLS, ROWS } from '../core/map';
import type { Land, Lot, Way } from './land';
import type { Region } from './plain';
import { hash, noise, sheet } from './setting-util';

/** How far the paper reaches beyond the tiles */
export const MARGIN = 0.66;
const INKED = '110,88,62';

type G = CanvasRenderingContext2D;

/** What a region looks like. line, strong: lines of equal height; lot: what lies between roads, from tone 0 to 1 */
export const PAPER: Record<Region, { paper: string; line: string; strong: string; /** Around ink. open: rivers and the sea, which one drives across: paler, and with a soft bank */ water: string; open: string; bank: string; road: string; edge: string; wood: string; tree: string; house: string; lots: readonly string[] }> = {
  farm: { paper: '#e0d8bd', line: 'rgba(150,104,58,.17)', strong: 'rgba(150,104,58,.27)', water: '#a9c6d4', open: '#bdd0d4', bank: 'rgba(86,122,150,.38)', road: '#f0e6c8', edge: 'rgba(140,96,56,.5)', wood: 'rgba(146,172,112,.3)', tree: 'rgba(88,110,60,.34)', house: 'rgba(168,98,70,.5)', lots: ['rgba(214,184,96,.22)', 'rgba(184,196,136,.3)', 'rgba(236,222,170,.36)', 'rgba(206,176,120,.18)'] },
  river: { paper: '#cad7ba', line: 'rgba(104,112,70,.2)', strong: 'rgba(104,112,70,.3)', water: '#a2c4d6', open: '#b9d3dc', bank: 'rgba(66,116,150,.38)', road: '#e8e2c4', edge: 'rgba(116,98,66,.48)', wood: 'rgba(124,172,128,.3)', tree: 'rgba(66,104,66,.34)', house: 'rgba(150,98,76,.5)', lots: [] },
  winter: { paper: '#c6d2e0', line: 'rgba(98,110,134,.26)', strong: 'rgba(98,110,134,.42)', water: '#a3c0de', open: '#b0c8e2', bank: 'rgba(84,120,168,.4)', road: '#e6dcc8', edge: 'rgba(122,104,92,.5)', wood: 'rgba(118,146,140,.2)', tree: 'rgba(70,98,98,.4)', house: 'rgba(136,100,92,.5)', lots: [] },
  coast: { paper: '#dccbbd', line: 'rgba(140,110,96,.13)', strong: 'rgba(140,110,96,.2)', water: '#a6c5da', open: '#bdd3de', bank: 'rgba(70,110,150,.38)', road: '#eee0cc', edge: 'rgba(132,104,90,.4)', wood: 'rgba(130,156,110,.3)', tree: 'rgba(92,116,78,.3)', house: 'rgba(164,92,80,.44)', lots: ['rgba(206,158,140,.3)', 'rgba(206,158,140,.3)', 'rgba(204,166,146,.3)', 'rgba(172,190,150,.34)'] },
};

/** A smooth line through the points */
function trace(g: G, way: Way): void {
  g.beginPath();
  g.moveTo(way[0]![0], way[0]![1]);
  for (let i = 1; i < way.length - 1; i++) {
    const [x, y] = way[i]!, [nx, ny] = way[i + 1]!;
    g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  g.lineTo(way[way.length - 1]![0], way[way.length - 1]![1]);
}
function stroke(g: G, way: Way, width: number, color: string): void {
  trace(g, way);
  g.lineWidth = width; g.strokeStyle = color; g.stroke();
}
function line(g: G, ax: number, ay: number, bx: number, by: number, width: number, color: string): void {
  g.lineWidth = width; g.strokeStyle = color;
  g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
}
function cloud(g: G, x: number, y: number, r: number, color: string, alpha: number): void {
  const k = g.createRadialGradient(x, y, 0, x, y, r);
  k.addColorStop(0, `rgba(${color},${alpha})`); k.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function lot(g: G, l: Lot): void {
  const cos = Math.cos(l.turn), sin = Math.sin(l.turn), w = l.w / 2, h = l.h / 2;
  const corner = (x: number, y: number): [number, number] => [l.x + x * cos - y * sin, l.y + x * sin + y * cos];
  g.moveTo(...corner(-w, -h)); g.lineTo(...corner(w, -h)); g.lineTo(...corner(w, h)); g.lineTo(...corner(-w, h)); g.closePath();
}

/** How high the land is, on a grid fine enough for lines and shades */
const BANDS = 5, STEP = 0.2, NX = Math.round(COLS / STEP), NY = Math.round(ROWS / STEP);
function measure(land: Land): Float32Array {
  const high = new Float32Array((NX + 1) * (NY + 1));
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) high[j * (NX + 1) + i] = land.high(i * STEP, j * STEP);
  return high;
}
/** Lines of equal height, every fifth one stronger, for the rows from top to end */
function contours(g: G, high: Float32Array, top: number, end: number, thin: string, thick: string): void {
  const paths: number[][] = [[], []], cuts: number[] = [];
  for (let j = top; j < end; j++)
    for (let i = 0; i < NX; i++) {
      const x = i * STEP, y = j * STEP, k = j * (NX + 1) + i, a = high[k]!, b = high[k + 1]!, c = high[k + NX + 2]!, d = high[k + NX + 1]!;
      const most = Math.max(a, b, c, d);
      for (let level = Math.ceil(Math.min(a, b, c, d)); level <= most; level++) {
        cuts.length = 0;
        if (a < level !== b < level) cuts.push(x + (STEP * (level - a)) / (b - a), y);
        if (b < level !== c < level) cuts.push(x + STEP, y + (STEP * (level - b)) / (c - b));
        if (c < level !== d < level) cuts.push(x + STEP - (STEP * (level - c)) / (d - c), y + STEP);
        if (d < level !== a < level) cuts.push(x, y + STEP - (STEP * (level - d)) / (a - d));
        for (let n = 0; n + 3 < cuts.length; n += 4) paths[level % 5 ? 0 : 1]!.push(cuts[n]!, cuts[n + 1]!, cuts[n + 2]!, cuts[n + 3]!);
      }
    }
  paths.forEach((path, strong) => {
    g.beginPath();
    for (let i = 0; i < path.length; i += 4) { g.moveTo(path[i]!, path[i + 1]!); g.lineTo(path[i + 2]!, path[i + 3]!); }
    g.lineWidth = strong ? 0.026 : 0.015;
    g.strokeStyle = strong ? thick : thin;
    g.stroke();
  });
}
/** Slopes that look away from the light are a little darker: mountains. Painted small and drawn large, so that it is soft. */
function shades(g: G, high: Float32Array): void {
  const small = sheet(NX, NY);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * (NX + 1) + i, slope = high[k + 1]! - high[k]! + (high[k + NX + 1]! - high[k]!), dark = Math.min(0.15, Math.abs(slope) * 0.15);
      if (dark < 0.012) continue;
      small.g.fillStyle = slope < 0 ? `rgba(84,106,150,${dark.toFixed(3)})` : `rgba(228,236,248,${(dark * 1.2).toFixed(3)})`;
      small.g.fillRect(i, j, 1, 1);
    }
  g.drawImage(small.canvas, 0, 0, COLS, ROWS);
}

function woods(g: G, land: Land): void {
  const { wood, tree } = PAPER[land.region], firs = land.region === 'winter';
  land.woods.forEach(({ x, y, r }, n) => {
    const edge: [number, number][] = [];
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI * 2, k = r * (0.72 + hash(n + land.seed * 9, i % 26) * 0.46);
      edge.push([x + Math.cos(a) * k * 1.2, y + Math.sin(a) * k * 0.8]);
    }
    trace(g, edge);
    g.fillStyle = wood; g.fill();
    g.beginPath();
    for (let i = 0; i < r * r * 9; i++) {
      const a = hash(n, i, land.seed) * 7, k = Math.sqrt(hash(n, i, land.seed + 500)) * r * 0.75, tx = x + Math.cos(a) * k * 1.2, ty = y + Math.sin(a) * k * 0.8;
      if (firs) { g.moveTo(tx - 0.06, ty + 0.08); g.lineTo(tx, ty - 0.1); g.lineTo(tx + 0.06, ty + 0.08); continue; }
      g.moveTo(tx + 0.07, ty); g.arc(tx, ty, 0.07, 0, 7); g.moveTo(tx + 0.07, ty); g.lineTo(tx + 0.13, ty);
    }
    g.strokeStyle = tree; g.lineWidth = 0.022; g.stroke();
  });
}

/** Fields with furrows, or the blocks of a city with streets between them */
function lots(g: G, land: Land): void {
  const colors = PAPER[land.region].lots;
  colors.forEach((color, n) => {
    g.beginPath();
    for (const l of land.lots) if (Math.floor(l.tone * colors.length) === n) lot(g, l);
    g.fillStyle = color; g.fill();
  });
  if (land.region !== 'farm') return;
  g.beginPath();
  for (const l of land.lots) {
    lot(g, l);
    if (l.tone % 0.25 > 0.11) continue;
    const cos = Math.cos(l.turn), sin = Math.sin(l.turn), w = l.w / 2 - 0.08;
    for (let y = -l.h / 2 + 0.16; y < l.h / 2; y += 0.2) { g.moveTo(l.x - w * cos - y * sin, l.y - w * sin + y * cos); g.lineTo(l.x + w * cos - y * sin, l.y + w * sin + y * cos); }
  }
  g.lineWidth = 0.018; g.strokeStyle = 'rgba(138,116,62,.3)'; g.stroke();
}

function waters(g: G, land: Land): void {
  const { water, open, bank } = PAPER[land.region];
  // All banks first, so that what flows together has none between
  for (const edge of [0.06, 0]) for (const { way, width } of land.water) stroke(g, way, width + edge, edge ? bank : open);
  if (land.sea) {
    trace(g, land.sea);
    g.fillStyle = open; g.fill();
    // The same shore again and again, fainter and fainter, as deep water is drawn. No line around it: one drives across.
    g.save();
    g.clip();
    for (const [wide, alpha] of [[0.5, 0.16], [1, 0.12], [1.7, 0.08]] as const) { stroke(g, land.sea, wide + 0.05, `rgba(70,120,160,${alpha})`); stroke(g, land.sea, wide, open); }
    g.restore();
  }
  for (const edge of [0.075, 0]) {
    g.beginPath();
    for (const i of land.lake)
      for (let k = 0; k < 16; k++) {
        const x = (i % COLS) + 0.125 + (k % 4) * 0.25, y = Math.floor(i / COLS) + 0.125 + Math.floor(k / 4) * 0.25, r = 0.28 + noise(x * 0.55 + land.seed, y * 0.55 + 3) * 0.75 + edge / 2;
        g.moveTo(x + r, y); g.arc(x, y, r, 0, 7);
      }
    g.fillStyle = edge ? bank : water; g.fill();
  }
}
/** Reeds where the land is low, along the river */
function marsh(g: G, land: Land): void {
  const way = land.water[0]?.way;
  if (land.region !== 'river' || !way) return;
  g.beginPath();
  for (let i = 0; i < 150; i++) {
    const [px, py] = way[Math.floor(hash(land.seed, i, 21) * way.length)]!, a = hash(land.seed, i, 22) * 7, d = 0.8 + hash(land.seed, i, 23) * 0.9, x = px + Math.cos(a) * d, y = py + Math.sin(a) * d;
    if (way.some(([wx, wy]) => Math.hypot(wx - x, wy - y) < 0.72)) continue;
    g.moveTo(x - 0.1, y); g.lineTo(x + 0.1, y); g.moveTo(x, y); g.lineTo(x, y - 0.1); g.moveTo(x - 0.05, y); g.lineTo(x - 0.07, y - 0.07); g.moveTo(x + 0.05, y); g.lineTo(x + 0.07, y - 0.07);
  }
  g.lineWidth = 0.018; g.strokeStyle = 'rgba(58,106,120,.5)'; g.stroke();
}
function ways(g: G, land: Land): void {
  const { road, edge } = PAPER[land.region], wide = land.region === 'coast' ? 0.24 : 0.15;
  if (land.rail) {
    stroke(g, land.rail, 0.03, 'rgba(80,68,58,.34)');
    g.setLineDash([0.02, 0.28]); stroke(g, land.rail, 0.12, 'rgba(80,68,58,.34)'); g.setLineDash([]);
  }
  g.setLineDash([0.2, 0.15]);
  for (const way of land.paths) stroke(g, way, 0.032, edge);
  g.setLineDash([]);
  for (const way of land.roads) stroke(g, way, wide + 0.07, edge);
  for (const way of land.roads) stroke(g, way, wide, road);
}
function signs(g: G, land: Land): void {
  g.beginPath();
  for (const h of land.houses) lot(g, h);
  g.fillStyle = PAPER[land.region].house; g.fill();
  g.fillStyle = `rgba(${INKED},.55)`; g.font = 'italic 0.22px serif'; g.textAlign = 'left';
  for (const { x, y, high } of land.peaks) {
    g.beginPath(); g.moveTo(x, y - 0.09); g.lineTo(x + 0.09, y + 0.06); g.lineTo(x - 0.09, y + 0.06); g.closePath(); g.fill();
    g.fillText(String(high), x + 0.16, y + 0.09);
  }
}

/** Folds of a map that has been carried: a light and a dark side, rubbed where two cross */
function folds(g: G): void {
  const e = MARGIN, across = [COLS / 4, COLS / 2, (COLS * 3) / 4], down = [ROWS / 2];
  const crease = (x0: number, y0: number, x1: number, y1: number, flip: boolean): void => {
    const dx = x0 === x1 ? 1 : 0, dy = 1 - dx, side = flip ? -1 : 1;
    for (const [off, color] of [[-0.09, '255,252,240,.09'], [-0.03, '255,252,240,.2'], [0.03, '90,66,40,.14'], [0.09, '90,66,40,.06']] as const)
      line(g, x0 + dx * off * side, y0 + dy * off * side, x1 + dx * off * side, y1 + dy * off * side, 0.065, `rgba(${color})`);
  };
  across.forEach((x, i) => crease(x, -e, x, ROWS + e, i === 1));
  down.forEach((y) => crease(-e, y, COLS + e, y, false));
  for (const x of across)
    for (const y of [-e, ...down, ROWS + e]) {
      cloud(g, x, y, 0.45, '255,250,232', 0.4);
      for (let i = 0; i < 14; i++) line(g, x + (hash(i, x * 7, y) - 0.5) * 0.5, y + (hash(i, y * 7, x) - 0.5) * 0.5, x + (hash(i, 3, y) - 0.5) * 0.5, y + (hash(i, 4, x) - 0.5) * 0.5, 0.01, 'rgba(120,96,66,.2)');
    }
}

const wide = COLS + 2 * MARGIN, deep = ROWS + 2 * MARGIN;
export const heightOf = (px: number): number => Math.round((deep * px) / wide);
/** From here on one tile is 1, and 0/0 is the corner of the first one */
function onPaper(g: G, px: number): void {
  const s = px / wide;
  g.setTransform(s, 0, 0, s, MARGIN * s, MARGIN * s);
  g.lineCap = 'round'; g.lineJoin = 'round';
}

/** What every sheet has: damp, fingers, folds, grain, the grid. Most of the work, so it is done once and laid over every map. */
export function paintWear(px: number): HTMLCanvasElement {
  const e = MARGIN, { canvas, g } = sheet(px, heightOf(px));
  onPaper(g, px);
  for (let i = 0; i < 230; i++) cloud(g, hash(i, 1) * wide - e, hash(i, 2) * deep - e, 0.4 + hash(i, 3) * 2.2, i % 3 ? '140,120,86' : '255,253,244', 0.05 + hash(i, 4) * 0.04);
  // The grid agrees with the tiles; columns have letters, rows numbers
  for (let c = 0; c <= COLS; c++) line(g, c, 0, c, ROWS, 0.012, `rgba(${INKED},.2)`);
  for (let r = 0; r <= ROWS; r++) line(g, 0, r, COLS, r, 0.012, `rgba(${INKED},.2)`);
  g.strokeStyle = `rgba(${INKED},.8)`; g.lineWidth = 0.035; g.strokeRect(0, 0, COLS, ROWS);
  // The frame of the sheet, beyond the rail that stands on it. Letters and numbers are on the rail.
  g.lineWidth = 0.014; g.strokeRect(-0.46, -0.46, COLS + 0.92, ROWS + 0.92);
  for (let c = 0; c <= COLS; c++) for (const y of [-0.46, ROWS + 0.36]) line(g, c, y, c, y + 0.1, 0.014, `rgba(${INKED},.45)`);

  folds(g);
  // Where a mug has stood, pin holes, grain
  g.strokeStyle = 'rgba(128,84,44,.17)'; g.lineWidth = 0.075;
  g.beginPath(); g.arc(18.9, 12.6, 0.82, 0.5, 5.6); g.stroke();
  cloud(g, 18.9, 12.6, 0.8, '140,100,55', 0.09);
  for (let i = 0; i < 24; i++) {
    const x = hash(i, 71) * COLS, y = hash(i, 72) * ROWS;
    g.fillStyle = 'rgba(70,50,32,.5)'; g.beginPath(); g.arc(x, y, 0.022, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,250,236,.6)'; g.beginPath(); g.arc(x - 0.02, y - 0.02, 0.014, 0, 7); g.fill();
  }
  for (let i = 0; i < 5200; i++) {
    const x = hash(i, 81) * wide - e, y = hash(i, 82) * deep - e, a = noise(x * 2, y * 2) * 9;
    line(g, x, y, x + Math.cos(a) * 0.05, y + Math.sin(a) * 0.05, 0.009, i % 2 ? 'rgba(110,86,52,.16)' : 'rgba(255,251,236,.2)');
  }
  // Worn and browned at the edge of the sheet
  for (let k = 0; k < 6; k++) {
    g.strokeStyle = 'rgba(126,94,52,.09)'; g.lineWidth = 0.05 + k * 0.05;
    g.strokeRect(-e, -e, wide, deep);
  }
  return canvas;
}

/** Draws a land on a canvas that may have another one on it. A piece with every step, so that no picture has to wait for all of it. */
export function* paintMap(canvas: HTMLCanvasElement, land: Land, wear: HTMLCanvasElement): Generator<void, void, void> {
  const g = canvas.getContext('2d')!, px = canvas.width, e = MARGIN, look = PAPER[land.region], turnX = hash(land.seed, 95) < 0.5, turnY = hash(land.seed, 96) < 0.5;
  // Everything that is set is set anew in every piece: nobody else may draw here, but a clip must not stay
  const piece = (draw: () => void): void => {
    g.save(); onPaper(g, px);
    g.beginPath(); g.rect(0, 0, COLS, ROWS); g.clip();
    draw();
    g.restore();
  };
  g.save(); onPaper(g, px); g.fillStyle = look.paper; g.fillRect(-e, -e, wide, deep); g.restore();
  piece(() => { lots(g, land); woods(g, land); });
  yield;
  const high = measure(land);
  yield;
  if (land.region === 'winter') { piece(() => shades(g, high)); yield; }
  // Thousands of short lines are what takes longest in Firefox
  for (let n = 0; n < BANDS; n++) { piece(() => contours(g, high, Math.round((NY * n) / BANDS), Math.round((NY * (n + 1)) / BANDS), look.line, look.strong)); yield; }
  piece(() => { waters(g, land); marsh(g, land); ways(g, land); signs(g, land); });
  yield;
  // The other way round for some, so that not every sheet has its stains in the same place
  g.save();
  g.setTransform(turnX ? -1 : 1, 0, 0, turnY ? -1 : 1, turnX ? px : 0, turnY ? canvas.height : 0);
  g.drawImage(wear, 0, 0);
  g.restore();
}
