/** The one light of a setting that casts shadows, and the frame of its shadow map, fitted to the field */
import { DirectionalLight, Matrix4, Vector3 } from 'three';
import { COLS, ROWS } from '../core/map';

/** A light from a direction, whose shadow map covers the field and a little around it and nothing else */
export function keyLight(color: string, intensity: number, from: readonly [number, number, number], size: number): DirectionalLight {
  const light = new DirectionalLight(color, intensity), aim = new Vector3(COLS / 2, 0, ROWS / 2), far = 40;
  light.position.set(...from).normalize().multiplyScalar(far).add(aim);
  light.target.position.copy(aim);
  light.target.updateMatrixWorld();
  light.castShadow = true;
  const view = new Matrix4().lookAt(light.position, aim, new Vector3(0, 1, 0)).setPosition(light.position).invert();
  const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity }, p = new Vector3();
  for (const x of [-0.9, COLS + 0.9])
    for (const y of [-0.2, 0.7])
      for (const z of [-0.9, ROWS + 0.9]) {
        p.set(x, y, z).applyMatrix4(view);
        box.left = Math.min(box.left, p.x); box.right = Math.max(box.right, p.x);
        box.bottom = Math.min(box.bottom, p.y); box.top = Math.max(box.top, p.y);
      }
  const shadow = light.shadow;
  Object.assign(shadow.camera, box, { near: far - 20, far: far + 20 });
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.set(size, size);
  shadow.radius = 3.5;
  shadow.bias = -0.0003;
  shadow.normalBias = 0.022;
  return light;
}
