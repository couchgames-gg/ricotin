# Ricotin

Wind-up tin beetles on a desk at night, one shot each. A top-down arena for one to four players at one screen: books block, sugar can be blown away, ink stops beetles but not shells, shells bounce once, and your own can hit you. Twenty desks of our own, then mixed ones up to mission 100.

## Controls

| | Keyboard and mouse | Controller |
|---|---|---|
| Take a seat | click beside the buttons, or Space | A (the right button on Nintendo controllers) or Start |
| Walk | WASD | left stick or d-pad |
| Aim | mouse or arrow keys | right stick |
| Shoot | left click, Space or J | RT or A (by place: the lower button) |
| Drop a mine | right click, left Alt, V or K | LT or X (by place: the left button) |
| Pause | Esc or P | Start |
| Menus | click; arrow keys or WASD, then Enter, Space or J | d-pad or stick, A to confirm, B to go back |
| Fullscreen | F, or the button in the title and the pause menu | the same button, but see below |
| Sound on or off | M | in the pause menu |

Mouse and arrow keys both aim, whatever was used last counts. Every new run starts with the keys until the mouse is moved or clicked, and a small bump does not count. While nothing aims, the beetle aims where it walks. The cursor shows while the mouse aims. A controller rumbles when its beetle is hit.

In Chrome and Edge `Esc` opens the menu in fullscreen as well, holding it leaves fullscreen. In other browsers it leaves right away, and a running game pauses. Browsers only open fullscreen after a click or a key, so the button cannot do it from a controller alone: the page then says so. Leaving works with a controller.

The run is saved while you play. After a reload or a closed tab it comes back paused, exactly where it was. A controller that is unplugged pauses the game; any controller can take its beetle. Going on without enough devices takes the spare beetles off the desk until somebody claims them again, from the next placement on.

The picture is 3D. Where the browser has no WebGL 2 with a graphics card it is flat by itself, and the pause menu switches between the two; the choice is remembered. `?flat` in the address forces the flat picture, `?3d` the other one.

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
- `scene/`: the 3D picture, made with three.js (the only dependency of the game, loaded when it is needed): `make.ts` picks 3D or flat, `stage.ts` has camera and light, `desk.ts`, `beetles.ts` and `effects.ts` the models. With `npm run dev`, `lab.html?part=beetles&mission=9&at=6&zoom=3` shows single parts.
- `app/`: the page of its own: title, seats, pause, saving, keyboard, mouse and controllers, menus, fullscreen, texts.
- `tests/`: unit tests; `tests/e2e/` browser tests.

## In Couchgames

Ricotin is also one of the games of [Couchgames](../couchgames), where the phones are the controllers and the TV shows the desk. `node scripts/couch.mjs [path]` copies `core/` into `games/ricotin/core/` there; `--check` only says whether the copy is up to date. The copy is never edited there. Rules around it (seats, thumbs, points), the views and their texts live in Couchgames. The TV uses `Stage` and `Sound`, so their public methods and the shape of `Frame` have to stay compatible.

## In the Couchgames lobby

Ricotin is also a game page for the new platform of Couchgames: opened in the frame of a lobby it is a visit as its contract describes. Couch only, one screen, controllers (phones as controllers included) and keyboard, 1 to 4 people, static files. Everybody has a beetle with the name and colour of the lobby. The run of a visit is kept under the visit id, apart from the run of somebody playing alone, for the last three visits. Who comes plays along when the beetles are set up next; who leaves gives their beetle up; the game pauses only when nobody is there. Every run that is played to its end is reported, see `resultOf()` in `app/visit.ts`.

- `app/lobby.ts`: who plays with what. `app/visit.ts`: seats, result and kept runs, without DOM.
- `sdk/`: copied from Couchgames by `node scripts/sdk.mjs [path]`, never edited here; `--check` says whether it is up to date, `sdk/COMMIT` where it is from.

## From Rotbox

Taken from [Rotbox](../rotbox) (MIT), each file says at the top what was changed:

- copied unchanged: the audio mixer (`core/mixer.ts`);
- adapted: the random generator (`core/rng.ts`), collision and path finding on the grid (`core/map.ts`);
- adapted: keys and buttons (`app/controls.ts`), keyboard, mouse and controller reading (`app/input.ts`), recognising controllers (`app/pads.ts`, only its opening comment differs), moving through menus (`app/focus.ts`) and fullscreen (`app/fullscreen.ts`).

Everything else, including characters, desks, drawing and music, is our own.

## License

MIT, see `LICENSE`.
