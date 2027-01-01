/**
 * The contract between the lobby and a game, as types and as checks. What it means is in docs/platform.md.
 *
 * The other side is a page from somewhere else, so nothing that comes in is used before it went through a check here. A check
 * copies what it knows and drops the rest: new optional fields never break an older page.
 */

/** Goes up only when an older game would no longer be understood. A new optional field or a new kind of message does not raise it. */
export const CONTRACT = 1;

/** At most this many points for one round. Somebody average gets about half. */
export const ROUND_POINTS = 100;

/** Language codes of two letters. Every game has these two, more can follow. */
export type Text = { en: string; de: string } & Record<string, string>;

/** What one person plays with. Each of them alone is enough to play the whole game. */
export const INPUTS = [
  'controller', // real, or a phone that the lobby makes one of
  'keyboard', // of a computer, with its mouse
  'touch', // the whole game on a touch screen
  'phone', // a private view on their own phone, next to the picture for all
] as const;
export type Input = (typeof INPUTS)[number];

/** couch: everybody looks at one screen. own: the whole game is on every device. */
export type Mode = 'couch' | 'own';

/** What a device shows. In the mode `couch` there is `own` only for games that say `mixed`. A phone that is a controller is not in here: the lobby draws it, the game is not loaded there. */
export type Role = 'screen' | 'phone' | 'own';

/** A button on a phone that is a controller */
export interface PadButton {
  /** Its index in the standard Gamepad: 0 is the lower one, 1 the right one, 2 left, 3 upper, 4 and 5 the shoulders, 6 and 7 the triggers */
  button: number;
  /** What it does, in one or two short words */
  name: Text;
  /** It is held, like a shield. A thumb between two such neighbours presses both. */
  hold?: boolean;
}
/**
 * What the right half of a phone looks like that is a controller. On the left there is always a stick, wherever the thumb lands, and
 * above are small ones for menus: 0 to choose, 1 to go back, 9 for the menu.
 */
export interface PadLayout {
  /** From below, so the first row is the one next to the thumb, and the largest: what is needed most */
  rows: PadButton[][];
  /** A second stick below the rows, with what it does ("Aim and shoot"). true: "Look around". Then there is less room for buttons. */
  look?: true | Text;
}

/** couchgame.json, next to the page of the game */
export interface Description {
  contract: number;
  /** Small letters, digits and dashes. Stays the same for ever. */
  id: string;
  name: Text;
  /** One short sentence */
  about: Text;
  /** SVG or PNG, relative to couchgame.json */
  icon: string;
  players: { min: number; max: number };
  modes: {
    couch?: { inputs: Input[] };
    /** perDevice: so many people can share one device, 1 if it is left out */
    own?: {
      inputs: Input[];
      perDevice: number;
      /**
       * Both at once: in the mode `couch` whoever has no picture for all in front of them gets the role `own`, with everything on
       * one page, while the others have `screen` and `phone`. Needs `couch`, and a server. Then nobody is asked for the mode.
       */
      mixed?: boolean;
    };
  };
  /** How long one match usually takes */
  minutes: number;
  /** For phones that are controllers. Left out: the usual buttons with their letters. */
  pad?: PadLayout;
}

export interface Person {
  /** Only within this visit */
  id: string;
  name: string;
  /** Like #2463d6, different for everybody */
  color: string;
  /** Which figure, for games that draw them on their own */
  figure: string;
  /** The same figure as a data: address, for an <img> */
  picture: string;
  /** false: their device sleeps or their controller is gone. Do not wait for them for long. */
  here: boolean;
  /**
   * true: they are still choosing their figure on the phone that will be their controller, so nothing can come from them yet, and
   * `figure` and `picture` may change. Left out otherwise, also as soon as they are done: that is a new `group`.
   */
  choosing?: true;
}

/** Everybody who is in the game, never more than `players.max`. Whoever is not in the list any more has left. */
export interface Group {
  /** Goes up with every change. If two devices tell a server different things, the higher one is right. */
  revision: number;
  /** Decides for all, for example to go on without waiting. Can change during the visit. */
  host: string;
  people: Person[];
}

