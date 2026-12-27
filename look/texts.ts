import type { TankId } from './kit';

export type ViewId = 'game' | 'close' | 'show';
export type PageLook = 'table' | 'kit';

const en = {
  title: 'Look lab', look: 'Look', view: 'View', tank: 'Your tank', mission: 'Mission',
  looks: { table: 'Strategy table', kit: 'Model kits on the desk' } as Record<PageLook, string>,
  views: { game: 'Game', close: 'Close', show: 'Showcase' } as Record<ViewId, string>,
  tanks: { sherman: 'Sherman', t34: 'T-34', tiger: 'Tiger' } as Record<TankId, string>,
  pause: 'Pause (P)', go: 'Go on (P)', slow: 'Slow motion (L)', full: 'Fullscreen (F)', hide: 'Hide panel (H)', show: 'Panel (H)',
  drive: 'Drive yourself (T)', driving: 'WASD drive, mouse or arrows aim, click or Space fire, right click or V mine. A controller works too.',
  orbit: 'Drag to turn, wheel or pinch to zoom. Keys: arrows, + and -.',
  hit: 'You are hit. Press T twice to start again.',
  note: 'What do you like, what not?', copy: 'Copy', copied: 'Copied', select: 'Press Ctrl+C to copy',
  noFullscreen: 'The browser only allows this with a click or a key: press F. F11 works, too.',
  noGl: 'This page needs WebGL 2.',
  failed: (look: string, what: string, why: string): string => `${look}: ${what} does not work, a stand-in is shown. ${why}`,
  broken: (look: string, why: string): string => `${look} stopped: ${why}`,
  missing: 'not there yet',
  country: 'Country', year: 'Built from', length: 'Length', width: 'Width', height: 'Height', weight: 'Weight', gun: 'Gun',
};
const de: typeof en = {
  title: 'Look-Labor', look: 'Look', view: 'Ansicht', tank: 'Dein Panzer', mission: 'Mission',
  looks: { table: 'Strategietisch', kit: 'Modellbausätze auf dem Schreibtisch' },
  views: { game: 'Spiel', close: 'Nah', show: 'Schaustück' },
  tanks: { sherman: 'Sherman', t34: 'T-34', tiger: 'Tiger' },
  pause: 'Pause (P)', go: 'Weiter (P)', slow: 'Zeitlupe (L)', full: 'Vollbild (F)', hide: 'Leiste ausblenden (H)', show: 'Leiste (H)',
  drive: 'Selbst fahren (T)', driving: 'WASD fahren, mit Maus oder Pfeilen zielen, Klick oder Leertaste schießen, Rechtsklick oder V Mine. Ein Controller geht auch.',
  orbit: 'Ziehen zum Drehen, Mausrad oder zwei Finger zum Zoomen. Tasten: Pfeile, + und -.',
  hit: 'Du bist getroffen. Zweimal T für einen neuen Versuch.',
  note: 'Was gefällt dir, was nicht?', copy: 'Kopieren', copied: 'Kopiert', select: 'Mit Strg+C kopieren',
  noFullscreen: 'Das erlaubt der Browser nur mit einem Klick oder einer Taste: F drücken. F11 geht auch.',
  noGl: 'Diese Seite braucht WebGL 2.',
  failed: (look, what, why) => `${look}: ${what} funktioniert nicht, ein Platzhalter wird gezeigt. ${why}`,
  broken: (look, why) => `${look} angehalten: ${why}`,
  missing: 'noch nicht da',
  country: 'Land', year: 'Gebaut ab', length: 'Länge', width: 'Breite', height: 'Höhe', weight: 'Gewicht', gun: 'Kanone',
};
export const german = navigator.language.startsWith('de');
export const t = german ? de : en;
