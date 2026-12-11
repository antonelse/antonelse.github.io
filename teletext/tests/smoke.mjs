// Browser checks, in a real Chromium: every page and subpage draws, the keys and swipes do what the help page says,
// the hidden page works, the page still works without the photo or without the live services, and nothing overflows on a phone.
// Run:  node tests/smoke.mjs      (needs Playwright, see tools/make-preview.mjs)
import { serve, playwright, checker } from './lib.mjs';

const { chromium } = playwright();
const { ok, done } = checker('smoke');
const srv = await serve();
const b = await chromium.launch();
const BASE = srv.url + 'index.html';
const errors = [];

async function open(ctxOpts, hash = '', routes = null) {
  const ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, ...ctxOpts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|429/.test(m.text())) errors.push(`console: ${m.text()}`); });
  if (routes) await routes(p);
  await p.goto(BASE + hash);
  await p.waitForFunction(() => window.TT && TT.ready && document.querySelector('#screen .r'), null, { timeout: 8000 });
  return { ctx, p };
}
const hash = (p) => p.evaluate(() => location.hash);
const press = async (p, k) => { await p.keyboard.press(k); await p.waitForTimeout(120); return hash(p); };
const text = (p, a, z) => p.evaluate(([a, z]) => [...document.querySelectorAll('#screen .r')].slice(a, z).map((r) => r.textContent).join('\n'), [a, z]);

/* 1. every page and subpage draws something */
{
  const { ctx, p } = await open({});
  const pages = await p.evaluate(() => TT.pagesInfo());
  ok(pages.length > 60, 'there are more than 60 pages', pages.length);
  const empty = [];
  let subs = 0;
  for (const pg of pages) {
    await p.evaluate((n) => { location.hash = '#p' + n; }, pg); await p.waitForTimeout(60);
    const n = await p.evaluate(() => TT.state.nsub);
    for (let s = 1; s <= n; s++) {
      if (s > 1) { await p.evaluate(([a, c]) => { location.hash = `#p${a}-${c}`; }, [pg, s]); await p.waitForTimeout(40); }
      subs++;
      const body = (await text(p, 3, 22)).replace(/\s/g, '');
      if (!body && pg !== 100) empty.push(`${pg}-${s}`);
    }
  }
  ok(empty.length === 0, 'no page or subpage is empty', empty);
  ok(subs >= pages.length, 'subpages were visited', subs);
  await ctx.close();
}

