/**
 * The tank on a card: a slowly turning model, the same one as on the table. All cards share one WebGL picture that is copied
 * to them. Without WebGL the card shows the tank from above, as the flat picture draws it. three.js is only loaded for this.
 */
import type { Frame } from '../core/frame';
import { TANK_IDS, TEAM_IDS, type TankId, type TeamId } from '../core/roster';
import { tank as drawFlat } from '../scene/flat';

export interface Shown { canvas: HTMLCanvasElement; tank: TankId; team: TeamId | null; color: string }
const W = 320, H = 190, APART = 20;

/** Reads the canvases of the cards that are on the screen */
function cards(layer: HTMLElement): Shown[] {
  return Array.from(layer.querySelectorAll<HTMLCanvasElement>('canvas[data-tank]'), (canvas) => ({
    canvas, color: canvas.dataset.color!,
    tank: TANK_IDS.find((id) => id === canvas.dataset.tank) ?? 'sherman', team: TEAM_IDS.find((id) => id === canvas.dataset.team) ?? null,
  }));
}

export function card(tank: TankId, team: TeamId | null, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = 'tank';
  c.width = W; c.height = H;
  Object.assign(c.dataset, { tank, color, ...(team && { team }) });
  return c;
}

function flatCard(s: Shown, angle: number): void {
  const g = s.canvas.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.setTransform(150, 0, 0, 150, W / 2, H / 2);
  g.save();
  drawFlat(g, s.tank, angle, angle, s.color);
  g.restore();
}

type Model = (s: Shown, index: number, angle: number) => void;

async function models(): Promise<Model | null> {
  const [three, { makeShape }, { dress }, { createTanks }] = await Promise.all([import('three'), import('../look/shapes'), import('../look/dress'), import('../look/tanks')]);
  const { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } = three;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setSize(W, H, false);
  const scene = new Scene(), camera = new PerspectiveCamera(22, W / H, 0.1, 50), sun = new DirectionalLight('#fff2da', 2.6);
  sun.position.set(-3, 6, 4);
  scene.add(sun, new HemisphereLight('#e4ecff', '#6a5848', 1.6));
  const shown: Shown[] = [];
  // Every card has a place of its own far from the others, the camera goes from one to the next
  const part = createTanks('table', { shape: makeShape, dress, marks: false, size: 1, tankOf: (who) => shown[-1 - who]!.tank, teamOf: (who) => shown[-1 - who]!.team })(
    { colors: () => shown.map((s) => s.color), aims: () => null, shake: () => {}, low: () => true });
  scene.add(part.group);
  const frame = { events: [], tanks: [] } as unknown as Frame;
  let time = 0;
  return (s, index, angle) => {
    shown[index] = s;
    // A player's who is -1 - seat: the other way round it is the index of the card
    const pose = { id: index, who: -1 - index, x: index * APART, z: 0, hull: angle, horn: angle, hidden: false };
    part.update({ frame, prev: frame, k: 1, dt: 0, time: time++, poses: [pose] });
    camera.position.set(index * APART, 1.85, 3.1);
    camera.lookAt(index * APART, 0.17, 0);
    renderer.render(scene, camera);
    const g = s.canvas.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    g.drawImage(renderer.domElement, 0, 0, W, H);
  };
}

let model: Model | null = null, asked = false, last = 0;
/** Draws the tanks of all cards, about 30 times a second. flat: without 3D. */
export function turntable(layer: HTMLElement, now: number, flat: boolean): void {
  if (now - last < 30) return;
  const all = cards(layer);
  if (!all.length) return;
  last = now;
  if (!flat && !asked) {
    asked = true;
    void models().then((m) => { model = m; }, (error) => console.warn('No model of the tank:', error));
  }
  const angle = 0.6 + now / 2600;
  all.forEach((s, i) => {
    if (!flat && model) model(s, i, angle);
    if (flat) flatCard(s, -0.5);
  });
}
