# Ricotin: rules for agents

Read `README.md` first.

- `core/` has no dependencies and no DOM, except `draw.ts` (no longer used) and `sound.ts`.
- `scene/` is the picture, 3D with three.js, or none at all in most browser tests (`?blind`), both with the surface `AnyStage` (see `scene/make.ts`). `look/` has the models; `look.html` shows single parts. A canvas only has one kind of context: go on with `stage.element`.
- The state of a run is plain JSON. No clock and no `Math.random()` in the simulation: chance comes from the state.
- Balancing lives only in `core/content.ts`: tanks, improvements, the parts of a tank in the campaign, difficulties, bots. How they work is in `core/upgrades.ts`, `core/bot.ts` and `core/battle.ts`. Maps of the campaign are in `core/campaign/`; after a change there or in the numbers of the enemies: `npm run campaign`.
- Keep `Frame` and the public methods of `AnyStage` and `Sound` compatible.
- `sdk/` is a copy from Couchgames: never edit it, run `scripts/sdk.mjs`.
- In a lobby: names are textContent only, seats go by person id, a change of the group never ends a run, and a visit never writes the run of somebody playing alone.
- No `else if` chains: tables, `switch` or early returns. No emojis.
- `app/` is split by what it does (see README). What needs no DOM stays without it, so that it has unit tests. Every page works with mouse, keyboard or a controller alone, and several devices can choose at once.
- Visible texts only in `app/texts.ts`, in English and German.
- Old browsers: Safari 14 and Chrome 87 (no `roundRect`, no `Array.at`, no `structuredClone`).
- Never lose a running game. A reload brings it back in exactly the same state; what cannot be read is put aside, not overwritten.
- Everything can be done with a controller alone.
- Original content only: own names, characters, art, levels and music. Do not imitate an existing game.
- Keep `draw` fast (60 pictures a second at 1920 x 1080): paint what does not move once, not in every frame.
- Before a commit: `npm run types`, `npm test`, `npm run test:e2e`.
