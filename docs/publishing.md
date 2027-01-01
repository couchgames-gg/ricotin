# How Ricotin gets online

The address https://ricotin.maxkroner.de **does not exist yet**: the maintainer of Couchgames still has to set it up on the home server, the same way as for Morituri.

Every push to `main` is built by `.github/workflows/publish.yml`. GitHub only builds: no key of the server is on GitHub, and nothing is sent to it. Of many quick pushes only the newest counts.

1. All tests of `.github/workflows/test.yml` run as a part of it. If one fails, nothing is built.
2. `npm run build` and `npm run build:server`, then `node deploy/release.mjs` makes `release/web` with a `version.json` (`build`, `commit`), and `release/server.mjs`. It stops if page and server were built with different rules.
3. `node deploy/try.mjs` opens it in Chrome with the headers it will have online, also in a frame of the lobby, and lets two pretended devices play on the server.
4. It uploads the artifact `release-<attempt>` with the folder `web`, kept for 14 days.

## What the home server needs to know

- **Repository** `couchgames-gg/ricotin`, workflow "Publish", branch `main`. It is public, so the server can fetch the artifact without any rights of its own.
- **Static files and one server**, in the same shape as Morituri's, see below. The files alone are enough for one screen; playing online needs both.
- **HTTPS** and an origin of its own, never that of the lobby.
- **Headers:** exactly those of `deploy/headers.mjs`, and no `X-Frame-Options`. Whoever needs more changes both copies.
- **Caching:** `index.html`, `couchgame.json`, `icon.svg` and `version.json` with `Cache-Control: no-cache`. Files in `assets/` have a hash in their name and may be kept for a year (`immutable`).
- **Never into a running game:** keep replaced files in `assets/` for a week, an open page loads parts of itself later.

## The server for playing online

`server/` with `net/`, built into one file `release/server.mjs` without node_modules (Node 22 or newer). It keeps everything in memory: no database, no files, nothing to back up.

- Run it with `SOCKET=<path of a Unix socket>` and `ORIGINS=https://ricotin.maxkroner.de`, it needs no network. Without `ORIGINS` nobody may connect to the socket.
- Optional `STUN=stun:host:3478` (comma-separated URLs) advertises a self-hosted STUN server to joining clients so devices across subnets or routers can connect directly over WebRTC as well; without it, direct hosting stays strictly LAN-only with no external requests.
- The web server passes `/ws` on to it as a WebSocket, everything else are the files. It has to add the address of the browser as the last entry of `X-Forwarded-For`: connections and rooms are counted by it.
- `/healthz` answers `{ "ok": true, "build": ..., "playing": n, "rooms": n, "hosted": n, ... }`. A new version only goes online while `playing` is 0, or after some hours of waiting. `build` is the one in `version.json`. If it does not answer with its build within a few seconds, the version before comes back, server and page.
- Page and server are swapped together. A page that is still open is told that its version is old and loads itself again.
- A new start of the server ends every game, also one that somebody means to go on with.
- It takes 30 rooms and 200 connections at most (`server/server.ts`). A step of a full room takes well under a millisecond, a device gets about 4 kB a second.

## Rules for the game

The headers allow no other servers, no inline scripts, no `style="..."` in markup (`element.style.x = ...` is fine), no `eval`, no workers, no WebAssembly, no `blob:` addresses and no sound or font files. `release.mjs` refuses unknown file endings, odd names, folders in `assets/` and more than 75 MB.

## Try it here

`npm run build && npm run build:server && node deploy/release.mjs test test && node deploy/try.mjs` does what GitHub does, and the server as well.

Playing online on this computer: `npm run server` (port 5430, or `PORT`) next to `npm run dev`, which passes `/ws` on to it.

### Try playing together

```
node scripts/online-try.mjs            # this computer only
node scripts/online-try.mjs --lan      # also phones and computers in the same network
```

It builds page and server, starts them with a small pretended lobby and prints one address for each person, `?who=1` and `?who=2`. Open each in a window of its own. A touch screen plays by touch, everything else with keyboard and mouse, and `&input=controller` takes a controller. `--players 3` or `4` makes room for more. The first argument can be another port (5260): page there, lobby one higher, server two higher.

With `--lan` everybody in the network can open it until the script stops, over plain HTTP. A firewall on this computer has to let the two ports through. A new start of the script is a new visit.

This is for trying out: the pretended lobby has no names, figures or invitations, and the server forgets everything when it stops. Playing from elsewhere needs the published address.
