/**
 * Three real tanks as miniatures, built from plain geometry. Dimensions and sources are at the top of each shape-*.ts.
 *
 * One scale for all: the hull of the Tiger, without its gun, is 1.15 tiles long. x forward, y up, +z the right side of the tank.
 *
 * Tracks: path(way) runs the way the links travel on a tank that drives forward: forwards along the top, down around the front,
 * backwards on the ground. So draw link i at path(i * around / links + travelled), at z = +trackAt and -trackAt, turned by
 * rotation.z = angle. In a link +x is that way, +y points out of the loop (grousers), -y to the wheels (guide horns).
 * Wheels: rotation.z = -travelled / radius. Every kind exists once per side.
 *
 * Slot decal: one texture of 2:1 for the whole tank. Its left half (u 0 to 0.5) is the turret number, its right half
 * (u 0.5 to 1) the national sign; each half is laid on a square, v 0 to 1, upright and not mirrored. Number and sign are on both
 * turret sides; the Sherman has a second star on the front plate; the Tiger has the cross on the hull sides, the T-34 nothing on
 * the hull. Parts without a sheet have no decal geometry.
 *
 * makeShape(id, detail): detail below 1 gives fewer segments and leaves small things off, for the game.
 */
import { lighten, Shade } from './shape-kit';
import { sherman } from './shape-sherman';
import { t34 } from './shape-t34';
import { tiger } from './shape-tiger';
import type { Model } from './shape-model';
import type { TankId, TankShape } from './kit';

const MODELS: Record<TankId, (detail: number) => Model> = { sherman, t34, tiger };

/** Tiles per metre */
export const SCALE = 1.15 / 6.316;

export function makeShape(id: TankId, detail = 1): TankShape {
  lighten(detail < 1);
  const m = MODELS[id](detail), k = SCALE;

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
  return {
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
}
