# Ricotin as a game of the Couchgames lobby

The contract is Couchgames' `docs/platform.md`. `couchgame.json` and `icon.svg` are in `public/`, the copy of the SDK is in `sdk/`.

## Try it here

```
node tests/e2e/lobby-serve.mjs        # pretended lobby on 5250, the game on 5251
```

Open <http://localhost:5250/>, tick one to four people, choose what each plays with and press "Open". Phone controllers get on-screen sticks and buttons; with a mouse only one of them can be held at a time. Another first port can be given as the argument.

`npm run test:e2e` includes `tests/e2e/lobby.spec.ts`. `E2E_PORT=5360 npm run test:e2e` uses other ports (the lobby is ten higher).

The pretended lobby works only with a game on localhost: a published page listens to `https://couchgames.maxkroner.de` and nobody else.

## Publish the page

`npm run build` writes static files to `dist/`. There is no server to run.

- **HTTPS**, and **an origin of its own**: never the origin of the lobby. The paths are relative, so a sub path works; pages that share an origin also share its storage.
- **Who may show it:** send `Content-Security-Policy: frame-ancestors https://couchgames.maxkroner.de`. Do not send `X-Frame-Options`, it cannot name another origin. The contract allows a host that sends neither, but then anybody can frame the page.
- **Caching:** `index.html`, `couchgame.json` and `icon.svg` with `Cache-Control: no-cache`. The files in `assets/` carry a hash in their name and may be kept for a year (`immutable`). Keep the old ones for a while after publishing: an open page loads parts of itself later.
- **The list of the lobby** keeps its own copy of the description and the icon, so a change in them counts once that list is updated.

## What the lobby still lacks

As of Couchgames `main` at 21ef978 (2026-12-27), step 5 of [R0gner/couchgames#26](https://github.com/R0gner/couchgames/issues/26) is not done, so no lobby can open this page yet:

- showing a game in a frame, with the curtain and "Try again" when `hello`, `ready` or `pong` does not come;
- turning a phone into a controller and sending its `pad` messages;
- a list with entries for games at other addresses, with the checked copy of description and icon;
- a Content Security Policy that allows the frame (`frame-src`);
- keeping `revision` over a restart;
- the trial on real devices ([#25](https://github.com/R0gner/couchgames/issues/25)): sleep, reload and controllers in a frame.

## Questions for Max about the contract

1. **Controllers:** is `seats[].pad` sure to be the same index inside the frame as in the lobby? Browsers show a controller to a page only after a button was pressed there.
2. **Phones that fall silent:** does the lobby send a last `pad` message with everything released when a phone sleeps or disconnects, or when something of the lobby covers the game? `here: false` only comes after some seconds, and until then a held stick goes on.
3. **Keyboard:** keys only reach a frame that has the focus. Does the lobby give it the focus when the curtain goes up and after its own menu closes?
4. **A visit is over:** the game is not told, so Ricotin keeps the runs of the last three visits and drops older ones. A new visit starts from zero. Should a long run be able to go on another evening?
5. **Results of a run:** Ricotin is played together until the lives are gone. It counts every try at a desk as one round, worth 100 if cleared, and names winners only after the last mission. Is that what the lobby wants to remember?
