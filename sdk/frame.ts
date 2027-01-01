/** What the frame of a game allows, the same in the real lobby and in the test lobby */
export const ALLOW = 'autoplay; gamepad';
export const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-pointer-lock';
/** Seconds without a word, after which the lobby offers to try again: until `hello`, from there until `ready`, and for an answer to `ping` */
export const PATIENCE = { hello: 15, ready: 30, pong: 15 } as const;

/** The key that belongs to the lobby in every game: it hides the small code at the top right, and brings it back. Not while somebody writes. */
export const CODE_KEY = 'KeyH';
export function isCodeKey(e: Pick<KeyboardEvent, 'code' | 'repeat' | 'ctrlKey' | 'altKey' | 'metaKey' | 'composedPath'>): boolean {
  if (e.code !== CODE_KEY || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return false;
  const at = e.composedPath()[0] as Partial<HTMLElement> | undefined;
  return !/^(INPUT|TEXTAREA|SELECT)$/.test(at?.tagName ?? '') && !at?.isContentEditable;
}
