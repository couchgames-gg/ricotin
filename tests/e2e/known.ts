/**
 * What the check of the surfaces finds here and may stay: docs/surfaces.md of Couchgames. Every one is for one element and one rule, with
 * its limit. `needed` names parts of the names of the tests that show it for certain: there an exception that nothing needs is a finding.
 */
import type { SurfaceException } from 'couchgames-sdk/playwright';

/**
 * How small letters may be. The game is written in 18 px on 720 lines, which are the usual 2.5 % of the height, and what is less
 * important in 13 to 16 px: how good a tank is, what a field is called. Nobody has to read those to play. On a phone it is the same,
 * with 16 px and down to 12.
 */
export const LETTERS = { screen: 1.8, phone: 12, laptop: 12 };
/** At a screen nobody taps: there are controllers, phones that are one, the keys and a mouse */
export const TARGETS = { screen: 30, phone: 44, laptop: 30 };

export interface Known extends SurfaceException { needed: readonly string[] }

/* The limits have some room: letters are wider on one computer than on another, and those on GitHub are wide ones. */

/** Decided: it is meant to be like this */
const DECIDED: readonly Known[] = [
  { rule: 'scrolls', at: '.box.setup', limit: 1800, reason: 'On a phone the cards stand below each other and are scrolled. The own one comes first, and the way on stays in sight.', needed: ['a phone of', 'on a phone'] },
  { rule: 'scrolls', at: '.box.title', limit: 220, reason: 'Below the last button there is only how it is played.', needed: ['a phone of'] },
  { rule: 'scrolls', at: '.box.end', limit: 240, reason: 'With everybody in the list of a battle the buttons below it are scrolled to. Nobody is in a hurry then.', needed: ['a phone of'] },
  { rule: 'scrolls', at: '.box.pause', limit: 230, reason: 'Only the last of seven buttons, on a small phone.', needed: ['a phone of'] },
  { rule: 'covered', at: '.box.setup .cards *, .box.setup .rules *', limit: 100, reason: 'What is scrolled goes below the row with the way on.', needed: ['a phone of', 'on a phone'] },
  { rule: 'two-targets', at: '.box.setup .cards button, .box.setup .rules button', limit: 49, reason: 'The same: the row with the way on lies over it, and takes the tap.', needed: ['a phone of', 'on a phone'] },
  { rule: 'small-text', at: '#thumbs .second', limit: 9.6, reason: 'The longest name of a weapon has to stay inside of the ring that shows how far it has loaded.', needed: ['a phone of'] },
];

/** Real, but a repair would change how something looks, and that is not decided yet */
const FAULTS: readonly Known[] = [
  { rule: 'cut-off', at: '.box.pick .mt-other em', limit: 90, reason: 'What the others have built, in one line on a small phone: the beginning of their name is enough, and their colour is beside it.', needed: ['4 people, de, a phone of', '4 people, en, a phone of'] },
  { rule: 'scrolls', at: '.box.pick', limit: 70, reason: 'Below the own five parts there is only what the others have built, on a small phone held upright.', needed: ['a phone of'] },
  { rule: 'cut-off', at: '#hud .seat em', limit: 90, reason: 'The longest names do not fit into the line at the top. Their beginning is enough, and the colour is beside it.', needed: ['4 people, de at one screen: a battle', '4 people, en at one screen: a battle', '4 people, de, a phone of', '4 people, en, a phone of'] },
  { rule: 'cut-off', at: '#crew .seat em', limit: 90, reason: 'Eight of the longest names at once are longer than any screen is wide. The number is beside them, and names of up to eight letters are whole.', needed: ['8 people, de at one screen: a battle', '8 people, en at one screen: a battle'] },
  { rule: 'small-text', at: '.box.pick .cards.many *', limit: 1.5, reason: 'Eight people with three offers each fill the whole screen. Only where the letters are wide, like on GitHub, the texts need a line more and all of it gets a little smaller.', needed: [] },
];

export const KNOWN: readonly Known[] = [...DECIDED, ...FAULTS];
