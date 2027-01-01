/** The side of the game: finds the lobby, and is told what happens there. */
import { CONTRACT, fromLobby, problemsOfResult, type GameMessage, type Group, type Leaving, type LobbyMessage, type Result, type Seat, type Sent, type Start } from './contract';
import { isCodeKey } from './frame';

/** Where the real lobby is. No other page is listened to, except on the computer of whoever writes a game. */
export const LOBBIES: readonly string[] = ['https://couchgames.maxkroner.de'];

/** For the page of a game that was opened directly: into the real lobby, with this game in front. So it needs no rooms, codes and phones of its own. */
export const lobbyLink = (game: string): string => `${LOBBIES[0]}/#play=${encodeURIComponent(game)}`;

type News = Exclude<LobbyMessage, { t: 'start' | 'ping' }>;
type Handler<T extends News['t']> = (message: Extract<News, { t: T }>) => void;

export interface Lobby {
  /** What the visit began with. After a reload it is the same one, with the group as it is now. */
  readonly start: Start;
  /** These three are always as they are now */
  readonly group: Group;
  readonly seats: readonly Seat[];
  readonly paused: boolean;
  /** Is called with every change from now on. Returns how to stop it. */
  on<T extends News['t']>(t: T, handler: Handler<T>): () => void;
  /** There is something to see */
  ready(): void;
  /** A match is over, the game goes on. Throws if the result breaks the rules, so that it is noticed while the game is written. */
  result(result: Result): void;
  /** Whoever is at this device wants back to the lobby. Without who the lobby asks whatever has to be asked. */
  leave(who?: Leaving): void;
  /** Whether a match is running. If you say so in your menu, nobody there is asked whether they really want to stop. */
  playing(on: boolean): void;
}

export interface ConnectOptions {
  /** Other lobbies than the real one */
  lobbies?: readonly string[];
  /** After so many milliseconds without an answer the game is on its own */
  wait?: number;
}

/** What is needed of a window, so that tests can bring their own */
export interface Page {
  readonly parent: unknown;
  readonly location: { readonly hostname: string };
  /** For the one key that belongs to the lobby. Without it that key does nothing in the game. */
  readonly document?: { addEventListener(type: 'keydown', listener: (e: KeyboardEvent) => void, capture: boolean): void };
  addEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
}
interface Target { postMessage(message: unknown, origin: string): void }

const isLocal = (hostname: string): boolean => hostname === 'localhost' || hostname === '127.0.0.1';

function isLobby(origin: string, page: Page, lobbies: readonly string[]): boolean {
  if (lobbies.includes(origin)) return true;
  if (!isLocal(page.location.hostname)) return false;
  try { return isLocal(new URL(origin).hostname); } catch { return false; }
}

/** The lobby, or null if there is none: then the game runs as it always does, with a menu of its own. */
export function connect({ lobbies = LOBBIES, wait = 10_000 }: ConnectOptions = {}, page: Page = window): Promise<Lobby | null> {
  if (page.parent === page) return Promise.resolve(null);
  const parent = page.parent as Target;

  return new Promise((resolve) => {
    let origin = '', first: Start | null = null, group: Group, seats: Seat[], paused = false;
    const handlers = new Set<{ t: string; handler: (m: News) => void }>();
    const send = (message: GameMessage, to = origin): void => parent.postMessage({ couchgames: CONTRACT, ...message } satisfies Sent<GameMessage>, to);

    const lobby = (start: Start): Lobby => ({
      start,
      get group() { return group; },
      get seats() { return seats; },
      get paused() { return paused; },
      on(t, handler) {
        const entry = { t, handler: handler as (m: News) => void };
        handlers.add(entry);
        return () => { handlers.delete(entry); };
      },
      ready: () => send({ t: 'ready' }),
      result: (result) => {
        const problems = problemsOfResult(result);
        if (problems.length) throw new Error(`Couchgames: ${problems.join('; ')}`);
        const { match, together, rounds, points, winners } = result;
        send({ t: 'result', match, together, rounds, points, winners });
      },
      leave: (who) => send(who ? { t: 'leave', who } : { t: 'leave' }),
      playing: (on) => send({ t: 'playing', on }),
    });

    /** Keeps what the lobby says. False if it is old or came twice. */
    const keep = (message: News): boolean => {
      switch (message.t) {
        case 'group':
          if (message.group.revision < group.revision) return false;
          ({ group, seats } = message);
          return true;
        case 'pause': {
          const changed = paused !== message.on;
          paused = message.on;
          return changed;
        }
        case 'pad': return true;
      }
    };

    const listen = (e: MessageEvent): void => {
      if (e.source !== parent || (first ? e.origin !== origin : !isLobby(e.origin, page, lobbies))) return;
      const message = fromLobby(e.data);
      if (!message) return;
      if (message.t === 'start') {
        if (first) return; // one page, one visit
        clearTimeout(timer);
        origin = e.origin;
        first = message;
        ({ group, seats } = message);
        // Keys only reach the page that has the focus, and that is the game. First of all, whatever the game does with its keys.
        page.document?.addEventListener('keydown', (key) => { if (isCodeKey(key)) send({ t: 'code' }); }, true);
        resolve(lobby(message));
        return;
      }
      if (!first) return;
      if (message.t === 'ping') { send({ t: 'pong' }); return; }
      if (!keep(message)) return;
      for (const h of Array.from(handlers)) if (h.t === message.t) h.handler(message);
    };

    const timer = setTimeout(() => { page.removeEventListener('message', listen); resolve(null); }, wait);
    page.addEventListener('message', listen);
    // To whoever is there: nothing in it is secret, and only the right one is listened to
    send({ t: 'hello', contract: CONTRACT }, '*');
  });
}
