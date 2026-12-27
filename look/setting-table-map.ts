/**
 * The paper map that is glued on the table, drawn in code: an invented country without names. It is only a picture, so everything on it
 * stays pale and thin: nothing may look as if a shell could bounce off it.
 */
import { COLS, ROWS } from '../core/map';
import { fbm, hash, noise, sheet } from './setting-util';

/** How far the paper reaches beyond the tiles */
export const MARGIN = 0.66;
const INKED = '110,88,62';

type G = CanvasRenderingContext2D;
type Way = readonly (readonly [number, number])[];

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

/** Lines of equal height over invented hills, every fifth one stronger */
function contours(g: G): void {
  const step = 0.16, nx = Math.ceil(COLS / step), ny = Math.ceil(ROWS / step), high = new Float32Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) high[j * (nx + 1) + i] = fbm(i * step * 0.2 + 17, j * step * 0.2 + 5, 3) * 22;
  const paths: number[][] = [[], []];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = i * step, y = j * step;
      const corners = [[x, y, high[j * (nx + 1) + i]!], [x + step, y, high[j * (nx + 1) + i + 1]!], [x + step, y + step, high[(j + 1) * (nx + 1) + i + 1]!], [x, y + step, high[(j + 1) * (nx + 1) + i]!]] as const;
      const values = corners.map((c) => c[2]);
      for (let level = Math.ceil(Math.min(...values)); level <= Math.max(...values); level++) {
        const cuts: number[] = [];
        for (let k = 0; k < 4; k++) {
          const a = corners[k]!, b = corners[(k + 1) % 4]!;
          if (a[2] < level === b[2] < level) continue;
          const t = (level - a[2]) / (b[2] - a[2]);
          cuts.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
        }
        for (let k = 0; k + 3 < cuts.length; k += 4) paths[level % 5 ? 0 : 1]!.push(cuts[k]!, cuts[k + 1]!, cuts[k + 2]!, cuts[k + 3]!);
      }
    }
  paths.forEach((path, strong) => {
    g.beginPath();
    for (let i = 0; i < path.length; i += 4) { g.moveTo(path[i]!, path[i + 1]!); g.lineTo(path[i + 2]!, path[i + 3]!); }
    g.lineWidth = strong ? 0.026 : 0.014;
    g.strokeStyle = strong ? 'rgba(156,112,70,.34)' : 'rgba(156,112,70,.23)';
    g.stroke();
  });
}

const RIVER: Way = [[-0.2, 10.6], [2.4, 10.1], [4.2, 11.6], [7.2, 11.2], [9, 9.2], [10.4, 7.2], [13.2, 6.6], [14.6, 4.4], [17.6, 3.9], [19.2, 1.7], [22.2, 1.1]];
const ROADS: readonly Way[] = [
  [[-0.2, 3.4], [3.6, 3.9], [6.8, 2.6], [10.6, 3.1], [13.2, 6.7], [16.2, 8.4], [18.4, 11.4], [22.2, 12]],
  [[5.4, -0.2], [6.8, 2.6], [5.9, 6.4], [7.4, 9.1], [7.2, 11.2], [8.6, 15.2]],
  [[13.2, 6.7], [12.8, 10.4], [15.6, 13.2], [15.2, 15.2]],
];
/** Woods: centre and size */
const WOODS: readonly (readonly [number, number, number])[] = [[2.2, 1.5, 1.5], [3.4, 7.3, 1.7], [11.4, 12.9, 1.8], [16.9, 1.6, 1.2], [19.4, 6.6, 1.9], [20.6, 13.7, 1.1], [9.6, 1.1, 0.9]];

function woods(g: G): void {
  WOODS.forEach(([x, y, r], n) => {
    const edge: [number, number][] = [];
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI * 2, k = r * (0.72 + hash(n, i % 26) * 0.46);
      edge.push([x + Math.cos(a) * k * 1.2, y + Math.sin(a) * k * 0.8]);
    }
    trace(g, edge);
    g.fillStyle = 'rgba(128,150,104,.2)'; g.fill();
    // Little rings for trees
    g.strokeStyle = 'rgba(92,112,74,.34)'; g.lineWidth = 0.022;
    for (let i = 0; i < r * r * 9; i++) {
      const a = hash(n, i, 1) * 7, k = Math.sqrt(hash(n, i, 2)) * r * 0.75, tx = x + Math.cos(a) * k * 1.2, ty = y + Math.sin(a) * k * 0.8;
      g.beginPath(); g.arc(tx, ty, 0.07, 0, 7); g.stroke();
      line(g, tx + 0.07, ty, tx + 0.13, ty, 0.018, 'rgba(92,112,74,.3)');
    }
  });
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

