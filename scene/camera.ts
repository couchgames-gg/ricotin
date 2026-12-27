/**
 * The fixed camera over the desk, without any DOM. It leans TILT degrees from straight down and looks from the front, so large rows are nearer.
 * Its angle of view is VIEW over the whole height of the picture; the distance and the point it looks through (an off-centre projection)
 * are chosen so that the desk fills the free rectangle that the room at the edges leaves.
 */
import type { PerspectiveCamera } from 'three';
import type { Room } from '../core/draw';
import { COLS, ROWS } from '../core/map';
import { EDGE, HEIGHT, TILT, VIEW } from './parts';

/** The height at which shells fly: aiming goes to this plane */
export const AIM_Y = 0.25;
const LEAN = (TILT * Math.PI) / 180, SIN = Math.sin(LEAN), COS = Math.cos(LEAN);

/** Everything in CSS pixels of the picture, from its top left corner. cx, cy: where the camera looks straight through. */
export interface View { width: number; height: number; focal: number; cx: number; cy: number; distance: number; eye: { x: number; y: number; z: number } }

type Point = readonly [x: number, y: number, z: number];
/** What has to be seen: the border of the desk, and the tops of what stands on its tiles */
export const CORNERS: readonly Point[] = [
  ...[-EDGE, COLS + EDGE].flatMap((x): Point[] => [[x, 0, -EDGE], [x, 0, ROWS + EDGE]]),
  ...[0, COLS].flatMap((x): Point[] => [[x, HEIGHT, 0], [x, HEIGHT, ROWS]]),
];

const eyeAt = (distance: number): View['eye'] => ({ x: COLS / 2, y: distance * COS, z: ROWS / 2 + distance * SIN });
/** A point as the camera sees it: right and up per unit of depth */
function seen(eye: View['eye'], x: number, y: number, z: number): [u: number, v: number] {
  const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, depth = -dy * COS - dz * SIN;
  return [dx / depth, (dy * SIN - dz * COS) / depth];
}
function span(distance: number): { left: number; right: number; low: number; high: number } {
  const eye = eyeAt(distance), at = CORNERS.map((p) => seen(eye, ...p)), u = at.map((p) => p[0]), v = at.map((p) => p[1]);
  return { left: Math.min(...u), right: Math.max(...u), low: Math.min(...v), high: Math.max(...v) };
}

export function fitView(width: number, height: number, room: Room): View {
  const w = Math.max(1, width), h = Math.max(1, height), freeW = Math.max(1, w - room.left - room.right), freeH = Math.max(1, h - room.top - room.bottom);
  const focal = h / 2 / Math.tan((VIEW * Math.PI) / 360);
  const fits = (d: number): boolean => { const s = span(d); return (s.right - s.left) * focal <= freeW && (s.high - s.low) * focal <= freeH; };
  // The nearest distance at which it fits: the picture only gets smaller with more of it
  let near = ROWS, far = ROWS * 2;
  while (!fits(far) && far < 1e7) far *= 2;
  for (let i = 0; i < 50; i++) { const mid = (near + far) / 2; if (fits(mid)) far = mid; else near = mid; }
  const s = span(far);
  return {
    width: w, height: h, focal, distance: far, eye: eyeAt(far),
    cx: room.left + freeW / 2 - (focal * (s.left + s.right)) / 2,
    cy: room.top + freeH / 2 + (focal * (s.low + s.high)) / 2,
  };
}

/** Where a point of the desk is in the picture */
export function project(view: View, x: number, y: number, z: number): { x: number; y: number } {
  const [u, v] = seen(view.eye, x, y, z);
  return { x: view.cx + view.focal * u, y: view.cy - view.focal * v };
}
/** The ray through a pixel, where it meets the plane at this height */
export function unproject(view: View, px: number, py: number, height = AIM_Y): { x: number; z: number } {
  const u = (px - view.cx) / view.focal, v = (view.cy - py) / view.focal, { eye } = view;
  const t = (height - eye.y) / (v * SIN - COS);
  return { x: eye.x + u * t, z: eye.z - (v * COS + SIN) * t };
}

/** Sets a three.js camera to the view. jx, jy shift the picture by pixels, for shaking. */
export function applyView(camera: PerspectiveCamera, view: View, jx = 0, jy = 0): void {
  const { width: w, height: h, eye } = view;
  camera.fov = VIEW;
  camera.aspect = w / h;
  camera.near = Math.max(0.5, view.distance - 30);
  camera.far = view.distance + 40;
  camera.position.set(eye.x, eye.y, eye.z);
  camera.rotation.set(LEAN - Math.PI / 2, 0, 0);
  camera.setViewOffset(w, h, w / 2 - view.cx + jx, h / 2 - view.cy + jy, w, h);
  camera.updateMatrixWorld();
}
