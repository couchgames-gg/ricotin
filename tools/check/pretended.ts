/** What the picture needs of a browser when nobody draws it: enough for `Stage3D`, with a renderer that only remembers what it was given */
import type { Camera, Scene } from 'three';

/** Instead of the one of three.js, for scene/stage.ts */
export class WebGLRenderer {
  /** What the last picture was made of */
  static seen: { scene: Scene; camera: Camera } | null = null;
  readonly shadowMap = {};
  setDrawingBufferSize(): void {}
  async compileAsync(): Promise<void> {}
  render(scene: Scene, camera: Camera): void { WebGLRenderer.seen = { scene, camera }; }
  clear(): void {}
  initTexture(): void {}
  dispose(): void {}
}

export const WIDE = 1920, HIGH = 1080;
/** The textures of the table are painted on canvases: here nothing is */
const painter = new Proxy({}, {
  get: (_, name) => {
    switch (name) {
      case 'getImageData': return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
      case 'measureText': return () => ({ width: 1 });
      case 'createLinearGradient': case 'createRadialGradient': return () => ({ addColorStop() {} });
      default: return () => {};
    }
  },
  set: () => true,
});
const canvas = () => ({
  style: {}, width: 0, height: 0, clientWidth: WIDE, clientHeight: HIGH, getContext: () => painter, addEventListener() {}, removeEventListener() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDE, height: HIGH }),
});

/** The canvas of the game, in a browser as far as the picture asks for one */
export function browser(): HTMLCanvasElement {
  Object.assign(globalThis, { document: { createElement: canvas }, window: { devicePixelRatio: 1 } });
  return canvas() as unknown as HTMLCanvasElement;
}
