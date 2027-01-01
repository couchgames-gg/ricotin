/** Looks at what the picture was made of, and says which things are in it and where they are drawn. The game does not know. */
import type { Thing } from 'couchgames-sdk/check';
import { InstancedMesh, Matrix4, Quaternion, Vector3, type Camera, type Mesh, type Object3D, type Scene, type ShaderMaterial, type InstancedBufferGeometry, type InterleavedBufferAttribute } from 'three';
import { KIND_IDS, KINDS, type Kind } from '../../core/content';
import { HIDDEN, WAITING, WARNING, aimed, shotsLeft, kitOf, type Frame, type TankFrame } from '../../core/frame';
import { COLS, ROWS } from '../../core/map';
import { STRIDE } from '../../look/effects-sprites';
import { TOPS, points } from '../../look/foes';
import { HIGH, WIDE } from './pretended';

/** Things that are thrown and then lie there (Heap in look/effects.ts), and about how large they are */
const PIECES: Readonly<Record<string, readonly [kind: string, size: number]>> = {
  cubes: ['cube', 0.17], chips: ['chip', 0.05], wheels: ['wreck', 0.15], links: ['wreck', 0.15], hatches: ['wreck', 0.15], turrets: ['wreck', 0.4],
};
/** The parts of a tank: node in the rig of look/tanks.ts, and about how large it is */
const PARTS = [['body', 'hull', 0.88], ['turret', 'turret', 0.5], ['gun', 'barrel', 0.5]] as const;

const at = new Vector3(), turn = new Quaternion(), size = new Vector3(), matrix = new Matrix4();
/** scale: as large as it is drawn, for what grows and shrinks */
function drawn(id: string, kind: string, large: number, from: Matrix4, scale = false): Thing {
  from.decompose(at, turn, size);
  return { id, kind, at: at.toArray(), size: scale ? large * size.x : large, turn: turn.toArray() };
}
const same = (a: readonly number[], b: readonly number[]): boolean => a.every((v, k) => v === b[k]);
const FOE = ['shield', 'post', 'sign', 'line', 'top'];
export const foePart = (part: 'shield' | 'post' | 'sign' | 'line' | 'top', tank: number): string => `${part} ${tank}`;
/** Plates that a shield can have, one behind the other */
const LAYERS = 3;
const plate = (tank: number, layer: number): string => `armour ${tank}${layer > 1 ? ` plate ${layer}` : ''}`;
export const partsOf = (tank: number): string[] => [...PARTS.map(([, part]) => `${part} ${tank}`), ...Array.from({ length: LAYERS }, (_, i) => plate(tank, i + 1)), `number ${tank}`, ...FOE.map((part) => `${part} ${tank}`), ...Array.from({ length: 8 }, (_, i) => `shot ${i} of ${tank}`)];
/** A launcher that throws several at once has a sight for each */
export const sightOf = (tank: number, nth?: number): string => `sight ${tank}${nth ? `-${nth}` : ''}`;
export const stackAt = (x: number, y: number): string => `stack ${Math.floor(x)},${Math.floor(y)}`;

export class Lens {
  /** Pieces that have been thrown since the last picture, and those that had to make room for them */
  thrown: string[] = [];
  replaced: string[] = [];
  /** Pieces that lie still since the last picture */
  landed: string[] = [];
  counts: Record<string, number> = {};
  private readonly parts = new Map<string, Object3D>();
  private readonly pieces = new Map<string, { thing: Thing; lies: boolean }>();
  /** By place in a pool: how many pieces have had it */
  private readonly lives = new Map<string, number[]>();

  constructor(scene: Scene) {
    scene.traverse((o) => { if (o.name) this.parts.set(o.name, o); });
    for (const name in PIECES) this.follow(name);
  }

  /** A place in a pool gets a colour whenever something new is thrown from it */
  private follow(name: string): void {
    const mesh = this.parts.get(name) as InstancedMesh, lives: number[] = [], color = mesh.setColorAt.bind(mesh);
    this.lives.set(name, lives);
    mesh.setColorAt = (i, c) => {
      if (i < mesh.count && lives[i]) this.replaced.push(`${name} ${i}.${lives[i]!}`);
      lives[i] = (lives[i] ?? 0) + 1;
      this.thrown.push(`${name} ${i}.${lives[i]!}`);
      return color(i, c);
    };
  }

