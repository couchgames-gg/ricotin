/**
 * The whole screen. From Rotbox (src/fullscreen.ts: keepEscape, src/main.ts: fullscreen(); MIT). Changed: the calls live
 * here, without the parts for phones, and the page hears when fullscreen ends without having been asked to.
 */

interface KeyboardLock { lock?(codes: string[]): Promise<void>; unlock?(): void }

let asked = false;

/** Into fullscreen and out again. refused: the browser does not do it, because there was no click or key, or it cannot */
export function fullscreen(refused: () => void): void {
  if (document.fullscreenElement) {
    asked = true;
    void document.exitFullscreen().catch(() => { asked = false; });
    return;
  }
  const root = document.documentElement;
  if (!root.requestFullscreen) return refused();
  root.requestFullscreen().catch(refused);
}

/**
 * Chrome and Edge give the key to a page that has gone fullscreen by itself, not with F11. Holding it always gets out.
 * Other browsers keep it for themselves. ended: fullscreen is over, and fullscreen() was not what ended it.
 */
export function keepEscape(ended: () => void): void {
  const board = (navigator as { keyboard?: KeyboardLock }).keyboard;
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) { board?.lock?.(['Escape']).catch(() => {}); return; } // refused: the browser goes on using it
    board?.unlock?.();
    if (!asked) ended();
    asked = false;
  });
}
