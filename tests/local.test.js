// Board, points, treats, targets, delays, Rest mode, the goal bar and the look, in local mode.
// Each test starts a fresh page on the fixed date (Wed 21 Oct 2026; week Sat 17 – Fri 23).
const assert = require('assert');
const { TODAY, TODAY_IDX, WEEK, weekOf, iso, addDays, serve, browser, newPage, openLocal, place, buy, lib, balance, addTile, runner } = require('./lib');

const T = {
  pilates: { id: 'pil', name: 'Pilates', points: 20, color: 0 },
  walk: { id: 'walk', name: 'Walk', points: 10, color: 1 },
  ten: { id: 'ten', name: 'Ten', points: 10, color: 2 },
  physio: { id: 'phy', name: 'Physio', points: 15, color: 3, every: 2 },
  stretch: { id: 'str', name: 'Stretch', points: 5, color: 4, every: 3 },
};
const R = { coffee: { id: 'r-cof', name: 'Coffee', points: 20 }, fun: { id: 'r-fun', name: 'Fun', points: 200 } };
const board = (libOver, places = []) => ({ lib: lib(libOver), places: Object.fromEntries(places) });
const dueText = p => p.$eval('#dueline', e => e.textContent.replace(/\s+/g, ' ')).catch(() => '');
const libNow = p => p.evaluate(() => JSON.parse(localStorage.getItem('tw2:lib')));
const placesNow = p => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('tw2:places'))));

