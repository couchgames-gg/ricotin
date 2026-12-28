/**
 * What an improvement changes, shown on the real models of the game. Runs in the page that lit.mjs opens, served by vite.
 * Lengths are metres in the space of look/shape-*.ts: x forward, y up, z to the right of the tank.
 */
import { AlwaysStencilFunc, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, KeepStencilOp, Matrix4, Mesh, MeshBasicMaterial, NotEqualStencilFunc, PerspectiveCamera, PlaneGeometry, ReplaceStencilOp, Scene, ShaderMaterial, Vector3, WebGLRenderer } from 'three';
import { dress } from '/look/dress.ts';
import { makeShape, SCALE } from '/look/shapes.ts';
import { Bin, box, lathe, pipe, prism, rod, Shade } from '/look/shape-kit.ts';

export const RED = '#ff3b1f', BRASS = '#d9a33a', GLOW = '#f2b43c';
/** Where things are on each tank: end and height of the gun, back and roof of the turret, hatch of the loader, deck and rear of the hull, half width, sprocket [x, y, r, z], plate in front [below, above, half width] */
const AT = {
  tiger: { gun: [5.14, 2.195], brake: 4.7, thin: 0.11, back: -1.76, top: 2.62, wide: 1.06, hatch: [-0.1, 0.52], deck: 1.78, rear: -3.2, half: 1.2, sprocket: [2.42, 0.79, 0.44, 1.415], plate: [[3.34, 0.82], [2.62, 1.76], 1.02] },
  cromwell: { gun: [3.3, 1.96], brake: 2.95, thin: 0.075, back: -1.4, top: 2.38, wide: 0.92, hatch: [-0.25, 0.45], deck: 1.62, rear: -3.22, half: 0.85, sprocket: [-2.72, 0.7, 0.36, 1.255], plate: [[3.3, 0.78], [2.56, 1.62], 0.95] },
  t34: { gun: [2.62, 1.9], brake: 2.5, thin: 0.07, back: -1.02, top: 2.36, wide: 0.74, hatch: [-0.2, 0.31], deck: 1.62, rear: -3.0, half: 0.8, sprocket: [-2.64, 0.73, 0.33, 1.225], plate: [[3.1, 1.06], [2.12, 1.62], 1.1] },
  // Only to see whether brass can be told from sand
  panzer4: { gun: [3.9, 2.06], brake: 3.5, thin: 0.075, back: -1.55, top: 2.44, wide: 0.95, hatch: [-0.1, 0.4], deck: 1.7, rear: -3.0, half: 0.9, sprocket: [2.35, 0.75, 0.38, 1.2], plate: [[3.0, 0.85], [2.3, 1.7], 0.9] },
  churchill: { gun: [3.55, 1.96], brake: 3.2, thin: 0.08, back: -1.5, top: 2.32, wide: 0.92, hatch: [-0.2, 0.45], deck: 1.66, rear: -3.24, half: 0.8, sprocket: [-3.28, 0.98, 0.42, 1.16], plate: [[3.14, 0.8], [2.42, 1.64], 0.82] },
};

