/**
 * What the enemies of the campaign have around them, on the paper like the marks of the players: the plate of a shield as wide as
 * it holds and on a boss the open place in red, dashes around whoever stands at its post, a red ring and line before an attack that is
 * announced. What a kind carries on top so that it is known from above: the missile of a kite on its rail, the arrow of a flea, the
 * fat tube of a toad, the stack of striped mines of a mole, the red barrel of a cracker with the lamp on it that blinks faster and faster.
 * And the box with a life.
 */
import { BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshBasicMaterial, RingGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CRACKER, KIND_IDS, KINDS, type Kind, type KindId } from '../core/content';
import { WAITING, WARNING, burning, tickOf, type Frame } from '../core/frame';
import type { Moment, Part } from '../scene/parts';

const MOST = 24, RADIUS = 0.56, HALF = 0.05, RIM = 0.022, FLAT = -Math.PI / 2;
const kindAt = (who: number): Kind | null => (who < 0 ? null : KINDS[KIND_IDS[who]!] ?? null);

function tint(g: BufferGeometry, color: string): BufferGeometry {
  const c = new Color(color), n = g.getAttribute('position').count, all = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) all.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(all, 3));
  return g;
}
const join = (all: BufferGeometry[]): BufferGeometry => {
  const flat = all.map((g) => (g.index ? g.toNonIndexed() : g)), made = mergeGeometries(flat)!;
  for (const g of [...all, ...flat]) g.dispose();
  return made;
};
const arc = (half: number, from: number, wide: number, color: string, y: number, r = RADIUS): BufferGeometry =>
  tint(new RingGeometry(r - half, r + half, Math.max(4, Math.ceil(wide * 9)), 1, from, wide).rotateX(FLAT).translate(0, y, 0), color);

/** The front looks along +x */
function buildPlate(k: Kind): BufferGeometry {
  const s = k.shield!, all = [arc(HALF + RIM, -s, s * 2, '#20252c', 0), arc(HALF, -s + 0.04, s * 2 - 0.08, '#c3d0da', 0.0006)];
  if (k.boss && s < Math.PI) all.push(arc(HALF * 0.8, s + 0.12, (Math.PI - s) * 2 - 0.24, '#e0301c', 0));
  return join(all);
}
const dashes = (n: number, half: number, color: string): BufferGeometry => join(Array.from({ length: n }, (_, i) => arc(half, (i * Math.PI * 2) / n, (Math.PI / n) * 1.1, color, 0)));
const plain = (g: BufferGeometry, color: string): BufferGeometry => tint(g.index ? g.toNonIndexed() : g, color);
function buildLine(): BufferGeometry {
  // Dashes ahead of the gun, each a little paler to the end
  return join(Array.from({ length: 9 }, (_, i) => plain(new RingGeometry(0, 0.055, 4, 1, Math.PI / 4).rotateX(FLAT).scale(2.2, 1, 1).translate(1 + i * 0.42, 0, 0), i < 6 ? '#ff2a10' : '#ff8a70')));
}
/** A crate with a white band and a red cross on its lid: a life */
function buildBox(): BufferGeometry {
  const box = (w: number, h: number, d: number, y: number, color: string): BufferGeometry => plain(new BoxGeometry(w, h, d).translate(0, y, 0), color);
  return join([box(0.52, 0.34, 0.52, 0.17, '#b98a4c'), box(0.56, 0.06, 0.56, 0.05, '#7d5a2c'), box(0.56, 0.06, 0.56, 0.32, '#8f6934'), box(0.42, 0.02, 0.42, 0.355, '#fbf6ea'), box(0.32, 0.02, 0.11, 0.37, '#d8261c'), box(0.11, 0.021, 0.32, 0.371, '#d8261c')]);
}