/** Somebody who sits at this device */
export interface Seat {
  person: string;
  /** Secret, the same on every device of this person for the whole visit: with it they get back what is theirs */
  key: string;
  input: Input;
  /**
   * For a controller: its index in navigator.getGamepads(), or null if its buttons come as `pad` messages. That is a phone, or a real
   * controller that only the lobby can read, and then there is a `padId`: realPad() tells them apart.
   */
  pad?: number | null;
  /**
   * For a real controller: its `id` in navigator.getGamepads(), as the lobby sees it. In a frame a browser only shows a controller once
   * a button was pressed there, and until then this says which buttons to draw. With a number it is left out if it is not known. With
   * `pad: null` it is always there for a real controller, and never for a phone.
   */
  padId?: string;
}
/** Whether they have a real controller in their hands, and no phone that is one. Its name is `padId`, and its buttons are drawn like those of any other. */
export const realPad = (seat: Pick<Seat, 'input' | 'pad' | 'padId'> | null | undefined): boolean => seat?.input === 'controller' && (typeof seat.pad === 'number' || seat.padId !== undefined);

/** How the group comes in. menu: into the main menu of the game. Others follow, only for games that say they can do them. */
export const ENTER = ['menu'] as const;
export type Enter = (typeof ENTER)[number];

export interface Start {
  t: 'start';
  /** Long and random. Whoever has it belongs to the group: the server of a game opens a room for it. */
  visit: string;
  enter: Enter;
  mode: Mode;
  role: Role;
  group: Group;
  /** Empty on a screen that everybody only looks at */
  seats: Seat[];
  /** Of this device. On a `screen` it is the same as `shared`. */
  language: string;
  /** For whatever several people read or write for each other, like questions */
  shared: string;
}

/** What the lobby says to a game */
export type LobbyMessage =
  | Start
  /** Somebody came, left, sleeps or is back, another host, another input */
  | { t: 'group'; group: Group; seats: Seat[] }
  /** Something of the lobby lies over the game on this device */
  | { t: 'pause'; on: boolean }
  /** All of a controller with `pad: null`, in the order of the standard Gamepad. Both lists are empty while a real one is unplugged. */
  | { t: 'pad'; person: string; buttons: number[]; axes: number[] }
  | { t: 'ping' };

/** Of one match that was played to its end */
export interface Result {
  /** An id of this match, the same from every device, another one for every match. The same one again does not count. */
  match: string;
  /** Everybody together against the game: then all have the same points, and all have won or nobody */
  together: boolean;
  /** Rounds that were counted. A person has at most ROUND_POINTS for each of them. */
  rounds: number;
  /** By the id of the person, more is better. Whoever has left may be in it. Empty if the game has no points. */
  points: Record<string, number>;
  /** Ids. Several if they are equal, empty if nobody has won. */
  winners: string[];
}

/** everybody: only the host or a screen can decide that. From anybody else it means the same as me. */
export const LEAVING = ['me', 'everybody'] as const;
export type Leaving = (typeof LEAVING)[number];

/** What a game says to the lobby */
export type GameMessage =
  /** The page listens. Again after every reload. connect() sends it. */
  | { t: 'hello'; contract: number }
  /** There is something to see, the lobby takes its curtain away */
  | { t: 'ready' }
  /** After every match, as often as they like. Every device may say it, the first one counts. The game goes on. */
  | ({ t: 'result' } & Result)
  /** Whoever is at this device wants back to the lobby. who: the game has asked them already. Left out, or unknown here: the lobby asks. */
  | { t: 'leave'; who?: Leaving }
  /** The key that hides the code of the lobby was pressed in the game, or brings it back. connect() sends it. */
  | { t: 'code' }
  /** Whether a match is running. Off in the menu and after a match: then nothing is lost, and the lobby lets people go without a question. A game that never says it always counts as running. */
  | { t: 'playing'; on: boolean }
  /** Answer to ping. connect() sends it. */
  | { t: 'pong' };

/** What really goes through postMessage: the name tells it from everything else that pages send each other */
export type Sent<M> = M & { couchgames: number };

// Checks

