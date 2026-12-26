# Ricotin

Wind-up tin beetles on a desk at night, one shot each. A top-down arena for one to four players at one screen: books block, sugar can be blown away, ink stops beetles but not shells, shells bounce once, and your own can hit you. Twenty desks of our own, then mixed ones up to mission 100.

## Controls

| | Keyboard and mouse | Controller |
|---|---|---|
| Take a seat | click beside the buttons | A |
| Drive | WASD or arrow keys | left stick or d-pad |
| Aim | mouse | right stick |
| Shoot | left click | right trigger (also A, right bumper) |
| Drop a mine | Space or right click | left trigger (also X, left bumper) |
| Pause | Esc or P | Start |
| Menus | click, or arrow keys and Enter | d-pad or stick, A, B for back |
| Sound on or off | M | in the pause menu |

The run is saved while you play. After a reload or a closed tab it comes back paused, exactly where it was. A controller that is unplugged pauses the game; any controller can take its beetle. Going on without enough devices takes the spare beetles off the desk until somebody claims them again, from the next placement on.

The texts are English or German, after the language of the browser.

## Development

```
npm install
npm run dev        # http://localhost:5230
npm run types      # tsc --noEmit
npm test           # unit tests of the simulation
npm run test:e2e   # browser tests with the installed Chrome, on port 5330
npm run build
node scripts/shots.mjs <folder> 5 12 16   # pictures of running missions, needs npm run dev
```

In development, `?bot` lets the game play itself (nothing is saved), `?mission=12` starts there and `?seed=3` fixes chance.

## Structure

- `core/`: the game without any dependencies. `world.ts` one desk, `mind.ts` the enemies, `run.ts` missions and lives, `levels.ts` the desks, `content.ts` all balancing, `frame.ts` what is needed to draw one moment, `demo.ts` a player for the title and tests. `draw.ts` and `sound.ts` paint and play it; there are no picture or sound files.
- `app/`: the page of its own: title, seats, pause, saving, keyboard, mouse and controllers, texts.
- `tests/`: unit tests; `tests/e2e/` browser tests.

## In Couchgames

Ricotin is also one of the games of [Couchgames](../couchgames), where the phones are the controllers and the TV shows the desk. `node scripts/couch.mjs [path]` copies `core/` into `games/ricotin/core/` there; `--check` only says whether the copy is up to date. The copy is never edited there. Rules around it (seats, thumbs, points), the views and their texts live in Couchgames. The TV uses `Stage` and `Sound`, so their public methods and the shape of `Frame` have to stay compatible.

## From Rotbox

Taken from [Rotbox](../rotbox) (MIT): the random generator (`core/rng.ts`), the audio mixer (`core/mixer.ts`), and collision and path finding on the grid (`core/map.ts`). Everything else, including characters, desks, drawing and music, is our own.

## License

MIT, see `LICENSE`.
