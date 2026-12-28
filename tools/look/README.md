# Look samples

Pictures to choose a look from. Nothing in here belongs to the game and nothing in the game reads it.

| Look | Made of |
| --- | --- |
| `a` Briefing | A folder of green card, sheets, loose slips. Selected is pulled out and has a paper clip, decided is stamped. |
| `b` Drawing board | A blueprint taped over the table. Every offer points at the part of the tank it changes, in red pencil. |
| `c` Map table | The table of the game itself: wooden counters, pennants, brass plates. A thread leads from the tank to what is selected. |

Every look has the pages `pick`, `setup`, `fight`, `pause`, `parts` and `phone`.

## Files

- `content.js`: words and numbers, the same for all looks. `draw.js`: icons and flags.
- `<look>.css` starts with the colours, sizes and fonts of the look as variables, `<look>.js` has its pages.
- `states.mjs` finds the moment of a battle, `real.mjs` takes the pictures of the real game, `tanks.mjs` draws the tanks from the models of the game.
- `shoot.mjs` takes the pictures of the samples and reports text that is too small, too wide or outside, and buttons too small for a finger. `sheet.mjs` puts pictures together.

## Running it

All pictures and fonts lie in a folder outside of the repository, `$D`:

```
npx vite --port 5247                                  # the game, for real.mjs and tanks.mjs
node tools/look/states.mjs $D/states.json
node tools/look/real.mjs $D/assets $D/states.json pick table fight pick-phone table-phone today-pick today-setup
node tools/look/tanks.mjs $D/assets
node tools/look/shoot.mjs $D $D/out a-pick b-phone    # any of <look>-<page>
node tools/look/sheet.mjs out.png 1200 1 '#222' a.png b.png
```

The head of each file says what else it takes. The browser draws with the processor, never with the graphics chip.

## Fonts

Not in the repository. All are under the SIL Open Font License 1.1 and come from npm as `@fontsource/<name>` 5.3.1; the `woff2` files named in `fonts.css` go to `$D/woff/`.

- Briefing: Courier Prime, Libre Franklin
- Drawing board: National Park, Barlow
- Map table: Vollkorn, Alegreya Sans
