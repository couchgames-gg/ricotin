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

## Where the lobby stands

Read in the sources of Couchgames `main` at ddc04a4 (2026-12-27): the lobby shows games at other addresses in a frame and makes controllers of phones. Its list of those (`lobby/others/`) has no entry for Ricotin yet. `couchgame.json` says what the buttons of a phone are called (`pad`).

Played by a program in that lobby, started on one computer (2026-12-27): two phones as controllers, a mission, firing, a mine, and loading the page again in the middle.

Not tried yet: real phones and controllers, sound after sleep, and the published address.