export function paintMap(px: number): HTMLCanvasElement {
  const e = MARGIN, wide = COLS + 2 * e, deep = ROWS + 2 * e, s = px / wide, { canvas, g } = sheet(px, Math.round(deep * s));
  g.scale(s, s); g.translate(e, e);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.fillStyle = '#d0ccbb'; g.fillRect(-e, -e, wide, deep);
  // Paper that has seen damp and fingers
  for (let i = 0; i < 230; i++) cloud(g, hash(i, 1) * wide - e, hash(i, 2) * deep - e, 0.4 + hash(i, 3) * 2.2, i % 3 ? '140,120,86' : '255,253,244', 0.06 + hash(i, 4) * 0.05);

  g.save();
  g.beginPath(); g.rect(0, 0, COLS, ROWS); g.clip();
  woods(g);
  contours(g);
  stroke(g, RIVER, 0.34, 'rgba(96,128,146,.4)');
  stroke(g, RIVER, 0.25, '#c3cbc0');
  stroke(g, [[7.2, 11.2], [6.4, 13.4], [4.6, 15.2]], 0.07, 'rgba(96,128,146,.42)');
  for (const road of ROADS) stroke(g, road, 0.17, 'rgba(128,96,66,.42)');
  for (const road of ROADS) stroke(g, road, 0.09, '#d9c9a4');
  // A railway and paths
  const rail: Way = [[-0.2, 7.9], [4.6, 9], [11, 10.4], [17, 10.2], [22.2, 8.6]];
  stroke(g, rail, 0.028, 'rgba(90,76,62,.26)');
  g.setLineDash([0.02, 0.3]); stroke(g, rail, 0.11, 'rgba(90,76,62,.26)');
  g.setLineDash([0.22, 0.16]); stroke(g, [[10.6, 3.1], [11.9, 0.9], [14.6, 1.2], [15.4, -0.2]], 0.035, 'rgba(128,96,66,.34)');
  stroke(g, [[5.9, 6.4], [8.6, 5.2], [10.4, 7.2]], 0.035, 'rgba(128,96,66,.34)');
  g.setLineDash([]);
  // Marsh and a few heights
  for (let i = 0; i < 46; i++) {
    const x = 16.2 + hash(i, 61) * 4, y = 13 + hash(i, 62) * 1.7;
    line(g, x, y, x + 0.16, y, 0.018, 'rgba(96,128,146,.4)');
    line(g, x + 0.08, y, x + 0.08, y - 0.07, 0.014, 'rgba(96,128,146,.4)');
  }
  g.fillStyle = `rgba(${INKED},.55)`; g.font = 'italic 0.22px serif'; g.textAlign = 'left';
  for (const [x, y, h] of [[8.4, 4.4, 214], [15.3, 11.8, 187], [1.7, 13.2, 242], [20.3, 3.6, 176]] as const) {
    g.beginPath(); g.moveTo(x, y - 0.09); g.lineTo(x + 0.09, y + 0.06); g.lineTo(x - 0.09, y + 0.06); g.closePath(); g.fill();
    g.fillText(String(h), x + 0.16, y + 0.09);
  }
  g.restore();

  // The grid agrees with the tiles; columns have letters, rows numbers
  for (let c = 0; c <= COLS; c++) line(g, c, 0, c, ROWS, 0.012, `rgba(${INKED},.2)`);
  for (let r = 0; r <= ROWS; r++) line(g, 0, r, COLS, r, 0.012, `rgba(${INKED},.2)`);
  g.strokeStyle = `rgba(${INKED},.8)`; g.lineWidth = 0.035; g.strokeRect(0, 0, COLS, ROWS);
  // The frame of the sheet, beyond the rail that stands on it. Letters and numbers are on the rail.
  g.lineWidth = 0.014; g.strokeRect(-0.46, -0.46, COLS + 0.92, ROWS + 0.92);
  for (let c = 0; c <= COLS; c++) for (const y of [-0.46, ROWS + 0.36]) line(g, c, y, c, y + 0.1, 0.014, `rgba(${INKED},.45)`);

  folds(g);
  // Where a mug has stood, pin holes, pencil strokes rubbed out, grain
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
