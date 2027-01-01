/**
 * The table at the end of the campaign: one small flag for every mission beside the lap, in groups of ten as the campaign has them,
 * that bows when the first tank goes past, and paper that rains down with the salute. Where the tanks are says all of it, so a
 * page that comes later shows the same. The rules are in core/finale.ts.
 */
import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RUN } from '../core/content';
import { lapAt, wayAt } from '../core/finale';
import { COLS, ROWS } from '../core/map';
import type { Part } from '../scene/parts';
import { clamp, hash, smooth } from './setting-util';

const FLAGS = RUN.fixed, PAPERS = 240, ASIDE = 1.15, TALL = 0.62;
/** Tiles of the lap between the first flag and the last, and how far a tank goes while one bows */
const FROM = 1.2, EACH = 0.8, BOW = 1.6;
const CHAPTERS = ['#d9402b', '#e0a526', '#2f6fb5', '#3f8f4a'], SHEETS = ['#d9402b', '#f0c24a', '#f7f1e2', '#2f6fb5', '#3f8f4a'];
/** Seconds a piece of paper falls */
const FALL = 3.2, HIGH = 7;
const UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1);

function tint(g: BufferGeometry, color: string): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g, c = new Color(color), n = flat.getAttribute('position').count, all = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) all.set([c.r, c.g, c.b], i * 3);
  flat.setAttribute('color', new BufferAttribute(all, 3));
  return flat;
}
/** A pin with a pennant: the cloth is white and gets the colour of its ten */
function buildFlag(): BufferGeometry {
  const cloth = new PlaneGeometry(0.34, 0.2, 1, 1).translate(0.18, TALL - 0.11, 0), p = cloth.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getX(i) > 0.2) p.setY(i, TALL - 0.11);
  const parts = [new CylinderGeometry(0.018, 0.018, TALL, 6).translate(0, TALL / 2, 0), new CylinderGeometry(0.09, 0.11, 0.05, 12).translate(0, 0.025, 0), cloth].map((g) => tint(g, '#ffffff'));
  return mergeGeometries(parts)!;
}

const where = Array.from({ length: FLAGS }, (_, i) => {
  const way = FROM + i * EACH, { x, y, a } = lapAt(way);
  return { way, x: x + Math.sin(a) * ASIDE, z: y - Math.cos(a) * ASIDE, a };
});
const papers = Array.from({ length: PAPERS }, (_, i) => ({ x: hash(i, 1) * COLS, z: hash(i, 2) * ROWS, late: hash(i, 3) * 2.4, spin: 2 + hash(i, 4) * 5, sway: hash(i, 5) * 6.3, lies: hash(i, 6) * 6.3 }));

export function createFinale(): Part {
  const group = new Group(), m = new Matrix4(), q = new Quaternion(), lean = new Quaternion(), at = new Vector3(), axis = new Vector3();
  const flags = new InstancedMesh(buildFlag(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide }), FLAGS);
  const rain = new InstancedMesh(new BoxGeometry(0.17, 0.006, 0.1), new MeshBasicMaterial(), PAPERS);
  flags.name = 'flags';
  rain.name = 'papers';
  flags.castShadow = true;
  where.forEach((_, i) => flags.setColorAt(i, new Color(CHAPTERS[Math.floor(i / 10) % CHAPTERS.length]!)));
  papers.forEach((_, i) => rain.setColorAt(i, new Color(SHEETS[i % SHEETS.length]!)));
  for (const mesh of [flags, rain]) { mesh.visible = false; mesh.frustumCulled = false; group.add(mesh); }
  /** Seconds since the salute, null before it */
  let fired: number | null = null, lead = -1;

  const plant = (way: number): void => {
    if (way === lead) return;
    lead = way;
    where.forEach((f, i) => {
      // It bows the way the tanks go
      const down = smooth(0, 1, clamp((way - f.way) / BOW)) * 1.42;
      axis.set(Math.sin(f.a), 0, -Math.cos(f.a));
      lean.setFromAxisAngle(axis, down);
      flags.setMatrixAt(i, m.compose(at.set(f.x, 0.01, f.z), lean, ONE));
    });
    flags.instanceMatrix.needsUpdate = true;
  };
  const drop = (time: number): void => {
    papers.forEach((p, i) => {
      const gone = clamp((time - p.late) / FALL), air = 1 - gone;
      const turned = p.spin * gone * FALL;
      axis.set(Math.cos(p.sway), 0, Math.sin(p.sway));
      // It comes to lie flat
      q.setFromAxisAngle(UP, p.lies);
      lean.setFromAxisAngle(axis, Math.round(p.spin * FALL / Math.PI) * Math.PI * (turned / (p.spin * FALL)));
      at.set(p.x + Math.sin(p.sway + gone * 7) * 0.5 * air, 0.012 + (i % 7) * 0.001 + HIGH * air, p.z + Math.cos(p.sway + gone * 6) * 0.3 * air);
      // Not in the picture before it is its turn
      rain.setMatrixAt(i, m.compose(at, lean.multiply(q), time < p.late ? axis.set(0, 0, 0) : ONE));
    });
    rain.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    push(f, clean) {
      const on = f.phase === 'finale';
      if (!on || clean) fired = null;
      flags.visible = on;
      if (!on) { rain.visible = false; return; }
      if (fired === null && f.events.some(([name]) => name === 'shot')) fired = 0;
      // Whoever comes later, or has skipped it, finds it lying there
      if (fired === null && f.honours) fired = clean ? 99 : 0;
      rain.visible = fired !== null;
    },
    update({ frame, poses, dt }) {
      if (frame.phase !== 'finale') return;
      plant(Math.max(0, ...poses.map((p) => wayAt(p.x, p.z))));
      if (fired === null || fired > FALL + 3) { if (fired === 99) { drop(99); fired = 100; } return; }
      fired += dt;
      drop(fired);
    },
    dispose() {
      for (const mesh of [flags, rain]) { mesh.geometry.dispose(); (mesh.material as MeshBasicMaterial).dispose(); mesh.dispose(); }
      group.clear();
    },
  };
}