const block = (w: number, h: number, d: number, x: number, y: number, z: number, color: string): BufferGeometry => plain(new BoxGeometry(w, h, d).translate(x, y, z), color);
/** A white missile with a red nose and four fins, on a dark rail, as long as the whole tank: only a kite has something that long on its roof */
function buildLoad(): BufferGeometry {
  const along = (g: BufferGeometry, x: number): BufferGeometry => g.rotateZ(-Math.PI / 2).translate(x, 0.09, 0);
  return join([
    block(0.62, 0.05, 0.1, 0, 0, 0, '#2c2f33'), block(0.06, 0.06, 0.26, -0.18, 0.02, 0, '#2c2f33'), block(0.06, 0.06, 0.26, 0.16, 0.02, 0, '#2c2f33'),
    plain(along(new CylinderGeometry(0.075, 0.075, 0.56, 10), -0.03), '#f7f4ea'), plain(along(new CylinderGeometry(0.079, 0.079, 0.07, 10), 0.08), '#e01f10'), plain(along(new ConeGeometry(0.075, 0.18, 10), 0.34), '#e01f10'),
    block(0.14, 0.02, 0.36, -0.25, 0.09, 0, '#e01f10'), block(0.14, 0.2, 0.02, -0.25, 0.1, 0, '#b3170b'),
  ]);
}
/** Two bright arrows one behind the other on the deck, the way it drives */
function buildArrow(): BufferGeometry {
  const half = (x: number, side: 1 | -1, long: number, wide: number, color: string, y: number): BufferGeometry => plain(new BoxGeometry(long, 0.02, wide).rotateY(side * 0.75).translate(x - 0.09, y, side * 0.1), color);
  return join([-0.2, 0.12].flatMap((x) => ([1, -1] as const).flatMap((side) => [half(x, side, 0.36, 0.13, '#5c1238', 0), half(x, side, 0.32, 0.08, '#fff27a', 0.012)])));
}
/** A short tube as wide as half the tank that looks up, with a black mouth and a yellow rim, on a plate with four grenades next to it */
function buildMortar(): BufferGeometry {
  const up = (r: number, h: number, x: number, y: number, z: number, color: string, top = r): BufferGeometry => plain(new CylinderGeometry(top, r, h, 14).translate(x, y, z), color);
  const lean = (g: BufferGeometry): BufferGeometry => g.rotateZ(-0.5).translate(0.02, 0.02, 0);
  return join([
    block(0.5, 0.05, 0.52, -0.04, 0, 0, '#23271a'), lean(up(0.19, 0.34, 0, 0.14, 0, '#3a4224', 0.215)), lean(up(0.235, 0.05, 0, 0.31, 0, '#ffc21a')), lean(up(0.165, 0.012, 0, 0.342, 0, '#0d0e0a')),
    ...[-1, 1].flatMap((side) => [-0.22, -0.06].map((x) => up(0.055, 0.12, x, 0.07, side * 0.235, '#ffc21a', 0.03))),
  ]);
}
/** Two mines one on the other at the back, black and yellow all around like a barrier, and the chute they slide out of */
function buildMines(): BufferGeometry {
  const disc = (r: number, h: number, y: number, color: string): BufferGeometry => plain(new CylinderGeometry(r, r, h, 20).translate(0, y, 0), color);
  const stripes = (y: number): BufferGeometry[] => Array.from({ length: 6 }, (_, i) => plain(new CylinderGeometry(0.262, 0.262, 0.085, 4, 1, true, (i * Math.PI) / 3, Math.PI / 6).translate(0, y, 0), '#ffd21f'));
  const wedges = Array.from({ length: 6 }, (_, i) => plain(new RingGeometry(0.1, 0.25, 4, 1, (i * Math.PI) / 3, Math.PI / 6).rotateX(FLAT).translate(0, 0.226, 0), '#ffd21f'));
  const pile = join([disc(0.26, 0.085, 0.055, '#17181a'), ...stripes(0.055), disc(0.26, 0.085, 0.17, '#17181a'), ...stripes(0.17), ...wedges, disc(0.07, 0.05, 0.24, '#e0301c')]);
  return join([pile.translate(-0.06, 0, 0), block(0.2, 0.03, 0.34, -0.4, 0, 0, '#2c2f33')]);
}
/** A barrel of powder across the deck with two bright bands, as wide as the tank. The lamp on it is buildLamp(). */
function buildBarrel(): BufferGeometry {
  const ring = (r: number, h: number, at: number, color: string): BufferGeometry => plain(new CylinderGeometry(r, r, h, 16).rotateX(Math.PI / 2).translate(0, 0.16, at), color);
  return join([ring(0.19, 0.6, 0, '#c81e14'), ring(0.2, 0.07, -0.17, '#fff3d0'), ring(0.2, 0.07, 0.17, '#fff3d0'), ring(0.15, 0.62, 0, '#3a1410'), block(0.12, 0.05, 0.12, 0, 0.35, 0, '#2c2f33')]);
}
const buildLamp = (): BufferGeometry => plain(new CylinderGeometry(0.07, 0.11, 0.09, 14), '#fff0a0');
/** name of the pool, what it is, how high it lies, and whether it turns with the turret. flown: gone while what it is flies. */
export const TOPS: Partial<Record<KindId, { name: string; build: () => BufferGeometry; y: number; horn: boolean; flown?: true }>> = {
  kite: { name: 'top-kite', build: buildLoad, y: 0.4, horn: true, flown: true },
  flea: { name: 'top-flea', build: buildArrow, y: 0.42, horn: false },
  toad: { name: 'top-toad', build: buildMortar, y: 0.42, horn: true },
  mole: { name: 'top-mole', build: buildMines, y: 0.42, horn: false },
  cracker: { name: 'top-cracker', build: buildBarrel, y: 0.38, horn: false },
};

