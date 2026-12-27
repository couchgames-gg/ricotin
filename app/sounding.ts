/**
 * In the frame of a lobby nobody may ever touch the game, with phones as controllers for one. So the sound does not wait
 * for a touch: it is tried at once and then about once a second, while the page is visible. unlock() does nothing while
 * the sound runs.
 */
export function keepSounding(unlock: () => void, visible: () => boolean): void {
  const again = (): void => { if (visible()) unlock(); };
  again();
  setInterval(again, 1000);
}
