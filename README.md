# Ricotin

Miniature tanks on a strategy table, one hit is enough. A top-down arena for one to four people in a campaign and up to eight in a battle, at one screen or on a device each: wooden blocks stop everything, stacks of small cubes can be blown away, ink stops tanks but not shells, shells bounce once, and your own can hit you. Twenty maps of our own, then mixed ones up to mission 100.

## Two modes

- **Campaign**: together against the computer, forty missions in four chapters, each with a boss at its end. After the last one every map comes again, mirrored and with more enemies. Easy: endless lives, a hit tank is back when the map is set up again. Medium: 3 lives with others, 5 alone, 5 at most; one more comes from every boss, and from the box of a supply tank for whoever is quick enough. Hard: one hit and that player is out for the rest of the run.
- **Battle**: 2 to 8 tanks in 2 to 4 teams under civil flags, people and bots (easy, normal, hard), round after round until one team has 3, 5 or 7 wins. Every round has another map: they are dealt like cards (`Battle.deck`), so none comes again before all others have been there, also from one battle to the next. A map that has been chosen stays for all rounds. The 24 maps are drawings in `core/arenas.ts`, each with its idea in one sentence above it; the head of the file says what a map must keep to, and `tests/arenas.test.ts` checks it. Who starts where is drawn anew every round (`draw()` in `core/battle.ts`): never the same neighbours twice in a row, and over a battle everybody has a neighbour, and of three teams the better places, equally often. After some time the field closes in: what is hatched red on the table destroys a tank.

Before either one there is a page on which everybody picks a tank on their own card, all at once. Between the rounds of a battle everybody picks one of three improvements in the same way. In the campaign everybody builds their tank further after missions 3, 6 and 9 of a chapter and after the first three bosses, see "The campaign". What was chosen last is remembered. The button that begins is held on the page of the tanks, because the same button has just taken one; everywhere else one press is enough. On a page that comes by itself, the improvements and the end, presses count after 0.8 seconds. After the last improvement a bar runs for a second (`PICK.linger`), and until it is full going back takes the choice back.

## Tanks, bots and improvements

The tanks differ in speed, turning, shells, reload and their second weapon: mines, and with improvements either a rocket and after that a guided missile, or a grenade launcher. A rocket flies straight and fast while the tank drives on, and after a short moment shoots on, and no shell stops it: what is thick, has a red nose and a long flame can only be dodged, a player's as well as an enemy's, while the thin steel darts of some enemies can be shot down; a guided missile is steered by its player, whose tank stands still meanwhile. A grenade flies over the walls: as long as the button is held a ring runs out along the gun, slowly first and then faster and faster, and where it is when the button is let go the grenade comes down. The launcher gets better in three stages (`LAUNCHER`): how far the ring runs, how wide the blast is and how long it loads, and the third one throws three at once. A campaign goes through them, battles have one of their own (`BATTLE_LAUNCHER`), and the guided missile of a campaign loads quicker as well (`GUIDED`); at the edge of the range the ring closes. Everybody sees the ring of one that is on its way fill until it lands (`GRENADE`, `throwOf()`; `lob()` in `core/world.ts` is for anybody who wants to fire one). One hit is enough for all of them; armour, an improvement, stops one hit on the front each round. All numbers are in `core/content.ts`: `TANKS`, `UPGRADES`, `PICK`, `DIFFICULTIES`, `RUN`, `BATTLE`, `BOTS`. `ratingsOf()` there turns a build into the five bars of the cards. `core/upgrades.ts` deals out the offers, `core/bot.ts`, `core/tactics.ts`, `core/rocket-bot.ts` and `core/launcher-bot.ts` steer the bots, `core/arenas.ts` has the maps of the battles.

**On trial: three other ways to have the shield** (`SHIELD_WAYS`), chosen before a game or in its pause, for the whole table: steered like a tank, front and back, on the turret. Everybody then has a shield from the start, new in every mission and round, and armour is not offered; in the campaign the part "hull" goes on from there. All of the rule is in `core/shield.ts`, its numbers are `SHIELD` in `core/content.ts`; a world without `shield` in it is as it always was. To take one out again, begin at `SHIELD_WAYS` and follow what no longer compiles: `roll()` in `core/world.ts` steers, `core/tactics.ts` is what bots make of it, `armour()` in `look/marks.ts` draws it.

## The campaign