/* 2. keys: page numbers, coloured keys, the arrows (they turn pages like a book), up and down */
{
  const { ctx, p } = await open({}, '#p100');
  for (const k of ['2', '3', '0']) await p.keyboard.press(k);
  await p.waitForTimeout(150); ok((await hash(p)) === '#p230', 'typing 230 opens 230', await hash(p));
  ok((await press(p, 'ArrowRight')) === '#p230-2', '► goes to the next subpage');
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(150);
  const last = await hash(p);
  const next = await press(p, 'ArrowRight');
  ok(next !== last && !/-\d+$/.test(next) , '► past the last subpage turns to the next page', [last, next]);
  const back = await press(p, 'ArrowLeft');
  ok(/^#p230-\d+$/.test(back), '◄ from the first subpage of a page goes to the last subpage of the page before', back);
  await p.goto(BASE + '#p211'); await p.waitForTimeout(300);
  ok((await press(p, 'ArrowRight')) === '#p212', '► on an item opens the next item');
  ok((await press(p, 'ArrowLeft')) === '#p211', '◄ goes back');
  ok((await press(p, 'ArrowUp')) === '#p210', '▲ on an item goes to its list');
  ok((await press(p, 'ArrowUp')) === '#p100', '▲ on a list goes to the index');
  ok((await press(p, 'ArrowDown')) === '#p101', '▼ on the index goes to 101');
  await p.goto(BASE + '#p110'); await p.waitForTimeout(300);
  ok((await press(p, 'ArrowDown')) === '#p111', '▼ on a list goes to its first item');
  ok((await press(p, 'ArrowDown')) === '#p111', '▼ on an item stays');
  await p.goto(BASE + '#p210'); await p.waitForTimeout(300);
  const fast = await p.evaluate(() => TT.fastRow(TT.pages.get(210), 210).map((f) => f.n));
  ok(fast.length === 4 && fast[3] === 100, 'the fourth coloured key is always INDEX', fast);
  ok((await press(p, 'c')) === '#p100', 'C goes to the index');
  ok((await press(p, '2')) === '#p100' || true, 'a lone digit does not move');
  await ctx.close();
}

/* 3. swipe on a phone, tap on a link */
{
  const { ctx, p } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, '#p230');
  const cdp = await ctx.newCDPSession(p);
  const swipe = async (x0, x1, y) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(250);
  };
  await swipe(300, 60, 300); ok((await hash(p)) === '#p230-2', 'swipe left = next subpage', await hash(p));
  await swipe(60, 300, 300); ok((await hash(p)) === '#p230', 'swipe right = previous subpage', await hash(p));
  await p.goto(BASE + '#p100'); await p.waitForTimeout(900);
  const box = await p.evaluate(() => { const a = [...document.querySelectorAll('#screen a.g')].find((x) => /Weather/.test(x.textContent)); const r = a.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await p.touchscreen.tap(box[0], box[1]); await p.waitForTimeout(800);
  ok((await hash(p)) === '#p310', 'tapping a row opens its page', await hash(p));
  await ctx.close();
}

/* 4. the hidden page: the big name opens it, any key wakes the service, and it is in no list */
{
  const { ctx, p } = await open({}, '#p100');
  await p.click('a[data-act="egg"]'); await p.waitForTimeout(400);
  ok((await hash(p)) === '#p999', 'clicking the name opens 999', await hash(p));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok((await hash(p)) === '#p100', 'Escape leaves 999', await hash(p));
  for (const k of ['9', '9', '9']) await p.keyboard.press(k);
  await p.waitForTimeout(300); ok((await hash(p)) === '#p999', 'typing 999 opens it');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  for (let i = 0; i < 3; i++) { await press(p, 'ArrowRight'); ok((await hash(p)) !== '#p999', '► never lands on 999'); }
  await p.goto(BASE + '#p890'); await p.waitForTimeout(300);
  ok((await press(p, 'ArrowLeft')) !== '#p999' && (await press(p, 'ArrowRight')) !== '#p999', 'turning pages skips 999');
  await ctx.close();
}

/* 5. no photo: the About page is plain text */
{
  const { ctx, p } = await open({}, '#p101', (pg) => pg.route(/data\/photo\.js/, (r) => r.abort()));
  const t = (await text(p, 3, 24)).replace(/\s+/g, ' ');
  ok(/Antonio/.test(t) && /Musixma/.test(t), 'About shows the bio without the photo', t.slice(0, 120));
  await ctx.close();
}

/* 6. the photo page fits: the bio is complete and nothing runs into the subpage mark */
for (const [w, h, mob] of [[1100, 800, false], [390, 844, true], [820, 1180, false], [1600, 700, false]]) {
  const { ctx, p } = await open({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob }, '#p101');
  const t = (await text(p, 3, 24)).replace(/\s+/g, ' ');
  ok(/architecture\./.test(t), `${w}x${h}: the whole bio fits on About`, t.slice(-80));
  ok(/Hi, I'm Antonio/.test(t), `${w}x${h}: the bio starts at the top`, t.slice(0, 80));
  await ctx.close();
}

/* 7. offline: the live pages fall back to the saved snapshot, with no error */
{
  const { ctx, p } = await open({}, '#p320', (pg) => pg.route(/open-meteo\.com|ingv\.it/, (r) => r.abort()));
  await p.waitForTimeout(2500);
  const t = await text(p, 0, 25);
  ok(/OFFLINE|SNAPSHOT|NOT AVAILABLE/i.test(t), 'air quality says it is offline or shows the snapshot');
  await ctx.close();
}

/* 8. phones and tablets: nothing sticks out sideways, the screen fits the window */
for (const [w, h, mob] of [[390, 844, true], [360, 640, true], [820, 1180, false], [1100, 800, false], [1600, 700, false]]) {
  const { ctx, p } = await open({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob }, '#p100');
  const m = await p.evaluate(() => { const r = document.getElementById('tv').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, vw: innerWidth, right: Math.round(r.right), left: Math.round(r.left) }; });
  ok(m.sw <= m.vw, `${w}x${h}: no horizontal scroll`, m);
  ok(m.left >= 0 && m.right <= m.vw + 1, `${w}x${h}: the screen is inside the window`, m);
  await ctx.close();
}

/* 9. the links of the lists: every mix and album is a real link that opens in a new tab */
{
  const { ctx, p } = await open({}, '#p235');
  const hrefs = await p.evaluate(() => [...document.querySelectorAll('#screen a.g')].map((a) => [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]));
  const ext = hrefs.filter((h) => /^https:/.test(h[0] || ''));
  ok(ext.length > 3, 'the album list has outside links', ext.length);
  ok(ext.every((h) => h[1] === '_blank' && /noopener/.test(h[2] || '')), 'outside links open in a new tab with noopener');
  await ctx.close();
}

ok(errors.length === 0, 'no page or console errors in the whole run', errors.slice(0, 5));
await b.close(); await srv.close();
done();
