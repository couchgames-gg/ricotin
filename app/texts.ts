/** Every visible text. t follows the language, which a lobby can set after the page has started. */
import { RUN, type Coat } from '../core/content';
import { endlessAt, type Medal } from '../core/finale';
import type { BotLevel, Difficulty, KindId, PartId, Rating, SealId, StepId, UpgradeId } from '../core/content';
import type { TankId, TeamId } from '../core/roster';
import type { ShieldWay } from '../core/shield';
import type { Device } from './input';
import type { Fact } from './values';

type Labels = Device['labels'];
type Words<K extends string> = Record<K, string>;
type Named = [name: string, line: string];

/** Real names, the same in every language */
export const TANK_NAMES: Record<TankId, string> = { sherman: 'Sherman', t34: 'T-34', tiger: 'Tiger', panzer3: 'Panzer III', panzer4: 'Panzer IV', panther: 'Panther', churchill: 'Churchill', cromwell: 'Cromwell', kv1: 'KV-1' };

/** Where somebody is in a run: the missions have an end, and what comes after them is counted on its own */
const inEnglish = (n: number): string => (endlessAt(n) ? `endless ${endlessAt(n)}` : `mission ${n} of ${RUN.fixed}`);
const inGerman = (n: number): string => (endlessAt(n) ? `Endlos ${endlessAt(n)}` : `Mission ${n} von ${RUN.fixed}`);
const capital = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

