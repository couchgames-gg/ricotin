# How Ricotin gets online

The address https://ricotin.maxkroner.de **does not exist yet**: the maintainer of Couchgames still has to set it up on the home server, the same way as for Morituri.

Every push to `main` is built by `.github/workflows/publish.yml`. GitHub only builds: no key of the server is on GitHub, and nothing is sent to it. Of many quick pushes only the newest counts.

1. `npm run build`, then `node deploy/release.mjs` makes `release/web` with a `version.json` (`build`, `commit`).
2. `node deploy/try.mjs` opens it in Chrome with the headers it will have online, also in a frame of the lobby.
3. It waits for the run "Test" of the same commit, then uploads the artifact `release-<attempt>` with the folder `web`, kept for 14 days.

## What the home server needs to know

- **Repository** `BelixRogner/ricotin`, workflow "Publish", branch `main`. It is private: the server needs read access to its Actions to fetch the artifact.
- **Static files only.** There is no `server.mjs`, no `/ws` and no `/healthz`.
- **HTTPS** and an origin of its own, never that of the lobby.
- **Headers:** exactly those of `deploy/headers.mjs`, and no `X-Frame-Options`. Whoever needs more changes both copies.
- **Caching:** `index.html`, `couchgame.json`, `icon.svg` and `version.json` with `Cache-Control: no-cache`. Files in `assets/` have a hash in their name and may be kept for a year (`immutable`).
- **Never into a running game:** keep replaced files in `assets/` for a week, an open page loads parts of itself later.

## Rules for the game

The headers allow no other servers, no inline scripts, no `style="..."` in markup (`element.style.x = ...` is fine), no `eval`, no workers, no WebAssembly, no `blob:` addresses and no sound or font files. `release.mjs` refuses unknown file endings, odd names, folders in `assets/` and more than 75 MB.

## Try it here

`npm run build && node deploy/release.mjs test test && node deploy/try.mjs` does what GitHub does.
