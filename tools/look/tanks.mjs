// The real models of the game as photographs and as drawings: node tools/look/tanks.mjs <assets folder>
// Needs "npx vite --port 5247" next to it. photo-*: a miniature as on the cards of today. stand-*: as seen on the table.
// side-*, top-*: all edges as white lines; with -gun, -turret, -tracks, -hull only that part in white, to lie over it in red.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const [out] = process.argv.slice(2), at = process.env.URL ?? 'http://localhost:5247';
const SEATS = [['tiger', 'germany', '#1f7ae0'], ['cromwell', 'usa', '#ff8a00'], ['t34', 'germany', '#ffe14d'], ['churchill', 'usa', '#e5468f']];

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--render-node-override=/dev/null'] });
const page = await browser.newPage();
page.on('pageerror', (e) => { console.error(String(e)); process.exitCode = 1; });
await page.goto(`${at}/look.html?none`, { waitUntil: 'commit' });
await page.setContent('<p>drawing</p>');
const save = (all) => { for (const [name, url] of Object.entries(all)) writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64')); };

save(await page.evaluate(async (seats) => {
  const three = await import('/node_modules/.vite/deps/three.js').catch(() => import('/@id/three'));
  const { makeShape } = await import('/look/shapes.ts'), { dress } = await import('/look/dress.ts'), { createTanks } = await import('/look/tanks.ts'), { drawFlag } = await import('/look/flags.ts');
  const { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } = three;
  const W = 1000, H = 520, out = {};
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  const scene = new Scene(), camera = new PerspectiveCamera(15.5, W / H, 0.1, 50), sun = new DirectionalLight('#fff2da', 2.8);
  sun.position.set(-3, 6, 4);
  scene.add(sun, new HemisphereLight('#e4ecff', '#6a5848', 1.7));
  const part = createTanks('table', { shape: makeShape, dress, marks: false, size: 1, tankOf: (w) => seats[-1 - w][0], teamOf: (w) => seats[-1 - w][1] })({ colors: () => seats.map((s) => s[2]), aims: () => null, shake() {}, low: () => true });
  scene.add(part.group);
  const frame = { events: [], tanks: [] };
  seats.forEach(([id], i) => {
    for (const [kind, angle, y, z, look] of [['photo', 0.5, 1.15, 3.5, 0.24], ['stand', 0.42, 2.75, 2.35, 0.12]]) {
      part.update({ frame, prev: frame, k: 1, dt: 0, time: i, poses: [{ id: i, who: -1 - i, x: i * 20, z: 0, hull: angle, horn: angle, hidden: false }] });
      camera.position.set(i * 20, y, z);
      camera.lookAt(i * 20, look, 0);
      camera.position.x += 0.12;
      renderer.render(scene, camera);
      out[`${kind}-${id}`] = renderer.domElement.toDataURL();
    }
  });
  renderer.dispose();
  for (const team of ['germany', 'usa', 'britain', 'france', 'poland', 'canada']) {
    const c = document.createElement('canvas');
    c.width = 144; c.height = 96;
    drawFlag(c.getContext('2d'), team, 0, 0, 144, 96);
    out[`flag-${team}`] = c.toDataURL();
  }
  return out;
}, SEATS));
console.log('photographs');

save(await page.evaluate(async (seats) => {
  const three = await import('/node_modules/.vite/deps/three.js').catch(() => import('/@id/three'));
  const { makeShape } = await import('/look/shapes.ts');
  const { BufferGeometry, EdgesGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, LineSegments, LineBasicMaterial, OrthographicCamera, Scene, WebGLRenderer } = three;
  // Drawn four times as large as needed and made smaller: that gives lines of an even width
  const W = 960, K = 2, SPAN = 1.64, HIGH = { side: 372, top: 440 }, out = {}, facts = {};
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    const plain = (g) => { const p = (g.index ? g.toNonIndexed() : g).getAttribute('position'), n = new BufferGeometry(); n.setAttribute('position', new Float32BufferAttribute(Float32Array.from(p.array), 3)); return n; };
  for (const [id] of seats) {
    const s = makeShape(id, 0.5), scene = new Scene(), groups = {};
    const add = (name, piece, x = 0, y = 0, z = 0, turn = 0) => {
      const group = (groups[name] ??= new Group());
      for (const [slot, geometry] of Object.entries(piece)) {
        if (slot === 'decal') continue;
        const g = plain(geometry), m = new Mesh(g, new MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }));
        const l = new LineSegments(new EdgesGeometry(g, 28), new LineBasicMaterial({ color: '#ffffff' }));
        for (const o of [m, l]) { o.position.set(x, y, z); o.rotation.z = turn; group.add(o); }
      }
    };
    add('hull', s.hull);
    add('turret', s.turret, s.turretAt);
    add('gun', s.gun, s.turretAt);
    for (const w of s.wheels) for (const p of w.at) add('tracks', w.piece, ...p);
    for (let i = 0; i < s.links; i++) { const p = s.path((i * s.around) / s.links); for (const z of [s.trackAt, -s.trackAt]) add('tracks', s.link, p.x, p.y, z, p.angle); }
    scene.add(...Object.values(groups));
    const middle = 0.18, tall = (view) => (SPAN * HIGH[view]) / W / 2;
    const cameras = { side: new OrthographicCamera(-SPAN / 2, SPAN / 2, tall('side'), -tall('side'), 0.1, 20), top: new OrthographicCamera(-SPAN / 2, SPAN / 2, tall('top'), -tall('top'), 0.1, 20) };
    cameras.side.position.set(middle, 0.285, 8);
    cameras.top.position.set(middle, 8, 0);
    cameras.top.up.set(0, 0, -1);
    cameras.top.lookAt(middle, 0, 0);
    const lines = (show) => Object.entries(groups).forEach(([name, g]) => g.children.forEach((o) => { if (o.isLineSegments) o.visible = !show || show === name; }));
    for (const [view, camera] of Object.entries(cameras)) {
      const H = HIGH[view];
      renderer.setSize(W * K, H * K, false);
      for (const show of [null, 'gun', 'turret', 'tracks', 'hull']) {
        lines(show);
        renderer.render(scene, camera);
        const c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = W; c.height = H;
        g.imageSmoothingQuality = 'high';
        // A line of one point would be too faint in a menu: drawn again beside itself, the parts for the red pencil more often
        const wide = show ? [-1, 0, 1] : [0, 0.8];
        for (const x of wide) for (const y of wide) g.drawImage(renderer.domElement, x, y, W, H);
        out[`${view}-${id}${show ? `-${show}` : ''}`] = c.toDataURL();
      }
    }
    facts[id] = { ...s.facts, turretAt: s.turretAt, muzzle: s.muzzle, muzzleY: s.muzzleY, trackAt: s.trackAt, middle };
  }
  console.log(JSON.stringify(facts));
  window.facts = facts;
  return out;
}, SEATS));
writeFileSync(`${out}/facts.json`, JSON.stringify(await page.evaluate(() => window.facts), null, 1));
await browser.close();