- **Maps** are drawings in `core/campaign/`, a file for each chapter. The head of `core/campaign/index.ts` has all the signs and what a map must keep to, `tests/maps.test.ts` checks it. There are two camps: `S` for the first two players, `Z` for the third and the fourth, and no enemy has a free line to either. `more` adds enemies with more players: `two` from the second player on, then `three` and `four`. A mission without a drawing takes a map from the old plans in `core/levels.ts`. Titles are `missions` in `app/texts.ts`.
- **Enemies** on drawn maps wait at a post until they see somebody or hear a blast. From mission 6 on nobody waits for ever: one group after the other leaves its post on its own (`out` in `WITS`: 12 seconds in mission 6, 3 in mission 20), sooner after the first shot of a player. Whoever has nobody in sight drives to where somebody was last seen or heard, otherwise right to the people (`chase()` in `core/mind.ts`, `PUSH`). `first` in `WITS` is how long the first shot at somebody new takes, and for the first two seconds nobody shoots. `tests/push.test.ts` finds by name who stands around, and plays people who never leave their camp: they have to lose. What the shield, the rocketeer, the supply tank, the kite (a guided missile) and the toad (grenades over walls, to where one of its own has just seen somebody) do is in `core/foes.ts`, the four bosses are in `core/bosses.ts`, all numbers in `KINDS`, `POST`, `BOSSES`, `BOX`, `KITE` and `TOAD` of `core/content.ts`. `WITS` there says what they see and how fast they notice, dodge, drive, turn and shoot, how much they weave, go around cover and call each other, rising evenly mission by mission; `CROWD` puts them further ahead for every player on top, and further still from mission 19 on, when built-up tanks cover each other (on easy only a part of that, `crowd` in `DIFFICULTIES`), and `ahead` in `DIFFICULTIES` for the difficulty. Every kind has its time, `tests/maps.test.ts` holds that; whether a kind shoots off walls is its own `aim.walls` in `KINDS`. **They work together**, more with every mission (`team` in `WITS`, the numbers in `TEAM`, all of it in `core/mind.ts`): not all at the same person (`foeFor()`), others come around while one keeps somebody busy (`stepsTo()`), at the last corner they wait for each other (`holds()`), with an empty gun they go behind something to load (`cover()`), and they come right at somebody who steers a missile, has just fired everything or is the last one (`weak()`). The **mole** has no gun: it lays mines in narrow places on the way of the people, or comes up close, leaves one that ticks and is off (`MOLE`). Its mines wait for people only. The **cracker** drives right at somebody, glows and ticks faster the closer it is, stops and blows up (`CRACKER`, `burning()` in `core/frame.ts`); whoever drives off while its fuse burns is out of its reach, whoever shoots it in time takes those around it along. `tests/minds.test.ts` holds all of that. Whatever a boss is about to do is announced with a red ring or line. Each boss has three phases by the hits it has taken; `PHASES` says what it does beside its gun in each of them: rockets that come down on everybody (rings show where, `SKY`), side guns at others, a guided missile, mines that it throws. `boss` in `DIFFICULTIES` and `CROWD` is how quick it is with all that.
- **A lost try** begins afresh: all enemies, all hits of a boss, cubes, mines and doors. Only the life of a supply tank is there once.
- **The end**: once mission 40 is won, the tanks of everybody drive a lap on the empty table past a flag for every mission and fire a salute, then the medals come (phase `finale` in `core/run.ts`, the rules in `core/finale.ts`, the numbers in `FINALE`, the picture in `look/finale.ts`). `deeds` of a run counts what the medals are for. From there it is on without an end, or that was it: `after()`. Whoever wins has that tank in silver (easy), gold (medium) or night (hard) from then on, chosen on the page of the tanks (`app/coats.ts`). That stays with the device, because a person of a lobby is somebody new every evening.
- **After mission 40** it says "Endless 1" and so on (`endlessAt()`), and the maps of the later chapters come again, mirrored, with more and nastier enemies: `again()` in `core/levels.ts`, `ENDLESS_RUN` and `LATE` in `core/content.ts`.
- **A tank is built up part by part**, and nothing comes by chance: tracks, gun, loader, second weapon and hull have three stages each, in bronze, silver and titanium, which makes fifteen for the fifteen choices of forty missions. A tank begins with two shells at once, a longer wait between two shots than in a battle and mines (`startOf()` in `core/content.ts`), and the heaviest one with the first stage of its loader. What every stage does is `STAGES` and `PLATES` there, and `built()` makes a tank out of its parts, so a run only has to keep these. The second weapon has two ways, rocket, guided missile and a battery of them, or launcher, larger launcher and three grenades; whoever has begun one stays on it. Third stages open with the first boss (`MASTER`, `shutBy()`). Whoever comes later, and every run that was saved before there were parts, has the choices that are missing all at once (`choicesBy()`, `renew()` in `core/run.ts`). Time for it is `BUILDING`.
- **The page for it** is `app/build.ts`: the own tank with what the stage that one is on would look like, the number before and after, and what the others have built. R3, or R on the keyboard, shows all three stages of a part. It is for up to four people, as the campaign is.
- **The picture of the parts** is `look/shape-built.ts`, the metals are in `look/dress.ts`. In a mission they are drawn larger than on the page and with a dark line around them (`BOLD`, `LINE`), otherwise nobody sees them from above; what can be hit stays as it is.
- **Measuring**: `npm run campaign -- --to 10 --players 2 --runs 40` lets stand-ins play and says for every mission how often one try is won, how long it takes and what destroys the players, and where whole runs end. `--hands pair` is the yardstick for medium: `PAIR` in `core/demo.ts` play to win, as two people do who have been there since the beginning. Their first run is meant to end somewhere between missions 20 and 30, and to get past 40 takes them several. Without it `CREW` plays, who know the game and are not that quick and end somewhere between 11 and 18. `--runs-only` leaves out the single tries, `--workers 3` holds it to so many threads, `--difficulty easy` never ends a run, so there the share of tries won counts. `--grown` gives everybody the parts that one has by then, and `--build` says how they build: `sensible` if missing, `spread`, everything into one part first such as `hull`, or `none` (`BUILDS` in `tools/campaign/play.ts`). The stand-ins lay mines and throw grenades, but fire rockets only at cubes in their way, so those are worth more than the numbers say. `--only 10,20,30,40 --grown` plays single tries at the bosses: on medium about 50, 42, 37 and 32 of a hundred are meant to be won, in this order and with any number of people. `CREWED` in `core/content.ts` is what moves that, for each boss and number of people. `--hands stick` and `--hands average` are the older stand-ins. `--duels` lets the same hands fight every kind alone on an open field, 200 tries each, and prints the share of tries won as a yardstick for the kinds.

