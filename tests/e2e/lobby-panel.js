// For trying by hand: a small panel next to the game. Tests open the page with ?bare and never see it.
(() => {
  const query = new URLSearchParams(location.search);
  if (query.has('bare')) return;
  const panel = document.getElementById('panel'), game = query.get('game') || `http://localhost:${Number(location.port) + 1}/`;
  const NAMES = ['Ada', 'Ben', 'Cem', 'Dora'], COLORS = ['#2463d6', '#d62f45', '#16834a', '#8a3fd1'];
  const PICTURE = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E';
  // What a seat says for each choice. A phone that is a controller has no index at this device.
  const INPUTS = {
    phone: { label: 'phone controller', seat: { input: 'controller', pad: null } },
    keyboard: { label: 'keyboard', seat: { input: 'keyboard' } },
    pad0: { label: 'controller 1', seat: { input: 'controller', pad: 0 } },
    pad1: { label: 'controller 2', seat: { input: 'controller', pad: 1 } },
    pad2: { label: 'controller 3', seat: { input: 'controller', pad: 2 } },
    pad3: { label: 'controller 4', seat: { input: 'controller', pad: 3 } },
  };
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const people = NAMES.map((name, i) => ({ id: `p${i + 1}`, name, key: random(), in: i === 0, here: true, input: i === 0 ? 'keyboard' : 'phone' }));
  let visit = random(), revision = 0, open = false, paused = false, language = 'en';

  const present = () => people.filter((p) => p.in);
  const group = () => ({
    revision: ++revision,
    host: present()[0]?.id,
    people: present().map((p) => {
      const i = people.indexOf(p);
      return { id: p.id, name: p.name, color: COLORS[i], figure: 'cat', picture: PICTURE, here: p.here };
    }),
  });
  const seats = () => present().map((p) => ({ person: p.id, key: p.key, ...INPUTS[p.input].seat }));

  const el = (tag, props = {}, ...children) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children);
    return e;
  };
  const button = (text, onclick) => el('button', { type: 'button', textContent: text, onclick });
  const note = el('p', { textContent: 'Choose who is there, then open the game.' });

  function changed() {
    draw();
    if (!present().length) return shut('Everybody has left, the visit is over.');
    if (open) lobby.group(group(), seats());
  }
  function shut(why) {
    lobby.close();
    open = false;
    note.textContent = why;
  }
  function begin() {
    if (!present().length) return;
    lobby.open(game, { visit, group: group(), seats: seats(), language, shared: language });
    open = true;
    note.textContent = `Visit ${visit.slice(0, 6)}`;
  }
  function freshVisit() {
    shut('New visit.');
    visit = random();
    for (const p of people) p.key = random();
    begin();
  }

  lobby.onSaid((message) => {
    if (message?.t === 'leave') return shut('The game said "leave": back in the lobby.');
    if (message?.t === 'result') note.textContent = `Result: ${JSON.stringify(message)}`;
    if (message?.t === 'pong') note.textContent = 'pong';
  });

  /** A phone that is a controller: the buttons and axes of the standard Gamepad, sent after every change */
  function phone(person) {
    const buttons = Array(17).fill(0), axes = [0, 0, 0, 0];
    const send = () => lobby.pad(person.id, [...buttons], [...axes]);
    const hold = (element, down, up, move) => {
      element.onpointerdown = (e) => {
        e.preventDefault();
        element.setPointerCapture(e.pointerId);
        down(e);
      };
      element.onpointermove = (e) => { if (element.hasPointerCapture(e.pointerId)) move?.(e); };
      // The keyboard has to stay with the game
      element.onpointerup = element.onpointercancel = () => { up(); lobby.focus(); };
      return element;
    };
    const stick = (first, title) => {
      const knob = el('i'), pad = el('div', { className: 'stick', title }, knob);
      const set = (x, y) => {
        axes[first] = x;
        axes[first + 1] = y;
        knob.style.transform = `translate(${x * 30}px, ${y * 30}px)`;
        send();
      };
      const follow = (e) => {
        const r = pad.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
        const length = Math.max(1, Math.hypot(x, y));
        set(x / length, y / length);
      };
      return hold(pad, follow, () => set(0, 0), follow);
    };
    const key = (text, b) => {
      const set = (value) => { buttons[b] = value; send(); };
      return hold(el('button', { type: 'button', textContent: text }), () => set(1), () => set(0));
    };
    return el('fieldset', {}, el('legend', { textContent: `${person.name}: phone` }), el('div', { className: 'phone' },
      stick(0, 'walk'),
      el('div', { className: 'keys' }, key('Back', 8), key('↑', 12), key('St', 9), key('←', 14), key('↓', 13), key('→', 15), key('A', 0), key('B', 1), key('RT', 7), key('LT', 6)),
      stick(2, 'aim')));
  }

  const phones = el('div', { style: 'display: contents' });
  let phoneList = '';
  const rows = el('fieldset', {}, el('legend', { textContent: 'People' }));
  function draw() {
    rows.replaceChildren(rows.firstChild, ...people.map((p) => {
      const there = el('input', { type: 'checkbox', checked: p.in, onchange: () => { p.in = there.checked; changed(); } });
      const input = el('select', { onchange: () => { p.input = input.value; changed(); } },
        ...Object.entries(INPUTS).map(([value, { label }]) => el('option', { value, textContent: label, selected: value === p.input })));
      const asleep = el('input', { type: 'checkbox', checked: !p.here, onchange: () => { p.here = !asleep.checked; changed(); } });
      return el('div', {}, el('label', {}, there, p.name), ' ', input, el('label', {}, asleep, 'asleep'));
    }));
    // A stick that is being held must not be built again
    const list = present().filter((p) => p.input === 'phone').map((p) => p.id).join();
    if (list === phoneList) return;
    phoneList = list;
    phones.replaceChildren(...present().filter((p) => p.input === 'phone').map(phone));
  }

  const spoken = el('select', { onchange: () => { language = spoken.value; } }, el('option', { value: 'en', textContent: 'English' }), el('option', { value: 'de', textContent: 'Deutsch' }));
  const pause = button('Pause', () => {
    paused = !paused;
    pause.textContent = paused ? 'Pause off' : 'Pause';
    lobby.pause(paused);
  });
  panel.append(rows,
    el('fieldset', {}, el('legend', { textContent: 'Lobby' }),
      spoken, button('Open', begin), button('Close frame', () => shut('Closed. "Open" brings back the same visit.')), button('New visit', freshVisit), pause, button('Ping', () => lobby.ping()), note),
    phones);
  draw();
})();
