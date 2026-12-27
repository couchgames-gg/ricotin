/** Many flat shapes in one draw call: smoke, sparks, rings and shadows. Their edges are computed, there are no pictures. */
import { CustomBlending, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, DoubleSide } from 'three';

export const SOFT = 0, DOT = 1, RING = 2, BEAD = 3, BOX = 4, CROSS = 5, FLASH = 6;
/** x y z, half width, half height, angle, shape, r g b a, additive, flat */
const STRIDE = 13;

const vertexShader = `
attribute vec3 at;
attribute vec4 form;
attribute vec4 tone;
attribute vec2 mode;
varying vec2 vUv;
varying vec4 vTone;
varying float vShape;
varying float vAdd;
void main() {
  vUv = position.xy;
  vTone = tone;
  vShape = form.w;
  vAdd = mode.x;
  float c = cos(form.z), s = sin(form.z);
  vec2 p = position.xy * form.xy;
  vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  if (mode.y > 0.5) {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at + vec3(q.x, 0.0, q.y), 1.0);
  } else {
    vec4 mv = modelViewMatrix * vec4(at, 1.0);
    mv.xy += q;
    gl_Position = projectionMatrix * mv;
  }
}`;

const fragmentShader = `
varying vec2 vUv;
varying vec4 vTone;
varying float vShape;
varying float vAdd;
void main() {
  float d = length(vUv), a = 0.0;
  vec3 color = vTone.rgb;
  int shape = int(vShape + 0.5);
  if (shape == 0) a = 1.0 - smoothstep(0.1, 1.0, d);
  if (shape == 1) a = 1.0 - smoothstep(0.75, 1.0, d);
  if (shape == 2) a = max(smoothstep(0.82, 0.9, d) * (1.0 - smoothstep(0.985, 1.0, d)), 0.22 * smoothstep(0.3, 0.9, d) * (1.0 - step(0.9, d)));
  if (shape == 3) { a = 1.0 - smoothstep(0.85, 1.0, d); color *= 1.0 - 0.96 * smoothstep(0.5, 0.65, d); }
  if (shape == 4) a = 1.0 - smoothstep(0.7, 1.0, max(abs(vUv.x), abs(vUv.y)));
  if (shape == 5) a = (1.0 - smoothstep(0.14, 0.22, min(abs(vUv.x - vUv.y), abs(vUv.x + vUv.y)))) * (1.0 - smoothstep(0.8, 0.95, max(abs(vUv.x), abs(vUv.y))));
  if (shape == 6) a = max(1.0 - smoothstep(0.0, 0.75, d), (1.0 - smoothstep(0.0, 0.14, min(abs(vUv.x), abs(vUv.y)))) * (1.0 - d));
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

  constructor(readonly room: number, name: string, order: number) {
    const quad = new PlaneGeometry(2, 2), geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('position', quad.getAttribute('position'));
    this.data = new Float32Array(room * STRIDE);
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE);
    for (const [attribute, size, from] of [['at', 3, 0], ['form', 4, 3], ['tone', 4, 7], ['mode', 2, 11]] as const)
      geometry.setAttribute(attribute, new InterleavedBufferAttribute(this.buffer, size, from));
    geometry.instanceCount = 0;
    // Colour comes multiplied with its alpha: with no alpha left over it is added like light
    const material = new ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  get count(): number { return this.mesh.geometry.instanceCount; }
  set count(n: number) { this.mesh.geometry.instanceCount = n; }

  set(i: number, x: number, y: number, z: number, w: number, h: number, angle: number, shape: number, r: number, g: number, b: number, a: number, add: number, flat: number): void {
    const d = this.data;
    let o = i * STRIDE;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = w; d[o++] = h; d[o++] = angle; d[o++] = shape;
    d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o++] = add; d[o] = flat;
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