## Controls

| | Keyboard and mouse | Controller | Touch |
|---|---|---|---|
| Take a seat | click beside the buttons, or Space | the lower button or Start | tap beside the buttons |
| Drive | WASD | left stick or d-pad | stick under the left thumb |
| Aim | mouse or arrow keys | right stick | stick under the right thumb, or drag on a button |
| Shoot, hold to keep shooting | left click, Space or J | RT or A (by place: the lower button) | the fire button: a short tap is one shot |
| Second weapon (mine, rocket, guided missile or grenade; held longer, the grenade goes further) | right click, left Alt, V or K | LT or X (by place: the left button) | the button beside fire |
| Pause | Esc or P | Start | the button at the top right |
| Menus | click; arrow keys or WASD, then Enter, Space or J | d-pad or stick, by place on every controller: the lower button confirms, the left one goes back. The right one does what people are used to, on Nintendo it confirms and elsewhere it goes back | tap |
| Fullscreen | F, or the button in the title and the pause menu | the same button, but see below | the button in the title and the pause menu |
| Sound on or off | M | in the pause menu | in the pause menu |

With the shield "Like a tank" driving is different: up goes ahead, down back, left and right turn the tank, on the spot as well, and as far as the stick is pushed. While nothing aims, the gun looks ahead.

Mouse and arrow keys both aim, whatever was used last counts. Every new run starts with the keys until the mouse is moved or clicked, and a small bump does not count. While nothing aims, the tank aims where it drives. The cursor shows while the mouse aims. A controller rumbles when its tank is hit.

In Chrome and Edge `Esc` opens the menu in fullscreen as well, holding it leaves fullscreen. In other browsers it leaves right away, and a running game pauses. Browsers only open fullscreen after a click or a key, so the button cannot do it from a controller alone: the page then says so. Leaving works with a controller.

In the menus the first one at the table goes over every button, the others move on their own card. While a guided missile flies, the mouse aims from the missile and a stick gives its direction.

The controls for the thumbs appear with the first touch and go away when a key, the mouse or a controller is used. Both sticks appear where the thumb lands, in the left and the right half. Aiming never shoots; an aim that was given stays, so: aim, let go, tap fire. The keyboard and the touch screen share one seat, further players join with controllers. In a visit of a lobby there are no touch controls yet.

A campaign and a battle are saved while you play, each on its own. After a reload or a closed tab the game comes back paused, exactly where it was. A controller that is unplugged pauses the game; any controller can take its tank. Going on without enough devices takes the spare tanks off the table until somebody claims them again, from the next placement on.

After a reload a browser may count the controllers in another order. So the kind of every controller is kept with the game (`app/sorting.ts`): the only one of its kind is recognised, and whoever is the only one with a controller just presses. People whose controllers are alike are asked one after the other before the game goes on. "Sort the controllers" in the pause asks everybody anew. In a visit the lobby does this.

