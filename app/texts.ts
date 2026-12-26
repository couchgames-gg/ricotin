import type { SealId } from '../core/content';

const en = {
  claim: 'Wind-up beetles on a desk at night. One shot each.',
  join: 'Click here, or press A on a controller, to take a seat',
  seats: (n: number) => (n === 1 ? '1 player' : `${n} players`),
  start: 'New run', resume: (n: number) => `Go on with mission ${n}`, best: (n: number) => `Best: mission ${n}`,
  how: 'Drive with WASD, aim with the mouse, click to shoot, Space drops a mine. Controller: both sticks, right trigger, left trigger.',
  careful: 'Shells bounce once. Your own can hit you.',
  mission: 'Mission', foes: (n: number) => (n === 1 ? '1 enemy' : `${n} enemies`), lives: 'Lives', left: 'Enemies', kills: 'Hits',
  clear: 'Cleared', down: 'Unwound', won: 'The desk is yours', over: 'Run over', overAt: (n: number) => `You got to mission ${n}.`,
  sure: 'Start over?', gone: (n: number) => `The run at mission ${n} will be gone.`, keep: 'Keep it', restart: 'Start over',
  lost: 'A controller is gone.', free: (n: number) => `${n === 1 ? 'One beetle has' : `${n} beetles have`} nobody. Press fire to take one, or go on without.`,
  pause: 'Pause', go: 'Go on', quit: 'To the title', sound: (on: boolean) => `Sound: ${on ? 'on' : 'off'}`,
  seal: { tin: 'Tin seal', copper: 'Copper seal', brass: 'Brass seal', steel: 'Steel seal' } as Record<SealId, string>,
};
const de: typeof en = {
  claim: 'Aufziehkäfer auf einem Schreibtisch bei Nacht. Ein Treffer genügt.',
  join: 'Hier klicken oder A am Controller drücken, um mitzuspielen',
  seats: (n) => (n === 1 ? '1 Person' : `${n} Personen`),
  start: 'Neuer Lauf', resume: (n) => `Weiter mit Mission ${n}`, best: (n) => `Rekord: Mission ${n}`,
  how: 'Fahren mit WASD, zielen mit der Maus, Klick schießt, Leertaste legt eine Mine. Controller: beide Sticks, rechter und linker Trigger.',
  careful: 'Geschosse prallen einmal ab. Auch deine eigenen treffen dich.',
  mission: 'Mission', foes: (n) => (n === 1 ? '1 Gegner' : `${n} Gegner`), lives: 'Leben', left: 'Gegner', kills: 'Treffer',
  clear: 'Geschafft', down: 'Abgelaufen', won: 'Der Schreibtisch gehört dir', over: 'Vorbei', overAt: (n) => `Du bist bis Mission ${n} gekommen.`,
  sure: 'Neu anfangen?', gone: (n) => `Der Lauf bei Mission ${n} geht verloren.`, keep: 'Behalten', restart: 'Neu anfangen',
  lost: 'Ein Controller ist weg.', free: (n) => `${n === 1 ? 'Ein Käfer ist' : `${n} Käfer sind`} unbesetzt. Schießen, um einen zu übernehmen, oder ohne weiterspielen.`,
  pause: 'Pause', go: 'Weiter', quit: 'Zum Titel', sound: (on) => `Ton: ${on ? 'an' : 'aus'}`,
  seal: { tin: 'Zinnsiegel', copper: 'Kupfersiegel', brass: 'Messingsiegel', steel: 'Stahlsiegel' },
};
export const t = navigator.language.startsWith('de') ? de : en;
