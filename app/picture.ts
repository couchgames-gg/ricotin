/** The picture of the game: making it, switching between 3D and flat, and what has to be told to it. */
import type { Frame } from '../core/frame';
import { makeStage, type AnyStage } from '../scene/make';
import { warn } from './layer';
import { colorsOf, type State } from './state';
import { store } from './store';
import { t } from './texts';

/** null while the picture is being made. Everything else goes on, only a running game waits for it. */
export let stage: AnyStage | null = null;
let announced = false, say = (): void => {};

export const paint = (s: State): void => { if (stage) stage.colors = colorsOf(s); };
export const pushFrame = (frame: Frame): void => stage?.push(frame, performance.now());
/** The lobby takes its curtain away as soon as there is something to see */
export function announce(ready: () => void): void {
  say = () => {
    if (announced || !stage) return;
    announced = true;
    stage.draw(performance.now());
    ready();
  };
  say();
}

export async function picture(s: State, on: HTMLCanvasElement): Promise<void> {
  const made = await makeStage(on, colorsOf(s), () => ({ left: 0, right: 0, top: 46, bottom: 0 }), { flat: s.flat });
  // What has happened in the frame has been seen and heard already
  made.push({ ...s.frame, events: [] }, performance.now());
  s.flat = made.flat;
  stage = made;
  paint(s);
  say();
  // For the browser tests: asking the canvas for its context would give it one
  document.body.dataset.view = s.flat ? 'flat' : '3d';
}

/** A canvas only ever has one kind of context: the other picture gets a fresh one. The game is not touched. */
export function switchView(s: State): void {
  if (!stage) return;
  const was = stage, next = was.element.cloneNode(false) as HTMLCanvasElement, want = !was.flat;
  stage = null;
  delete document.body.dataset.view;
  was.dispose();
  // Browsers only allow a few of these at a time
  if (!was.flat) was.element.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  was.element.replaceWith(next);
  s.flat = want;
  store.set('flat', want);
  void picture(s, next).then(() => { if (!want && s.flat) warn(t.no3d); });
}