  /** frame: the one that was drawn, its lists are in the order of the pools */
  things(scene: Scene, camera: Camera, frame: Frame): Thing[] {
    const out: Thing[] = [this.picture(camera)];
    for (const o of scene.children) for (const part of o.children) if (part.name) this.parts.set(part.name, part);
    const pool = (name: string, each: (i: number) => Thing): void => {
      const mesh = this.parts.get(name) as InstancedMesh | undefined;
      if (mesh?.visible) for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, matrix); out.push(each(i)); }
    };
    this.tanks(out, camera);
    const shells = frame.shells.filter((s) => !s[4]), darts = frame.shells.filter((s) => s[4] === 1), heavies = frame.shells.filter((s) => s[4] === 2);
    pool('shells', (i) => drawn(`shell ${shells[i]![0]}`, 'shell', 0.25, matrix));
    pool('darts', (i) => drawn(`rocket ${darts[i]![0]}`, 'rocket', 0.45, matrix));
    pool('heavies', (i) => drawn(`rocket ${heavies[i]![0]}`, 'rocket', 0.9, matrix));
    pool('rockets', (i) => drawn(`missile ${frame.rockets![i]![0]}`, 'missile', 0.4, matrix));
    pool('grenades', (i) => drawn(`grenade ${frame.lobs![i]![0]}`, 'grenade', 0.3, matrix));
    // Only those on their way up are in the pool, it says itself whose they are
    pool('risers', (i) => drawn(`riser ${(this.parts.get('risers')!.userData.ids as number[])[i]!}`, 'riser', 0.6, matrix, true));
    this.landing(frame, out);
    pool('mines', (i) => drawn(`mine ${frame.mines[i]![0]}`, 'mine', 0.3, matrix, true));
    pool('sugar', () => { matrix.decompose(at, turn, size); return drawn(stackAt(at.x, at.z), 'stack', 0.9, matrix); });
    for (const [name, [kind, large]] of Object.entries(PIECES)) {
      const mesh = this.parts.get(name) as InstancedMesh;
      const left = mesh.userData.left as Float32Array;
      // What has shrunk away to make room is not in the picture any more
      for (let i = 0; i < mesh.count; i++) if (left[i]! > 0) out.push(this.piece(name, i, mesh, kind, large * left[i]!, left[i]! < 1));
    }
    this.marks(frame, pool);
    this.foes(frame, pool);
    this.closing(out);
    pool('flags', (i) => drawn(`flag ${i}`, 'flag', 0.6, matrix));
    // Those that are still to fall have no size yet
    const papers = this.parts.get('papers') as InstancedMesh | undefined;
    if (papers?.visible) for (let i = 0; i < papers.count; i++) { papers.getMatrixAt(i, matrix); if (matrix.determinant()) out.push(drawn(`paper ${i}`, 'paper', 0.2, matrix)); }
    const sprites = (this.parts.get('bits') as Mesh<InstancedBufferGeometry>).geometry.instanceCount;
    // Every tank that is built up is a model of its own, so those count by themselves
    let calls = 0, built = 0;
    scene.traverseVisible((o) => { if ('isMesh' in o && (!(o instanceof InstancedMesh) || o.count)) { if (o.userData.built) built++; else calls++; } });
    this.counts = { sprites, calls, built };
    return out;
  }

  /** One that lies still does so until something else is thrown from its place: there may be hundreds, and they are looked at once */
  private piece(name: string, i: number, mesh: InstancedMesh, kind: string, large: number, shrinks: boolean): Thing {
    const id = `${name} ${i}.${this.lives.get(name)![i]!}`, was = this.pieces.get(id);
    if (was?.lies && !shrinks) return was.thing;
    mesh.getMatrixAt(i, matrix);
    const thing = drawn(id, kind, large, matrix), lies = !!was && !shrinks && same(thing.at, was.thing.at) && same(thing.turn as readonly number[], was.thing.turn as readonly number[]);
    if (lies) this.landed.push(id);
    this.pieces.set(id, { thing, lies });
    return thing;
  }

  /** Where the grenades come down: the ring stays where it is, and what fills it only grows */
  private landing(frame: Frame, out: Thing[]): void {
    const { geometry, visible } = this.parts.get('landing') as Mesh<InstancedBufferGeometry>;
    if (!visible) return;
    const data = (geometry.getAttribute('at') as InterleavedBufferAttribute).data.array;
    // After them those that are still aimed
    const down = frame.lobs ?? [];
    const sights = aimed(frame).map(([id,,,,, nth]) => sightOf(id, nth));
    for (let i = 0; i < geometry.instanceCount; i++) out.push({ ...(i < down.length ? { id: `ring ${down[i]![0]}`, kind: 'ring' } : { id: sights[i - down.length]!, kind: 'sight' }), at: [data[i * STRIDE]!, data[i * STRIDE + 1]!, data[i * STRIDE + 2]!], size: data[i * STRIDE + 3]! });
  }

  /** The table as a whole, in pixels: a blast shakes the camera */
  private picture(camera: Camera): Thing {
    at.set(COLS / 2, 0, ROWS / 2).project(camera);
    return { id: 'picture', kind: 'picture', at: [(at.x * WIDE) / 2, (at.y * HIGH) / 2], size: HIGH };
  }

  private tanks(out: Thing[], camera: Camera): void {
    const rig = this.parts.get('tanks')!.userData.rig as Object3D;
    for (const root of rig.children) {
      if (!root.visible) continue;
      const id = root.name.slice('tank-'.length);
      for (const [node, part, large] of PARTS) {
        const thing = drawn(`${part} ${id}`, part, large, root.getObjectByName(node)!.matrixWorld);
        at.project(camera);
        out.push({ ...thing, screen: [(at.x + 1) / 2, (1 - at.y) / 2] });
      }
    }
  }

  /** What goes along with the tanks of the players (look/marks.ts), one after the other in the order of the tanks */
  private marks(frame: Frame, pool: (name: string, each: (i: number) => Thing) => void): void {
    const players = frame.tanks.filter((t) => t[1] < 0);
    for (const quiet of ['', '-quiet']) {
      const own = players.filter((t) => !!frame.crew?.[-1 - t[1]]?.bot === !!quiet), most = (t: TankFrame): number => Math.max(1, kitOf(frame, -1 - t[1]).shots, shotsLeft(t));
      // A wider shield is a mesh of its own, and so is each plate behind the first one
      const layers = (t: TankFrame): number => (frame.armoured?.includes(t[0]) ? 1 + (frame.spare?.filter((id) => id === t[0]).length ?? 0) : 0);
      for (const wide of [false, true]) for (let layer = 1; layer <= LAYERS; layer++) {
        const plates = own.filter((t) => (kitOf(frame, -1 - t[1]).wide ?? 1) > 1 === wide && layers(t) >= layer);
        const name = `armour${frame.shield === 'both' ? '-both' : ''}${wide ? '-wide' : ''}${layer > 1 ? `-${layer}` : ''}${quiet}`;
        pool(name, (i) => drawn(plate(plates[i]![0], layer), 'armour', 0.9, matrix));
      }
      // With many people a number is larger, see look/marks.ts
      const large = !quiet && (frame.crew?.filter((c) => c && !c.bot).length ?? 0) > 4 ? '-large' : '';
      for (const t of own) pool(`badge-${-t[1]}${quiet}${large}`, () => drawn(`number ${t[0]}`, 'number', 0.3, matrix));
      for (const n of new Set(own.map(most))) {
        const rings = own.filter((t) => most(t) === n);
        pool(`rings${quiet}-${n}`, (i) => drawn(`shot ${i % n} of ${rings[Math.floor(i / n)]![0]}`, 'shot', 0.3, matrix, true));
      }
    }
  }

  /** What the enemies of the campaign have around them (look/foes.ts), in the order of the tanks. What beats in a circle is not measured, only whether it is there. */
  private foes(frame: Frame, pool: (name: string, each: (i: number) => Thing) => void): void {
    const all = frame.tanks.filter((t) => t[1] >= 0 && !(t[6] & HIDDEN)), kind = (t: TankFrame): Kind => KINDS[KIND_IDS[t[1]]!];
    for (const name of new Set(all.map((t) => kind(t)).filter((k) => k.shield).map((k) => k.name))) {
      const own = all.filter((t) => kind(t).name === name && frame.armoured?.includes(t[0]));
      pool(`shield-${name}`, (i) => drawn(`shield ${own[i]![0]}`, 'shield', 0.9, matrix));
    }
    // Each pool says itself whose they are: one that flies is not on its rail, and the next one comes a little later
    for (const { name } of Object.values(TOPS)) pool(name, (i) => drawn(foePart('top', (this.parts.get(name)!.userData.ids as number[])[i]!), 'top', 0.5, matrix, true));
    const waiting = all.filter((t) => t[6] & WAITING), warning = all.filter((t) => t[6] & WARNING), pointed = warning.filter((t) => points(KIND_IDS[t[1]]!));
    pool('waiting', (i) => drawn(`post ${waiting[i]![0]}`, 'post', 0.9, matrix));
    pool('warning', (i) => drawn(`sign ${warning[i]![0]}`, 'sign', 0.9, matrix));
    pool('warning-line', (i) => drawn(`line ${pointed[i]![0]}`, 'line', 0.9, matrix));
    pool('box', (i) => drawn(`box ${frame.boxes![i]![0]}`, 'box', 0.5, matrix));
  }

  /** How far the field has closed in (look/closing.ts). It is announced by a border that beats. */
  private closing(out: Thing[]): void {
    const sheet = this.parts.get('closing') as Mesh<InstancedBufferGeometry, ShaderMaterial>, { shut, beat } = sheet.material.uniforms as Record<string, { value: number }>;
    if (!sheet.visible) return;
    if (shut!.value > 0) out.push({ id: 'closed', kind: 'closed', at: [shut!.value, 0], size: 1 });
    else out.push({ id: 'warning', kind: 'warning', at: [0, 0], size: 1, opacity: beat!.value });
  }
}