The picture is 3D and needs WebGL 2. The pause menu can show the frame rate. `?blind` in the address leaves the picture out, for the browser tests.

The texts are English or German, after the language of the browser.

## Development

```
npm install
npm run dev        # http://localhost:5230
npm run types      # tsc --noEmit
npm test           # unit tests of the simulation
npm run test:e2e   # browser tests with the installed Chrome, on port 5330
npm run look       # does anything in the picture jerk, jump or flicker? See "The picture is checked without drawing it"
npm run campaign   # how hard is each mission? See "The campaign"
npm run same       # do the rules still do the same as in origin/main?
npm run build
node scripts/shots.mjs <folder> 5 12 16   # pictures of running missions, needs npm run dev
```

In development, `?bot` lets the campaign play itself (nothing is saved), `?mission=12` starts there and `?seed=3` fixes chance.

## The picture is checked without drawing it

`tests/plays/` has short recorded games, one of them with eight people, two with another way to have the shield, and three on maps made for it with everything that only the campaign has (`DRAWINGS` in `tools/check/setups.ts`). `npm run look` plays them at 60, 75, 144 and 165 pictures a second with the real code of `scene/` and `look/`, in Node: only the renderer of three.js is replaced by one that draws nothing. After every picture it reads where the tanks, shells, mines and loose pieces have been put, and reports what jumps, shakes, or comes and goes without a reason. `tests/steady.test.ts` does the same in `npm test`.

- **Something is reported.** It names the thing, the step, and the command that shows its way in numbers. Repair it, or, if it is meant to be so, declare it in `tools/check/fine.ts`: for one event, with a reason and a limit just above what is there. What is wrong and known is in the same file under `KNOWN`; whoever repairs it takes the row out.
- **The rules were changed on purpose.** The recordings have what was pressed and go on by themselves with other rules. If `npm run look` then says that something was not seen any more, make them anew: `node tools/check.mjs --record`, with their names after it for some of them only. For a change that is not meant to change the rules, `npm run same` names the first step at which anything differs.
- **Something new is drawn.** `tools/check/lens.ts` says what is looked at and what it is called. Smoke, sparks and the page around the picture are not looked at.
- **A new recording** belongs into the list in `tools/check/adapter.ts`, a test fails as long as one in `tests/plays/` is not in it.

`tools/check/` is only for this, nothing of it is in the page or the server.

## The menus are checked as well

