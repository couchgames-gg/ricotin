# Ricotin as a game of the Couchgames lobby

The contract is Couchgames' `docs/platform.md`. `couchgame.json` and `icon.svg` are in `public/`, the copy of the SDK is in `sdk/`.

## Try it here

```
node tests/e2e/lobby-serve.mjs        # pretended lobby on 5250, the game on 5251
```

Open <http://localhost:5250/>, tick one to eight people, choose what each plays with and press "Open". Phone controllers get on-screen sticks and buttons; with a mouse only one of them can be held at a time. Another first port can be given as the argument.

`npm run test:e2e` includes `tests/e2e/lobby.spec.ts` (one screen), `tests/e2e/five.spec.ts` (more than four people) and `tests/e2e/online.spec.ts` (a device each). `E2E_PORT=5360 npm run test:e2e` uses other ports (the lobby is ten higher).

The pretended lobby works only with a game on localhost: a published page listens to `https://couchgames.maxkroner.de` and nobody else.

## A device each

`couchgame.json` has two modes. In `couch` everybody looks at one screen and the game runs in that page, without a server. In `own` everybody has the whole game on their own device, with keyboard and mouse, controller or touch, up to eight people at one device. A browser may know fewer controllers than that, Chrome four. Then the page gets the role `own` and plays on the server of `server/`, at `/ws` of its own address. One room per visit, the seats go by the keys of the lobby, so a reload comes back to the same tank. There is no `mixed`.

To try it: `node scripts/online-try.mjs`, see [publishing.md](publishing.md).

## What the owner of the home server has to do

In this order, once. The details are in [publishing.md](publishing.md).

1. Set up `ricotin.maxkroner.de` with HTTPS and give it read access to the Actions of the repository.
2. Fetch the artifact of the workflow "Publish": `web/` are the static files, with the headers of `deploy/headers.mjs`.
3. Run `server.mjs` (Node 22) with `SOCKET=<path>` and `ORIGINS=https://ricotin.maxkroner.de`.
4. Pass `/ws` on to that socket as a WebSocket, with the address of the browser as the last entry of `X-Forwarded-For`.
5. Swap page and server together while `/healthz` says `playing: 0`.
6. Add or renew Ricotin in the list of the lobby (`couchgames-lobby --check https://ricotin.maxkroner.de --into lobby/others`), so that it knows about `own`.

## Publish the page

`npm run build` writes static files to `dist/`. For one screen they are all there is, a device each also needs the server.

- **HTTPS**, and **an origin of its own**: never the origin of the lobby. The paths are relative, so a sub path works; pages that share an origin also share its storage.
- **Who may show it:** send `Content-Security-Policy: frame-ancestors https://couchgames.maxkroner.de`. Do not send `X-Frame-Options`, it cannot name another origin. The contract allows a host that sends neither, but then anybody can frame the page.
- **Caching:** `index.html`, `couchgame.json` and `icon.svg` with `Cache-Control: no-cache`. The files in `assets/` carry a hash in their name and may be kept for a year (`immutable`). Keep the old ones for a while after publishing: an open page loads parts of itself later.
- **The list of the lobby** keeps its own copy of the description and the icon, so a change in them counts once that list is updated.

## Where the lobby stands

Read in the sources of Couchgames `main` at ddc04a4 (2026-12-27): the lobby shows games at other addresses in a frame and makes controllers of phones. Its list of those (`lobby/others/`) has no entry for Ricotin yet. `couchgame.json` says what the buttons of a phone are called (`pad`).

Played by a program in that lobby, started on one computer (2026-12-27): two phones as controllers, a mission, firing, a mine, and loading the page again in the middle.

Not tried yet: real phones and controllers, sound after sleep, and the published address.
