/**
 * The tank on a card: a slowly turning model on the setup page, and on the improvement page a model that turns to face the
 * part an improvement changes and paints it red. All cards share one WebGL renderer that is copied to each 2D canvas.
 * Without WebGL the cards stay empty. three.js is only loaded when needed.
 */
import { COATS, LAST_STAGE, PARTS, UPGRADES, type Coat, type PartId, type Parts } from '../core/content';
import { TANK_IDS, TEAM_IDS, type TankId, type TeamId } from '../core/roster';
import type { Lit, PoseAngle } from '../look/parts';

export interface Shown {
  canvas: HTMLCanvasElement;
  tank: TankId;
  team: TeamId | null;
  color: string;
  upgrade: Lit | null;
  seat: string;
  /** How far it is built up, as builtOf() reads it, '' for a tank as it is */
  built: string;
  /** Earned with the campaign, see app/coats.ts */
  coat: Coat | null;
}

const W = 320, H = 190, LARGE_W = 640, LARGE_H = 380, TURN_MS = 350, /** So long what has just been built on is red before it is in its metal */ FLASH_MS = 650;
const turn = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const isPart = (id: string): id is PartId => (PARTS as readonly string[]).includes(id);
const textOf = (p: Parts): string => PARTS.map((id) => p[id]).join('') + (p.way === 'grenades' ? 'g' : '');
function builtOf(text: string): Parts | undefined {
  if (!text) return undefined;
  const at = (i: number): number => Math.min(LAST_STAGE, Number(text[i]) || 0);
  return { tracks: at(0), gun: at(1), loader: at(2), second: at(3), hull: at(4), ...(at(3) && { way: text.endsWith('g') ? 'grenades' as const : 'rockets' as const }) };
}

function read(canvas: HTMLCanvasElement, index: number): Shown {
  return {
    canvas,
    color: canvas.dataset.color!,
    tank: TANK_IDS.find((id) => id === canvas.dataset.tank) ?? 'sherman',
    team: TEAM_IDS.find((id) => id === canvas.dataset.team) ?? null,
    upgrade: canvas.dataset.upgrade && (canvas.dataset.upgrade in UPGRADES || isPart(canvas.dataset.upgrade)) ? (canvas.dataset.upgrade as Lit) : null,
    coat: COATS.find((c) => c === canvas.dataset.coat) ?? null,
    seat: canvas.dataset.seat ?? String(index),
    built: canvas.dataset.built ?? '',
  };
}

function cards(layer: HTMLElement, selector: string): Shown[] {
  return Array.from(layer.querySelectorAll<HTMLCanvasElement>(selector), read);
}

export interface CardOptions { upgrade?: Lit | null; seat?: number | string; pick?: boolean; large?: boolean; built?: Parts; coat?: Coat | null }

export function card(tank: TankId, team: TeamId | null, color: string, options: CardOptions = {}): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = 'tank';
  c.width = options.large ? LARGE_W : W;
  c.height = options.large ? LARGE_H : H;
  Object.assign(c.dataset, {
    tank, color,
    ...(team && { team }),
    ...(options.upgrade && { upgrade: options.upgrade }),
    ...(options.seat !== undefined && { seat: String(options.seat) }),
    ...(options.coat && { coat: options.coat }),
    ...(options.pick && { pick: '1' }),
    ...(options.built && { built: textOf(options.built) }),
  });
  return c;
}

interface Renderer {
  draw(s: Shown, hull: number, horn: number, lit: number, dull: number): void;
  pose(tank: TankId, built: string, upgrade: Lit | null): PoseAngle;
}

