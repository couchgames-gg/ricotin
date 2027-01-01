/**
 * Flat shapes of the realistic looks, many in one draw call: cotton smoke, flashes, track prints, scorch marks, tracers and aim dashes.
 * A copy of scene/effects-sprites.ts with other shapes. Edges are computed, there are no pictures.
 * A sprite faces the camera, lies flat at its height or stands upright on a wall, and may fade by the clock of the part.
 */
import { CustomBlending, DoubleSide, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial } from 'three';

export const SOFT = 0, DOT = 1, RING = 2, FLASH = 3, PUFF = 4, TREAD = 5, SCORCH = 6, STREAK = 7, DASH = 8, SCRATCH = 9, PENCIL = 10, WAX = 11, ARC = 12, LAND = 13, SIGHT = 14;
/** SIGHT: where a grenade would come down that is still aimed, only an outline of dashes. SHUT: the same where it goes no further, two closed lines */
export const SHUT = SIGHT + 0.4;
/** An ARC shows so much of its circle, 0 to 1: added to its shape number */
export const arcOf = (part: number): number => ARC + Math.min(1, Math.max(0, part)) * 0.48;
/** Where a grenade comes down: LAND fills from its middle to its edge, 0 to 1, and is down when it is full */
export const landOf = (part: number): number => LAND + Math.min(1, Math.max(0, part)) * 0.48;
/** How a sprite is turned: towards the camera, flat in the x/z plane, upright along a wall that runs in the direction of its angle */
export const FACING = 0, FLAT = 1, WALL = 2;
/** x y z, half width, half height, angle, shape, r g b a, additive, turned, born, life (0: stays) */
export const STRIDE = 15;

const vertexShader = `
attribute vec3 at;
attribute vec4 form;
attribute vec4 tone;
attribute vec4 mode;
uniform float clock;
varying vec2 vUv;
varying vec2 vUp;
varying vec4 vTone;
varying float vShape;
varying float vAdd;
varying float vSeed;
void main() {
  vUv = position.xy;
  vTone = tone;
  if (mode.w > 0.0) vTone.a *= 1.0 - smoothstep(0.4, 1.0, (clock - mode.z) / mode.w);
  vShape = form.w;
  vAdd = mode.x;
  vSeed = fract(form.z * 3.17 + at.x * 0.0131) * 37.0;
  float c = cos(form.z), s = sin(form.z);
  vec2 p = position.xy * form.xy;
  vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  vUp = q / max(form.x, form.y);
  // Facing the camera, unless it lies flat or stands on a wall
  vec4 mv = modelViewMatrix * vec4(at, 1.0);
  mv.xy += q;
  if (mode.y > 0.5) mv = modelViewMatrix * vec4(at + vec3(q.x, 0.0, q.y), 1.0);
  if (mode.y > 1.5) mv = modelViewMatrix * vec4(at + vec3(c * p.x, p.y, s * p.x), 1.0);
  gl_Position = projectionMatrix * mv;
}`;

