# Ricotin: rules for agents

Read `README.md` first.

- `core/` has no dependencies and no DOM, except `draw.ts` and `sound.ts`. It is copied into Couchgames by `scripts/couch.mjs`.
- `scene/` is the 3D picture with three.js, with the public surface of `Stage` (see `scene/make.ts`). `lab.html` shows single parts of it. A canvas only has one kind of context: go on with `stage.element`.
- The state of a run is plain JSON. No clock and no `Math.random()` in the simulation: chance comes from the state.
- Balancing lives only in `core/content.ts`.
- Keep `Frame` and the public methods of `Stage` and `Sound` compatible.
- `sdk/` is a copy from Couchgames: never edit it, run `scripts/sdk.mjs`.
- In a lobby: names are textContent only, seats go by person id, a change of the group never ends a run, and a visit never writes the run of somebody playing alone.
- No `else if` chains: tables, `switch` or early returns. No emojis.
- Visible texts only in `app/texts.ts`, in English and German.
- Old browsers: Safari 14 and Chrome 87 (no `roundRect`, no `Array.at`, no `structuredClone`).
- Never lose a running game. A reload brings it back in exactly the same state; what cannot be read is put aside, not overwritten.
- Everything can be done with a controller alone.
- Original content only: own names, characters, art, levels and music. Do not imitate an existing game.
- Keep `Stage.draw` fast (below about 4 ms at 2560 x 1440): paint what does not move once, not in every frame.
- Before a commit: `npm run types`, `npm test`, `npm run test:e2e`.