async function models(): Promise<Renderer> {
  const [three, { makeShape }, { dress }, { SLOTS }, parts] = await Promise.all([
    import('three'), import('../look/shapes'), import('../look/dress'), import('../look/kit'), import('../look/parts'),
  ]);
  const { BufferAttribute, CanvasTexture, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer } = three;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  let curW = W, curH = H;
  renderer.setSize(curW, curH, false);
  const scene = new Scene(), camera = new PerspectiveCamera(22, W / H, 0.1, 50), sun = new DirectionalLight('#fff2da', 2.9);
  sun.position.set(-3, 6, 4);
  scene.add(sun, new HemisphereLight('#e4ecff', '#6a5848', 1.8));
  camera.position.set(0, 1.54, 2.58);
  camera.lookAt(0, 0.18, 0);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 96;
  const sg = shadowCanvas.getContext('2d')!, sd = sg.createImageData(96, 96);
  for (let y = 0; y < 96; y++)
    for (let x = 0; x < 96; x++) {
      const d = Math.hypot(Math.max(0, Math.abs(x / 96 - 0.5) * 2 - 0.5), Math.max(0, Math.abs(y / 96 - 0.5) * 2 - 0.5)) / 0.5;
      sd.data[(y * 96 + x) * 4 + 3] = Math.round(215 * Math.max(0, 1 - d) ** 1.5);
    }
  sg.putImageData(sd, 0, 0);
  const shadowMat = new MeshBasicMaterial({ map: new CanvasTexture(shadowCanvas), transparent: true, depthWrite: false });
  const shadowPlane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  type Dressed = ReturnType<typeof dress>;
  const dresses = new Map<string, Dressed>();
  const dressOf = (tank: TankId, team: TeamId | null, seated: boolean, coat: Coat | null = null): Dressed => {
    const key = `${tank}|${team ?? ''}|${seated ? 1 : 0}|${coat ?? ''}`;
    let made = dresses.get(key);
    if (!made) {
      made = dress(tank, 'table', seated ? '#ffffff' : null, team, coat ?? undefined);
      for (const slot of SLOTS) parts.lightable(made.materials[slot]);
      dresses.set(key, made);
    }
    return made;
  };

  interface WheelGroup { meshes: { mesh: InstanceType<typeof InstancedMesh>; off: InstanceType<typeof BufferAttribute>; on: InstanceType<typeof BufferAttribute> }[] }
  interface Rig {
    shape: ReturnType<typeof makeShape>;
    ahead: number;
    trackMinX: number;
    trackMaxX: number;
    trackHalfZ: number;
    root: InstanceType<typeof Group>;
    turret: InstanceType<typeof Group>;
    gun: InstanceType<typeof Group>;
    hullMeshes: [slot: (typeof SLOTS)[number], mesh: InstanceType<typeof Mesh>][];
    turretMeshes: [slot: (typeof SLOTS)[number], mesh: InstanceType<typeof Mesh>][];
    gunMeshes: [slot: (typeof SLOTS)[number], mesh: InstanceType<typeof Mesh>][];
    wheels: WheelGroup[];
    masks: Map<Lit | null, ReturnType<typeof parts.masksFor>>;
    spots: Map<Lit | null, ReturnType<typeof parts.spotOf>>;
    links: [InstanceType<typeof InstancedMesh>, number][];
    activeUpgrade: Lit | null | undefined;
  }

  const rigs = new Map<string, Rig>();
  /** More than are on the page at once: going back and forth between the choices makes nothing anew */
  const MOST_RIGS = 48;
  const rigOf = (tank: TankId, built: string): Rig => {
    const name = tank + built, existing = rigs.get(name);
    if (existing) { rigs.delete(name); rigs.set(name, existing); return existing; }
    if (rigs.size >= MOST_RIGS) {
      const [oldest, gone] = rigs.entries().next().value!;
      rigs.delete(oldest);
      gone.root.traverse((o) => { if (o instanceof Mesh && o.geometry !== shadowPlane) o.geometry.dispose(); });
    }
    const shape = parts.flattenShape(makeShape(tank, 1, builtOf(built))), m = parts.measure(shape);
    const plain = dressOf(tank, null, false), painted = dressOf(tank, null, true);
    const root = new Group(), turret = new Group(), gun = new Group();
    turret.position.x = shape.turretAt;
    root.add(turret);
    turret.add(gun);

    const addPiece = (piece: typeof shape.hull, to: InstanceType<typeof Group>): [slot: (typeof SLOTS)[number], mesh: InstanceType<typeof Mesh>][] => {
      const list: [slot: (typeof SLOTS)[number], mesh: InstanceType<typeof Mesh>][] = [];
      for (const slot of SLOTS) {
        const g = piece[slot];
        if (!g) continue;
        g.setAttribute('part', new BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
        const mesh = new Mesh(g, painted.materials[slot]);
        to.add(mesh);
        list.push([slot, mesh]);
      }
      return list;
    };
    const hullMeshes = addPiece(shape.hull, root), turretMeshes = addPiece(shape.turret, turret), gunMeshes = addPiece(shape.gun, gun);

    const wheels: WheelGroup[] = shape.wheels.map((w) => {
      const meshes: WheelGroup['meshes'] = [];
      for (const slot of SLOTS) {
        const g = w.piece[slot];
        if (!g) continue;
        const n = g.getAttribute('position').count;
        const off = new BufferAttribute(new Float32Array(n), 1), on = new BufferAttribute(new Float32Array(n).fill(1), 1);
        g.setAttribute('part', off);
        const mesh = new InstancedMesh(g, plain.materials[slot], w.at.length);
        w.at.forEach((at, i) => mesh.setMatrixAt(i, new Matrix4().makeTranslation(at[0], at[1], at[2])));
        mesh.frustumCulled = false;
        root.add(mesh);
        meshes.push({ mesh, off, on });
      }
      return { meshes };
    });

    const links: Rig['links'] = [];
    for (const slot of SLOTS) {
      const g = shape.link[slot];
      if (!g) continue;
      g.setAttribute('part', new BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
      const mesh = new InstancedMesh(g, plain.materials[slot], shape.links * 2);
      for (let i = 0; i < shape.links * 2; i++) {
        const p = shape.path((i % shape.links) * (shape.around / shape.links));
        mesh.setMatrixAt(i, new Matrix4().makeRotationZ(p.angle).setPosition(p.x, p.y, i < shape.links ? shape.trackAt : -shape.trackAt));
      }
      mesh.frustumCulled = false;
      root.add(mesh);
      links.push([mesh, g.getAttribute('position').count]);
    }

    const under = new Mesh(shadowPlane, shadowMat);
    const hullLen = (m.hull.max.x - m.hull.min.x) * (shape.trackAt / m.trackAt);
    under.scale.set(hullLen * 1.22, 1, (shape.trackAt * 2 + 0.2) * 1.2);
    under.position.y = 0.006;
    under.renderOrder = -1;
    root.add(under);

    let trackMinX = Infinity, trackMaxX = -Infinity;
    for (let i = 0; i < shape.links; i++) {
      const p = shape.path(i * (shape.around / shape.links));
      if (p.x < trackMinX) trackMinX = p.x;
      if (p.x > trackMaxX) trackMaxX = p.x;
    }
    if (!Number.isFinite(trackMinX)) { trackMinX = -0.5; trackMaxX = 0.5; }
    const trackHalfZ = shape.trackAt + 0.08;

    const rig: Rig = {
      shape, ahead: m.ahead, trackMinX, trackMaxX, trackHalfZ, root, turret, gun, hullMeshes, turretMeshes, gunMeshes, wheels, links,
      masks: new Map(), spots: new Map(), activeUpgrade: undefined,
    };
    rigs.set(name, rig);
    return rig;
  };

  return {
    pose(tank, built, upgrade) { return parts.poseOf(rigOf(tank, built).shape, upgrade); },
    draw(s, hull, horn, lit, dull) {
      const w = s.canvas.width || W, h = s.canvas.height || H;
      if (w !== curW || h !== curH) {
        curW = w; curH = h;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      const rig = rigOf(s.tank, s.built);
      const painted = dressOf(s.tank, s.team, true, s.coat), plain = dressOf(s.tank, null, false);
      for (const slot of ['paint', 'seat'] as const) {
        const own = painted.materials[slot].userData.uniforms as { uSeat: { value: { set(c: string): void } }; uSeated: { value: number } };
        own.uSeat.value.set(s.color);
        own.uSeated.value = 1;
      }
      for (const list of [rig.hullMeshes, rig.turretMeshes, rig.gunMeshes])
        for (const [slot, mesh] of list) if (mesh.material !== painted.materials[slot]) mesh.material = painted.materials[slot];

      let mask = rig.masks.get(s.upgrade);
      if (!mask) rig.masks.set(s.upgrade, (mask = parts.masksFor(rig.shape, s.upgrade)));
      if (rig.activeUpgrade !== s.upgrade) {
        for (const [slot, mesh] of rig.hullMeshes) if (mask.hull[slot]) mesh.geometry.setAttribute('part', mask.hull[slot]!);
        for (const [slot, mesh] of rig.turretMeshes) if (mask.turret[slot]) mesh.geometry.setAttribute('part', mask.turret[slot]!);
        for (const [slot, mesh] of rig.gunMeshes) if (mask.gun[slot]) mesh.geometry.setAttribute('part', mask.gun[slot]!);
        rig.wheels.forEach((wg, i) => {
          const on = !!mask!.wheels[i];
          for (const wm of wg.meshes) wm.mesh.geometry.setAttribute('part', on ? wm.on : wm.off);
        });
        for (const [mesh, n] of rig.links) mesh.geometry.setAttribute('part', new BufferAttribute(new Float32Array(n).fill(mask.link ? 1 : 0), 1));
        rig.activeUpgrade = s.upgrade;
      }

      parts.setHighlight(painted.materials, lit, dull);
      parts.setHighlight(plain.materials, lit, dull);
      rig.root.rotation.y = -hull;
      rig.turret.rotation.y = -horn;
      // On improvement cards, align every tank's front-most track edge to the same Z plane so all tanks stand evenly above their plinth
      let zShift = 0;
      if (s.canvas.dataset.pick) {
        const sh = Math.sin(hull), ch = Math.cos(hull);
        const zFront = Math.max((rig.trackMinX - rig.ahead) * sh, (rig.trackMaxX - rig.ahead) * sh) + rig.trackHalfZ * Math.abs(ch);
        zShift = Math.max(-0.22, Math.min(0.22, 0.5 - zFront));
      }
      rig.root.position.set(-Math.cos(hull) * rig.ahead, 0, -Math.sin(hull) * rig.ahead + zShift);
      scene.add(rig.root);
      rig.root.updateMatrixWorld(true);
      renderer.render(scene, camera);

      // Project the highlighted part into 0..1 canvas space for the thread
      let spot = rig.spots.get(s.upgrade);
      if (spot === undefined) rig.spots.set(s.upgrade, (spot = parts.spotOf(rig.shape, s.upgrade, mask)));
      if (spot) {
        const host = { hull: rig.root, turret: rig.turret, gun: rig.gun }[spot.on];
        const proj = host.localToWorld(spot.point.clone()).project(camera);
        s.canvas.dataset.spotX = ((proj.x + 1) / 2).toFixed(4);
        s.canvas.dataset.spotY = ((1 - proj.y) / 2).toFixed(4);
      } else {
        delete s.canvas.dataset.spotX;
        delete s.canvas.dataset.spotY;
      }

      scene.remove(rig.root);
      const g = s.canvas.getContext('2d')!;
      g.clearRect(0, 0, w, h);
      g.drawImage(renderer.domElement, 0, 0, w, h);
    },
  };
}

let model: Renderer | null = null, asked = false, failed = false, last = 0;

function ensureModel(): void {
  if (asked) return;
  asked = true;
  void models().then(
    (m) => { model = m; },
    (error) => {
      failed = true;
      document.body.classList.add('no-preview');
      console.warn('No model of the tank:', error);
    },
  );
}

/** Draws the slowly turning tanks on the setup cards, about 30 times a second */
export function turntable(layer: HTMLElement, now: number): void {
  if (failed || now - last < 30) return;
  const all = cards(layer, 'canvas[data-tank]:not([data-pick])');
  if (!all.length) return;
  last = now;
  ensureModel();
  if (!model) return;
  const angle = 0.6 + now / 2600;
  for (const s of all) model.draw(s, angle, 0, 0, 0);
}

interface CardState {
  tank: TankId;
  upgrade: Lit | null;
  built: string;
  /** When the part that is shown came on: it is red for a moment */
  lit: number;
  fromHull: number;
  toHull: number;
  fromHorn: number;
  toHorn: number;
  start: number;
  moving: boolean;
  drawnCanvas: HTMLCanvasElement | null;
  drawnKey: string;
}

const shown = new Map<string, CardState>();

/** Resets pick card animation state when leaving the improvement screen */
export function clearShowcase(): void {
  if (shown.size) shown.clear();
}

function angleAt(st: CardState, now: number): { hull: number; horn: number; done: boolean } {
  if (!st.moving) return { hull: st.toHull, horn: st.toHorn, done: true };
  const u = Math.min(1, Math.max(0, (now - st.start) / TURN_MS));
  const e = 1 - (1 - u) ** 3;
  return {
    hull: st.fromHull + turn(st.fromHull, st.toHull) * e,
    horn: st.fromHorn + turn(st.fromHorn, st.toHorn) * e,
    done: u >= 1,
  };
}

/**
 * Draws the tank on each improvement card: eases over 0.35 s to face the highlighted part whenever the selection changes,
 * snaps at once with prefers-reduced-motion, and draws nothing while standing still. Returns true if any card drew.
 */
export function showcase(layer: HTMLElement, now: number): boolean {
  if (failed) return false;
  const all = cards(layer, 'canvas[data-tank][data-pick]');
  if (!all.length) { clearShowcase(); return false; }
  ensureModel();
  if (!model) return false;
  const reduced = reducedMotion(), seen = new Set<string>();
  let drew = false;
  for (const s of all) {
    seen.add(s.seat);
    const target = model.pose(s.tank, s.built, s.upgrade);
    let st = shown.get(s.seat);
    if (!st || st.tank !== s.tank) {
      st = {
        tank: s.tank, upgrade: s.upgrade, built: s.built, lit: -Infinity,
        fromHull: target.hull, toHull: target.hull, fromHorn: target.horn, toHorn: target.horn,
        start: now, moving: false, drawnCanvas: null, drawnKey: '',
      };
      shown.set(s.seat, st);
    }
    if (st.upgrade !== s.upgrade || st.built !== s.built) { st.lit = now; st.built = s.built; }
    if (st.upgrade !== s.upgrade) {
      const cur = angleAt(st, now);
      st.upgrade = s.upgrade;
      const same = Math.abs(turn(cur.hull, target.hull)) < 1e-4 && Math.abs(turn(cur.horn, target.horn)) < 1e-4;
      if (reduced || same) {
        st.fromHull = st.toHull = target.hull;
        st.fromHorn = st.toHorn = target.horn;
        st.moving = false;
      } else {
        st.fromHull = cur.hull; st.toHull = target.hull;
        st.fromHorn = cur.horn; st.toHorn = target.horn;
        st.start = now; st.moving = true;
      }
    }
    const { hull, horn, done } = angleAt(st, now);
    if (done) st.moving = false;
    // A part of the campaign is shown in its own metal: red only says where to look
    const part = !!s.upgrade && isPart(s.upgrade), red = reduced ? 0 : Math.round(Math.max(0, 1 - (now - st.lit) / FLASH_MS) * 20) / 20;
    const key = `${s.built}|${part ? red : ''}|${s.tank}|${s.team ?? ''}|${s.color}|${s.upgrade ?? ''}|${hull.toFixed(4)}|${horn.toFixed(4)}`;
    if (st.drawnCanvas === s.canvas && st.drawnKey === key) continue;
    const lit = part ? red * 0.8 : Number(!!s.upgrade), dull = part ? 0.45 : s.upgrade ? 0.8 : 0;
    model.draw(s, hull, horn, lit, dull);
    st.drawnCanvas = s.canvas;
    st.drawnKey = key;
    drew = true;
  }
  for (const key of Array.from(shown.keys())) if (!seen.has(key)) shown.delete(key);
  return drew;
}
