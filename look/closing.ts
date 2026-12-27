/**
 * The field of a battle that closes in: everything outside of what is left is hatched in red pencil behind a hard edge. Some
 * seconds before it starts the rim of the field beats.
 */
import { DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { COLS, ROWS } from '../core/map';
import type { Part } from '../scene/parts';
import { warning } from './plain';

const VERTEX = `
varying vec2 at;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  at = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const FRAGMENT = `
uniform float shut;
uniform float beat;
varying vec2 at;
void main() {
  float d = min(min(at.x, ${COLS}.0 - at.x), min(at.y, ${ROWS}.0 - at.y));
  vec3 red = vec3(0.72, 0.04, 0.02);
  if (shut > 0.0) {
    float line = fract((at.x + at.y) * 2.2);
    float hatch = step(line, 0.3);
    if (abs(d - shut) < 0.07) gl_FragColor = vec4(red * 0.8, 1.0);
    else if (d < shut) gl_FragColor = vec4(red, 0.3 + 0.55 * hatch);
    else discard;
    return;
  }
  if (d > 0.3) discard;
  gl_FragColor = vec4(red, beat);
}`;

export function createClosing(): Part {
  const group = new Group(), uniforms = { shut: { value: 0 }, beat: { value: 0 } };
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: DoubleSide });
  const sheet = new Mesh(new PlaneGeometry(COLS, ROWS).rotateX(-Math.PI / 2).translate(COLS / 2, 0.02, ROWS / 2), material);
  sheet.name = 'closing';
  sheet.visible = false;
  group.add(sheet);
  return {
    group,
    push(f) {
      uniforms.shut.value = f.battle?.close ?? 0;
      sheet.visible = uniforms.shut.value > 0 || warning(f) > 0;
    },
    update(m) { uniforms.beat.value = 0.25 + 0.55 * Math.abs(Math.sin(m.time * 5)); },
    dispose() {
      sheet.geometry.dispose();
      material.dispose();
      group.clear();
    },
  };
}
