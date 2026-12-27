/** Every visible text. t follows the language, which a lobby can set after the page has started. */
import type { SealId } from '../core/content';
import type { Device } from './input';

type Labels = Device['labels'];

const en = {
  claim: 'Wind-up beetles on a desk at night. One shot each.',
  join: (ok: string) => `Click here, or press ${ok} on a controller, to take a seat`,
  seats: (n: number) => (n === 1 ? '1 player' : `${n} players`),
  start: 'New run', resume: (n: number) => `Go on with mission ${n}`, best: (n: number) => `Best: mission ${n}`,
  how: 'Walk with WASD, aim with the mouse or the arrow keys. Shoot: left click, Space or J. Mine: right click, Alt, V or K.',
  howFull: 'Fullscreen: F.',
  howPad: (l: Labels) => `Controller: walk with the left stick, aim with the right one. Shoot: ${l.fire}. Mine: ${l.mine}. Pause: ${l.start}. Back: ${l.back}.`,
  full: (on: boolean): string => (on ? 'Leave fullscreen' : 'Fullscreen'), noFullscreen: 'The browser only allows this with a click or a key: press F. F11 works, too.',
  careful: 'Shells bounce once. Your own can hit you.',
  mission: 'Mission', foes: (n: number) => (n === 1 ? '1 enemy' : `${n} enemies`), lives: 'Lives', left: 'Enemies', kills: 'Hits',
  clear: 'Cleared', down: 'Unwound', won: 'The desk is yours', over: 'Run over', overAt: (n: number) => `You got to mission ${n}.`,
  sure: 'Start over?', gone: (n: number) => `The run at mission ${n} will be gone.`, keep: 'Keep it', restart: 'Start over',
  lost: 'A controller is gone.', free: (n: number, ok: string) => `${n === 1 ? 'One beetle has' : `${n} beetles have`} nobody. Click, press Space, or press ${ok} on a controller to take one, or go on without.`,
  keys: { space: 'Space', left: 'Mouse L', right: 'Mouse R', alt: 'Alt', enter: 'Enter', esc: 'Esc' },
  view: (flat: boolean): string => `View: ${flat ? 'flat' : '3D'}`, no3d: '3D needs WebGL 2 with a graphics card. The flat picture stays.',
  pause: 'Pause', go: 'Go on', quit: 'To the title', sound: (on: boolean) => `Sound: ${on ? 'on' : 'off'}`,
  lobby: 'Back to the lobby',
  nobody: 'Nobody is there. The game waits.',
  joins: (name: string) => `${name} joins when the beetles are set up next.`,
  departed: (name: string) => `${name} has left.`,
  seal: { tin: 'Tin seal', copper: 'Copper seal', brass: 'Brass seal', steel: 'Steel seal' } as Record<SealId, string>,
};
const de: typeof en = {
  claim: 'Aufziehkäfer auf einem Schreibtisch bei Nacht. Ein Treffer genügt.',
  join: (ok) => `Hier klicken oder ${ok} am Controller drücken, um mitzuspielen`,
  seats: (n) => (n === 1 ? '1 Person' : `${n} Personen`),
  start: 'Neuer Lauf', resume: (n) => `Weiter mit Mission ${n}`, best: (n) => `Rekord: Mission ${n}`,
  how: 'Laufen mit WASD, zielen mit der Maus oder den Pfeiltasten. Schießen: Linksklick, Leertaste oder J. Mine: Rechtsklick, Alt, V oder K.',
  howFull: 'Vollbild: F.',
  howPad: (l) => `Controller: laufen mit dem linken Stick, zielen mit dem rechten. Schießen: ${l.fire}. Mine: ${l.mine}. Pause: ${l.start}. Zurück: ${l.back}.`,
  full: (on) => (on ? 'Vollbild verlassen' : 'Vollbild'), noFullscreen: 'Das erlaubt der Browser nur mit einem Klick oder einer Taste: F drücken. F11 geht auch.',
  careful: 'Geschosse prallen einmal ab. Auch deine eigenen treffen dich.',
  mission: 'Mission', foes: (n) => (n === 1 ? '1 Gegner' : `${n} Gegner`), lives: 'Leben', left: 'Gegner', kills: 'Treffer',
  clear: 'Geschafft', down: 'Abgelaufen', won: 'Der Schreibtisch gehört dir', over: 'Vorbei', overAt: (n) => `Du bist bis Mission ${n} gekommen.`,
  sure: 'Neu anfangen?', gone: (n) => `Der Lauf bei Mission ${n} geht verloren.`, keep: 'Behalten', restart: 'Neu anfangen',
  lost: 'Ein Controller ist weg.', free: (n, ok) => `${n === 1 ? 'Ein Käfer ist' : `${n} Käfer sind`} unbesetzt. Klicken, Leertaste oder ${ok} am Controller, um einen zu übernehmen, oder ohne weiterspielen.`,
  keys: { space: 'Leertaste', left: 'Maus L', right: 'Maus R', alt: 'Alt', enter: 'Enter', esc: 'Esc' },
  view: (flat) => `Ansicht: ${flat ? 'flach' : '3D'}`, no3d: '3D braucht WebGL 2 mit Grafikkarte. Es bleibt beim flachen Bild.',
  pause: 'Pause', go: 'Weiter', quit: 'Zum Titel', sound: (on) => `Ton: ${on ? 'an' : 'aus'}`,
  lobby: 'Zurück zur Lobby',
  nobody: 'Niemand ist da. Das Spiel wartet.',
  joins: (name) => `${name} ist dabei, sobald die Käfer neu aufgestellt werden.`,
  departed: (name) => `${name} ist gegangen.`,
  seal: { tin: 'Zinnsiegel', copper: 'Kupfersiegel', brass: 'Messingsiegel', steel: 'Stahlsiegel' },
};
const of = (language: string): typeof en => (language.startsWith('de') ? de : en);
export let t = of(navigator.language);
export function setLanguage(language: string): void {
  t = of(language);
  document.documentElement.lang = t === de ? 'de' : 'en';
}
