/**
 * The plain civil flags of the teams, drawn in code so that the tanks, the menu and the HUD show the same ones. No emblem of
 * any army, party or regime.
 */
import type { TeamId } from './kit';

type Pen = CanvasRenderingContext2D;
/** Fills the rectangle x, y, w, h. The flags are made for 3:2 and stretch with it, only stars and the leaf keep their shape. */
type Draw = (g: Pen, x: number, y: number, w: number, h: number) => void;

function fill(g: Pen, color: string, x: number, y: number, w: number, h: number): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
const rows = (colors: readonly string[]): Draw => (g, x, y, w, h) =>
  colors.forEach((c, i) => fill(g, c, x, y + (i * h) / colors.length, w, h / colors.length + 0.5));
const columns = (colors: readonly string[]): Draw => (g, x, y, w, h) =>
  colors.forEach((c, i) => fill(g, c, x + (i * w) / colors.length, y, w / colors.length + 0.5, h));

function shape(g: Pen, color: string, points: readonly (readonly [number, number])[]): void {
  g.fillStyle = color;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
}

const usa: Draw = (g, x, y, w, h) => {
  rows(Array.from({ length: 13 }, (_, i) => (i % 2 ? '#f4f1ea' : '#b22234')))(g, x, y, w, h);
  const wide = w * 0.45, high = (h * 7) / 13, r = high * 0.042;
  fill(g, '#2a3566', x, y, wide, high);
  // Nine rows of six and five stars in turn
  for (let row = 0; row < 9; row++)
    for (let i = 0; i < (row % 2 ? 5 : 6); i++) {
      const sx = x + ((i * 2 + 1 + (row % 2)) * wide) / 12, sy = y + ((row + 1) * high) / 10;
      shape(g, '#f4f1ea', Array.from({ length: 10 }, (_, k) => {
        const a = (k * Math.PI) / 5, d = (k % 2 ? 0.4 : 1) * r * 1.3;
        return [sx + Math.sin(a) * d, sy - Math.cos(a) * d] as const;
      }));
    }
};

const britain: Draw = (g, x, y, w, h) => {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  // Drawn on the official field of 60 by 30 and stretched
  g.translate(x, y);
  g.scale(w / 60, h / 30);
  fill(g, '#012169', 0, 0, 60, 30);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(60, 30);
  g.moveTo(60, 0);
  g.lineTo(0, 30);
  g.stroke();
  // The red saltire sits off centre, the other way round in each half
  const red = '#c8102e';
  shape(g, red, [[0, 0], [30, 15], [26, 15], [0, 2]]);
  shape(g, red, [[30, 15], [60, 30], [60, 28], [34, 15]]);
  shape(g, red, [[30, 15], [60, 0], [56, 0], [30, 13]]);
  shape(g, red, [[30, 15], [0, 30], [4, 30], [30, 17]]);
  fill(g, '#ffffff', 25, 0, 10, 30);
  fill(g, '#ffffff', 0, 10, 60, 10);
  fill(g, red, 27, 0, 6, 30);
  fill(g, red, 0, 12, 60, 6);
  g.restore();
};

/** Right half of the eleven pointed maple leaf, from the tip down to the stem, in a square from -1 to 1 */
const LEAF: readonly (readonly [number, number])[] = [
  [0, -1], [0.2, -0.62], [0.42, -0.73], [0.33, -0.2], [0.6, -0.46], [0.66, -0.28], [0.95, -0.34], [0.82, 0.05], [0.96, 0.13],
  [0.45, 0.53], [0.53, 0.72], [0.05, 0.64], [0.06, 1],
];
const canada: Draw = (g, x, y, w, h) => {
  fill(g, '#f7f5f0', x, y, w, h);
  fill(g, '#d52b1e', x, y, w / 4, h);
  fill(g, '#d52b1e', x + (w * 3) / 4, y, w / 4 + 0.5, h);
  const r = Math.min(h * 0.44, w * 0.23), cx = x + w / 2, cy = y + h / 2;
  const side = (s: number) => LEAF.map(([px, py]) => [cx + s * px * r, cy + py * r] as const);
  shape(g, '#d52b1e', [...side(1), ...side(-1).reverse()]);
};

const FLAGS: Record<TeamId, Draw> = {
  germany: rows(['#1d1d1b', '#cc1220', '#f6c500']),
  usa,
  britain,
  france: columns(['#1f3f8f', '#f4f1ea', '#d8232a']),
  poland: rows(['#f7f5f0', '#d4213d']),
  canada,
};

/** Draws the flag of a team into the rectangle x, y, w, h of a canvas */
export function drawFlag(g: CanvasRenderingContext2D, team: TeamId, x: number, y: number, w: number, h: number): void {
  g.save();
  FLAGS[team](g, x, y, w, h);
  g.restore();
}