/** Seconds after the flight of a missile until the next one comes onto the rail, and in which it does */
const RELOAD = { wait: 0.35, comes: 0.3 };

/** Who points at somebody before an attack. Those that only blow up or drop something point at nobody. */
export const points = (kind: KindId): boolean => !!KINDS[kind].gun.most || kind === 'toad';

export function createFoes(): Part {
  const group = new Group(), made = new Map<string, InstancedMesh>(), spot = new Matrix4(), size = new Vector3();
  group.name = 'foes';
  const flat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const solid = new MeshBasicMaterial({ vertexColors: true, transparent: true });
  const glow = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false, toneMapped: false });
  function many(name: string, build: () => BufferGeometry, material = flat): InstancedMesh {
    let mesh = made.get(name);
    if (mesh) return mesh;
    mesh = new InstancedMesh(build(), material, MOST);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = material === solid ? 3 : 10;
    mesh.count = 0;
    mesh.userData.ids = [];
    group.add(mesh);
    made.set(name, mesh);
    return mesh;
  }
  function put(mesh: InstancedMesh, x: number, y: number, z: number, angle: number, sx: number, sz = sx, sy = 1): void {
    if (mesh.count >= MOST) return;
    mesh.setMatrixAt(mesh.count++, spot.makeRotationY(-angle).scale(size.set(sx, sy, sz)).setPosition(x, y, z));
  }
  let frame: Frame | null = null;
  /** By kite: when its missile was last in the air */
  const flights = new Map<number, number>();
  /** How much of what a tank carries on top is there: nothing while it flies, and the next one is not there at once */
  function loaded(id: number, flies: boolean, time: number): number {
    if (flies) flights.set(id, time);
    const since = time - (flights.get(id) ?? -Infinity);
    if (since >= 0 && since < RELOAD.wait + RELOAD.comes) return Math.max(0, (since - RELOAD.wait) / RELOAD.comes);
    flights.delete(id);
    return 1;
  }
  /** By cracker: how far it is from one blink to the next, 0 to 1, and when that was */
  const blinks = new Map<number, { at: number; part: number }>();
  /** 1 when it lights up, then it fades. What burns faster blinks faster, and never jumps when it gets closer. */
  function blink(id: number, burns: number, time: number): number {
    const b = blinks.get(id) ?? { at: time, part: 0 };
    b.part = (b.part + Math.max(0, Math.min(0.1, time - b.at)) / tickOf(burns)) % 1;
    b.at = time;
    blinks.set(id, b);
    return (0.5 + 0.5 * Math.cos(b.part * Math.PI * 2)) ** 1.5;
  }
  return {
    group,
    push(f): void { frame = f; },
    update(m: Moment): void {
      for (const mesh of made.values()) { mesh.count = 0; mesh.userData.ids = []; }
      const f = m.frame === frame ? m.frame : frame ?? m.frame, flags = new Map(f.tanks.map((t) => [t[0], t[6]]));
      for (const p of m.poses) {
        const k = kindAt(p.who), state = flags.get(p.id) ?? 0;
        if (!k || p.hidden) continue;
        const large = k.size ?? 1;
        if (k.shield && f.armoured?.includes(p.id)) put(many(`shield-${k.name}`, () => buildPlate(k)), p.x, 0.02, p.z, p.hull, large);
        const top = TOPS[KIND_IDS[p.who]!];
        const there = top?.flown ? loaded(p.id, !!f.steering?.includes(p.id), m.time) : 1;
        if (top && there) {
          const mesh = many(top.name, top.build, solid);
          put(mesh, p.x, top.y * large, p.z, top.horn ? p.horn : p.hull, large * there, large * there, there);
          // Whose each of them is, for tools/check
          (mesh.userData.ids as number[]).push(p.id);
        }
        if (KIND_IDS[p.who] === 'cracker') {
          const t = f.tanks.find((o) => o[0] === p.id), burns = t ? burning(f, t) : 0, lit = burns ? blink(p.id, burns, m.time) : 0;
          put(many('lamp', buildLamp, solid), p.x, top!.y * large + 0.34, p.z, 0, 1 + 0.5 * lit);
          // The glow on the paper is as wide as its blast: that is where nobody should be
          if (lit > 0.02) put(many('glow', () => plain(new RingGeometry(0, 1, 40).rotateX(FLAT), '#ff3a14'), glow), p.x, 0.019, p.z, 0, CRACKER.reach * (0.35 + 0.65 * burns) * (0.55 + 0.45 * lit));
        }
        if (state & WAITING) put(many('waiting', () => dashes(9, 0.022, '#3a3f48')), p.x, 0.018, p.z, 0, large * 1.12);
        if (!(state & WARNING)) continue;
        const beat = 1 + 0.09 * Math.sin(m.time * 22);
        put(many('warning', () => join([arc(0.045, 0, Math.PI * 2, '#ff2a10', 0)])), p.x, 0.022, p.z, 0, large * 1.28 * beat);
        if (points(KIND_IDS[p.who]!)) put(many('warning-line', buildLine), p.x + Math.cos(p.horn) * (large - 1) * 0.5, 0.25, p.z + Math.sin(p.horn) * (large - 1) * 0.5, p.horn, 1);
      }
      for (const [, x, z] of f.boxes ?? []) {
        put(many('box', buildBox, solid), x, 0, z, 0.35, 1);
        put(many('box-ring', () => arc(0.03, 0, Math.PI * 2, '#ffd23a', 0)), x, 0.02, z, 0, 0.95 + 0.12 * Math.sin(m.time * 5));
      }
      for (const mesh of made.values()) { mesh.instanceMatrix.needsUpdate = true; mesh.visible = mesh.count > 0; }
    },
    dispose(): void {
      for (const mesh of made.values()) { mesh.geometry.dispose(); mesh.dispose(); }
      made.clear();
      flat.dispose();
      solid.dispose();
      glow.dispose();
      group.clear();
    },
  };
}
