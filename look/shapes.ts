/**
 * Nine real tanks as miniatures, built from plain geometry. Dimensions and sources are at the top of each shape-*.ts.
 *
 * One scale for all: the hull of the Tiger, without its gun, is 1.15 tiles long. x forward, y up, +z the right side of the tank.
 *
 * Tracks: path(way) runs the way the links travel on a tank that drives forward: forwards along the top, down around the front,
 * backwards on the ground. So draw link i at path(i * around / links + travelled), at z = +trackAt and -trackAt, turned by
 * rotation.z = angle. In a link +x is that way, +y points out of the loop (grousers), -y to the wheels (guide horns).
 * Wheels: rotation.z = -travelled / radius. Every kind exists once per side.
 *
 * Slot decal: one texture of 2:1 for the whole tank. Its left half (u 0 to 0.5) is the number, its right half (u 0.5 to 1)
 * the flag of the team, stretched over a square; v 0 to 1, upright and not mirrored. Number and small flag are on both sides of
 * the turret, the large flag lies on the rear deck. No tank carries any other sign.
 *
 * makeShape(id, detail, parts): parts is how far a tank of the campaign is built up, see shape-built.ts. detail below 1 gives fewer segments and leaves small things off, for the game.
 */
import { lighten, Shade } from './shape-kit';
import { churchill } from './shape-churchill';
import { cromwell } from './shape-cromwell';
import { kv1 } from './shape-kv1';
import { panther } from './shape-panther';
import { panzer3 } from './shape-panzer3';
import { panzer4 } from './shape-panzer4';
import { deckFlag } from './shape-parts';
import { sherman } from './shape-sherman';
import { t34 } from './shape-t34';
import { tiger } from './shape-tiger';
import { buildUp, measure, measured, plainParts, type Measures } from './shape-built';
import type { Model } from './shape-model';
import type { Parts } from '../core/content';
import type { BufferGeometry } from 'three';
import type { Piece, TankId, TankShape } from './kit';

const MODELS: Record<TankId, (detail: number) => Model> = { sherman, t34, tiger, panzer3, panzer4, panther, churchill, cromwell, kv1 };

/** Tiles per metre */
export const SCALE = 1.15 / 6.316;

function thicken(gun: Piece, axis: number): void {
  for (const g of Object.values(gun)) {
    const p = (g as BufferGeometry).getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) - axis, z = p.getZ(i);
      if (Math.hypot(y, z) < 0.21) p.setXYZ(i, p.getX(i), axis + y * 1.5, z * 1.5);
    }
  }
}

/** Every tank is made once, which takes its time, and copied from then on */
const made = new Map<string, { shape: TankShape; measures: Measures }>();
function original(id: TankId, detail: number): { shape: TankShape; measures: Measures } {
  const key = `${id} ${detail}`;
  let found = made.get(key);
  if (!found) made.set(key, (found = shaped(id, detail)));
  return found;
}
const copy = (p: Piece): Piece => Object.fromEntries(Object.entries(p).map(([slot, g]) => [slot, (g as BufferGeometry).clone()]));

/** Where the muzzle and the tracks are, without making the shape. wide: of a track */
export function measuresOf(id: TankId, detail = 1, parts?: Parts): Pick<TankShape, 'trackAt' | 'muzzle' | 'turretAt'> & { wide: number } {
  const { shape, measures: m } = original(id, detail), now = parts ? measured(m, parts, detail < 1) : { ...m, wider: 0 };
  return { trackAt: now.trackAt * SCALE, muzzle: now.muzzle * SCALE, turretAt: shape.turretAt, wide: (m.link.max.z - m.link.min.z + now.wider) * SCALE };
}
export function makeShape(id: TankId, detail = 1, parts?: Parts): TankShape {
  const { shape: s, measures } = original(id, detail);
  const own = { ...s, hull: copy(s.hull), turret: copy(s.turret), gun: copy(s.gun), link: copy(s.link), wheels: s.wheels.map((w) => ({ ...w, piece: copy(w.piece) })) };
  if (!parts || plainParts(parts)) return own;
  lighten(detail < 1);
  return buildUp(own, measures, parts, detail < 1, SCALE);
}

function shaped(id: TankId, detail: number): { shape: TankShape; measures: Measures } {
  lighten(detail < 1);
  const m = MODELS[id](detail), k = SCALE;

  // The large flag of the team, draped while everything still is in metres
  m.hull.decal = deckFlag(m.hull, m.deck, detail >= 1);
  // In the game a barrel is less than a pixel wide: the light model has a thicker one, the mantlet stays
  if (detail < 1) thicken(m.gun, m.muzzleY);
  const measures = measure(m);
  // Shade is found while everything still is in metres. The turret is left out of the hull's: it turns.
  const low = new Shade();
  low.add(m.hull);
  for (const w of m.wheels) for (const [x, y, z] of w.at) low.add(w.piece, x, y, z);
  const links = Math.round(m.way.around / m.pitch);
  for (let i = 0; i < links; i++) {
    const p = m.way.path((i * m.way.around) / links);
    for (const z of [m.trackAt, -m.trackAt]) {
      const g = { steel: m.link.steel!.clone().rotateZ(p.angle) };
      low.add(g, p.x, p.y, z);
      g.steel.dispose();
    }
  }
  const high = new Shade();
  high.add(m.hull, -m.turretAt);
  high.add(m.turret);
  high.add(m.gun);
  low.bake(m.hull, k);
  high.bake(m.turret, k);
  high.bake(m.gun, k);
  // Dust of a wheel by the height of its axle; a link goes up and down all the time and gets a middle value
  for (const w of m.wheels) low.bake(w.piece, k, 0, 0, 0, Math.max(0.45, w.at[0]![1]));
  low.bake(m.link, k, 0, 0, 0, 0.5);

  const path = m.way.path;
  const shape: TankShape = {
    hull: m.hull,
    turret: m.turret,
    turretAt: m.turretAt * k,
    gun: m.gun,
    wheels: m.wheels.map((w) => ({ piece: w.piece, radius: w.radius * k, at: w.at.map(([x, y, z]) => [x * k, y * k, z * k] as const) })),
    link: m.link,
    links,
    path: (way) => {
      const p = path(way / k);
      return { x: p.x * k, y: p.y * k, angle: p.angle };
    },
    around: m.way.around * k,
    trackAt: m.trackAt * k,
    muzzle: m.muzzle * k,
    muzzleY: m.muzzleY * k,
    facts: m.facts,
  };
  return { shape, measures };
}
