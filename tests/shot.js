// Takes a screenshot of the app, for checking designs by eye.
//   node tests/shot.js <out.png> [width] [tab]     tab: week (default) or grad (Gradients)
// Uses a small sample board on the tests' fixed date. Bubbles are held still so shots are repeatable.
const { TODAY, TODAY_IDX, WEEK, weekOf, iso, addDays, serve, browser, newPage, openLocal, place, lib } = require('./lib');

(async () => {
  const [out = 'shot.png', width = '390', tab = 'week'] = process.argv.slice(2);
  const tiles = [
    { id: 'pil', name: 'Pilates', points: 20, color: 0 }, { id: 'walk', name: '1 hour walk', points: 10, color: 1 },
    { id: 'bed', name: 'No phone in bed', points: 5, color: 2 }, { id: 'phy', name: 'Physio', points: 15, color: 3, every: 2 },
    { id: 'read', name: 'Read 20 pages', points: 5, color: 4 }, { id: 'prep', name: 'Meal prep', points: 10, color: 5 },
  ];
  const places = [place(tiles[0], WEEK, 0), place(tiles[2], WEEK, 0), place(tiles[1], WEEK, 1), place(tiles[3], WEEK, 1), place(tiles[0], weekOf(-1), 2)];
  // A Mood tracker with most days of the year so far filled in, the same way every time.
  const grads = [{ id: 'g1', name: 'Mood', pal: 'mood' }, { id: 'g2', name: 'Hair wash', pal: 'yesno' }];
  const marks = {};
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let d = new Date(TODAY.getFullYear(), 0, 1); d < TODAY; d = addDays(d, 1)) {
    if (rnd() < 0.1) continue;
    const id = 'g1_' + iso(d);
    marks[id] = { id, grad: 'g1', date: iso(d), v: Math.min(4, Math.floor(rnd() ** 1.4 * 5)), deleted: false, updatedAt: 1 };
  }
  const { server, base } = await serve();
  const b = await browser();
  const p = await newPage(b, { width: Number(width) });
  await p.addInitScript(m => { if (!localStorage.getItem('tw2:marks')) localStorage.setItem('tw2:marks', JSON.stringify(m)); }, marks);
  await openLocal(p, base, { lib: lib({ tiles, rewards: [{ id: 'r1', name: 'Face mask', points: 30 }, { id: 'r2', name: 'Fancy pastry', points: 60 }, { id: 'r3', name: 'Online shop', points: 100 }], grads }), places: Object.fromEntries(places) });
  await p.addStyleTag({ content: '.bub{top:calc(var(--y) * 1%)!important;animation:none!important}.bub *,.bub *::before{animation:none!important}#toast{display:none!important}' });
  if (tab === 'grad') await p.click('#tabGrad');
  await p.waitForTimeout(300);
  await p.screenshot({ path: out });
  console.log(`${out} (${width}px, today is day ${TODAY_IDX})`);
  await b.close(); server.close();
})();