/** A shell standing on y = 0 */
const shell = (h, r) => lathe([[0, 0], [r, 0, 1], [r, 0.03, 0.4], [r * 0.94, h * 0.55, 0.5], [r * 0.8, h * 0.6, 1], [r * 0.78, h * 0.66], [r * 0.55, h * 0.86], [0, h]], 10, 'y');
const lying = (g) => g.rotateZ(-Math.PI / 2);
const bowl = (r, d) => lathe([[0, 0], [r * 0.6, d * 0.35], [r, d, 1], [r * 0.93, d], [r * 0.55, d * 0.45], [0, d * 0.15]], 16, 'x');
/** A mine with its axis along x, looking backwards */
const mine = (r, x, y, z) => lathe([[0, -0.2, 0], [r * 0.3, -0.2, 1], [r * 0.34, -0.12, 0.4], [r * 0.8, -0.1, 0.4], [r, -0.04, 1], [r, 0.06, 1], [0, 0.07]], 18, 'x', [x, y, z]);
const gear = (r, z, s) => {
  const list = [lathe([[r * 0.98, -0.05], [r, 0, 1], [r * 0.98, 0.05, 1], [r * 0.72, 0.05, 0.6], [r * 0.7, 0], [r * 0.72, -0.05]], 24, 'z')];
  for (let i = 0; i < 14; i++) list.push(box(r * 1.07, 0, 0, r * 0.24, r * 0.2, 0.1, { bevel: 0, wear: 1.4 }).rotateZ((i / 14) * Math.PI * 2));
  for (let i = 0; i < 5; i++) list.push(box(r * 0.42, 0, 0, r * 0.7, r * 0.2, 0.07, { bevel: 0 }).rotateZ((i / 5) * Math.PI * 2));
  list.push(lathe([[r * 0.26, -0.06], [r * 0.26, 0.09, 1], [0, 0.11]], 10, 'z'));
  return list.map((g) => g.scale(1, 1, s).translate(0, 0, z));
};
const rocket = (bin, at, long, r, wings) => {
  const put = (g) => g.translate(...at);
  bin.add('steel', put(lathe([[0, -long / 2], [r * 0.7, -long / 2, 1], [r, -long * 0.4, 0.5], [r, long * 0.2, 0.3], [0, long * 0.2]], 14, 'x')));
  bin.add('cloth', put(lathe([[0, long * 0.2], [r * 1.02, long * 0.2, 1], [r * 0.9, long * 0.32], [r * 0.45, long * 0.45], [0, long / 2]], 14, 'x')));
  for (const [x0, x1, x2, x3, out, turns] of wings) for (const turn of turns) {
    const w = prism([[x0, r * 0.8], [x1, out], [x2, out], [x3, r * 0.8]], -0.02, 0.02, { bevel: 0 });
    bin.add('cloth', put(w.rotateX(turn)));
  }
};
const spin = (n, from = 0) => Array.from({ length: n }, (_, i) => from + (i / n) * Math.PI * 2);
const GUIDED = [[0.1, -0.25, -0.42, -0.2, 0.55, [Math.PI / 2, -Math.PI / 2]], [-0.42, -0.62, -0.72, -0.62, 0.34, spin(4, Math.PI / 4)]];
const guided = (bin, a) => {
  const y = a.top + 0.5, z = 0.12;
  rocket(bin, [-0.05, y, z], 2, 0.19, GUIDED);
  bin.add('steel', box(-0.05, y - 0.2, z, 1.5, 0.06, 0.12, { bevel: 0 }), rod([0.4, a.top, z], [0.4, y - 0.2, z], 0.045, 6), rod([-0.5, a.top, z], [-0.5, y - 0.2, z], 0.045, 6));
  return [0.4, y + 0.1, z];
};

/**
 * part: which pieces of the model as it is belong to it, by the middle of each piece. add: what is new, built for this tank.
 * hull, horn: how the tank stands while it is shown. on: what the new piece sits on.
 */
