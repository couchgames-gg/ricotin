# Look samples

Pictures to choose a look from. Nothing in here belongs to the game and nothing in the game reads it.

| Look | Made of |
| --- | --- |
| `a` Briefing | A folder of green card, sheets, loose slips. Selected is pulled out and has a paper clip, decided is stamped. |
| `b` Drawing board | A blueprint taped over the table. Every offer points at the part of the tank it changes, in red pencil. |
| `c` Map table | The table of the game itself: wooden counters, pennants, brass plates. A thread leads from the tank to what is selected. |

Every look has the pages `pick`, `setup`, `fight`, `pause`, `parts` and `phone`.

`c2` is the second round of the map table: the part of the tank that an improvement changes is seen on the real model. It has the
pages `pick`, `highlight`, `highlight-page`, `highlight-all`, `large`, `setup` and a moving picture.

## Files

- `content.js`: words and numbers, the same for all looks. `draw.js`: icons and flags.
- `<look>.css` starts with the colours, sizes and fonts of the look as variables, `<look>.js` has its pages.
- `states.mjs` finds the moment of a battle, `real.mjs` takes the pictures of the real game, `tanks.mjs` draws the tanks from the models of the game.
- `shoot.mjs` takes the pictures of the samples and reports text that is too small, too wide or outside, and buttons too small for a finger. `sheet.mjs` puts pictures together.

- `lit.js` has, for every improvement, the part of the model that belongs to it, the new piece and how the tank stands for it (`SHOW`). It adds two numbers to the one shader of the tanks. `lit.mjs` draws what `jobs2.mjs` lists, `moment.js` says what happens when in the moving picture, `film.mjs` makes it.

## What the lit part would cost in the game

Counted by three.js in these samples. The four tanks of `c2-pick` as they are: 100 draw calls and 107825 triangles, one picture of each.

| | Draw calls | Triangles | Shader programs |
| --- | --- | --- | --- |
| a, part in colour | none more | none more | none more, one number for each corner |
| b, outline | 6 more a tank here, 2 would be enough for one line around one geometry | 800 to 3800 more a tank | 1 more, and a stencil buffer |
| c and d, new piece | 9 more for all four | 3084 more for all four | none more |

Nothing has been measured on a phone or in Safari.

## Running it

All pictures and fonts lie in a folder outside of the repository, `$D`:

```
npx vite --port 5247                                  # the game, for real.mjs and tanks.mjs
node tools/look/states.mjs $D/states.json
node tools/look/real.mjs $D/assets $D/states.json pick table fight pick-phone table-phone today-pick today-setup
node tools/look/tanks.mjs $D/assets
node tools/look/shoot.mjs $D $D/out a-pick b-phone    # any of <look>-<page>
node tools/look/sheet.mjs out.png 1200 1 '#222' a.png b.png

node tools/look/jobs2.mjs $D/still.json still && node tools/look/lit.mjs $D/assets $D/still.json
node tools/look/jobs2.mjs $D/moving.json moving && node tools/look/lit.mjs $D/assets $D/moving.json
node tools/look/film.mjs $D $D/out
```

The head of each file says what else it takes. The browser draws with the processor, never with the graphics chip.

## Fonts

Not in the repository. All are under the SIL Open Font License 1.1 and come from npm as `@fontsource/<name>` 5.3.1; the `woff2` files named in `fonts.css` go to `$D/woff/`.

- Briefing: Courier Prime, Libre Franklin
- Drawing board: National Park, Barlow
- Map table: Vollkorn, Alegreya Sans