`tests/e2e/surface.spec.ts` looks at every page with the check of `couchgames-sdk/playwright` ([surfaces.md](https://github.com/couchgames-gg/couchgames/blob/main/docs/surfaces.md)): text that is cut off, buttons that lie on each other, things outside of the picture, letters that are too small or too pale. On a screen at 1280 x 720 to 3840 x 2160, on a phone at 360 x 560 and 560 x 360, in English and German, with the most people and the longest names. The games it shows are made in `tests/e2e/fullest.ts`, nobody has to play until a page comes up.

- **A new page** gets a `look()` there, at its fullest.
- **What is found and may stay** is in `tests/e2e/known.ts`, each with a limit and a reason. How small letters may be is there, too.
- **To see the pages:** `SHOTS=<folder> npx playwright test surface.spec.ts`, and with `SHOTS_3D=1` as well the table and the tanks are in the pictures.

## Structure

- `core/`: the game without any dependencies. `world.ts` one map, `mind.ts` the enemies, `foes.ts` and `bosses.ts` the special ones, `run.ts` missions and lives, `campaign/` the drawn maps, `levels.ts` what is made of them and the old plans, `content.ts` all balancing, `battle.ts`, `bot.ts`, `tactics.ts` and `arenas.ts` the battles, `roster.ts` which tanks and teams there are, `frame.ts` what is needed to draw one moment, `demo.ts` a player for the title and tests. `sound.ts` plays it; there are no picture or sound files.
- `look/`: the models and textures, made in code: `shape*.ts` and `dress*.ts` the tanks, `tanks.ts` and `marks.ts` what moves them and what is around the players, `flags.ts` the flags of the teams, `closing.ts` the closing field, `plain.ts` what the page needs as well (no three.js), `setting-table*.ts` the strategy table, `land.ts` which country its paper map shows (below), `effects*.ts` shells, mines and what stays on the map. `setting-kit*.ts` is a second look that only `look.html` shows. With `npm run dev`, `look.html?view=show&tank=tiger` shows single parts of the models, and `parts.html` shows all parts of the map-table menus in every state (`?lang=de` or `?lang=en`).
- `scene/`: the picture: `make.ts` makes it, `stage.ts` puts the parts of `look/` together with three.js (the only dependency of the game, loaded when it is needed), `camera.ts` is the fixed view, `blind.ts` no picture, for the tests. `core/draw.ts` is the picture of the former game and no longer used.
- `app/`: the page. `main.ts` is what runs in every picture, `session.ts` the course of things (start, keep, go on, seats, the visit), `menus.ts` what devices do in the menus, `screens.ts`, `setup.ts`, `pick.ts` and `hud.ts` what is shown, `setup-model.ts`, `game.ts`, `values.ts`, `store.ts` and `visit.ts` what can be tested without a browser; texts in `texts.ts`.
- `tests/`: unit tests; `tests/plays/` recorded games; `tests/saves/` runs saved by older versions, they have to go on; `tests/e2e/` browser tests.
- `tools/campaign/`: measures the campaign, see above.
- `tools/check/`: looks at the picture without drawing it, see above.

## The paper maps

Every mission and every map of a battle has a paper map of its own on the table. `look/land.ts` says what is on it, only from the number of the mission or the name of the map and from its walls and its ink, so everybody online and every kept game sees the same one. Cubes do not count, they can be gone when somebody comes in.

- **A chapter is a region** (`regionOf()` in `look/plain.ts`): farmland, river country, mountains in winter, a port. Endless missions go through them again. Which region a map of a battle has stands in `ARENA_REGION`. Colour is not all that tells them apart: fields have straight edges, the river country has arms and reeds, the mountains lines of height, the port its blocks.
- **It fits what stands there:** roads take the passages, a lake lies around the ink, houses stand at the blocks, the land rises below them.
- **It is only paper.** Water one can drive across is paler than a lake around ink and has no hard shore. `tests/e2e/land.spec.ts` draws all 64 maps and measures how far tanks, shells, mines and rings are from the ground, also for somebody who mixes up red and green. Colours are in `PAPER` in `look/setting-table-map.ts`: after a change of them, that test decides.
- **No pause:** the next map is drawn piece by piece while the page between two missions is up (`look/setting-table-sheets.ts`), and a new try has the same one. Only the next map of a battle and endless missions cannot be known before: those are drawn at once when their card comes up.

## In the Couchgames lobby

Ricotin is a page of its own for the platform of Couchgames: opened in the frame of a lobby it is a visit as its contract describes. One screen for all with controllers (phones as controllers included) and keyboard, or a device each, 1 to 8 people. Both modes can be played; everybody has a tank with the name and colour of the lobby, and bots fill up a battle. The games of a visit are kept under the visit id, apart from those of somebody playing alone, for the last three visits. Who comes plays along when the tanks are set up next (in a battle with the next round, if there is room); who leaves gives their tank up (in a battle a bot takes it); the game pauses only when nobody is there. While a mission is running, a small button in the corner opens the menu with the way back to the lobby. In a frame the page shows its title while it waits for the lobby. 

**More than four people.** A battle has seats for eight, a campaign for four (`seatsOf()` in `app/setup-model.ts`). With more than four the title shows the campaign with the reason why it cannot be chosen, and one that was begun by fewer waits. Who comes into a running campaign on top looks on, is told why for as long as it lasts, and gets the seat of whoever leaves; the run waits when none of those who have a seat is there. In a battle with more than four everybody has a number as well as a colour: large at their tank, in the menus, and in the row at the bottom (`#crew`, `app/hud.ts`). Before a round and in its first moments the names stand beside the tanks (`app/names.ts`).

Every game that is played to its end is reported, see `resultOf()` and `battleResult()` in `app/visit.ts`; a campaign counts as won once mission 20 is cleared.

- `app/lobby.ts`: who plays with what. `app/visit.ts`: seats, result and kept runs, without DOM.
- `sdk/`: copied from Couchgames by `node scripts/sdk.mjs [path]`, never edited here; `--check` says whether it is up to date, `sdk/COMMIT` where it is from.

## From Rotbox

Taken from [Rotbox](../rotbox) (MIT), each file says at the top what was changed:

- copied unchanged: the audio mixer (`core/mixer.ts`);
- adapted: the random generator (`core/rng.ts`), collision and path finding on the grid (`core/map.ts`);
- adapted: keys and buttons (`app/controls.ts`), keyboard, mouse and controller reading (`app/input.ts`), playing by touch (`app/touch.ts`), recognising controllers (`app/pads.ts`, only its opening comment differs), moving through menus (`app/focus.ts`) and fullscreen (`app/fullscreen.ts`).

Everything else, including characters, maps, drawing and music, is our own.

## License

MIT, see `LICENSE`.