export const SHOW = {
  shell: { on: 'gun', hull: 0.3, part: { gun: () => true }, swap: (a) => a.brake, add: (bin, a) => {
    const [x, y] = a.gun, t = a.thin * 1.25;
    bin.add('steel', lathe([[t * 1.5, a.brake - 0.1, 1], [t * 1.5, a.brake + 0.12, 1], [t, a.brake + 0.16], [t, x + 0.75, 0.5], [t * 1.9, x + 0.77, 1], [t * 1.9, x + 0.93, 1], [t * 1.1, x + 0.95], [t * 1.1, x + 1.03], [t * 1.9, x + 1.05, 1], [t * 1.9, x + 1.2, 1], [t * 0.7, x + 1.22]], 14, 'x', [0, y, 0]));
    bin.add('dark', lathe([[t * 0.7, x + 1.221], [0, x + 1.18]], 12, 'x', [0, y, 0]));
    return [x + 0.4, y, 0];
  } },
  magazine: { on: 'turret', hull: -0.72, part: { turret: (p, a) => p.x < a.back + 0.45 && p.y < a.top }, add: (bin, a) => {
    const x = a.back - 0.2, y = a.top - 0.72;
    bin.add('steel', box(x, y, 0, 0.36, 0.06, 1.72, { bevel: 0 }), box(x - 0.17, y + 0.3, 0, 0.04, 0.08, 1.72, { bevel: 0 }), ...[-0.84, 0.84].map((z) => box(x, y + 0.17, z, 0.36, 0.36, 0.04, { bevel: 0 })));
    for (let i = 0; i < 6; i++) bin.add('cloth', shell(1.0, 0.125).translate(x, y + 0.03, -0.7 + i * 0.28));
    return [x, y + 0.98, 0.42];
  } },
  reload: { on: 'turret', hull: 0.42, part: { turret: (p, a) => p.y > a.top - 0.02 && Math.hypot(p.x - a.hatch[0], p.z - a.hatch[1]) < 0.35 }, add: (bin, a) => {
    const [x, z] = a.hatch, y = a.top + 0.2;
    bin.add('steel', ...[-0.13, 0.13].map((d) => box(x - 0.45, y, z + d, 2.0, 0.05, 0.05, { bevel: 0 })), ...[-1.3, 0.35].map((d) => box(x + d, y - 0.1, z, 0.06, 0.24, 0.32, { bevel: 0 })));
    bin.add('cloth', lying(shell(0.86, 0.13)).translate(x - 1.4, y + 0.15, z), lying(shell(0.86, 0.13)).translate(x - 0.45, y + 0.15, z));
    return [x - 0.1, y + 0.28, z];
  } },
  bounce: { on: 'gun', hull: 0.3, part: { gun: () => true }, add: (bin, a) => {
    const [x, y] = a.gun, from = x - 1.05, turns = 4.5, n = 60;
    bin.add('steel', pipe(Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * turns * Math.PI * 2; return [from + (i / n) * 0.95, y + Math.cos(t) * 0.27, Math.sin(t) * 0.27]; }), 0.05, 6));
    bin.add('cloth', lathe([[a.thin, from - 0.1], [0.34, from - 0.1, 1], [0.34, from, 1], [a.thin, from]], 16, 'x', [0, y, 0]), lathe([[a.thin * 1.1, x - 0.08], [0.36, x - 0.08, 1], [0.38, x + 0.02, 1], [0.34, x + 0.1, 1], [a.thin * 1.1, x + 0.1]], 16, 'x', [0, y, 0]));
    return [x - 0.5, y + 0.3, 0];
  } },
  drive: { on: 'hull', hull: -0.72, part: { hull: (p, a) => p.x < -1.2 && p.x > a.rear - 0.3 && p.y > a.deck - 0.08 && Math.abs(p.z) < 1.5 }, add: (bin, a) => {
    bin.both('steel', (s) => pipe([[a.rear + 0.75, a.deck, s * a.half], [a.rear + 0.4, a.deck + 0.3, s * a.half], [a.rear + 0.05, a.deck + 0.42, s * a.half], [a.rear - 0.12, a.deck + 0.75, s * a.half], [a.rear - 0.2, a.deck + 1.15, s * a.half]], 0.15, 10));
    bin.both('cloth', (s) => lathe([[0.17, -0.12, 1], [0.24, 0.2, 1], [0.2, 0.2], [0.13, 0]], 14, 'y').rotateZ(0.2).translate(a.rear - 0.2, a.deck + 1.15, s * a.half));
    bin.both('dark', (s) => lathe([[0.2, 0.17], [0, 0.1]], 14, 'y').rotateZ(0.2).translate(a.rear - 0.2, a.deck + 1.15, s * a.half));
    bin.both('steel', (s) => lathe([[0.24, 0], [0.24, 0.07, 1], [0.15, 0.09]], 12, 'y', [a.rear + 0.75, a.deck, s * a.half]));
    return [a.rear - 0.2, a.deck + 1.1, a.half];
  } },
  turn: { on: 'hull', hull: (a) => (a.sprocket[0] > 0 ? 0.32 : -0.32), part: { wheels: (x, y, a) => Math.hypot(x - a.sprocket[0], y - a.sprocket[1]) < 0.1 }, add: (bin, a) => {
    const [x, y, r, z] = a.sprocket;
    bin.both('cloth', (s) => gear(r * 1.12, s * (z + 0.44), s).map((g) => g.translate(x, y, 0)));
    bin.both('steel', (s) => rod([x, y, s * (z + 0.1)], [x, y, s * (z + 0.44)], 0.08, 8));
    return [x, y + r * 0.8, z + 0.5];
  } },
  mine: { on: 'hull', hull: -0.85, part: { hull: (p, a) => p.x < a.rear + 0.32 }, add: (bin, a) => {
    const x = a.rear - 0.2, y = a.deck - 0.32;
    bin.add('steel', box(x + 0.12, y - 0.3, 0, 0.3, 0.06, 1.95, { bevel: 0 }), box(x + 0.16, y + 0.12, 0, 0.05, 0.07, 1.95, { bevel: 0 }));
    for (const z of [-0.65, 0, 0.65]) bin.add('cloth', mine(0.3, x, y, z));
    return [x - 0.1, y + 0.25, 0.65];
  } },
  blast: { on: 'hull', hull: -0.85, part: { hull: (p, a) => p.x < a.rear + 0.32 }, add: (bin, a) => {
    const x = a.rear - 0.2, y = a.deck - 0.2;
    bin.add('cloth', mine(0.58, x, y, 0));
    for (const t of spin(8, 0.39)) bin.add('steel', rod([x + 0.02, y + Math.cos(t) * 0.54, Math.sin(t) * 0.54], [x - 0.06, y + Math.cos(t) * 0.78, Math.sin(t) * 0.78], 0.05, 6));
    bin.add('steel', box(x + 0.14, y - 0.5, 0, 0.3, 0.06, 1.0, { bevel: 0 }));
    return [x - 0.1, y + 0.5, 0.2];
  } },
  rocket: { on: 'turret', hull: 0.42, part: { turret: () => true }, add: guided },
  homing: { on: 'turret', hull: 0.42, part: { turret: () => true }, keep: guided, add: (bin, a) => {
    const x = a.back + 0.42, y = a.top + 0.72, z = 0.62;
    bin.add('steel', rod([x, a.top - 0.05, z], [x, y, z], 0.05, 6), rod([x, y, z], [x + 0.42, y + 0.18, z + 0.1], 0.03, 5));
    bin.add('cloth', bowl(0.42, 0.2).rotateY(-0.35).rotateZ(0.35).translate(x, y, z), lathe([[0, -0.06], [0.06, 0, 1], [0, 0.06]], 8, 'y', [x + 0.42, y + 0.18, z + 0.1]));
    return [x + 0.1, y + 0.4, z];
  } },
  straight: { on: 'turret', hull: 0.3, part: { turret: () => true }, add: (bin, a) => {
    const y = a.top - 0.1, z = a.wide + 0.32;
    rocket(bin, [0.05, y, z], 2.1, 0.18, [[-0.5, -0.78, -0.98, -0.94, 0.42, spin(4, Math.PI / 4)]]);
    bin.add('steel', box(0, y - 0.18, z, 1.4, 0.06, 0.14, { bevel: 0 }), ...[0.35, -0.4].map((x) => box(x, y - 0.24, z - 0.22, 0.09, 0.09, 0.5, { bevel: 0 })));
    return [0.4, y + 0.12, z];
  } },
  armour: { on: 'hull', hull: 0.72, part: { hull: (p, a) => p.x > a.plate[1][0] - 0.35 && Math.abs(p.z) < 0.4 }, add: (bin, a) => {
    const [[x0, y0], [x1, y1], half] = a.plate, d = Math.hypot(x1 - x0, y1 - y0), n = [(y1 - y0) / d, (x0 - x1) / d], t = 0.13, m = [(x0 + x1) / 2, (y0 + y1) / 2];
    bin.add('steel', prism([[x0, y0], [x0 + n[0] * t, y0 + n[1] * t], [x1 + n[0] * t, y1 + n[1] * t], [x1, y1]], -half, half, { bevel: 0.035, band: 0.05, grid: 0.5, wear: 1 }));
    const tilt = Math.atan2(n[1], n[0]) - Math.PI / 2;
    for (const k of [0.14, 0.86]) for (const z of [-0.88, -0.3, 0.3, 0.88]) bin.add('cloth', lathe([[0.085, 0], [0.085, 0.04, 1], [0.05, 0.07, 1], [0, 0.075]], 8, 'y').rotateZ(tilt).translate(x0 + (x1 - x0) * k + n[0] * t, y0 + (y1 - y0) * k + n[1] * t, z * half));
    bin.both('steel', (s) => box(m[0] - 0.2, m[1] - 0.1, s * half * 0.8, 0.5, 0.08, 0.08, { bevel: 0 }));
    return [m[0] + n[0] * t, m[1] + n[1] * t + 0.12, half * 0.45];
  } },
};

