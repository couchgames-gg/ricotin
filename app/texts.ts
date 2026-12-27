/** Every visible text. t follows the language, which a lobby can set after the page has started. */
import type { BotLevel, Difficulty, Rating, SealId, UpgradeId } from '../core/content';
import type { TankId, TeamId } from '../core/roster';
import type { Device } from './input';

type Labels = Device['labels'];
type Words<K extends string> = Record<K, string>;
type Named = [name: string, line: string];

/** Real names, the same in every language */
export const TANK_NAMES: Record<TankId, string> = { sherman: 'Sherman', t34: 'T-34', tiger: 'Tiger', panzer3: 'Panzer III', panzer4: 'Panzer IV', panther: 'Panther', churchill: 'Churchill', cromwell: 'Cromwell', kv1: 'KV-1' };

const en = {
  claim: 'Miniature tanks on a strategy table. One hit is enough.',
  join: (ok: string) => `Click here, or press ${ok} on a controller, to take a seat`,
  seats: (n: number) => (n === 1 ? '1 player' : `${n} players`),
  campaign: 'Campaign', campaignLine: 'Together against the computer', battle: 'Battle', battleLine: 'Teams against each other, with bots',
  start: 'Start', again: 'New run', rematch: 'Again', change: 'Change', resume: (n: number) => `Go on: mission ${n}`, resumeBattle: (n: number) => `Go on: battle, round ${n}`,
  difficulty: 'Difficulty',
  difficulties: { easy: ['Easy', 'Endless lives. A hit tank is back when the map is set up again.'], medium: ['Medium', '3 lives, one more every 5 missions.'], hardcore: ['Hardcore', 'One hit and you are out for the rest of the run.'] } as Record<Difficulty, Named>,
  ratings: { drive: 'Speed', agility: 'Turning', shell: 'Shell speed', fire: 'Firepower', tricks: 'Tricks' } as Words<Rating>,
  player: (n: number) => `Player ${n}`, bot: 'Bot', addBot: 'Add a bot', remove: 'Remove', chance: 'By chance', tank: 'Tank', team: 'Team', level: 'Level',
  levels: { easy: 'Easy', normal: 'Normal', hard: 'Hard', person: 'Normal' } as Words<BotLevel>,
  wins: (n: number) => `${n} wins`, winsLabel: 'Up to', map: 'Map', friendly: 'Friendly fire', on: 'On', off: 'Off',
  maps: ['Crossroads', 'Four yards', 'Hedgerows', 'Mill pond', 'Market', 'Bridgehead', 'Orchard', 'Spokes', 'Lanes', 'Citadel', 'Sandbanks', 'Ramparts'],
  problem: { teams: 'Two to four teams are needed.', seats: 'Two tanks are needed. Add a bot.', large: 'A team can have 7 tanks at most.' },
  setupPhone: 'On the phone: the left stick chooses and changes, Menu begins.',
  setupHow: (ok: string) => `Left and right change. ${ok} on a controller joins, Start begins.`,
  choose: 'Choose an improvement', ready: 'Ready', waits: (s: number) => `${s} s`, more: (n: number) => `${n} more to choose`, nothing: 'Nothing this time',
  upgrades: {
    shell: ['Faster shells', 'Your shells fly faster.'], magazine: ['Larger magazine', 'One shell more at once.'], reload: ['Quick loader', 'Less time between two shots.'],
    bounce: ['Extra bounce', 'Your shells bounce once more.'], drive: ['Stronger engine', 'You drive faster.'], turn: ['Better steering', 'You turn faster.'],
    mine: ['More mines', 'One mine more.'], blast: ['Bigger blast', 'Your mines reach further.'], rocket: ['Guided missile', 'You steer it and stand still. Replaces your second weapon.'],
    straight: ['Rocket', 'Flies straight and fast while you drive on. Replaces your second weapon.'], homing: ['Better guided missile', 'It turns faster and is ready sooner.'], armour: ['Armour', 'Stops one hit on the front each round. Sides and back stay open.'],
  } as Record<UpgradeId, Named>,
  mines: 'Mines', rocket: 'Rocket', guided: 'Guided missile', front: 'Front', no: 'No', tiles: '',
  firstTo: (n: number) => `First to ${n} wins`, hardcore: 'One hit and you are out', out: 'Out', rocketReady: 'Rocket ready', rocketWaits: 'Rocket loading', guidedReady: 'Missile ready', guidedWaits: 'Missile loading', minesLeft: (n: number) => `Mines ${n}`, endless: 'endless',
  winner: (team: string) => `${team} wins`, wonEnough: 'You have won',
  goneBattle: (n: number) => `The battle in round ${n} will be gone.`,
  freeBattle: (n: number, ok: string) => `${n === 1 ? 'A bot steers one tank' : `Bots steer ${n} tanks`}. Click, press Space, or press ${ok} on a controller to take one back.`,
  mapIds: ['Crossroads', 'Four yards', 'Hedgerows', 'Mill pond', 'Market', 'Bridgehead', 'Orchard', 'Spokes', 'Lanes', 'Citadel', 'Sandbanks', 'Ramparts'], best: (n: number) => `Best: mission ${n}`,
  how: 'Drive with WASD, aim with the mouse or the arrow keys. Shoot: left click, Space or J. Second weapon (mine, rocket or guided missile): right click, Alt, V or K.',
  howFull: 'Fullscreen: F.',
  howPhone: 'Phone: drive with the left stick, aim with the right one. Fire shoots, Extra is the mine, rocket or guided missile.',
  howPad: (l: Labels) => `Controller: drive with the left stick, aim with the right one. Shoot: ${l.fire}. Second weapon: ${l.mine}. Pause: ${l.start}. Back: ${l.back}.`,
  full: (on: boolean): string => (on ? 'Leave fullscreen' : 'Fullscreen'), noFullscreen: 'The browser only allows this with a click or a key: press F. F11 works, too.',
  careful: 'Hold fire to keep shooting. Shells bounce once. Your own can hit you.',
  mission: 'Mission', foes: (n: number) => (n === 1 ? '1 enemy' : `${n} enemies`), lives: 'Lives', left: 'Enemies', kills: 'Hits',
  clear: 'Cleared', down: 'Knocked out', won: 'The table is yours', over: 'Run over', overAt: (n: number) => `You got to mission ${n}.`,
  sure: 'Start over?', gone: (n: number) => `The run at mission ${n} will be gone.`, keep: 'Keep it', restart: 'Start over',
  lost: 'A controller is gone.', free: (n: number, ok: string) => `${n === 1 ? 'One tank has' : `${n} tanks have`} nobody. Click, press Space, or press ${ok} on a controller to take one, or go on without.`,
  keys: { space: 'Space', left: 'Mouse L', right: 'Mouse R', alt: 'Alt', enter: 'Enter', esc: 'Esc' },
  view: (flat: boolean): string => `View: ${flat ? 'flat' : '3D'}`, no3d: '3D needs WebGL 2 with a graphics card. The flat picture stays.',
  pause: 'Pause', go: 'Go on', quit: 'To the title', sound: (on: boolean) => `Sound: ${on ? 'on' : 'off'}`,
  lobby: 'Back to the lobby', menu: 'Menu', back: 'Back',
  waiting: 'Waiting for the lobby',
  teams: { germany: 'Germany', usa: 'USA', britain: 'Britain', france: 'France', poland: 'Poland', canada: 'Canada' } as Record<TeamId, string>,
  round: (n: number) => `Round ${n}`, roundTo: (team: string) => `Round to ${team}`, draw: 'Nobody takes it',
  closing: (s: number) => `The field closes in ${s} s`, closed: 'The field is closing in',
  nobody: 'Nobody is there. The game waits.',
  joins: (name: string) => `${name} joins when the tanks are set up next.`,
  noRoom: (name: string) => `No room for ${name} in this battle.`,
  departed: (name: string) => `${name} has left.`,
  seal: { tin: 'Tin seal', copper: 'Copper seal', brass: 'Brass seal', steel: 'Steel seal' } as Record<SealId, string>,
};
const de: typeof en = {
  claim: 'Miniaturpanzer auf einem Strategietisch. Ein Treffer genügt.',
  join: (ok) => `Hier klicken oder ${ok} am Controller drücken, um mitzuspielen`,
  seats: (n) => (n === 1 ? '1 Person' : `${n} Personen`),
  campaign: 'Kampagne', campaignLine: 'Gemeinsam gegen den Computer', battle: 'Gefecht', battleLine: 'Team gegen Team, mit Bots',
  start: 'Los', again: 'Neuer Lauf', rematch: 'Nochmal', change: 'Ändern', resume: (n) => `Weiter: Mission ${n}`, resumeBattle: (n) => `Weiter: Gefecht, Runde ${n}`,
  difficulty: 'Stufe',
  difficulties: { easy: ['Leicht', 'Endlos Leben. Wer getroffen wird, ist beim nächsten Aufbau zurück.'], medium: ['Mittel', '3 Leben, alle 5 Missionen eines dazu.'], hardcore: ['Hart', 'Ein Treffer, und du bist für den Rest des Laufs raus.'] },
  ratings: { drive: 'Tempo', agility: 'Wendigkeit', shell: 'Geschoss', fire: 'Feuerkraft', tricks: 'Kniffe' },
  player: (n) => `Person ${n}`, bot: 'Bot', addBot: 'Bot dazu', remove: 'Entfernen', chance: 'Zufall', tank: 'Panzer', team: 'Team', level: 'Stärke',
  levels: { easy: 'Leicht', normal: 'Normal', hard: 'Stark', person: 'Normal' },
  wins: (n) => `${n} Siege`, winsLabel: 'Bis', map: 'Karte', friendly: 'Eigenbeschuss', on: 'An', off: 'Aus',
  maps: ['Kreuzung', 'Vier Höfe', 'Hecken', 'Mühlteich', 'Markt', 'Brückenkopf', 'Obstgarten', 'Speichen', 'Gassen', 'Zitadelle', 'Sandbänke', 'Wälle'],
  problem: { teams: 'Es braucht zwei bis vier Teams.', seats: 'Es braucht zwei Panzer. Nimm einen Bot dazu.', large: 'Ein Team hat höchstens 7 Panzer.' },
  setupPhone: 'Am Handy: Der linke Stick wählt und ändert, Menü startet.',
  setupHow: (ok) => `Links und rechts ändern. ${ok} am Controller: dazukommen, Start: los.`,
  choose: 'Wähle eine Verbesserung', ready: 'Bereit', waits: (s) => `${s} s`, more: (n) => `Noch ${n} zu wählen`, nothing: 'Diesmal nichts',
  upgrades: {
    shell: ['Schnellere Geschosse', 'Deine Geschosse fliegen schneller.'], magazine: ['Größeres Magazin', 'Ein Geschoss mehr auf einmal.'], reload: ['Schnelllader', 'Weniger Zeit zwischen zwei Schüssen.'],
    bounce: ['Noch ein Abpraller', 'Deine Geschosse prallen einmal mehr ab.'], drive: ['Stärkerer Motor', 'Du fährst schneller.'], turn: ['Bessere Lenkung', 'Du drehst schneller.'],
    mine: ['Mehr Minen', 'Eine Mine mehr.'], blast: ['Größere Sprengung', 'Deine Minen reichen weiter.'], rocket: ['Lenkrakete', 'Du lenkst sie und stehst dabei. Statt der zweiten Waffe.'],
    straight: ['Rakete', 'Fliegt schnell geradeaus, du fährst weiter. Statt der zweiten Waffe.'], homing: ['Bessere Lenkrakete', 'Sie dreht schneller und ist eher bereit.'], armour: ['Panzerung', 'Hält je Runde einen Treffer von vorn auf. Seiten und Heck nicht.'],
  },
  mines: 'Minen', rocket: 'Rakete', guided: 'Lenkrakete', front: 'Vorn', no: 'Nein', tiles: '',
  firstTo: (n) => `${n} Siege gewinnen`, hardcore: 'Ein Treffer, und du bist raus', out: 'Raus', rocketReady: 'Rakete bereit', rocketWaits: 'Rakete lädt', guidedReady: 'Lenkrakete bereit', guidedWaits: 'Lenkrakete lädt', minesLeft: (n) => `Minen ${n}`, endless: 'endlos',
  winner: (team) => `${team} gewinnt`, wonEnough: 'Du hast gewonnen',
  goneBattle: (n) => `Das Gefecht in Runde ${n} geht verloren.`,
  freeBattle: (n, ok) => `${n === 1 ? 'Ein Bot steuert einen Panzer' : `Bots steuern ${n} Panzer`}. Klicken, Leertaste oder ${ok} am Controller, um einen zurückzuholen.`,
  mapIds: ['Crossroads', 'Four yards', 'Hedgerows', 'Mill pond', 'Market', 'Bridgehead', 'Orchard', 'Spokes', 'Lanes', 'Citadel', 'Sandbanks', 'Ramparts'], best: (n) => `Rekord: Mission ${n}`,
  how: 'Fahren mit WASD, zielen mit der Maus oder den Pfeiltasten. Schießen: Linksklick, Leertaste oder J. Zweite Waffe (Mine, Rakete oder Lenkrakete): Rechtsklick, Alt, V oder K.',
  howFull: 'Vollbild: F.',
  howPhone: 'Handy: Fahren mit dem linken Stick, zielen mit dem rechten. Feuer schießt, Extra ist Mine, Rakete oder Lenkrakete.',
  howPad: (l) => `Controller: fahren mit dem linken Stick, zielen mit dem rechten. Schießen: ${l.fire}. Zweite Waffe: ${l.mine}. Pause: ${l.start}. Zurück: ${l.back}.`,
  full: (on) => (on ? 'Vollbild verlassen' : 'Vollbild'), noFullscreen: 'Das erlaubt der Browser nur mit einem Klick oder einer Taste: F drücken. F11 geht auch.',
  careful: 'Feuer gedrückt halten schießt weiter. Geschosse prallen einmal ab. Auch deine eigenen treffen dich.',
  mission: 'Mission', foes: (n) => (n === 1 ? '1 Gegner' : `${n} Gegner`), lives: 'Leben', left: 'Gegner', kills: 'Treffer',
  clear: 'Geschafft', down: 'Abgeschossen', won: 'Der Tisch gehört dir', over: 'Vorbei', overAt: (n) => `Du bist bis Mission ${n} gekommen.`,
  sure: 'Neu anfangen?', gone: (n) => `Der Lauf bei Mission ${n} geht verloren.`, keep: 'Behalten', restart: 'Neu anfangen',
  lost: 'Ein Controller ist weg.', free: (n, ok) => `${n === 1 ? 'Ein Panzer ist' : `${n} Panzer sind`} unbesetzt. Klicken, Leertaste oder ${ok} am Controller, um einen zu übernehmen, oder ohne weiterspielen.`,
  keys: { space: 'Leertaste', left: 'Maus L', right: 'Maus R', alt: 'Alt', enter: 'Enter', esc: 'Esc' },
  view: (flat) => `Ansicht: ${flat ? 'flach' : '3D'}`, no3d: '3D braucht WebGL 2 mit Grafikkarte. Es bleibt beim flachen Bild.',
  pause: 'Pause', go: 'Weiter', quit: 'Zum Titel', sound: (on) => `Ton: ${on ? 'an' : 'aus'}`,
  lobby: 'Zurück zur Lobby', menu: 'Menü', back: 'Zurück',
  waiting: 'Die Lobby wird gesucht',
  teams: { germany: 'Deutschland', usa: 'USA', britain: 'Großbritannien', france: 'Frankreich', poland: 'Polen', canada: 'Kanada' },
  round: (n) => `Runde ${n}`, roundTo: (team) => `Runde an ${team}`, draw: 'Niemand holt sie',
  closing: (s) => `Das Feld schrumpft in ${s} s`, closed: 'Das Feld schrumpft',
  nobody: 'Niemand ist da. Das Spiel wartet.',
  joins: (name) => `${name} ist dabei, sobald die Panzer neu aufgestellt werden.`,
  noRoom: (name) => `Kein Platz für ${name} in diesem Gefecht.`,
  departed: (name) => `${name} ist gegangen.`,
  seal: { tin: 'Zinnsiegel', copper: 'Kupfersiegel', brass: 'Messingsiegel', steel: 'Stahlsiegel' },
};
const of = (language: string): typeof en => (language.startsWith('de') ? de : en);
export let t = of(navigator.language);
export function setLanguage(language: string): void {
  t = of(language);
  document.documentElement.lang = t === de ? 'de' : 'en';
}