const fragmentShader = `
varying vec2 vUv;
varying vec2 vUp;
varying vec4 vTone;
varying float vShape;
varying float vAdd;
varying float vSeed;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i), rnd(i + vec2(1.0, 0.0)), f.x), mix(rnd(i + vec2(0.0, 1.0)), rnd(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float d = length(vUv), a = 0.0;
  vec3 color = vTone.rgb;
  int shape = int(vShape + 0.5);
  if (shape == 0) a = 1.0 - smoothstep(0.1, 1.0, d);
  if (shape == 1) a = 1.0 - smoothstep(0.7, 1.0, d);
  if (shape == 2) {
    float light = smoothstep(0.8, 0.88, d) * (1.0 - smoothstep(0.93, 0.95, d));
    float dark = smoothstep(0.93, 0.95, d) * (1.0 - smoothstep(0.985, 1.0, d));
    float haze = 0.2 * smoothstep(0.3, 0.88, d) * (1.0 - step(0.88, d));
    a = max(max(light, dark * 0.9), haze);
    color *= 1.0 - 0.85 * dark;
  }
  if (shape == 3) {
    float turn = atan(vUv.y, vUv.x);
    float reach = 0.42 + 0.58 * noise(vec2(turn * 3.0 + vSeed, vSeed));
    a = 1.0 - smoothstep(reach * 0.35, reach, d);
    color = mix(color, vec3(1.0, 0.95, 0.75), 1.0 - smoothstep(0.0, 0.45, d));
  }
  if (shape == 4) {
    float lumps = noise(vUv * 2.6 + vSeed) * 0.65 + noise(vUv * 6.0 + vSeed * 2.0) * 0.35;
    float edge = 0.62 + 0.38 * lumps;
    a = (1.0 - smoothstep(edge - 0.34, edge, d)) * (0.72 + 0.28 * noise(vUv * 4.0 - vSeed));
    color *= 0.78 + 0.34 * lumps + 0.2 * vUp.y;
  }
  if (shape == 5) {
    float across = abs(vUv.y);
    float step2 = fract(vUv.x * 1.0 + 0.5);
    float bar = smoothstep(0.08, 0.2, step2) * (1.0 - smoothstep(0.55, 0.67, step2));
    float ridge = smoothstep(0.66, 0.76, step2) * (1.0 - smoothstep(0.86, 0.98, step2));
    float inside = 1.0 - smoothstep(0.75, 1.0, across);
    a = inside * (0.55 + 0.45 * bar + 0.2 * ridge) * (0.82 + 0.18 * noise(vUv * 3.0 + vSeed));
    color = mix(color, color * 1.7 + 0.015, ridge);
  }
  if (shape == 6) {
    float lumps = noise(vUv * 3.0 + vSeed) * 0.6 + noise(vUv * 8.0 + vSeed) * 0.4;
    a = (1.0 - smoothstep(0.25, 1.0, d + (lumps - 0.5) * 0.9)) * (0.65 + 0.35 * noise(vUv * 13.0 - vSeed));
    a *= 1.0 - smoothstep(0.85, 1.0, d);
  }
  if (shape == 7) {
    float along = vUv.x * 0.5 + 0.5;
    float wide = 0.25 + 0.75 * along;
    a = (1.0 - smoothstep(wide * 0.4, wide, abs(vUv.y))) * smoothstep(0.0, 0.7, along) * (1.0 - smoothstep(0.85, 1.0, along));
    color = mix(color, vec3(1.0, 0.97, 0.8), (1.0 - smoothstep(0.0, wide * 0.5, abs(vUv.y))) * smoothstep(0.55, 0.85, along));
  }
  if (shape == 8) {
    vec2 q = vec2(max(abs(vUv.x) - 0.7, 0.0) / 0.3, vUv.y);
    float e = length(q);
    a = 1.0 - smoothstep(0.86, 1.0, e);
    color = mix(color, vec3(0.008), smoothstep(0.5, 0.62, e));
  }
  if (shape == 9) {
    float turn = atan(vUv.y, vUv.x);
    float ray = smoothstep(0.55, 0.9, noise(vec2(turn * 5.0 + vSeed, 1.0)));
    a = max(1.0 - smoothstep(0.2, 0.5, d), ray * (1.0 - smoothstep(0.35, 1.0, d)));
    color = mix(color, color * 4.0 + 0.12, smoothstep(0.22, 0.4, d) * (1.0 - smoothstep(0.4, 0.55, d)));
  }
  if (shape == 10) a = (1.0 - smoothstep(0.45, 1.0, abs(vUv.y))) * (0.72 + 0.28 * noise(vUv * vec2(5.0, 2.0) + vSeed));
  if (shape == 11) {
    float grain = noise(vUv * vec2(14.0, 4.0) + vSeed) * 0.65 + noise(vUv * vec2(34.0, 9.0) - vSeed) * 0.35;
    vec2 q = vec2(max(abs(vUv.x) - 0.78, 0.0) / 0.22, vUv.y);
    float e = length(q) + (grain - 0.5) * 0.3;
    a = (1.0 - smoothstep(0.82, 1.0, e)) * (0.68 + 0.32 * smoothstep(0.2, 0.55, grain));
    color *= 1.0 - 0.55 * smoothstep(0.55, 0.85, abs(vUv.y));
  }
  if (shape == 12) {
    // Clockwise from the top of the screen: what is left is bright between dark edges, what is gone only a trace
    float turn = fract(atan(vUv.x, -vUv.y) / 6.2831853 + 1.0);
    float left = step(turn, (vShape - 12.0) / 0.48);
    float band = smoothstep(0.7, 0.74, d) * (1.0 - smoothstep(0.97, 1.0, d));
    float face = smoothstep(0.76, 0.8, d) * (1.0 - smoothstep(0.91, 0.95, d));
    a = band * mix(0.22, 1.0, left);
    color *= mix(0.15, 1.0, face * left);
  }
  if (shape == 13) {
    // A sight on the map: a sharp edge exactly as far as it kills, four marks that point inwards, and a disc that grows up to the edge
    float full = (vShape - 13.0) / 0.48 * 0.95;
    float edge = smoothstep(0.9, 0.915, d) * (1.0 - smoothstep(0.95, 0.96, d));
    float rim = smoothstep(0.86, 0.88, d) * (1.0 - smoothstep(0.985, 1.0, d));
    float mark = (1.0 - smoothstep(0.03, 0.045, min(abs(vUv.x), abs(vUv.y)))) * smoothstep(0.64, 0.66, d) * (1.0 - step(0.9, d));
    float disc = (1.0 - smoothstep(full - 0.01, full, d)) * 0.34;
    float front = smoothstep(full - 0.07, full - 0.05, d) * (1.0 - smoothstep(full - 0.015, full, d));
    float bright = max(max(edge, mark), front);
    a = max(max(bright, rim * 0.6), disc);
    color *= mix(1.0, 0.12, rim * (1.0 - edge) * step(0.86, d));
  }
  if (shape == 14) {
    // Nothing is on its way yet: dashes without a disc, and a cross in the middle
    float turn = fract(atan(vUv.y, vUv.x) / 6.2831853 * 14.0 + 0.25);
    float dash = smoothstep(0.18, 0.24, turn) * (1.0 - smoothstep(0.76, 0.82, turn));
    float edge = smoothstep(0.87, 0.89, d) * (1.0 - smoothstep(0.94, 0.96, d));
    float rim = smoothstep(0.83, 0.86, d) * (1.0 - smoothstep(0.98, 1.0, d));
    // The end of its range: nothing runs any more
    float shut = step(14.2, vShape);
    dash = max(dash, shut);
    float inner = smoothstep(0.66, 0.68, d) * (1.0 - smoothstep(0.73, 0.75, d)) * shut;
    float cross_ = (1.0 - smoothstep(0.035, 0.05, min(abs(vUv.x), abs(vUv.y)))) * (1.0 - smoothstep(0.17, 0.19, d));
    a = max(max(max(edge, rim * 0.6) * dash, cross_), inner);
    color *= mix(1.0, 0.12, rim * (1.0 - edge));
  }
  a = clamp(a * vTone.a, 0.0, 1.0);
  if (a < 0.004) discard;
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vAdd));
}`;

