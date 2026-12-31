/**
 * Showcase of every map-table UI part in every state: wooden tiles, buttons, brass plates, pennants, pins, key caps,
 * score pegboard, rating board, player status tags, notice banner, felt tray, icons, colours and typography.
 */
import './look.css';
import './parts-page.css';
import { UPGRADES, type UpgradeId } from '../core/content';
import { fit, h } from './dom';
import { icon } from './icons';
import { brass, emptySlot, feltTray, initLook, keyCap, noticeBanner, pegs, pennant, pin, playerTag, plinth, ratingBoard, watchPlate } from './parts';
import { setLanguage, TANK_NAMES, t } from './texts';

const lang = new URLSearchParams(location.search).get('lang');
if (lang) setLanguage(lang);
initLook();

const BLUE = '#2b7de9', ORANGE = '#ff8c24', YELLOW = '#f7d348', PINK = '#df4599';
const p = t.parts;

function section(title: string, ...body: (Node | string)[]): HTMLElement {
  return h('section', 'parts-section', h('h2', '', title), ...body);
}

function btnRow(main: boolean): HTMLElement {
  const states = [
    { css: '', label: p.states.rest, pinned: false, disabled: false },
    { css: 'at', label: p.states.selected, pinned: true, disabled: false },
    { css: 'down', label: p.states.pressed, pinned: false, disabled: false },
    { css: 'off', label: p.states.disabled, pinned: false, disabled: true },
  ] as const;
  return h('div', 'parts-row', ...states.map((st) => {
    const b = h('button', `mt-tile mt-btn${main ? ' mt-main' : ''}${st.css ? ` ${st.css}` : ''}`,
      main ? t.start : t.back,
      st.pinned ? pin(BLUE) : null);
    b.type = 'button';
    if (st.pinned) b.style.setProperty('--seat', BLUE);
    if (st.disabled) b.disabled = true;
    return h('div', 'parts-item', b, h('small', '', st.label));
  }));
}

function sampleTile(id: UpgradeId, before: string, after: string, state: 'rest' | 'at' | 'down' | 'taken' | 'off', color: string): HTMLElement {
  const [title, line] = t.upgrades[id], what = t.upgradeWhat[id];
  const css = state === 'rest' ? 'mt-tile mt-offer' : `mt-tile mt-offer ${state}`;
  const change = h('div', 'mt-change', what ? h('small', 'mt-what', what) : null, h('span', '', before), icon('arrow'), h('b', '', after));
  const tile = h('div', css,
    h('div', 'mt-offer-body', icon(id), h('div', 'mt-offer-copy', h('strong', '', title), h('span', '', line))),
    change,
    state === 'at' || state === 'taken' ? pin(color) : null,
    state === 'taken' ? brass('mt-ready', icon('tick'), t.ready) : null);
  tile.style.setProperty('--seat', color);
  const cap = { rest: p.states.rest, at: p.states.selected, down: p.states.pressed, taken: p.states.taken, off: p.states.disabled }[state];
  return h('div', state === 'taken' ? 'parts-tile-wrap has-ready' : 'parts-tile-wrap', tile, h('small', 'parts-cap', cap));
}

const comma = document.documentElement.lang === 'de';
const dec = (s: string): string => (comma ? s.replace('.', ',') : s);

const col1 = h('div', 'parts-col',
  section(p.buttons, btnRow(true), btnRow(false), h('p', 'parts-err', t.problem.teams)),
  section(p.plates,
    h('div', 'parts-stack',
      h('div', 'parts-row', brass('mt-rim', t.roundWin(3, t.teams.germany)), brass('mt-ready', icon('tick'), t.ready)),
      h('div', 'parts-row', pegs([{ team: 'germany', wins: 2 }, { team: 'usa', wins: 1 }], 3, 'germany'), watchPlate(t.waits(14))),
    )),
  section(p.keys, h('div', 'parts-keys', keyCap('A'), keyCap(icon('on')), keyCap('Start'), keyCap(t.keys.space))),
  section(p.tags,
    h('div', 'parts-tags',
      playerTag(0, 'Max', BLUE, 5, { state: 'ready', text: t.rocketReady, icon: 'straight' }),
      playerTag(1, 'Felix', ORANGE, 4, { state: 'fly', text: t.guidedFlies, icon: 'rocket' }),
      playerTag(2, 'Jule', YELLOW, 3, { state: 'wait', text: t.rocketWaits(3), icon: 'straight', loaded: 0.62 }),
      playerTag(3, 'Ole', PINK, 2, { state: 'out', text: t.out }),
      noticeBanner(p.sampleClosing),
    )),
);

const col2 = h('div', 'parts-col',
  section(p.tiles,
    h('div', 'parts-tiles',
      sampleTile('drive', '2', dec('2.3'), 'rest', BLUE),
      sampleTile('magazine', '5', '6', 'at', BLUE),
      sampleTile('armour', t.no, t.front, 'down', ORANGE),
      sampleTile('bounce', '1', '2', 'taken', YELLOW),
      sampleTile('reload', dec('0.14 s'), dec('0.1 s'), 'off', PINK),
      emptySlot(390, 76, 2),
    )),
);

const trayKeep = h('button', 'mt-tile mt-btn mt-main at', t.keep, pin(BLUE));
trayKeep.type = 'button';
trayKeep.style.setProperty('--seat', BLUE);
const trayRestart = h('button', 'mt-tile mt-btn', t.restart);
trayRestart.type = 'button';

const swatches: [color: string, name: string][] = [
  ['#cdbd97', p.swatches.map], ['#efd8ab', p.swatches.wood], ['#dcae49', p.swatches.brass],
  ['#4d2412', p.swatches.frame], ['#1d3b31', p.swatches.felt],
];

const col3 = h('div', 'parts-col',
  feltTray(
    h('h2', '', t.sure),
    h('p', 'parts-tray-copy', p.sampleDialog),
    h('div', 'parts-tray-btns', trayKeep, trayRestart),
  ),
  h('div', 'parts-two-sub',
    section(p.pennants,
      h('div', 'parts-pennant-demo',
        h('div', 'parts-row', pennant(0, 'Max', BLUE), pennant(1, 'Felix', ORANGE)),
        plinth(TANK_NAMES.tiger, 'germany'),
      )),
    section(p.ratings,
      ratingBoard([
        { label: t.ratings.drive, value: 4 },
        { label: t.ratings.agility, value: 3 },
        { label: t.ratings.shell, value: 4 },
        { label: t.ratings.fire, value: 2 },
        { label: t.ratings.tricks, value: 3 },
      ])),
  ),
  section(p.icons,
    h('div', 'parts-icons', ...(Object.keys(UPGRADES) as UpgradeId[]).map((id) => h('span', 'parts-icon-chip', icon(id))))),
  section(p.colours,
    h('div', 'parts-swatches', ...swatches.map(([c, label]) => {
      const box = h('i');
      box.style.background = c;
      return h('div', 'parts-swatch', box, h('small', '', label));
    }))),
  section(p.type,
    h('div', 'parts-type',
      h('h1', '', 'Vollkorn 0123'),
      h('p', '', p.specimen),
      h('p', 'parts-sizes', '56  40  28  23  20'),
    )),
);

const root = document.getElementById('parts')!;
root.replaceChildren(
  h('header', 'parts-head', h('h1', '', p.title)),
  h('div', 'parts-grid', col1, col2, col3),
);
fit(root);
addEventListener('resize', () => fit(root));
if (document.fonts) void document.fonts.ready.then(() => fit(root));
