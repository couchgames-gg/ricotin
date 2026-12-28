/** What all three directions show, so that they can be compared. Words and numbers are those of the game (app/texts.ts, German). */
export const TANKS = {
  tiger: { name: 'Tiger', bars: [1, 1, 4, 3, 3] },
  cromwell: { name: 'Cromwell', bars: [5, 4, 4, 1, 3] },
  t34: { name: 'T-34', bars: [4, 3, 4, 2, 3] },
  churchill: { name: 'Churchill', bars: [1, 3, 3, 3, 5] },
};
export const BARS = ['Tempo', 'Wendigkeit', 'Geschoss', 'Feuerkraft', 'Kniffe'];
export const TEAMS = { germany: 'Deutschland', usa: 'USA' };

/** on: what is written on the colour of the seat. White on the blue one would only have 4.2:1. */
export const SEATS = [
  { n: 1, name: 'Max', color: '#1f7ae0', on: '#0d0a08', tank: 'tiger', team: 'germany', kills: 5 },
  { n: 2, name: 'Felix', color: '#ff8a00', on: '#0d0a08', tank: 'cromwell', team: 'usa', kills: 4 },
  { n: 3, name: 'Jule', color: '#ffe14d', on: '#0d0a08', tank: 't34', team: 'germany', kills: 3 },
  { n: 4, name: 'Ole', color: '#e5468f', on: '#0d0a08', tank: 'churchill', team: 'usa', kills: 2 },
];

/** part: what of the tank it changes. at: which one is selected. taken: which one has been chosen. */
const O = (id, title, line, before, after, part) => ({ id, title, line, before, after, part });
export const PICKS = [
  { at: 0, offers: [
    O('magazine', 'Größeres Magazin', 'Ein Geschoss mehr auf einmal.', '5', '6', 'turret'),
    O('drive', 'Stärkerer Motor', 'Du fährst schneller.', '2', '2,3', 'tracks'),
    O('armour', 'Panzerung', 'Hält je Runde einen Treffer von vorn auf.', 'Nein', 'Vorn', 'hull')] },
  { at: 1, offers: [
    O('reload', 'Schnelllader', 'Weniger Zeit zwischen zwei Schüssen.', '0,14 s', '0,1 s', 'gun'),
    O('rocket', 'Lenkrakete', 'Du lenkst sie und stehst dabei.', 'Minen', 'Lenkrakete', 'turret'),
    O('turn', 'Bessere Lenkung', 'Du drehst schneller.', '9', '11', 'tracks')] },
  { taken: 1, offers: [
    O('shell', 'Schnellere Geschosse', 'Deine Geschosse fliegen schneller.', '5,4', '6,8', 'gun'),
    O('bounce', 'Noch ein Abpraller', 'Deine Geschosse prallen einmal mehr ab.', '1', '2', 'gun'),
    O('mine', 'Mehr Minen', 'Eine Mine mehr.', '2', '3', 'hull')] },
  { at: 2, offers: [
    O('blast', 'Größere Sprengung', 'Deine Minen reichen weiter.', '2,1', '2,45', 'hull'),
    O('straight', 'Rakete', 'Fliegt schnell geradeaus, du fährst weiter.', 'Minen', 'Rakete', 'turret'),
    O('turn', 'Bessere Lenkung', 'Du drehst schneller.', '7', '9', 'tracks')] },
];

export const T = {
  choose: 'Wähle eine Verbesserung', round: 'Runde 3 an Deutschland', clock: '14 s', ready: 'Bereit', score: [['germany', 2], ['usa', 1]],
  battle: 'Gefecht', team: 'Team', level: 'Stärke', normal: 'Normal', remove: 'Entfernen', bot: 'Bot', add: 'Bot dazu', free: 'Freier Platz',
  join: 'zum Mitspielen', change: 'ändern', start: 'Los', back: 'Zurück', wins: ['Bis', '3 Siege'], map: ['Karte', 'Obstgarten'], friendly: ['Eigenbeschuss', 'An'],
  pause: 'Pause', hits: 'Treffer', menu: ['Weiter', 'Ton: an', 'Bildrate: aus', 'Vollbild', 'Zum Titel'], closing: 'Das Feld schrumpft in 6 s', now: 'Runde 4',
  sure: 'Neu anfangen?', gone: 'Das Gefecht in Runde 4 geht verloren.', keep: 'Behalten', restart: 'Neu anfangen',
};
/** The second weapon of everybody in the fight. loaded: 0 to 1 */
export const WEAPONS = [
  { state: 'ready', icon: 'straight', text: 'Rakete bereit' },
  { state: 'fly', icon: 'rocket', text: 'Lenkrakete fliegt' },
  { state: 'wait', icon: 'straight', text: 'Rakete in 3 s', loaded: 0.57 },
  { state: 'out', text: 'Raus' },
];
/** The map of the battle: 1 a block, 2 a stack of cubes */
export const MAP = ['0000020001001000200000', '0000010001001000100000', '0000010000000000100000', '0000000100000010000000', '2001120100000010211002', '0000000000000000000000',
  '0110000001001000000110', '0000000001001000000000', '0110000001001000000110', '0000000000000000000000', '2001120100000010211002', '0000000100000010000000', '0000010000000000100000',
  '0000010001001000100000', '0000020001001000200000'];
/** The parts page */
export const PARTS = { button: 'Knopf', states: ['Normal', 'Gewählt', 'Gedrückt', 'Gesperrt'], key: 'Taste', card: 'Karte', bar: 'Balken', tag: 'Schild', notice: 'Hinweis', question: 'Eine Frage auf einer Seite', colours: 'Farben', type: 'Schrift', noStart: 'Es braucht zwei Teams.', lost: 'Ein Controller ist weg.' };

/** The second round: every improvement, which part shows it, and what that is called. As in SHOW of lit.js. */
export const ALL = [
  ['shell', 'Schnellere Geschosse', 'Längeres Rohr', 'tiger'], ['magazine', 'Größeres Magazin', 'Geschosse am Turmheck', 'cromwell'], ['reload', 'Schnelllader', 'Ladeschiene auf dem Turm', 't34'], ['bounce', 'Noch ein Abpraller', 'Feder an der Mündung', 'churchill'],
  ['drive', 'Stärkerer Motor', 'Große Auspuffrohre', 'tiger'], ['turn', 'Bessere Lenkung', 'Großes Antriebsrad', 'cromwell'], ['mine', 'Mehr Minen', 'Drei Minen am Heck', 't34'], ['blast', 'Größere Sprengung', 'Eine große Mine', 'churchill'],
  ['rocket', 'Lenkrakete', 'Rakete auf dem Turm', 'tiger'], ['homing', 'Bessere Lenkrakete', 'Schüssel neben der Rakete', 'cromwell'], ['straight', 'Rakete', 'Rakete neben dem Turm', 't34'], ['armour', 'Panzerung', 'Platte vorn', 'churchill'],
];
export const WAYS = [['lit', 'a', 'Teil in Farbe'], ['line', 'b', 'Umriss'], ['real', 'c', 'Neues Teil'], ['best', 'd', 'In Messing']];