const en = {
  claim: 'Miniature tanks on a strategy table. One hit is enough.',
  join: (ok: string) => `Click here, or press the lower button (${ok}) on a controller, to take a seat`,
  seats: (n: number) => (n === 1 ? '1 player' : `${n} players`),
  campaign: 'Campaign', campaignLine: 'Together against the computer', battle: 'Battle', battleLine: 'Teams against each other, with bots',
  start: 'Start', hold: 'hold', again: 'New run', rematch: 'Again', change: 'Change', resume: (n: number) => `Go on: ${inEnglish(n)}`, resumeBattle: (n: number) => `Go on: battle, round ${n}`,
  difficulty: 'Difficulty',
  shield: 'Shield',
  /** core/shield.ts */
  shields: {
    front: ['Classic', 'Drive any way. The shield is an improvement.'], tank: ['Like a tank', 'Up drives ahead, left and right turn. Shield in front.'],
    both: ['Front and back', 'Two narrow shields, drive as ever.'], turret: ['On the turret', 'The shield is always where you aim.'],
  } as Record<ShieldWay, Named>,
  difficulties: { easy: ['Easy', 'Endless lives. A hit tank is back when the map is set up again.'], medium: ['Medium', '3 lives with others, 5 alone. More only from supply tanks and bosses.'], hardcore: ['Hard', 'One hit and you are out for the rest of the run.'] } as Record<Difficulty, Named>,
  ratings: { drive: 'Speed', agility: 'Turning', shell: 'Shell speed', fire: 'Firepower', tricks: 'Tricks' } as Words<Rating>,
  player: (n: number) => `Player ${n}`, bot: 'Bot', addBot: 'Add a bot', remove: 'Remove', chance: 'By chance', tank: 'Tank', team: 'Team', level: 'Level',
  levels: { easy: 'Easy', normal: 'Normal', hard: 'Hard', person: 'Normal' } as Words<BotLevel>,
  wins: (n: number) => `${n} wins`, winsLabel: 'Up to', map: 'Map', newMaps: 'New each round', friendly: 'Friendly fire', on: 'On', off: 'Off',
  maps: ['Crossroads', 'Four yards', 'Hedgerows', 'Mill pond', 'Market', 'Bridgehead', 'Orchard', 'Spokes', 'Lanes', 'Citadel', 'Sandbanks', 'Ramparts', 'Pinwheel', 'River', 'Serpentine', 'Edge of town', 'Colonnade', 'Strongroom', 'Staircase', 'Lakes', 'Zipper', 'Billiards', 'Timber yard', 'Two halls'],
  problem: { teams: 'Two to four teams are needed.', seats: 'Two tanks are needed. Add a bot.', large: 'A team can have 7 tanks at most.' },
  setupPhone: 'On the phone: the left stick changes, OK takes it, Back takes that back.',
  setupHow: (ok: string) => `Left and right change. ${ok} on a controller joins and says ready.`,
  waitsFor: (who: string) => `Waiting for ${who}`, and: ' and ', anyway: 'Without waiting',
  freeSeat: 'Free seat', toJoin: 'to join',
  choose: 'Choose an improvement', yes: 'Yes', ready: 'Ready', waits: (s: number) => `${s} s`, more: (n: number) => `${n} more to choose`, goesOn: 'It goes on', nothing: 'Nothing this time',
  upgrades: {
    shell: ['Faster shells', 'Your shells fly faster.'], magazine: ['Larger magazine', 'One shell more at once.'], reload: ['Quick loader', 'Less time between two shots.'],
    bounce: ['Extra bounce', 'Your shells bounce once more.'], drive: ['Stronger engine', 'You drive faster.'], turn: ['Better steering', 'You turn faster.'],
    mine: ['More mines', 'One mine more.'], blast: ['Bigger blast', 'Your mines reach further.'], rocket: ['Guided missile', 'You steer it and stand still. Replaces your rocket.'],
    straight: ['Rocket', 'Flies straight and fast, no shell stops it. Replaces your mines.'], launcher: ['Grenade launcher', 'Hold the button and the ring runs out. Let go: it flies over walls. Replaces your mines.'], homing: ['Better guided missile', 'It turns faster and is ready sooner.'], armour: ['Armour', 'Stops one hit on the front each round. Sides and back stay open.'],
  } as Record<UpgradeId, Named>,
  upgradeWhat: {
    shell: 'Speed', magazine: 'Shots', reload: 'Delay', bounce: 'Bounces', drive: 'Speed', turn: 'Turn',
    mine: 'Mines', blast: 'Range', rocket: '', straight: '', launcher: '', homing: 'Reload', armour: '',
  } as Record<UpgradeId, string>,
  /** The page where a tank is built up in the campaign, app/build.ts */
  build: {
    title: 'Build up your tank', details: 'Details', take: 'Build it', full: 'complete', boss: 'from boss 1', stage: (n: number) => `Stage ${n}`,
    parts: { tracks: 'Tracks', gun: 'Gun', loader: 'Ammo', second: 'Weapon', hull: 'Armour', rockets: 'Rocket', grenades: 'Grenades' } as Record<PartId | StepId, string>,
    /** By part and stage. Those of the hull by core/content.ts PLATES: with a shield from the start it begins one later. */
    steps: {
      tracks: [['Bronze tracks', 'You drive faster.'], ['Silver tracks', 'You turn faster.'], ['Titanium tracks', 'You drive and turn much faster.']],
      gun: [['Long barrel', 'Your shells fly faster.'], ['Thick barrel', 'Your shells bounce once more.'], ['Heavy barrel', 'Your shells blow cubes away.']],
      loader: [['Ammo box', 'One more shell, and you load faster.'], ['Two boxes', 'One more shell, and you load faster.'], ['Three boxes', 'One more shell, and you load faster.']],
      rockets: [['Rocket', 'Flies fast and straight. Replaces your mines.'], ['Guided missile', 'You steer it and stand still.'], ['Missile battery', 'Ready sooner, hits wider.']],
      grenades: [['Grenade launcher', 'Throws over walls. Replaces your mines.'], ['Large launcher', 'Throws further, hits wider.'], ['Triple launcher', 'Throws three grenades at once.']],
      hull: [['Front plate', 'Stops one hit on the front.'], ['Wide plate', 'Covers part of the sides, too.'], ['Double plate', 'Stops two hits.'], ['Triple plate', 'Stops three hits.']],
    } as Record<StepId, Named[]>,
    facts: {
      speed: 'Speed', turn: 'Turn', shell: 'Shell speed', bounces: 'Bounces', cubes: 'Breaks cubes', shots: 'Shells', delay: 'Delay', weapon: 'Weapon', wait: 'Reload',
      steer: 'Steering', blast: 'Blast', reach: 'Range', grenades: 'Grenades', hits: 'Hits stopped', shield: 'Width',
    } as Record<Fact, string>,
  },
  mines: 'Mines', rocket: 'Rocket', guided: 'Guided missile', launcher: 'Grenades', front: 'Front', no: 'No', tiles: '',
  firstTo: (n: number) => `First to ${n} wins`, hardcore: 'One hit and you are out', out: 'Out', rocketReady: 'Rocket ready', rocketWaits: (s?: number) => (s ? `Rocket in ${s} s` : 'Rocket loading'), guidedReady: 'Missile ready', guidedWaits: (s?: number) => (s ? `Missile in ${s} s` : 'Missile loading'), guidedFlies: 'Missile flying', grenadeReady: 'Grenade ready', grenadeWaits: (s?: number) => (s ? `Grenade in ${s} s` : 'Grenade loading'), minesLeft: (n: number) => `Mines ${n}`, endless: 'endless',
  winner: (team: string) => `${team} wins`, wonEnough: 'You have won',
  goneBattle: (n: number) => `The battle in round ${n} will be gone.`,
  freeBattle: (n: number, ok: string) => `${n === 1 ? 'A bot steers one tank' : `Bots steer ${n} tanks`}. Click, press Space, or press the lower button (${ok}) on a controller to take one back.`,
  mapIds: ['Crossroads', 'Four yards', 'Hedgerows', 'Mill pond', 'Market', 'Bridgehead', 'Orchard', 'Spokes', 'Lanes', 'Citadel', 'Sandbanks', 'Ramparts', 'Pinwheel', 'River', 'Serpentine', 'Edge of town', 'Colonnade', 'Strongroom', 'Staircase', 'Lakes', 'Zipper', 'Billiards', 'Timber yard', 'Two halls'], best: (n: number) => `Best: ${inEnglish(n)}`,
  how: 'Drive with WASD, aim with the mouse or the arrow keys. Shoot: left click, Space or J. Second weapon (mine, rocket, guided missile or grenade): right click, Alt, V or K. Hold it to throw a grenade further.',
  howFull: 'Fullscreen: F.',
  howPhone: 'Phone: drive with the left stick, aim with the right one. Fire shoots, Extra is the second weapon. Hold it to throw a grenade further.',
  howTouch: 'Left thumb drives, right thumb aims. The Fire button shoots, and dragging on it aims too. Two more buttons: second weapon and pause. Hold Grenade to throw further, drag on it to aim.',
  setupTouch: 'Tap a field to change it. Its left edge goes back.',
  turn: 'Tip: held sideways, the table is bigger.',
  howPad: (l: Labels) => `Controller: drive with the left stick, aim with the right one. Shoot: ${l.fire}. Second weapon: ${l.mine}, held longer a grenade goes further. Pause: ${l.start}. Back in menus: the left button (${l.back}).`,
  full: (on: boolean): string => (on ? 'Leave fullscreen' : 'Fullscreen'), noFullscreen: 'The browser only allows this with a click or a key: press F. F11 works, too.',
  careful: 'Hold fire to keep shooting. Shells bounce once. Your own can hit you.',
  /** Titles of the missions, in their order, ten in a line. Whoever draws a map adds its title here and in German below. */
  missions: [
    'First steps', 'Around the corner', 'The paper wall', 'The sleeping guard', 'The minefield', 'Two bridges', 'The gatehouse', 'The mole', 'The firecracker', 'The Colossus',
    'The alleys', 'The shield bearer', 'The fuse', 'The market', 'The chase', 'Dead ends', 'The back door', 'The canal', 'Curfew', 'The Brothers',
    'Off the wall', 'No cover', 'The sluice', 'Two towers', 'Dominoes', 'The hourglass', 'The hornets\' nest', 'Behind glass', 'The pincers', 'The Fortress',
    'The outer wall', 'The moth', 'The ring road', 'The mined bridge', 'The arsenal', 'The hunt', 'The courtyard', 'The last gate', 'The bodyguard', 'The General',
  ],
  bosses: { giant: 'The Colossus', twin: 'The Brothers', fort: 'The Fortress', general: 'The General' } as Partial<Record<KindId, string>>, bossBack: (s: number) => `back in ${s} s`, bossOpen: 'open',
  /** What the map on the table shows, by chapter */
  regions: { farm: 'Farmland', river: 'River country', winter: 'Winter mountains', coast: 'Port town' },
  missionAt: (n: number) => capital(inEnglish(n)), endlessRun: 'Endless', endlessLine: 'On with maps that never end',
  /** The end of the campaign, core/finale.ts */
  finale: {
    all: `All ${RUN.fixed} missions are won`, skip: 'Skip', far: (n: number) => `Longest shot ${n} tiles`, saved: (n: number) => (n === 1 ? 'saved all once' : `saved all ${n} times`), lost: (n: number) => (n === 1 ? 'hit once' : `hit ${n} times`),
    there: 'All the way', earned: (coat: Coat) => `Your tanks have earned a finish: ${en.coats[coat].toLowerCase()}. Turn it on and off on the page of the tanks.`,
    medals: { kills: 'Most hits', far: 'Longest shot', saved: 'Saved everybody', blasts: 'Master of blasts', steady: 'Hardest to hit' } as Record<Medal, string>,
  },
  finish: 'Finish', ownPaint: 'Own paint', coats: { silver: 'Silver', gold: 'Gold', night: 'Night' } as Record<Coat, string>,
  mission: 'Mission', foes: (n: number) => (n === 1 ? '1 enemy' : `${n} enemies`), lives: 'Lives', left: 'Enemies', kills: 'Hits',
  clear: 'Cleared', down: 'Knocked out', won: 'The table is yours', over: 'Run over', overAt: (n: number) => (endlessAt(n) ? `All ${RUN.fixed} missions, and on to ${inEnglish(n)}` : `You got to ${inEnglish(n)}.`),
  sure: 'Start over?', gone: (n: number) => `The run at ${inEnglish(n)} will be gone.`, leaveSeat: 'Give up your seat?', stay: 'Stay', standUp: 'Give it up', keep: 'Keep it', restart: 'Start over',
  lost: 'A controller is gone.', free: (n: number, ok: string) => `${n === 1 ? 'One tank has' : `${n} tanks have`} nobody. Click, press Space, or press the lower button (${ok}) on a controller to take one, or go on without.`,
  touch: { fire: 'Fire', detonate: 'Blow up', grenade: 'Grenade' },
  keys: { space: 'Space', left: 'Mouse L', right: 'Mouse R', alt: 'Alt', enter: 'Enter', esc: 'Esc' },
  no3d: 'The picture needs WebGL 2. Turn on hardware acceleration in the browser, or try another one.',
  showFps: (on: boolean): string => `Frame rate: ${on ? 'on' : 'off'}`, fps: (n: number): string => `${n} FPS`,
  localHost: (on: boolean): string => `Local host: ${on ? 'on' : 'off'}`,
  hostMe: 'Host', hostLan: 'LAN', hostRelay: 'Relay', hostServer: 'Server',
  /** Whose controller is whose, see sorting.ts */
  sort: {
    press: (who: string) => `${who}, press a button`, why: 'Everybody shows which controller is theirs, one after the other. The game waits.',
    there: 'Ready:', absent: (who: string) => `${who} is not here`, anew: 'Start over', again: 'Sort the controllers',
  },
  pause: 'Pause', go: 'Go on', quit: 'To the title', sound: (on: boolean) => `Sound: ${on ? 'on' : 'off'}`,
  upToFour: 'The campaign is for up to four.', keptAt: (n: number) => `${capital(inEnglish(n))} waits until there are at most four of you.`, playBattle: 'Play a battle',
  looksOn: (who: string) => `Looking on: ${who}. The campaign is for up to four, the next battle is for everybody.`,
  noCrew: 'Nobody with a tank is there. The game waits.',
  /** As in public/couchgame.json */
  phone: { fire: 'Fire', extra: 'Extra' },
  lobby: 'Back to the lobby', menu: 'Menu', back: 'Back',
  waiting: 'Waiting for the lobby',
  others: 'Play with others', othersLine: 'Opens Couchgames. Friends join there with a code or a link.',
  online: {
    connecting: 'Connecting to the game server',
    unreachable: 'The game server cannot be reached. It keeps trying.',
    lost: 'The connection is gone. It comes back by itself.',
    version: 'This page and the server are not of the same version. Try again in a few minutes.',
    full: 'There is no room on the server right now.',
    moved: 'You are playing in another window now.',
    key: 'Your seat is taken by another device.',
    chooses: (name: string) => `${name} chooses what is played`,
    decides: (name: string) => `${name} decides how it goes on`,
    pausedAll: 'The game is paused for everybody.',
    pausedBy: (name: string) => `${name} has paused the game for everybody.`,
    goesOn: (name: string) => `The game goes on. Only ${name} can pause it.`,
    yours: (name: string) => `Your tank: ${name}`,
    youLook: 'You are looking on: the campaign is for up to four. You are in from the next battle on.',
    youWait: 'You are in from the next round on.',
  },
  teams: { germany: 'Germany', usa: 'USA', britain: 'Britain', france: 'France', poland: 'Poland', canada: 'Canada' } as Record<TeamId, string>,
  round: (n: number) => `Round ${n}`, roundTo: (team: string) => `Round to ${team}`, draw: 'Nobody takes it',
  roundWin: (n: number, team: string) => `Round ${n} to ${team}`, roundDraw: (n: number) => `Round ${n}: nobody takes it`,
  parts: {
    title: 'Map table parts',
    buttons: 'Buttons',
    tiles: 'Improvement tiles',
    plates: 'Brass plates, score & clock',
    pennants: 'Pennant & tank plinth',
    keys: 'Key caps',
    tags: 'Player tags & notice',
    ratings: 'Rating board',
    icons: 'Icons',
    colours: 'Colours',
    type: 'Typography',
    states: { rest: 'At rest', selected: 'Selected', pressed: 'Pressed', taken: 'Taken', disabled: 'Not possible' },
    swatches: { map: 'Map', wood: 'Wood', brass: 'Brass', frame: 'Frame', felt: 'Felt' },
    specimen: 'Alegreya Sans for lines: size, street, overlay.',
    sampleDialog: 'The battle in round 4 will be gone.',
    sampleClosing: 'The field closes in 6 s',
  },
  closing: (s: number) => `The field closes in ${s} s`, closed: 'The field is closing in',
  nobody: 'Nobody is there. The game waits.',
  joins: (name: string) => `${name} joins when the tanks are set up next.`,
  noRoom: (name: string) => `No room for ${name} in this battle.`,
  departed: (name: string) => `${name} has left.`,
  seal: { tin: 'Tin seal', copper: 'Copper seal', brass: 'Brass seal', steel: 'Steel seal' } as Record<SealId, string>,
};
const de: typeof en = {
  claim: 'Miniaturpanzer auf einem Strategietisch. Ein Treffer genügt.',
  join: (ok) => `Hier klicken oder am Controller den unteren Knopf (${ok}) drücken, um mitzuspielen`,
  seats: (n) => (n === 1 ? '1 Person' : `${n} Personen`),
  campaign: 'Kampagne', campaignLine: 'Gemeinsam gegen den Computer', battle: 'Gefecht', battleLine: 'Team gegen Team, mit Bots',
  start: 'Los', hold: 'halten', again: 'Neuer Lauf', rematch: 'Nochmal', change: 'Ändern', resume: (n) => `Weiter: ${inGerman(n)}`, resumeBattle: (n) => `Weiter: Gefecht, Runde ${n}`,
  difficulty: 'Stufe',
  shield: 'Schild',
  shields: {
    front: ['Klassisch', 'Fahr in jede Richtung. Den Schild gibt es als Verbesserung.'], tank: ['Wie ein Panzer', 'Hoch fährt vorwärts, links und rechts drehen. Schild vorn.'],
    both: ['Vorn und hinten', 'Zwei schmale Schilde, fahren wie immer.'], turret: ['Am Turm', 'Der Schild ist immer da, wohin du zielst.'],
  },
  difficulties: { easy: ['Leicht', 'Endlos Leben. Wer getroffen wird, ist beim nächsten Aufbau zurück.'], medium: ['Mittel', '3 Leben mit anderen, 5 allein. Mehr nur von Versorgern und Bossen.'], hardcore: ['Schwer', 'Ein Treffer, und du bist für den Rest des Laufs raus.'] },
  ratings: { drive: 'Tempo', agility: 'Wendigkeit', shell: 'Geschoss', fire: 'Feuerkraft', tricks: 'Kniffe' },
  player: (n) => `Person ${n}`, bot: 'Bot', addBot: 'Bot dazu', remove: 'Entfernen', chance: 'Zufall', tank: 'Panzer', team: 'Team', level: 'Stärke',
  levels: { easy: 'Leicht', normal: 'Normal', hard: 'Stark', person: 'Normal' },
  wins: (n) => `${n} Siege`, winsLabel: 'Bis', map: 'Karte', newMaps: 'Immer neu', friendly: 'Eigenbeschuss', on: 'An', off: 'Aus',
  maps: ['Kreuzung', 'Vier Höfe', 'Hecken', 'Mühlteich', 'Markt', 'Brückenkopf', 'Obstgarten', 'Speichen', 'Gassen', 'Zitadelle', 'Sandbänke', 'Wälle', 'Windrad', 'Fluss', 'Schlange', 'Stadtrand', 'Säulengang', 'Tresor', 'Treppe', 'Seen', 'Zickzack', 'Billard', 'Holzlager', 'Zwei Hallen'],
  problem: { teams: 'Es braucht zwei bis vier Teams.', seats: 'Es braucht zwei Panzer. Nimm einen Bot dazu.', large: 'Ein Team hat höchstens 7 Panzer.' },
  setupPhone: 'Am Handy: Der linke Stick ändert, OK nimmt es, Zurück nimmt das zurück.',
  setupHow: (ok) => `Links und rechts ändern. ${ok} am Controller: dazukommen und bereit.`,
  waitsFor: (who) => `Wartet auf ${who}`, and: ' und ', anyway: 'Ohne Warten',
  freeSeat: 'Freier Platz', toJoin: 'zum Mitspielen',
  choose: 'Wähle eine Verbesserung', yes: 'Ja', ready: 'Bereit', waits: (s) => `${s} s`, more: (n) => `Noch ${n} zu wählen`, goesOn: 'Es geht weiter', nothing: 'Diesmal nichts',
  upgrades: {
    shell: ['Schnellere Geschosse', 'Deine Geschosse fliegen schneller.'], magazine: ['Größeres Magazin', 'Ein Geschoss mehr auf einmal.'], reload: ['Schnelllader', 'Weniger Zeit zwischen zwei Schüssen.'],
    bounce: ['Noch ein Abpraller', 'Deine Geschosse prallen einmal mehr ab.'], drive: ['Stärkerer Motor', 'Du fährst schneller.'], turn: ['Bessere Lenkung', 'Du drehst schneller.'],
    mine: ['Mehr Minen', 'Eine Mine mehr.'], blast: ['Größere Sprengung', 'Deine Minen reichen weiter.'], rocket: ['Lenkrakete', 'Du lenkst sie und stehst dabei. Statt der Rakete.'],
    straight: ['Rakete', 'Fliegt schnell geradeaus, kein Geschoss hält sie auf. Statt der Minen.'], launcher: ['Granatwerfer', 'Halten schickt den Ring hinaus, Loslassen wirft, auch über Wände. Statt der Minen.'], homing: ['Bessere Lenkrakete', 'Sie dreht schneller und ist eher bereit.'], armour: ['Panzerung', 'Hält je Runde einen Treffer von vorn auf. Seiten und Heck nicht.'],
  },
  upgradeWhat: {
    shell: 'Tempo', magazine: 'Schuss', reload: 'Pause', bounce: 'Abpraller', drive: 'Tempo', turn: 'Drehung',
    mine: 'Minen', blast: 'Reichweite', rocket: '', straight: '', launcher: '', homing: 'Ladezeit', armour: '',
  },
  build: {
    title: 'Baue deinen Panzer aus', details: 'Details', take: 'Bauen', full: 'fertig', boss: 'ab Boss 1', stage: (n) => `Stufe ${n}`,
    parts: { tracks: 'Ketten', gun: 'Kanone', loader: 'Munition', second: 'Waffe', hull: 'Panzerung', rockets: 'Rakete', grenades: 'Granaten' },
    steps: {
      tracks: [['Bronzeketten', 'Du fährst schneller.'], ['Silberketten', 'Du drehst schneller.'], ['Titanketten', 'Du fährst und drehst viel schneller.']],
      gun: [['Langes Rohr', 'Deine Geschosse fliegen schneller.'], ['Dickes Rohr', 'Deine Geschosse prallen einmal mehr ab.'], ['Schweres Rohr', 'Deine Geschosse sprengen Würfel weg.']],
      loader: [['Munitionskiste', 'Ein Schuss mehr, und du lädst schneller.'], ['Zwei Kisten', 'Ein Schuss mehr, und du lädst schneller.'], ['Drei Kisten', 'Ein Schuss mehr, und du lädst schneller.']],
      rockets: [['Rakete', 'Fliegt schnell geradeaus. Statt der Minen.'], ['Lenkrakete', 'Du lenkst sie und stehst dabei.'], ['Vierfachwerfer', 'Eher bereit, trifft breiter.']],
      grenades: [['Granatwerfer', 'Wirft über Wände. Statt der Minen.'], ['Großer Werfer', 'Wirft weiter, trifft breiter.'], ['Drillingswerfer', 'Wirft drei Granaten auf einmal.']],
      hull: [['Bugplatte', 'Hält einen Treffer von vorn.'], ['Breite Platte', 'Schützt auch schräg von der Seite.'], ['Doppelplatte', 'Hält zwei Treffer.'], ['Dreifachplatte', 'Hält drei Treffer.']],
    },
    facts: {
      speed: 'Tempo', turn: 'Drehung', shell: 'Geschosstempo', bounces: 'Abpraller', cubes: 'Sprengt Würfel', shots: 'Schuss', delay: 'Pause', weapon: 'Waffe', wait: 'Ladezeit',
      steer: 'Lenkung', blast: 'Umkreis', reach: 'Reichweite', grenades: 'Granaten', hits: 'Treffer', shield: 'Breite',
    },
  },
  mines: 'Minen', rocket: 'Rakete', guided: 'Lenkrakete', launcher: 'Granaten', front: 'Vorn', no: 'Nein', tiles: '',
  firstTo: (n) => `${n} Siege gewinnen`, hardcore: 'Ein Treffer, und du bist raus', out: 'Raus', rocketReady: 'Rakete bereit', rocketWaits: (s) => (s ? `Rakete in ${s} s` : 'Rakete lädt'), guidedReady: 'Lenkrakete bereit', guidedWaits: (s) => (s ? `Lenkrakete in ${s} s` : 'Lenkrakete lädt'), guidedFlies: 'Lenkrakete fliegt', grenadeReady: 'Granate bereit', grenadeWaits: (s) => (s ? `Granate in ${s} s` : 'Granate lädt'), minesLeft: (n) => `Minen ${n}`, endless: 'endlos',
  winner: (team) => `${team} gewinnt`, wonEnough: 'Du hast gewonnen',
  goneBattle: (n) => `Das Gefecht in Runde ${n} geht verloren.`,
  freeBattle: (n, ok) => `${n === 1 ? 'Ein Bot steuert einen Panzer' : `Bots steuern ${n} Panzer`}. Klicken, Leertaste oder am Controller der untere Knopf (${ok}), um einen zurückzuholen.`,
  mapIds: ['Crossroads', 'Four yards', 'Hedgerows', 'Mill pond', 'Market', 'Bridgehead', 'Orchard', 'Spokes', 'Lanes', 'Citadel', 'Sandbanks', 'Ramparts', 'Pinwheel', 'River', 'Serpentine', 'Edge of town', 'Colonnade', 'Strongroom', 'Staircase', 'Lakes', 'Zipper', 'Billiards', 'Timber yard', 'Two halls'], best: (n) => `Rekord: ${inGerman(n)}`,
  how: 'Fahren mit WASD, zielen mit der Maus oder den Pfeiltasten. Schießen: Linksklick, Leertaste oder J. Zweite Waffe (Mine, Rakete, Lenkrakete oder Granate): Rechtsklick, Alt, V oder K. Länger halten wirft die Granate weiter.',
  howFull: 'Vollbild: F.',
  howPhone: 'Handy: Fahren mit dem linken Stick, zielen mit dem rechten. Feuer schießt, Extra ist die zweite Waffe. Länger halten wirft die Granate weiter.',
  howTouch: 'Linker Daumen fährt, rechter Daumen zielt. Der Feuerknopf schießt, Ziehen darauf zielt auch. Dazu Knöpfe für die zweite Waffe und Pause. Granate länger halten wirft weiter, Ziehen darauf zielt.',
  setupTouch: 'Antippen ändert ein Feld. Sein linker Rand geht zurück.',
  turn: 'Tipp: Quer gehalten ist der Tisch größer.',
  howPad: (l) => `Controller: fahren mit dem linken Stick, zielen mit dem rechten. Schießen: ${l.fire}. Zweite Waffe: ${l.mine}, länger halten wirft die Granate weiter. Pause: ${l.start}. Zurück im Menü: der linke Knopf (${l.back}).`,
  full: (on) => (on ? 'Vollbild verlassen' : 'Vollbild'), noFullscreen: 'Das erlaubt der Browser nur mit einem Klick oder einer Taste: F drücken. F11 geht auch.',
  careful: 'Feuer gedrückt halten schießt weiter. Geschosse prallen einmal ab. Auch deine eigenen treffen dich.',
  missions: [
    'Erste Schritte', 'Um die Ecke', 'Die Papierwand', 'Die schlafende Wache', 'Das Minenfeld', 'Zwei Brücken', 'Das Torhaus', 'Der Maulwurf', 'Der Knallfrosch', 'Der Koloss',
    'Die Gassen', 'Der Schildträger', 'Die Zündschnur', 'Der Markt', 'Die Verfolgungsjagd', 'Sackgassen', 'Die Hintertür', 'Der Kanal', 'Ausgangssperre', 'Die Brüder',
    'Über Bande', 'Keine Deckung', 'Die Schleuse', 'Zwei Türme', 'Domino', 'Die Sanduhr', 'Das Hornissennest', 'Hinter Glas', 'Die Zange', 'Die Festung',
    'Die Außenmauer', 'Nachtfalter', 'Die Ringstraße', 'Die Minenbrücke', 'Das Arsenal', 'Die Jagd', 'Der Innenhof', 'Das letzte Tor', 'Die Leibwache', 'Der General',
  ],
  bosses: { giant: 'Der Koloss', twin: 'Die Brüder', fort: 'Die Festung', general: 'Der General' }, bossBack: (s) => `zurück in ${s} s`, bossOpen: 'offen',
  regions: { farm: 'Ackerland', river: 'Flussland', winter: 'Winterberge', coast: 'Hafenstadt' },
  missionAt: inGerman, endlessRun: 'Endlos', endlessLine: 'Weiter mit Karten ohne Ende',
  finale: {
    all: `Alle ${RUN.fixed} Missionen sind gewonnen`, skip: 'Überspringen', far: (n) => `Weitester Treffer ${n} Felder`, saved: (n) => `${n === 1 ? 'einmal' : `${n}-mal`} alle gerettet`, lost: (n) => `${n === 1 ? 'einmal' : `${n}-mal`} getroffen`,
    there: 'Bis zum Ende dabei', earned: (coat) => `Eure Panzer haben sich eine Lackierung verdient: ${de.coats[coat]}. An und aus geht sie auf der Seite mit den Panzern.`,
    medals: { kills: 'Meiste Treffer', far: 'Weitester Treffer', saved: 'Alle gerettet', blasts: 'Sprengmeister', steady: 'Kaum zu treffen' },
  },
  finish: 'Lackierung', ownPaint: 'Eigene Farbe', coats: { silver: 'Silber', gold: 'Gold', night: 'Nacht' },
  mission: 'Mission', foes: (n) => (n === 1 ? '1 Gegner' : `${n} Gegner`), lives: 'Leben', left: 'Gegner', kills: 'Treffer',
  clear: 'Geschafft', down: 'Abgeschossen', won: 'Der Tisch gehört dir', over: 'Vorbei', overAt: (n) => (endlessAt(n) ? `Alle ${RUN.fixed} Missionen, und weiter bis ${inGerman(n)}` : `Du bist bis ${inGerman(n)} gekommen.`),
  sure: 'Neu anfangen?', gone: (n) => `Der Lauf bei ${inGerman(n)} geht verloren.`, leaveSeat: 'Platz aufgeben?', stay: 'Bleiben', standUp: 'Aufgeben', keep: 'Behalten', restart: 'Neu anfangen',
  lost: 'Ein Controller ist weg.', free: (n, ok) => `${n === 1 ? 'Ein Panzer ist' : `${n} Panzer sind`} unbesetzt. Klicken, Leertaste oder am Controller der untere Knopf (${ok}), um einen zu übernehmen, oder ohne weiterspielen.`,
  touch: { fire: 'Feuer', detonate: 'Zünden', grenade: 'Granate' },
  keys: { space: 'Leertaste', left: 'Maus L', right: 'Maus R', alt: 'Alt', enter: 'Enter', esc: 'Esc' },
  no3d: 'Das Bild braucht WebGL 2. Schalte im Browser die Hardwarebeschleunigung ein oder nimm einen anderen.',
  showFps: (on) => `Bildrate: ${on ? 'an' : 'aus'}`, fps: (n) => `${n} FPS`,
  localHost: (on) => `Lokaler Host: ${on ? 'an' : 'aus'}`,
  hostMe: 'Host', hostLan: 'LAN', hostRelay: 'Relay', hostServer: 'Server',
  sort: {
    press: (who) => `${who}, drück einen Knopf`, why: 'Nacheinander zeigt jeder, welcher Controller seiner ist. Das Spiel wartet.',
    there: 'Bereit:', absent: (who) => `${who} ist nicht da`, anew: 'Von vorn', again: 'Controller zuordnen',
  },
  pause: 'Pause', go: 'Weiter', quit: 'Zum Titel', sound: (on) => `Ton: ${on ? 'an' : 'aus'}`,
  upToFour: 'Die Kampagne ist für höchstens vier.', keptAt: (n) => `${inGerman(n)} wartet, bis ihr höchstens vier seid.`, playBattle: 'Gefecht spielen',
  looksOn: (who) => `Gerade nicht dabei: ${who}. Die Kampagne ist für höchstens vier, das nächste Gefecht für alle.`,
  noCrew: 'Niemand mit einem Panzer ist da. Das Spiel wartet.',
  phone: { fire: 'Feuer', extra: 'Extra' },
  lobby: 'Zurück zur Lobby', menu: 'Menü', back: 'Zurück',
  waiting: 'Die Lobby wird gesucht',
  others: 'Mit anderen spielen', othersLine: 'Öffnet Couchgames. Dort kommen Freunde mit einem Code oder Link dazu.',
  online: {
    connecting: 'Verbinde mit dem Spielserver',
    unreachable: 'Der Spielserver ist nicht erreichbar. Es wird weiter versucht.',
    lost: 'Die Verbindung ist weg. Sie kommt von selbst wieder.',
    version: 'Seite und Server haben nicht dieselbe Version. Versuch es in ein paar Minuten noch einmal.',
    full: 'Auf dem Server ist gerade kein Platz.',
    moved: 'Du spielst jetzt in einem anderen Fenster.',
    key: 'Dein Platz ist von einem anderen Gerät besetzt.',
    chooses: (name) => `${name} wählt, was gespielt wird`,
    decides: (name) => `${name} entscheidet, wie es weitergeht`,
    pausedAll: 'Das Spiel ist für alle angehalten.',
    pausedBy: (name) => `${name} hat das Spiel für alle angehalten.`,
    goesOn: (name) => `Das Spiel läuft weiter. Anhalten kann nur ${name}.`,
    yours: (name) => `Dein Panzer: ${name}`,
    youLook: 'Du schaust zu: Die Kampagne ist für höchstens vier. Ab dem nächsten Gefecht bist du dabei.',
    youWait: 'Ab der nächsten Runde bist du dabei.',
  },
  teams: { germany: 'Deutschland', usa: 'USA', britain: 'Großbritannien', france: 'Frankreich', poland: 'Polen', canada: 'Kanada' },
  round: (n) => `Runde ${n}`, roundTo: (team) => `Runde an ${team}`, draw: 'Niemand holt sie',
  roundWin: (n, team) => `Runde ${n} an ${team}`, roundDraw: (n) => `Runde ${n}: niemand holt sie`,
  parts: {
    title: 'Teile des Kartentischs',
    buttons: 'Knöpfe',
    tiles: 'Verbesserungskarten',
    plates: 'Messingplatten, Stand & Uhr',
    pennants: 'Wimpel & Panzersockel',
    keys: 'Tasten',
    tags: 'Schilder & Hinweis',
    ratings: 'Balken',
    icons: 'Zeichen',
    colours: 'Farben',
    type: 'Schrift',
    states: { rest: 'Normal', selected: 'Gewählt', pressed: 'Gedrückt', taken: 'Entschieden', disabled: 'Gesperrt' },
    swatches: { map: 'Karte', wood: 'Holz', brass: 'Messing', frame: 'Rahmen', felt: 'Filz' },
    specimen: 'Alegreya Sans für Zeilen: Größe, Straße, Überzug.',
    sampleDialog: 'Das Gefecht in Runde 4 geht verloren.',
    sampleClosing: 'Das Feld schrumpft in 6 s',
  },
  closing: (s) => `Das Feld schrumpft in ${s} s`, closed: 'Das Feld schrumpft',
  nobody: 'Niemand ist da. Das Spiel wartet.',
  joins: (name) => `${name} ist dabei, sobald die Panzer neu aufgestellt werden.`,
  noRoom: (name) => `Kein Platz für ${name} in diesem Gefecht.`,
  departed: (name) => `${name} ist gegangen.`,
  seal: { tin: 'Zinnsiegel', copper: 'Kupfersiegel', brass: 'Messingsiegel', steel: 'Stahlsiegel' },
};
export const of = (language: string): typeof en => (language.startsWith('de') ? de : en);
export let language: 'de' | 'en' = navigator.language.startsWith('de') ? 'de' : 'en';
export let t = of(language);
if (typeof document !== 'undefined') document.documentElement.lang = language;
/** Several people in one sentence */
export const names = (all: readonly string[]): string => all.join(', ');
export function setLanguage(lang: string): void {
  language = lang.startsWith('de') ? 'de' : 'en';
  t = of(language);
  document.documentElement.lang = language;
}
