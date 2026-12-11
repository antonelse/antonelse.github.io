// Fast checks that need no browser and no network: the data files, the parsers of the sync scripts, the page head.
// Run:  node tests/data.mjs      (the sync Action runs it before it commits anything)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, checker } from './lib.mjs';
import { parseMusicGrid, parseRelease } from '../scripts/bandcamp-parse.mjs';
import { parseFanPage, parseSoundCloudLikes } from '../scripts/picks-parse.mjs';

const { ok, done } = checker('data');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const json = (f) => { try { return JSON.parse(read(f)); } catch (e) { ok(false, f + ' is valid JSON', String(e.message)); return null; } };
const evalGlobal = (f) => { const sb = { window: {}, console }; sb.window = sb; vm.createContext(sb); try { vm.runInContext(read(f), sb, { filename: f }); } catch (e) { ok(false, f + ' runs', String(e.message)); } return sb; };

/* every script compiles */
for (const dir of ['js', 'data']) for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((x) => x.endsWith('.js'))) {
  try { new vm.Script(read(`${dir}/${f}`), { filename: `${dir}/${f}` }); ok(true, `${dir}/${f} compiles`); } catch (e) { ok(false, `${dir}/${f} compiles`, String(e.message)); }
}

/* mixes and albums */
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const lib = json('data/library.json');
if (lib) {
  for (const k of ['mixes', 'albums']) {
    ok(Array.isArray(lib[k]) && lib[k].length > 0, `library.json has ${k}`, lib[k] && lib[k].length);
    const seen = new Set();
    for (const it of lib[k] || []) {
      ok(DATE.test(it.d || ''), `${k}: date format`, it);
      ok(typeof it.t === 'string' && it.t.trim().length > 0, `${k}: title`, it);
      ok(/^https:\/\//.test(it.u || ''), `${k}: https link`, it);
      ok(!seen.has(it.u), `${k}: no duplicate link`, it.u); seen.add(it.u);
    }
  }
  for (const it of lib.mixes || []) ok(/^[A-Z]{2}$/.test(it.p || ''), 'mix has a two-letter source tag', it);
}
const sbLib = evalGlobal('data/library.js');
ok(Array.isArray(sbLib.MIXES) && lib && sbLib.MIXES.length === lib.mixes.length, 'library.js matches library.json (mixes)', sbLib.MIXES && sbLib.MIXES.length);
ok(Array.isArray(sbLib.ALBUMS) && lib && sbLib.ALBUMS.length === lib.albums.length, 'library.js matches library.json (albums)', sbLib.ALBUMS && sbLib.ALBUMS.length);

/* picks, manual list, site content, photo */
const picks = json('data/picks.json');
if (picks) for (const k of ['albums', 'mixes']) ok(Array.isArray(picks[k]), `picks.json has ${k}`);
const man = json('data/manual.json');
if (man) { ok(Array.isArray(man.mixes) && Array.isArray(man.hide) && typeof man.dates === 'object', 'manual.json has mixes, hide and dates'); ok(man.picks && Array.isArray(man.picks.albums) && Array.isArray(man.picks.mixes), 'manual.json has picks'); }
const sd = evalGlobal('data/site-data.js');
const S = sd.SITE_DATA || {};
for (const k of ['WORK', 'EDUCATION', 'PUBLICATIONS', 'AWARDS']) ok(Array.isArray(S[k]) && S[k].length > 0, `SITE_DATA.${k} is a list`);
ok(Object.keys(S).length > 3, 'SITE_DATA has content', Object.keys(S));
const ph = evalGlobal('data/photo.js');
ok(ph.PHOTO && /^data:image\/jpeg;base64,/.test(ph.PHOTO.src || ''), 'photo.js holds a JPEG data URL');

/* parsers (fixtures written from the structure of the public pages) */
const blob = (o) => JSON.stringify(o).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const fan = parseFanPage(`<div id="pagedata" data-blob="${blob({ item_cache: { collection: { a1: { item_url: 'http://x.bandcamp.com/album/one', item_title: 'One &amp; Two', band_name: 'Band', item_type: 'album', purchased: '12 Mar 2025 10:00:00 GMT' } }, wishlist: { b1: { item_url: 'https://y.bandcamp.com/track/t', item_title: 'T', band_name: 'B', item_type: 'track' }, m1: { item_url: 'https://y.bandcamp.com/merch/x', item_title: 'Shirt', item_type: 'package' } } } })}"></div>`);
ok(Array.isArray(fan) && fan.length === 2, 'fan page: albums and tracks kept, merch dropped', fan);
ok(fan && fan[0].u === 'https://x.bandcamp.com/album/one' && fan[0].src === 'collection' && fan[0].d === '2025-03-12', 'fan page: https, source and date', fan && fan[0]);
ok(parseFanPage('<html>no blob</html>') === null, 'fan page: no data gives null (previous list is kept)');
const sc = parseSoundCloudLikes('<noscript><article><h2 itemprop="name"><a itemprop="url" href="/dj/a-mix">A mix</a></h2><a href="/dj">DJ</a></article><article><h2 itemprop="name"><a itemprop="url" href="/dj/sets/list">A list</a></h2></article></noscript>');
ok(Array.isArray(sc) && sc.length === 1 && /soundcloud\.com\/dj\/a-mix$/.test(sc[0].u || ''), 'soundcloud likes: playlists skipped', sc);
const grid = parseMusicGrid('<ol data-client-items="' + blob([{ page_url: '/album/alpha' }, { page_url: '/track/beta' }, { page_url: '/merch/shirt' }]) + '"></ol>', 'https://a.bandcamp.com');
ok(grid.length === 2 && grid[0] === 'https://a.bandcamp.com/album/alpha', 'bandcamp grid: albums and tracks only', grid);
const rel = parseRelease('<script type="application/ld+json">{"@type":"MusicAlbum","name":"Alpha","datePublished":"26 Nov 2026 00:00:00 GMT","byArtist":{"name":"Me"}}</script><title>Alpha | Me</title>', 'https://a.bandcamp.com/album/alpha');
ok(rel && /alpha/i.test(rel.t || ''), 'bandcamp release: title', rel);

for (const f of ['icon-16.png', 'icon-32.png', 'icon-192.png']) ok(fs.existsSync(path.join(ROOT, f)) && /rel="(apple-touch-)?icon"[^>]*href="[^"]*"/.test(read('index.html')) && read('index.html').includes(f), `${f} exists and is linked`);

/* the page head: description, social preview, image of the right size */
const html = read('index.html');
for (const k of ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card']) ok(new RegExp(`(property|name)="${k}"`).test(html), `index.html has ${k}`);
const img = /property="og:image" content="[^"]*\/([^"\/]+)"/.exec(html);
if (img && fs.existsSync(path.join(ROOT, img[1]))) {
  const b = fs.readFileSync(path.join(ROOT, img[1]));
  ok(b.slice(1, 4).toString() === 'PNG', 'preview image is a PNG');
  ok(b.readUInt32BE(16) === 1200 && b.readUInt32BE(20) === 630, 'preview image is 1200 x 630', [b.readUInt32BE(16), b.readUInt32BE(20)]);
  ok(b.length < 600 * 1024, 'preview image is under 600 KB', b.length);
} else ok(false, 'og:image names a file that exists in the project', img && img[1]);

done();
