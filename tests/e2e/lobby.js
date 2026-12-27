// A lobby as the contract wants it (contract 1), without a server: a test or the panel says who is there.
// It is served from another origin than the game, as a game of another repository has its own.
(() => {
  const said = [];
  let frame = null, game = '', start = null, paused = false, onSaid = () => {};

  const origin = () => new URL(game).origin;
  const say = (message) => frame?.contentWindow.postMessage({ couchgames: 1, ...message }, origin());

  addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== origin()) return;
    said.push(e.data);
    if (e.data?.t === 'hello') {
      say(start);
      if (paused) say({ t: 'pause', on: true });
    }
    onSaid(e.data);
  });

  function mount() {
    frame = document.createElement('iframe');
    // The same permissions as the pretended lobby of Couchgames: no full screen, that belongs to the lobby
    frame.allow = 'autoplay; gamepad; screen-wake-lock';
    frame.src = game;
    document.getElementById('stage').append(frame);
    frame.focus();
  }

  window.lobby = {
    /** Everything the game has said, over all frames of this page */
    said,
    open(url, first) {
      this.close();
      game = url;
      start = { t: 'start', enter: 'menu', mode: 'couch', role: 'screen', language: 'en', shared: 'en', ...first };
      paused = false;
      mount();
    },
    close() {
      frame?.remove();
      frame = null;
    },
    /** A new frame for the same visit, with the group as it is now */
    reopen() {
      this.close();
      mount();
    },
    group(group, seats) {
      start = { ...start, group, seats };
      say({ t: 'group', group, seats });
    },
    pause(on) {
      paused = on;
      say({ t: 'pause', on });
    },
    pad(person, buttons, axes) {
      say({ t: 'pad', person, buttons, axes });
    },
    ping() {
      say({ t: 'ping' });
    },
    onSaid(handler) {
      onSaid = handler;
    },
    focus() {
      frame?.focus();
    },
  };
})();