type Fields = Record<string, unknown>;

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWhole = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isBetween = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const isOne = <T extends string>(v: unknown, of: readonly T[]): v is T => of.includes(v as T);
const isLike = (v: unknown, form: RegExp): v is string => typeof v === 'string' && form.test(v);
const isShort = (v: unknown, most: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= most;

const ID = /^[a-zA-Z0-9-]{1,40}$/, SECRET = /^[\w-]{16,100}$/, LANGUAGE = /^[a-z]{2}$/, COLOR = /^#[0-9a-f]{6}$/i, MATCH = /^[\w-]{1,100}$/;
const MOST_PEOPLE = 100;
/** Ids are keys of objects, so none may be called like what every object has already, for example `constructor` */
const isId = (v: unknown): v is string => isLike(v, ID) && !(v in Object.prototype);

/** All of a list, or null if one of them is wrong */
function all<T>(list: unknown, most: number, check: (v: unknown) => T | null): T[] | null {
  if (!Array.isArray(list) || list.length > most) return null;
  const out: T[] = [];
  for (const v of list as unknown[]) {
    const ok = check(v);
    if (ok === null) return null;
    out.push(ok);
  }
  return out;
}

function person(v: unknown): Person | null {
  if (!isObject(v)) return null;
  const { id, name, color, figure, picture, here, choosing } = v;
  // Only data: addresses, so that no picture can ever be a request to somebody else
  if (!isId(id) || !isShort(name, 40) || !isLike(color, COLOR) || !isLike(figure, ID) || !isLike(picture, /^data:image\//) || typeof here !== 'boolean') return null;
  return { id, name, color, figure, picture, here, ...(choosing === true ? { choosing } : {}) };
}

function group(v: unknown): Group | null {
  if (!isObject(v) || !isWhole(v.revision, 0, Number.MAX_SAFE_INTEGER)) return null;
  const people = all(v.people, MOST_PEOPLE, person), ids = new Set(people?.map((p) => p.id));
  if (!people || ids.size !== people.length || typeof v.host !== 'string' || !ids.has(v.host)) return null;
  return { revision: v.revision, host: v.host, people };
}

function seat(v: unknown): Seat | null {
  if (!isObject(v) || !isId(v.person) || !isLike(v.key, SECRET) || !isOne(v.input, INPUTS)) return null;
  const out: Seat = { person: v.person, key: v.key, input: v.input };
  if (v.input !== 'controller') return out;
  if (v.pad !== null && !isWhole(v.pad, 0, 63)) return null;
  // Only there to be read: a lobby that says nonsense here is no reason to refuse the seat
  return { ...out, pad: v.pad, ...(isShort(v.padId, 200) ? { padId: v.padId } : {}) };
}

/** Everybody at this device has to be in the group as well */
function situation(v: Fields): { group: Group; seats: Seat[] } | null {
  const g = group(v.group), seats = all(v.seats, MOST_PEOPLE, seat);
  if (!g || !seats || !seats.every((s) => g.people.some((p) => p.id === s.person))) return null;
  return { group: g, seats };
}

function start(v: Fields): Start | null {
  const now = situation(v), { visit, enter, mode, role, language, shared } = v;
  if (!now || !isLike(visit, SECRET) || !isOne(enter, ENTER) || !isOne(mode, ['couch', 'own']) || !isOne(role, mode === 'own' ? ['own'] : ['screen', 'phone', 'own'])) return null;
  if (!isLike(language, LANGUAGE) || !isLike(shared, LANGUAGE)) return null;
  return { t: 'start', visit, enter, mode, role, ...now, language, shared };
}

const FROM_LOBBY: { [T in LobbyMessage['t']]: (v: Fields) => Extract<LobbyMessage, { t: T }> | null } = {
  start,
  group: (v) => { const now = situation(v); return now && { t: 'group', ...now }; },
  pause: (v) => (typeof v.on === 'boolean' ? { t: 'pause', on: v.on } : null),
  pad: (v) => {
    const buttons = all(v.buttons, 32, (b) => (isBetween(b, 0, 1) ? b : null)), axes = all(v.axes, 8, (a) => (isBetween(a, -1, 1) ? a : null));
    return isId(v.person) && buttons && axes ? { t: 'pad', person: v.person, buttons, axes } : null;
  },
  ping: () => ({ t: 'ping' }),
};

/** What is wrong with a result, in words for whoever writes the game. Empty if it is fine. */
export function problemsOfResult(v: unknown): string[] {
  if (!isObject(v)) return ['the result has to be an object'];
  const problems: string[] = [];
  if (!isLike(v.match, MATCH)) problems.push('match has to be an id of up to 100 letters, digits, dashes and underscores');
  if (typeof v.together !== 'boolean') problems.push('together has to be true or false');
  if (!isWhole(v.rounds, 0, 1000)) problems.push('rounds has to be a whole number from 0 to 1000');
  if (!isObject(v.points)) return [...problems, 'points has to be an object with a number for every person'];
  const winners = all(v.winners, MOST_PEOPLE, (id) => (isId(id) ? id : null));
  if (!winners || new Set(winners).size !== winners.length) return [...problems, 'winners has to be a list with the ids of the people, each of them once'];
  const { points } = v, most = ROUND_POINTS * Number(v.rounds), values = Object.values(points), ids = Object.keys(points);
  if (!ids.every(isId) || values.length > MOST_PEOPLE) problems.push('points has to use the ids of the people');
  if (!values.every((p) => isBetween(p, 0, most))) problems.push(`points have to be between 0 and ${ROUND_POINTS} for each round, here ${most}`);
  if (v.together === true && new Set(values).size > 1) problems.push('points have to be the same for all if they played together');
  if (problems.length || !winners.length || !ids.length) return problems;
  if (!winners.every((id) => ids.includes(id))) return ['winners have to be in points as well'];
  if (v.together === true && winners.length < ids.length) problems.push('winners have to be all or nobody if they played together');
  // Places are made of the points, so both have to say the same
  const least = Math.min(...winners.map((id) => Number(points[id])));
  if (!values.every((p) => Number(p) <= least)) problems.push('nobody can have more points than a winner');
  return problems;
}

const FROM_GAME: { [T in GameMessage['t']]: (v: Fields) => Extract<GameMessage, { t: T }> | null } = {
  hello: (v) => (isWhole(v.contract, 1, 1000) ? { t: 'hello', contract: v.contract } : null),
  ready: () => ({ t: 'ready' }),
  result: (v) => {
    if (problemsOfResult(v).length) return null;
    const { match, together, rounds, points, winners } = v as unknown as Result;
    return { t: 'result', match, together, rounds, points: { ...points }, winners: winners.slice() };
  },
  leave: (v) => (isOne(v.who, LEAVING) ? { t: 'leave', who: v.who } : { t: 'leave' }),
  code: () => ({ t: 'code' }),
  playing: (v) => (typeof v.on === 'boolean' ? { t: 'playing', on: v.on } : null),
  pong: () => ({ t: 'pong' }),
};

function read<M>(data: unknown, table: Record<string, (v: Fields) => M | null>): M | null {
  if (!isObject(data) || !isWhole(data.couchgames, 1, 1000) || typeof data.t !== 'string') return null;
  // A kind that does not exist yet here is no mistake, it is from a newer page
  return Object.prototype.hasOwnProperty.call(table, data.t) ? table[data.t]!(data) : null;
}

/** null: not for us, wrong, or of a kind that this version does not know. Check origin and source of the event as well. */
export const fromLobby = (data: unknown): LobbyMessage | null => read<LobbyMessage>(data, FROM_LOBBY);
export const fromGame = (data: unknown): GameMessage | null => read<GameMessage>(data, FROM_GAME);

/** A text in the language of the device, in English if there is none */
export const pick = (text: Text, language: string): string => (Object.prototype.hasOwnProperty.call(text, language) ? text[language]! : text.en);

const PAD_ROWS = 4, PAD_WIDE = 3, PAD_NAME = 14, STICK_NAME = 20;
/** In English and German at least, no language longer than that */
function nameIn(v: unknown, most: number): Text | null {
  if (!isObject(v) || !isShort(v.en, most) || !isShort(v.de, most)) return null;
  const entries = Object.entries(v);
  return entries.every(([l, t]) => LANGUAGE.test(l) && isShort(t, most)) ? (Object.fromEntries(entries) as Text) : null;
}
function padButton(v: unknown): PadButton | null {
  if (!isObject(v) || !isWhole(v.button, 0, 16)) return null;
  const name = nameIn(v.name, PAD_NAME);
  return name && { button: v.button, name, ...(v.hold === true ? { hold: true } : {}) };
}
function padLayout(v: unknown): PadLayout | null {
  if (!isObject(v)) return null;
  const rows = all(v.rows, PAD_ROWS, (row) => { const list = all(row, PAD_WIDE, padButton); return list?.length ? list : null; });
  const buttons = rows?.flat().map((b) => b.button) ?? [];
  if (!rows?.length || new Set(buttons).size !== buttons.length) return null;
  // Anything else than a name or true is no second stick, a wrong name is said by checkDescription
  const look = v.look === true || nameIn(v.look, STICK_NAME);
  return { rows, ...(look ? { look } : {}) };
}

/** Checks couchgame.json. Either there is a description, or there are problems in words for whoever writes the game. */
export function checkDescription(json: unknown): { description: Description | null; problems: string[] } {
  if (!isObject(json)) return { description: null, problems: ['couchgame.json has to be an object'] };
  const problems: string[] = [];
  const need = (ok: boolean, problem: string): boolean => { if (!ok) problems.push(problem); return ok; };

  const text = (key: 'name' | 'about', most: number): Text => {
    const v = json[key], entries = isObject(v) ? Object.entries(v) : [];
    for (const language of ['en', 'de']) need(isObject(v) && isShort(v[language], most), `${key}.${language} is missing or longer than ${most} characters`);
    need(entries.every(([l, t]) => l === 'en' || l === 'de' || (LANGUAGE.test(l) && isShort(t, most))), `${key} has a further language without a code of two letters, or with more than ${most} characters`);
    return Object.fromEntries(entries) as Text;
  };
  const inputs = (mode: Mode, v: unknown): Input[] => {
    // Inputs that only a newer lobby knows are left out. The game can be played with the others.
    const known = isObject(v) && Array.isArray(v.inputs) ? INPUTS.filter((i) => (v.inputs as unknown[]).includes(i)) : [];
    need(known.length > 0, `modes.${mode}.inputs needs at least one of ${INPUTS.join(', ')}`);
    return known;
  };

  need(json.contract === CONTRACT, `contract has to be ${CONTRACT}`);
  need(isLike(json.id, /^[a-z][a-z0-9-]{0,39}$/) && isId(json.id), 'id has to be small letters, digits and dashes');
  const name = text('name', 30), about = text('about', 80);
  need(isLike(json.icon, /^(?!.*\.\.)\w[\w./-]*\.(svg|png)$/), 'icon has to be the path of an SVG or PNG next to couchgame.json');

  const players = isObject(json.players) ? json.players : {};
  need(isWhole(players.min, 1, MOST_PEOPLE) && isWhole(players.max, players.min, MOST_PEOPLE), 'players needs min and max, whole numbers from 1 on');

  const given = isObject(json.modes) ? json.modes : {}, modes: Description['modes'] = {};
  need('couch' in given || 'own' in given, 'modes needs couch, own or both');
  if ('couch' in given) {
    modes.couch = { inputs: inputs('couch', given.couch) };
    need(!modes.couch.inputs.includes('touch'), 'modes.couch cannot have touch: use phone for a view of their own, or controller, which a phone can be as well');
  }
  if ('own' in given) {
    const perDevice = isObject(given.own) && given.own.perDevice !== undefined ? given.own.perDevice : 1;
    const mixed = isObject(given.own) ? given.own.mixed : undefined;
    modes.own = { inputs: inputs('own', given.own), perDevice: perDevice as number, ...(mixed === true ? { mixed } : {}) };
    need(mixed === undefined || typeof mixed === 'boolean', 'modes.own.mixed has to be true or false');
    need(mixed !== true || !!modes.couch, 'modes.own.mixed needs modes.couch as well: some look at one screen, others have everything on their own device');
    need(isWhole(perDevice, 1, MOST_PEOPLE), 'modes.own.perDevice has to be a whole number from 1 on');
    need(!modes.own.inputs.includes('phone'), 'modes.own cannot have phone: it is a view next to the screen for all. Use touch.');
  }

  need(isWhole(json.minutes, 1, 600), 'minutes has to be a whole number from 1 on');
  const pad = json.pad === undefined ? null : padLayout(json.pad);
  need(json.pad === undefined || !!pad, `pad.rows needs 1 to ${PAD_ROWS} rows with 1 to ${PAD_WIDE} buttons each: "button" from 0 to 16, each of them once, and "name" in en and de with up to ${PAD_NAME} characters`);
  need(!pad || !isObject(json.pad) || !isObject(json.pad.look) || !!pad.look, `pad.look has to be true, or a name in en and de with up to ${STICK_NAME} characters`);
  if (problems.length) return { description: null, problems };
  const { contract, id, icon, minutes } = json as unknown as Description;
  return { description: { contract, id, name, about, icon, players: { min: players.min as number, max: players.max as number }, modes, minutes, ...(pad ? { pad } : {}) }, problems };
}
