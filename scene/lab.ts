/** Shows single parts of the 3D picture while they are built: /lab.html?part=desk,beetles&mission=9&zoom=3&x=11&z=7&at=4. Not part of the game. */
import { AmbientLight, Color, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { TICK } from '../core/content';
import { demo } from '../core/demo';
import { takeFrame } from '../core/frame';
import { COLS, ROWS } from '../core/map';
import { createRun, isOver, stepRun } from '../core/run';
import { TILT, VIEW, type Around, type MakePart, type Moment, type Part } from './parts';

const q = new URLSearchParams(location.search), num = (key: string, or: number): number => (q.has(key) ? Number(q.get(key)) : or);
const files = import.meta.glob<Record<string, unknown>>('./*.ts');
const NAMES: Record<string, string> = { desk: 'createDesk', beetles: 'createBeetles', effects: 'createEffects' };
const around: Around = { colors: () => ['#3d9bff', '#ff5d5d', '#58cf6b', '#c77dff', '#ffb03c', '#2ec4c4', '#e85aa8', '#9a6b4a'], aims: () => null, shake: () => {}, low: () => q.has('low') };

const canvas = document.querySelector('canvas')!, renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
const scene = new Scene();
scene.background = new Color('#17111f');
const sun = new DirectionalLight('#ffe2b0', 3);
sun.position.set(4, 16, -2); sun.target.position.set(COLS / 2, 0, ROWS / 2); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12, near: 1, far: 40 });
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun, sun.target, new AmbientLight('#8fa4ff', 1.1));

const cx = num('x', COLS / 2), cz = num('z', ROWS / 2), far = 42 / num('zoom', 1), lean = (TILT * Math.PI) / 180;
const camera = new PerspectiveCamera(VIEW, innerWidth / innerHeight, 0.1, 200);
camera.position.set(cx, Math.cos(lean) * far, cz + Math.sin(lean) * far);
camera.lookAt(cx, 0, cz);

const parts: Part[] = [];
for (const name of (q.get('part') ?? 'desk,beetles,effects').split(',')) {
  const load = files[`./${name}.ts`];
  if (!load) { console.warn(`no part ${name} yet`); continue; }
  const part = ((await load())[NAMES[name]!] as MakePart)(around);
  parts.push(part);
  scene.add(part.group);
}

const run = createRun(num('seed', 3), num('players', 2), 100, num('mission', 9)), walked = new Map<number, number>();
let prev = takeFrame(run), frame = prev, time = 0;
parts.forEach((p) => p.push(frame, true));
function step(): void {
  if (isOver(run)) return;
  run.seats.forEach((_, i) => demo(run, i));
  stepRun(run);
  prev = frame; frame = takeFrame(run); time += TICK;
  const poses = frame.tanks.map(([id, who, x, z, hull, horn, flags]) => {
    const old = prev.tanks.find((t) => t[0] === id), way = (walked.get(id) ?? 0) + (old ? Math.hypot(x - old[2], z - old[3]) : 0);
    walked.set(id, way);
    return { id, who, x, z, hull, horn, walked: way, hidden: flags === 1 };
  });
  const m: Moment = { frame, prev, k: 1, dt: TICK, time, poses };
  for (const p of parts) { p.push(frame, frame.mission !== prev.mission); p.update(m); }
}
// at: seconds into the run, then the picture stands still
for (let i = 0; i < num('at', 0) / TICK; i++) step();
renderer.setAnimationLoop(() => { if (!q.has('at')) step(); renderer.render(scene, camera); document.body.dataset.ready = String(renderer.info.render.calls); });