module.exports = async function run() {
  const { server, base } = await serve();
  const b = await browser();
  const r = runner('Local mode');
  const fresh = async (bd, opts) => { const p = await newPage(b, opts); await openLocal(p, base, bd); return p; };
  const noErrors = p => assert.deepStrictEqual(p.errors, [], 'page errors');

  await r.step('placing a tile adds its points and says so', async () => {
    const p = await fresh(board({ tiles: [T.pilates] }));
    assert.strictEqual(await balance(p), 0);
    assert.match(await addTile(p, 'Pilates', TODAY_IDX), /\+20/);
    assert.strictEqual(await balance(p), 20);
    assert.strictEqual(await p.locator(`.day[data-day="${TODAY_IDX}"] .chip`).count(), 1);
    noErrors(p);
  });

  await r.step('the balance carries over from earlier weeks, and History lists each week', async () => {
    const p = await fresh(board({ tiles: [T.pilates, T.walk] }, [place(T.pilates, weekOf(-1), 1), place(T.walk, WEEK, 0)]));
    assert.strictEqual(await balance(p), 30);
    await p.click('#histBtn');
    assert.strictEqual(await p.locator('#histList .h').count(), 2);
    noErrors(p);
  });

  await r.step('buying a treat asks first, takes the points, and can be undone in History', async () => {
    const p = await fresh(board({ tiles: [T.pilates], rewards: [R.coffee, R.fun] }, [place(T.pilates, WEEK, 0), place(T.pilates, WEEK, 1)]));
    await p.click('#rewards [data-buy="r-cof"]');
    assert.match(await p.textContent('#buyText'), /costs 20 pts/);
    await p.click('#buyOk'); await p.waitForTimeout(150);
    assert.strictEqual(await balance(p), 20);
    await p.click('#histBtn');
    assert.match(await p.textContent('#histList'), /Coffee · −20 pts/);
    await p.click('#histList [data-undo]'); await p.waitForTimeout(150);
    assert.strictEqual(await balance(p), 40);
    noErrors(p);
  });

  await r.step('the balance never goes below zero: spent points can’t be removed', async () => {
    const p = await fresh(board({ tiles: [T.pilates], rewards: [R.coffee] }, [place(T.pilates, WEEK, 0, { id: 'only' }), buy(R.coffee, WEEK, 1)]));
    assert.strictEqual(await balance(p), 0);
    await p.click('.chip[data-item="only"]'); await p.click('.chip[data-item="only"] [data-remove]'); await p.waitForTimeout(150);
    assert.match(await p.textContent('#toast'), /already spent/);
    assert.strictEqual(await p.locator('.chip[data-item="only"]').count(), 1);
    noErrors(p);
  });

  await r.step('a tile with a target is flagged due, then late, and a late tile earns less', async () => {
    // Physio every 2 days, last done Sun 18: 3 days ago, so 1 day late and worth 75% (11 of 15).
    // Stretch every 3 days, last done Sun 18: due today.
    const p = await fresh(board({ tiles: [T.physio, T.stretch] }, [place(T.physio, WEEK, 1), place(T.stretch, WEEK, 1)]));
    const due = await dueText(p);
    assert.match(due, /1d late\s*Physio\s*11 of 15 pts/);
    assert.match(due, /Due\s*Stretch\s*5 pts/);
    assert.strictEqual(await p.textContent('.tile[data-tile="phy"] .due'), '1d late');
    assert.match(await p.textContent('.tile[data-tile="phy"] .tp'), /^1511/);
    assert.match(await addTile(p, 'Physio', TODAY_IDX), /Physio, late: 11 of 15 pts/);
    const placed = (await placesNow(p)).filter(x => x.tileId === 'phy').sort((a, c) => a.day - c.day);
    assert.strictEqual(placed[placed.length - 1].points, 11);
    noErrors(p);
  });

  await r.step('delays: the first each week is free, then half the tile’s points', async () => {
    const p = await fresh(board({ tiles: [T.pilates, T.physio, T.stretch] }, [place(T.pilates, WEEK, 0), place(T.physio, WEEK, 1), place(T.stretch, WEEK, 1)]));
    assert.strictEqual(await balance(p), 40);
    assert.match(await dueText(p), /1 free delay left/);
    await p.click('#dueline .dl-row:has-text("Physio") [data-delay]');
    assert.strictEqual(await p.textContent('#delayOk'), 'Delay free');
    await p.click('#delayOk'); await p.waitForTimeout(150);
    assert.strictEqual(await balance(p), 40);
    // Today no longer counts for Physio: it's due rather than late, and marked Delayed.
    assert.match(await dueText(p), /Due\s*Physio\s*15 pts\s*Delayed/);
    assert.match(await dueText(p), /Free delay used/);
    await p.click('#dueline .dl-row:has-text("Stretch") [data-delay]');
    assert.strictEqual(await p.textContent('#delayOk'), 'Delay · 3 pts');
    await p.click('#delayOk'); await p.waitForTimeout(150);
    assert.strictEqual(await balance(p), 37);
    assert.doesNotMatch(await dueText(p), /Stretch/, 'no longer due today');
    await p.click('#histBtn');
    const h = await p.textContent('#histList');
    assert.match(h, /Delay: Physio · free delay/); assert.match(h, /Delay: Stretch · −3 pts/); assert.match(h, /2 delays/);
    noErrors(p);
  });

  await r.step('a delay you can’t afford is greyed out', async () => {
    const used = ['dlyf-x', { id: 'dlyf-x', kind: 'buy', week: WEEK, day: 0, tileId: 'other', name: 'Delay: Other', points: 0, color: 0, deleted: false, createdAt: 1, updatedAt: 1 }];
    const p = await fresh(board({ tiles: [T.physio] }, [place(T.physio, WEEK, 1), buy({ id: 'old', name: 'Old', points: 12 }, WEEK, 1), used]));
    assert.strictEqual(await balance(p), 3);
    await p.click('#dueline [data-delay]');
    assert.strictEqual(await p.textContent('#delayOk'), 'Delay · 8 pts');
    assert.ok(await p.isDisabled('#delayOk'));
    noErrors(p);
  });

  await r.step('a tile never done counts from when its target started, and new tiles record that day', async () => {
    const tiles = [
      { id: 'old', name: 'Old weekly', points: 20, color: 1, every: 7, since: iso(addDays(TODAY, -10)) },   // 3 days late: 5 of 20
      { id: 'mid', name: 'Mid weekly', points: 20, color: 1, every: 7, since: iso(addDays(TODAY, -3)) },    // due
      { id: 'leg', name: 'Legacy weekly', points: 20, color: 1, every: 7 },                                // no date: due
    ];
    const p = await fresh(board({ tiles }));
    const due = await dueText(p);
    assert.match(due, /3d late\s*Old weekly\s*5 of 20 pts/);
    assert.match(due, /Due\s*Mid weekly\s*20 pts/);
    assert.match(due, /Due\s*Legacy weekly\s*20 pts/);
    await p.click('.tile.add'); await p.fill('#tName', 'Brand new'); await p.fill('#tPts', '5'); await p.fill('#tEvery', '7');
    await p.click('#tileForm button[type=submit]'); await p.waitForTimeout(150);
    assert.strictEqual((await libNow(p)).tiles.find(t => t.name === 'Brand new').since, iso(TODAY));
    noErrors(p);
  });

  await r.step('Rest mode pauses due dates, and feeling better the same day leaves no rest days', async () => {
    const p = await fresh(board({ tiles: [T.physio] }, [place(T.physio, WEEK, 1)]));
    await p.click('#setBtn'); await p.click('#sRest'); await p.click('#setDone'); await p.waitForTimeout(150);
    assert.ok(await p.isVisible('#restChip'));
    assert.match(await dueText(p), /Resting since today/);
    assert.strictEqual(await p.locator('.tile .due').count(), 0);
    await p.click('#dueline [data-rest="off"]'); await p.waitForTimeout(150);
    assert.deepStrictEqual((await libNow(p)).rest, []);
    assert.ok(!(await p.isVisible('#restChip')));
    noErrors(p);
  });

  await r.step('past rest days don’t count toward late, and show in History', async () => {
    // Physio every 2, done Sun 18; rested Mon 19 – Tue 20, so only today counts: not due yet.
    const p = await fresh(board({ tiles: [T.physio], rest: [{ from: iso(addDays(TODAY, -2)), to: iso(addDays(TODAY, -1)) }] }, [place(T.physio, WEEK, 1)]));
    assert.doesNotMatch(await dueText(p), /Physio/);
    await p.click('#histBtn');
    assert.match(await p.textContent('#histList'), /Rested 2 days, Monday to Tuesday/);
    noErrors(p);
  });

  // Four earlier weeks of 110 pts each, with enough spent to leave 95: the goal is Fun (200).
  const history = () => [1, 2, 3, 4].map(w => place({ id: 'past', name: 'Past', points: 110 }, weekOf(-w), 1)).concat([buy({ id: 'old', name: 'Old', points: 345 }, weekOf(-1), 2)]);

  await r.step('the goal bar follows the most expensive treat, with a countdown', async () => {
    const p = await fresh(board({ tiles: [T.ten], rewards: [R.coffee, R.fun] }, history()));
    assert.strictEqual(await balance(p), 95);
    assert.strictEqual(await p.textContent('#goalName'), 'Fun');
    assert.strictEqual(await p.textContent('#goalTo'), '105 to go!');
    assert.match(await p.getAttribute('#goalFill', 'style'), /47%/);
    assert.deepStrictEqual(await p.$$eval('#rewards [data-buy]', x => x.map(e => e.dataset.buy)), ['r-cof']);
    noErrors(p);
  });

  await r.step('earning says how far the goal moved, and celebrates milestones', async () => {
    const p = await fresh(board({ tiles: [T.ten], rewards: [R.coffee, R.fun] }, history()));
    assert.strictEqual(await addTile(p, 'Ten', TODAY_IDX), 'Halfway to Fun!');
    assert.match(await p.getAttribute('#goal', 'class'), /\bpop\b/);
    assert.strictEqual(await addTile(p, 'Ten', TODAY_IDX), '+10 · Fun 57% · about 1 week');
    noErrors(p);
  });

  await r.step('buying a small treat says when it sets the goal back', async () => {
    const p = await fresh(board({ tiles: [T.ten], rewards: [R.coffee, R.fun] }, history().concat([place(T.ten, WEEK, 0), place(T.ten, WEEK, 1)])));
    assert.strictEqual(await balance(p), 115);
    await p.click('#rewards [data-buy="r-cof"]');
    assert.match(await p.textContent('#buyText'), /Sets Fun back from 57% to 47%\./);
    noErrors(p);
  });

  await r.step('a single treat gets the bar too; an affordable top treat is a normal button', async () => {
    let p = await fresh(board({ tiles: [T.ten], rewards: [{ id: 'solo', name: 'Solo', points: 500 }] }));
    assert.strictEqual(await p.textContent('#goalName'), 'Solo');
    assert.strictEqual(await p.locator('#rewards [data-buy]').count(), 0);
    p = await fresh(board({ tiles: [T.ten], rewards: [R.coffee, { id: 'big', name: 'Big', points: 50 }] }, history()));
    assert.ok(await p.isHidden('#goal'));
    assert.match(await p.getAttribute('#rewards [data-buy="big"]', 'class'), /\bready\b/);
    noErrors(p);
  });

  await r.step('without history the earn message leaves out the pace', async () => {
    const p = await fresh(board({ tiles: [T.ten], rewards: [R.coffee, R.fun] }));
    assert.match(await addTile(p, 'Ten', TODAY_IDX), /^\+10 · Fun 5%$/);
    noErrors(p);
  });

  await r.step('minimising the treat bank hides the goal bar too', async () => {
    const p = await fresh(board({ tiles: [T.ten], rewards: [R.coffee, R.fun], look: 'classic' }));
    assert.ok(!(await p.isHidden('#goal')));
    await p.click('#bankMin'); await p.waitForTimeout(150);
    assert.ok(await p.isHidden('#goal'));
    noErrors(p);
  });

  await r.step('today always looks like a filled day; empty past days are faded', async () => {
    const p = await fresh(board({ tiles: [T.pilates] }));
    assert.doesNotMatch(await p.getAttribute('.day.today', 'class'), /\bblank\b/);
    assert.match(await p.getAttribute('.day[data-day="1"]', 'class'), /\bblank\b/);
    noErrors(p);
  });

  await r.step('changing the week start refiles tiles by their date, and back again', async () => {
    const p = await fresh(board({ tiles: [T.pilates] }, [place(T.pilates, WEEK, 1, { id: 'sun' })]));   // Sun 18
    assert.strictEqual(await p.getAttribute('.chip[data-item="sun"]', 'data-item'), 'sun');
    assert.strictEqual(await p.$eval('.chip[data-item="sun"]', c => c.closest('.day').dataset.day), '1');
    await p.click('#setBtn'); await p.selectOption('#sStart', '0'); await p.click('#setDone'); await p.waitForTimeout(150);
    assert.strictEqual(await p.$eval('.chip[data-item="sun"]', c => c.closest('.day').dataset.day), '0', 'Sunday is day 0 of a Sunday week');
    await p.click('#setBtn'); await p.selectOption('#sStart', '6'); await p.click('#setDone'); await p.waitForTimeout(150);
    assert.strictEqual(await p.$eval('.chip[data-item="sun"]', c => c.closest('.day').dataset.day), '1');
    noErrors(p);
  });

  await r.step('past days this week can be minimised, and one can be opened again', async () => {
    const p = await fresh(board({ tiles: [T.pilates] }, [place(T.pilates, WEEK, 0)]));
    await p.click('#setBtn'); await p.click('#sFold'); await p.click('#setDone'); await p.waitForTimeout(150);
    const mins = await p.$$eval('.day', ds => ds.filter(d => d.classList.contains('day-min')).map(d => d.dataset.day));
    assert.deepStrictEqual(mins, ['0', '1', '2', '3']);
    await p.click('.day[data-day="0"] [data-fold]'); await p.waitForTimeout(100);
    assert.doesNotMatch(await p.getAttribute('.day[data-day="0"]', 'class'), /day-min/);
    noErrors(p);
  });

  await r.step('archiving hides a tile from the board and Due list, keeps its history, and lists it last in Report', async () => {
    // Physio is 1 day late; archive it from its Edit screen.
    const p = await fresh(board({ tiles: [T.physio, T.walk] }, [place(T.physio, WEEK, 1, { id: 'phy1' })]));
    assert.match(await dueText(p), /Physio/);
    await p.click('[data-act="editmode"]'); await p.click('.tile[data-tile="phy"]');
    await p.click('#tArch'); await p.waitForTimeout(150);
    assert.match(await p.textContent('#toast'), /Physio archived/);
    assert.strictEqual((await libNow(p)).tiles.find(t => t.id === 'phy').archived, true);
    assert.strictEqual(await p.locator('.tile[data-tile="phy"]').count(), 0, 'not on the board');
    assert.strictEqual(await p.locator('[data-restore="phy"]').count(), 1, 'listed while editing');
    assert.doesNotMatch(await dueText(p), /Physio/);
    assert.strictEqual(await p.locator('.chip[data-item="phy1"]').count(), 1, 'past placement stays');
    await p.click('[data-act="editmode"]'); await p.waitForTimeout(100);
    assert.strictEqual(await p.locator('[data-restore]').count(), 0, 'archived tiles hidden when not editing');
    await p.click('#repBtn'); await p.waitForTimeout(150);
    const names = await p.$$eval('#repList .rrep .rh b', bs => bs.map(x => x.textContent));
    assert.deepStrictEqual(names, ['Walk', 'Physio']);
    assert.match(await p.textContent('#repList .rrep.archived .rh'), /Physio.*Archived/);
    noErrors(p);
  });

  await r.step('a restored tile comes back with a fresh start, not late', async () => {
    // Physio (every 2 days) was last done 10 days ago and archived since.
    const old = iso(addDays(TODAY, -10)), wk = weekOf(-1);
    const day = Math.round((new Date(old) - new Date(wk)) / 864e5);
    const p = await fresh(board({ tiles: [{ ...T.physio, archived: true }] }, [place(T.physio, wk, day)]));
    assert.strictEqual(await p.locator('.tile[data-tile="phy"]').count(), 0);
    await p.click('[data-act="editmode"]'); await p.click('[data-restore="phy"]'); await p.waitForTimeout(150);
    assert.match(await p.textContent('#toast'), /Physio restored/);
    const t = (await libNow(p)).tiles.find(x => x.id === 'phy');
    assert.strictEqual(t.archived, undefined); assert.strictEqual(t.restored, iso(TODAY));
    assert.match(await dueText(p), /Due\s*Physio\s*15 pts/);
    await p.click('[data-act="editmode"]');
    assert.match(await addTile(p, 'Physio', TODAY_IDX), /\+15/);
    noErrors(p);
  });

  await r.step('Report view: by colour adds up tiles of one colour, sorts, changes weeks, lists, hides archived, and remembers', async () => {
    // Pilates and Physio share colour 0; Walk is colour 1; Ten (colour 2) is archived.
    const pil = { ...T.pilates, color: 0 }, phy = { ...T.physio, color: 0 }, ten = { ...T.ten, archived: true };
    const p = await fresh(board({ tiles: [pil, T.walk, phy, ten] }, [
      place(pil, WEEK, 0), place(phy, WEEK, 1), place(phy, weekOf(-1), 2), place(T.walk, WEEK, 2), place(ten, weekOf(-2), 1),
      place(T.walk, weekOf(-20), 1)]));
    await p.click('#repBtn'); await p.waitForTimeout(150);
    const names = () => p.$$eval('#repList .rrep .rh b', bs => bs.map(x => x.textContent));
    assert.deepStrictEqual(await names(), ['Pilates', 'Walk', 'Physio', 'Ten'], 'tile order, archived last');
    assert.strictEqual(await p.locator('#repList .rrep').first().locator('.rb').count(), 12);
    await p.selectOption('#rvBy', 'colour'); await p.waitForTimeout(100);
    assert.deepStrictEqual(await names(), ['Pilates, Physio', 'Walk', 'Ten']);
    const card = p.locator('#repList .rrep').first();
    assert.strictEqual(await card.locator('.rf').textContent(), '2 tiles');
    assert.strictEqual(await card.locator('.rs.pts').textContent(), '50 pts', 'combined points: 20 + 15 + 15');
    assert.deepStrictEqual(await card.locator('.rstats dd').allTextContents(), ['2', '3', '3', '1.5']);
    assert.strictEqual(await p.locator('#rvSort option[value="due"]').count(), 0, 'no Due first by colour');
    await p.selectOption('#rvSort', 'least'); await p.waitForTimeout(100);
    assert.deepStrictEqual(await names(), ['Walk', 'Pilates, Physio', 'Ten'], 'Walk: 1 in 12 weeks; archived stays last');
    await p.selectOption('#rvWeeks', '26'); await p.waitForTimeout(100);
    assert.strictEqual(await p.locator('#repList .rrep').first().locator('.rb').count(), 26);
    assert.deepStrictEqual(await names(), ['Walk', 'Pilates, Physio', 'Ten'], 'Walk: 2 in 26 weeks, still fewest');
    await p.click('label:has(#rvArch)'); await p.waitForTimeout(100);
    assert.deepStrictEqual(await names(), ['Walk', 'Pilates, Physio'], 'archived hidden');
    await p.click('label:has(#rvList)'); await p.waitForTimeout(100);
    assert.strictEqual(await p.locator('#repList .rrep').count(), 0, 'no cards in list view');
    const rows = await p.$$eval('#repList .rtr:not(.rth)', rs => rs.map(r => [...r.children].map(c => c.textContent).join(' ').trim()));
    assert.deepStrictEqual(rows, ['Walk 1 2 2 0.1', 'Pilates, Physio 2 3 3 1.5']);
    // Reopening, even after a reload, keeps the choices.
    await p.reload(); await p.waitForSelector('.day');
    await p.click('#repBtn'); await p.waitForTimeout(150);
    assert.strictEqual(await p.$eval('#rvBy', e => e.value), 'colour');
    assert.strictEqual(await p.$eval('#rvWeeks', e => e.value), '26');
    assert.strictEqual(await p.$eval('#rvList', e => e.checked), true);
    assert.strictEqual(await p.$eval('#rvArch', e => e.checked), false);
    assert.strictEqual(await p.locator('#repList .rtr:not(.rth)').count(), 2);
    noErrors(p);
  });

  await r.step('Report view: Due first puts late tiles at the top; Classic shows the controls as a dialog', async () => {
    const p = await fresh(board({ tiles: [T.pilates, T.walk, T.physio], look: 'classic' }, [place(T.physio, WEEK, 1)]));
    await p.click('#repBtn'); await p.waitForTimeout(150);
    await p.selectOption('#rvSort', 'due'); await p.waitForTimeout(100);
    assert.deepStrictEqual(await p.$$eval('#repList .rrep .rh b', bs => bs.map(x => x.textContent)), ['Physio', 'Pilates', 'Walk']);
    assert.strictEqual(await p.$eval('#repView legend', e => getComputedStyle(e).position), 'static', 'legend shown');
    assert.strictEqual(await p.$eval('#rvSort', e => getComputedStyle(e).opacity), '1', 'select shown, not a chip');
    assert.strictEqual(await p.$eval('#repList .rrep', e => getComputedStyle(e).borderRadius), '0px', 'square cards');
    noErrors(p);
  });

  await r.step('ten tile colours: the four teals can be picked, saved, and are painted', async () => {
    const p = await fresh(board({ tiles: [T.pilates] }));
    await p.click('[data-act="editmode"]'); await p.click('.tile[data-tile="pil"]');
    assert.strictEqual(await p.locator('#swatches .sw').count(), 10);
    await p.click('#swatches [data-c="9"]');
    await p.click('#tileForm button[type="submit"]'); await p.waitForTimeout(150);
    assert.strictEqual((await libNow(p)).tiles[0].color, 9);
    await p.click('[data-act="editmode"]');
    const [bg, fg] = await p.$eval('.tile[data-tile="pil"]', e => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
    assert.notStrictEqual(bg, 'rgba(0, 0, 0, 0)', 'cc9 painted');
    // Classic's teals are light, so even the darkest keeps black text.
    assert.notStrictEqual(fg, 'rgb(255, 255, 255)', `text ${fg} on ${bg}`);
    noErrors(p);
  });

  await r.step('Windows Classic is the only look: retired looks switch to it and Settings has no picker', async () => {
    for (const old of ['xp', 'y2k', 'cobalt', 'brown', 'riviera', undefined]) {
      const q = await fresh(board({ tiles: [T.pilates], look: old }));
      assert.strictEqual(await q.evaluate(() => document.documentElement.dataset.look), 'classic', String(old));
      assert.strictEqual(await q.locator('.bub').count(), 0, 'no animated bubbles');
      await q.click('#setBtn');
      assert.strictEqual(await q.locator('#setDlg [data-look]').count(), 0, 'no look picker');
      await q.click('#setDone');
      noErrors(q);
    }
  });

  // Gradients. Today is Wed 21 Oct 2026.
  const marksNow = p => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('tw2:marks') || '{}')));
  const cell = (p, d) => p.locator(`#gGrid .gc[data-d="${d}"]`);
  const cellBg = (p, d) => cell(p, d).evaluate(e => e.style.background);
  async function newTracker(p, name, pal) {
    await p.click('[data-gact="new"]');
    await p.fill('#gName', name);
    if (pal) await p.check(`#gPals input[value="${pal}"]`);
    await p.click('#gradForm button[type="submit"]'); await p.waitForTimeout(150);
  }

  await r.step('Gradients: a tab of its own; make a tracker, log today in one tap, tap again to clear', async () => {
    const p = await fresh(board({ tiles: [T.pilates] }));
    await p.click('#tabGrad');
    assert.ok(await p.isVisible('#grad'));
    assert.ok(!(await p.isVisible('#days')) && !(await p.isVisible('#tray')) && !(await p.isVisible('#bank')), 'week board hidden');
    assert.match(await p.textContent('#gBody'), /Give each day a colour/);
    await newTracker(p, 'Mood');
    assert.deepStrictEqual((await libNow(p)).grads.map(g => [g.name, g.pal, g.labels.length]), [['Mood', 'mood', 5]]);
    assert.strictEqual(await p.textContent('#gYearLab'), 'Mood, 2026');
    await p.click('#gToday [data-v="1"]');
    let m = await marksNow(p);
    assert.deepStrictEqual(m.map(x => [x.date, x.v, x.deleted]), [['2026-10-21', 1, false]]);
    assert.strictEqual(await p.getAttribute('#gToday [data-v="1"]', 'aria-pressed'), 'true');
    assert.match(await cell(p, '2026-10-21').getAttribute('aria-label'), /21 Oct: Good/);
    assert.match(await p.textContent('.gleg'), /Good 1/);
    await p.click('#gToday [data-v="1"]');
    m = await marksNow(p);
    assert.ok(m[0].deleted, 'tapping the chosen colour again clears the day');
    assert.strictEqual(await cellBg(p, '2026-10-21'), '');
    noErrors(p);
  });

  await r.step('Gradients: the year grid has square cells, one per real day, and future days are locked', async () => {
    const p = await fresh(board({ grads: [{ id: 'g1', name: 'Mood', pal: 'mood' }] }));
    await p.click('#tabGrad');
    assert.strictEqual(await p.locator('#gGrid .gc[data-d]').count(), 365);
    const box = await cell(p, '2026-01-01').boundingBox();
    assert.ok(Math.abs(box.width - box.height) < 0.5 && box.width === 16, `16 px square: ${box.width} x ${box.height}`);
    assert.ok(await cell(p, '2026-10-22').isDisabled(), 'tomorrow is locked');
    assert.ok(!(await cell(p, '2026-10-21').isDisabled()));
    assert.ok(await p.isDisabled('#gNextY'), 'no going past this year');
    await p.click('#gPrevY');
    assert.strictEqual(await p.textContent('#gYearLab'), 'Mood, 2025');
    assert.ok(!(await cell(p, '2025-12-31').isDisabled()));
    noErrors(p);
  });

  await r.step('Gradients: tapping a day zooms into its month, where past days can be set and cleared', async () => {
    const p = await fresh(board({ grads: [{ id: 'g1', name: 'Mood', pal: 'mood' }] }));
    await p.click('#tabGrad');
    await cell(p, '2026-10-14').click();
    assert.ok(await p.isVisible('#monDlg'));
    assert.strictEqual(await p.textContent('#monTitle'), 'Mood, October 2026');
    assert.strictEqual(await p.textContent('#monDay'), 'Wed 14 Oct');
    // Big targets: at least 40 px tall (Apple suggests 44 pt for touch).
    const big = await p.locator('#monGrid .mc[data-d="2026-10-14"]').boundingBox();
    assert.ok(big.height >= 40 && big.width >= 40, `${big.width} x ${big.height}`);
    // The week columns follow "Week starts on" (Saturday here).
    assert.strictEqual(await p.locator('#monGrid .wd').first().textContent(), 'S');
    assert.strictEqual(await p.locator('#monGrid .mc.blank').count(), 5, 'Oct 2026 starts on a Thursday');
    await p.click('#monPick [data-v="3"]');
    await p.click('#monGrid .mc[data-d="2026-10-13"]');
    assert.strictEqual(await p.textContent('#monDay'), 'Tue 13 Oct');
    await p.click('#monPick [data-v="0"]');
    assert.ok(await p.isDisabled('#monGrid .mc[data-d="2026-10-22"]'), 'future days locked');
    assert.ok(await p.isDisabled('#monNext'), 'no months after this one');
    await p.click('#monPrev');
    assert.strictEqual(await p.textContent('#monTitle'), 'Mood, September 2026');
    assert.strictEqual(await p.textContent('#monDay'), 'Pick a day');
    assert.ok(await p.isDisabled('#monPick [data-v="0"]'));
    await p.click('#monNext');
    await p.click('#monGrid .mc[data-d="2026-10-13"]'); await p.click('#monClear');
    await p.click('#monDlg [data-close]');
    const m = Object.fromEntries((await marksNow(p)).map(x => [x.date, x]));
    assert.strictEqual(m['2026-10-14'].v, 3); assert.ok(!m['2026-10-14'].deleted);
    assert.ok(m['2026-10-13'].deleted, 'cleared');
    assert.match(await cell(p, '2026-10-14').getAttribute('aria-label'), /14 Oct: Low/);
    assert.notStrictEqual(await cellBg(p, '2026-10-14'), '');
    noErrors(p);
  });

  await r.step('Gradients: several trackers, each with its own colours and days; the choice and tab are remembered', async () => {
    const p = await fresh(board({ grads: [{ id: 'g1', name: 'Mood', pal: 'mood' }] }));
    await p.click('#tabGrad');
    await p.click('#gToday [data-v="0"]');
    await newTracker(p, 'Hair wash', 'yesno');
    assert.strictEqual(await p.textContent('#gYearLab'), 'Hair wash, 2026');
    assert.deepStrictEqual(await p.$$eval('#gToday button', b => b.map(x => x.textContent)), ['Yes', 'No']);
    assert.strictEqual(await p.getAttribute('#gToday [data-v="0"]', 'aria-pressed'), 'false', 'Mood’s day is not Hair’s');
    await p.click('#gToday [data-v="0"]');
    // The dark blue "Yes" takes white text.
    assert.strictEqual(await p.$eval('#gToday [data-v="0"]', e => getComputedStyle(e).color), 'rgb(255, 255, 255)');
    await p.reload(); await p.waitForSelector('#grad:not([hidden])');
    assert.strictEqual(await p.textContent('#gYearLab'), 'Hair wash, 2026');
    await p.selectOption('#gPick', 'g1');
    assert.strictEqual(await p.getAttribute('#gToday [data-v="0"]', 'aria-pressed'), 'true');
    assert.strictEqual((await marksNow(p)).filter(x => !x.deleted).length, 2);
    await p.click('#tabWeek');
    assert.ok(await p.isVisible('#days'));
    noErrors(p);
  });

  await r.step('Gradients: editing renames the legend; a smaller colour set hides days but keeps them; delete asks twice', async () => {
    const p = await fresh(board({ grads: [{ id: 'g1', name: 'Mood', pal: 'mood' }] }));
    await p.click('#tabGrad');
    await cell(p, '2026-10-20').click(); await p.click('#monPick [data-v="4"]'); await p.click('#monDlg [data-close]');
    await p.click('[data-gact="edit"]');
    await p.fill('#gLabels input[data-i="0"]', 'Brilliant');
    await p.check('#gPals input[value="traffic"]');
    assert.ok(await p.isVisible('#gPalNote'), 'warns that days can be hidden');
    assert.strictEqual(await p.inputValue('#gLabels input[data-i="0"]'), 'Brilliant', 'typed label kept');
    assert.strictEqual(await p.inputValue('#gLabels input[data-i="1"]'), 'Okay', 'default label follows the new set');
    await p.click('#gradForm button[type="submit"]');
    assert.strictEqual(await cellBg(p, '2026-10-20'), '', 'day logged with colour 5 is hidden');
    assert.strictEqual((await marksNow(p)).find(x => x.date === '2026-10-20').v, 4, 'but kept');
    await p.click('[data-gact="edit"]'); await p.check('#gPals input[value="mood"]'); await p.click('#gradForm button[type="submit"]');
    assert.notStrictEqual(await cellBg(p, '2026-10-20'), '', 'back again');
    assert.deepStrictEqual((await libNow(p)).grads[0].labels, ['Brilliant', 'Good', 'Okay', 'Low', 'Bad']);
    await p.click('[data-gact="edit"]'); await p.click('#gDel');
    assert.ok(await p.isVisible('#gradDlg'), 'first tap only arms');
    await p.click('#gDel');
    assert.deepStrictEqual((await libNow(p)).grads, []);
    assert.ok((await marksNow(p)).every(x => x.deleted), 'its days go too');
    assert.match(await p.textContent('#gBody'), /Give each day a colour/);
    noErrors(p);
  });

  await r.step('Gradients: placing tiles and points are untouched by day colours', async () => {
    const p = await fresh(board({ tiles: [T.pilates], grads: [{ id: 'g1', name: 'Mood', pal: 'mood' }] }));
    await p.click('#tabGrad'); await p.click('#gToday [data-v="2"]'); await p.click('#tabWeek');
    assert.strictEqual(await balance(p), 0);
    assert.match(await addTile(p, 'Pilates', TODAY_IDX), /\+20/);
    assert.strictEqual((await placesNow(p)).length, 1);
    noErrors(p);
  });

  await b.close(); server.close();
  return r.report();
};

if (require.main === module) module.exports().then(f => process.exit(f ? 1 : 0));
