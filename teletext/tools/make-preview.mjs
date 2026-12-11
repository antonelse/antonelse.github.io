// Makes preview.png (1200 x 630), the picture that shows up when the link is shared: a real screenshot of the index page.
// Development tool, not part of the site.  Run from the project folder:  node tools/make-preview.mjs
// (needs Playwright: npm i --no-save playwright && npx playwright install chromium)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, serve, playwright } from '../tests/lib.mjs';

const { chromium } = playwright();
const srv = await serve();
const b = await chromium.launch();
try {
  const ctx = await b.newContext({ viewport: { width: 1100, height: 820 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(srv.url + 'index.html#p100');
  await p.waitForFunction(() => window.TT && TT.ready && document.querySelector('#screen .r'));
  await p.waitForTimeout(600);
  const shot = await p.locator('#tv').screenshot();
  // centre it on a black 1200 x 630 card; the screen is about 4:3, so it fills the height
  const ctx1 = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const card = await ctx1.newPage();
  await card.setContent(`<body style="margin:0;background:#000;display:flex;align-items:center;justify-content:center;height:630px"><img style="height:630px;display:block" src="data:image/png;base64,${shot.toString('base64')}"></body>`);
  await card.waitForTimeout(200);
  const out = path.join(ROOT, 'preview.png');
  fs.writeFileSync(out, await card.screenshot({ type: 'png' }));
  console.log('wrote', out, fs.statSync(out).size, 'bytes');
} finally { await b.close(); await srv.close(); }