export class Sprites {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly buffer: InstancedInterleavedBuffer;
  private readonly data: Float32Array;

  /** above: seen through whatever stands on the table */
  constructor(readonly room: number, name: string, order: number, above = false) {
    const quad = new PlaneGeometry(2, 2), geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('position', quad.getAttribute('position'));
    this.data = new Float32Array(room * STRIDE);
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE);
    for (const [attribute, size, from] of [['at', 3, 0], ['form', 4, 3], ['tone', 4, 7], ['mode', 4, 11]] as const)
      geometry.setAttribute(attribute, new InterleavedBufferAttribute(this.buffer, size, from));
    geometry.instanceCount = 0;
    // Colour comes multiplied with its alpha: with no alpha left over it is added like light
    const material = new ShaderMaterial({
      uniforms: { clock: { value: 0 } }, vertexShader, fragmentShader, transparent: true, depthWrite: false, depthTest: !above, side: DoubleSide,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  get count(): number { return this.mesh.geometry.instanceCount; }
  set count(n: number) { this.mesh.geometry.instanceCount = n; }
  set clock(t: number) { this.mesh.material.uniforms.clock!.value = t; }

  set(i: number, x: number, y: number, z: number, w: number, h: number, angle: number, shape: number, r: number, g: number, b: number, a: number, add: number, turned: number, born = 0, life = 0): void {
    const d = this.data;
    let o = i * STRIDE;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = w; d[o++] = h; d[o++] = angle; d[o++] = shape;
    d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o++] = add; d[o++] = turned; d[o++] = born; d[o] = life;
  }
  /** Sends everything, or only the one at i */
  upload(i?: number): void {
    const b = this.buffer;
    if (i === undefined) b.clearUpdateRanges();
    else {
      // One range that grows: several new ones can come before the next picture
      const have = b.updateRanges[0], from = i * STRIDE, to = from + STRIDE;
      if (!have) b.addUpdateRange(from, STRIDE);
      else {
        const start = Math.min(have.start, from);
        have.count = Math.max(have.start + have.count, to) - start;
        have.start = start;
      }
    }
    b.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