/** Two numbers more in the one program of the tanks: how dull all is, and how much the marked part is painted over */
function lightable(m) {
  const base = m.onBeforeCompile, own = { uDull: { value: 0 }, uLit: { value: new Color(RED) }, uLitBy: { value: 0 } }, key = m.customProgramCacheKey();
  Object.assign(m.userData, { own });
  m.onBeforeCompile = (shader) => {
    base(shader);
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float part; varying float vPart;\nvoid main() { vPart = part;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float uDull, uLitBy; uniform vec3 uLit; varying float vPart;\nvoid main() {')
      .replace('diffuseColor.rgb = dSurface;', `float lit = vPart * uLitBy; diffuseColor.rgb = mix(dSurface, uLit * (0.94 + 0.12 * fine.r) * mix(0.45, 1.0, open), lit); dHeight *= 1.0 - lit; dRough = mix(dRough, 0.34, lit);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uLit * lit * 0.16;')
      .replace('#include <tonemapping_fragment>', 'float grey = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11)); gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(gl_FragColor.rgb, vec3(grey) * vec3(1.04, 1.0, 0.92), 0.6) * 0.72, uDull * (1.0 - lit));\n#include <tonemapping_fragment>');
  };
  m.customProgramCacheKey = () => `${key}-lit`;
  return m;
}

/** Calls back for each single primitive of a merged geometry: triangles that share a corner */
function pieces(g, tell) {
  const p = g.getAttribute('position'), n = p.count, up = Int32Array.from({ length: n }, (_, i) => i), seen = new Map();
  const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < n; i++) {
    if (i % 3) up[root(i)] = root(i - 1);
    const key = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    if (seen.has(key)) up[root(i)] = root(seen.get(key)); else seen.set(key, i);
  }
  const all = new Map();
  for (let i = 0; i < n; i++) { const r = root(i); all.get(r)?.push(i) ?? all.set(r, [i]); }
  for (const list of all.values()) {
    const low = new Vector3(1e9, 1e9, 1e9), high = low.clone().negate(), at = new Vector3();
    for (const i of list) { at.fromBufferAttribute(p, i); low.min(at); high.max(at); }
    tell(list, low.add(high).multiplyScalar(0.5 / SCALE));
  }
}
const flat = (g) => (g.index ? g.toNonIndexed() : g);
function mark(g, choose) {
  const part = new Float32Array(g.getAttribute('position').count);
  if (choose) pieces(g, (list, middle) => { if (choose(middle)) for (const i of list) part[i] = 1; });
  g.setAttribute('part', new BufferAttribute(part, 1));
  return g;
}

/** The outline: only the marked part, its corners smoothed so that it can be blown up without gaps */
function shellOf(g) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), part = g.getAttribute('part'), sum = new Map(), pos = [], nor = [];
  const key = (i) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i++) if (part.getX(i)) { const s = sum.get(key(i)) ?? new Vector3(); s.x += n.getX(i); s.y += n.getY(i); s.z += n.getZ(i); sum.set(key(i), s); }
  for (let i = 0; i < p.count; i++) if (part.getX(i)) { const s = sum.get(key(i)); pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(s.x, s.y, s.z); }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  return pos.length ? out : null;
}
const blown = (wide, tint, stencil) => new ShaderMaterial({
  uniforms: { wide: { value: wide }, size: { value: [1, 1] }, tint: { value: new Color(tint) } }, colorWrite: !stencil, depthWrite: false,
  stencilWrite: true, stencilRef: 1, stencilFunc: stencil ? AlwaysStencilFunc : NotEqualStencilFunc, stencilZPass: stencil ? ReplaceStencilOp : KeepStencilOp,
  vertexShader: `uniform float wide; uniform vec2 size; void main() { vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vec2 n = (projectionMatrix * vec4(normalMatrix * normal, 0.0)).xy * size; c.xy += normalize(n + 1e-6) * wide * 2.0 / size * c.w; c.z -= ${stencil ? '0.0003' : '0.0006'} * c.w; gl_Position = c; }`,
  fragmentShader: 'uniform vec3 tint; void main() { gl_FragColor = vec4(tint, 1.0); }',
});

const softTexture = () => {
  const c = document.createElement('canvas'), g = c.getContext('2d'), n = 128;
  c.width = c.height = n;
  const d = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d.data[(y * n + x) * 4 + 3] = 215 * Math.max(0, 1 - Math.hypot(Math.max(0, Math.abs(x / n - 0.5) * 2 - 0.5), Math.max(0, Math.abs(y / n - 0.5) * 2 - 0.5)) / 0.5) ** 1.5;
  g.putImageData(d, 0, 0);
  return new CanvasTexture(c);
};

const shapes = {};
/**
 * One tank with one improvement. ways: lit (the part of the model painted), line (outline around it), real (the new piece as it is),
 * best (the new piece, all of it polished brass, the tank a little duller). none: the tank as it is.
 */
function build({ tank, team, seat, up, way }) {
  const a = AT[tank], show = up && SHOW[up], shape = makeShape(tank), root = new Group(), turret = new Group(), gun = new Group(), clothes = dress(tank, 'table', seat, team), bare = dress(tank, 'table', null, null), mats = [];
  const wear = (set) => Object.fromEntries(Object.entries(set.materials).map(([k, m]) => { mats.push(m); return [k, lightable(m)]; }));
  const painted = wear(clothes), plain = wear(bare), extra = wear(dress(tank, 'table', null, null));
  // Brass is the steel of the tanks with another colour: the same program
  extra.cloth = wear({ materials: { steel: dress(tank, 'table', null, null).materials.steel } }).steel;
  extra.cloth.userData.uniforms.uBase.value = new Color(BRASS);
  extra.steel.userData.uniforms.uBase.value = new Color(way === 'best' ? BRASS : '#a9b2b8');
  if (way === 'best') for (const m of Object.values(extra)) m.userData.own.uLit.value = new Color(GLOW);
  root.add(turret);
  turret.position.x = shape.turretAt;
  turret.add(gun);
  const real = way === 'real' || way === 'best', old = show && !real ? show.part : {}, outlines = [];
  const add = (piece, set, to, choose) => {
    for (const [slot, geometry] of Object.entries(piece)) {
      const g = mark(flat(geometry), slot === 'decal' ? null : choose);
      to.add(new Mesh(g, set[slot]));
      if (way === 'line') { const o = shellOf(g); if (o) outlines.push([o, to]); }
    }
  };
  const near = (test) => test && ((p) => test(p, a));
  // A longer gun takes the place of the end of the old one
  if (real && show.swap) for (const [slot, g] of Object.entries(shape.gun)) {
    const f = flat(g), p = f.getAttribute('position'), end = show.swap(a);
    pieces(f, (list, m) => { if (m.x > end) for (const i of list) p.setXYZ(i, 0, a.gun[1] * SCALE, 0); });
    shape.gun[slot] = f;
  }
  add(shape.hull, painted, root, near(old.hull));
  add(shape.turret, painted, turret, near(old.turret));
  add(shape.gun, painted, gun, near(old.gun));
  const many = (piece, places, set, lit) => {
    for (const [slot, geometry] of Object.entries(piece)) {
      const g = mark(flat(geometry.clone()), lit ? () => true : null), mesh = new InstancedMesh(g, set[slot], places.length);
      places.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.frustumCulled = false;
      root.add(mesh);
      if (way === 'line' && lit) for (const m of places) outlines.push([shellOf(g).applyMatrix4(m), root]);
    }
  };
  for (const w of shape.wheels) many(w.piece, w.at.map((at) => new Matrix4().makeTranslation(...at)), plain, !!old.wheels?.(w.at[0][0] / SCALE, w.at[0][1] / SCALE, a));
  many(shape.link, Array.from({ length: shape.links * 2 }, (_, i) => { const p = shape.path((i % shape.links) * (shape.around / shape.links)); return new Matrix4().makeRotationZ(p.angle).setPosition(p.x, p.y, i < shape.links ? shape.trackAt : -shape.trackAt); }), plain, false);

  const holder = new Group(), on = { hull: root, turret, gun };
  let point = [0, 2, 0];
  if (show) {
    const fit = (make, set, to, lit) => {
      const bin = new Bin(), at = make(bin, a), piece = bin.piece(), shade = new Shade();
      shade.add(piece);
      shade.bake(piece, SCALE, 0, 0, 0, 2);
      add(piece, set, to, lit ? () => true : null);
      return at;
    };
    if (show.keep) fit(show.keep, extra, turret, false);
    on[show.on].add(holder);
    const probe = new Bin();
    point = real ? fit(show.add, extra, holder, true) : show.add(probe, a);
  }
  if (way === 'line') for (const [g, to] of outlines) for (const [i, wide, tint] of [[1, 0, RED], [2, 4.5, '#2a190c'], [3, 3.2, RED]]) {
    const o = new Mesh(g, blown(wide, tint, i === 1));
    o.renderOrder = 10 + i;
    to.add(o);
  }
  const under = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: softTexture(), transparent: true, depthWrite: false }));
  under.scale.set(6.6 * SCALE * 1.22, 1, (shape.trackAt * 2 + 0.2) * 1.2);
  under.position.y = 0.006;
  under.renderOrder = -1;
  root.add(under);
  return { root, turret, holder, mats, extra, point: new Vector3(...point).multiplyScalar(SCALE), on: show ? on[show.on] : root };
}

let renderer, scene, camera;
const made = new Map();
export function setUp(w, h) {
  renderer ??= new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, stencil: true });
  renderer.setSize(w, h, false);
  scene ??= new Scene();
  if (!scene.children.length) { const sun = new DirectionalLight('#fff2da', 2.9); sun.position.set(-3, 6, 4); scene.add(sun, new HemisphereLight('#e4ecff', '#6a5848', 1.8)); }
  camera = new PerspectiveCamera((Math.atan((0.209 * h) / w) * 360) / Math.PI, w / h, 1, 20);
}
/**
 * look: { tank, team, seat, up, way, hull, horn, dull, lit, rise, zoom, w, h }. rise: 0 to 1, how far the new piece has come down
 * to its place. Gives the picture and where on it the thread ends, 0 to 1.
 */
export function draw(look) {
  setUp(look.w, look.h);
  const key = JSON.stringify([look.tank, look.team, look.seat, look.up, look.way]);
  let m = made.get(key);
  if (!m) made.set(key, (m = build(look)));
  const show = look.up && SHOW[look.up], a = AT[look.tank], hull = look.hull ?? (typeof show?.hull === 'function' ? show.hull(a) : show?.hull) ?? 0.45;
  const lit = { lit: 1, line: 0, real: 0, best: 0.8 }[look.way] ?? 0, dull = { lit: 0.8, best: 0.35 }[look.way] ?? 0;
  for (const set of [m.mats, Object.values(m.extra)]) for (const x of set) if (x.userData.own) { x.userData.own.uDull.value = look.dull ?? dull; x.userData.own.uLitBy.value = look.lit ?? lit; }
  m.root.rotation.y = -hull;
  m.turret.rotation.y = -(look.horn ?? 0);
  const rise = look.rise ?? 1;
  m.holder.visible = rise > 0;
  m.holder.position.y = (1 - rise) * 0.35;
  for (const child of m.root.children) child.traverse((o) => { if (o.material?.uniforms?.size) o.material.uniforms.size.value = [look.w, look.h]; });
  // The middle of tank and gun stays in the middle of the picture
  const ahead = look.tank === 'tiger' ? 0.17 : 0.03;
  m.root.position.set(-Math.cos(hull) * ahead, 0, -Math.sin(hull) * ahead);
  const far = 4.35 / (look.zoom ?? 1);
  camera.position.set(0, far * 0.55, far * 0.835);
  camera.lookAt(0, look.aim ?? 0.21, 0);
  scene.add(m.root);
  renderer.info.reset();
  renderer.render(scene, camera);
  const spot = m.on.localToWorld(m.point.clone()).project(camera), info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs.length };
  scene.remove(m.root);
  return { url: renderer.domElement.toDataURL(), x: (spot.x + 1) / 2, y: (1 - spot.y) / 2, ...info };
}
