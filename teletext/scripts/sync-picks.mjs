#!/usr/bin/env node
// Builds the pool for the "daily picks" page (410): albums from the Bandcamp wishlist and collection of the fan account,
// mixes from the likes of a SoundCloud profile. Output: data/picks.json (state) and data/picks.js (read by the site).
//
//   node scripts/sync-picks.mjs
//
// Fail-soft like the other scripts: a source that cannot be read keeps its previous entries and prints a warning.
// Politeness: generic identifying User-Agent, one request per page, no use of /api/ paths (Bandcamp's robots.txt),
// no bot-check workarounds. Hand-written entries: data/manual.json -> "picks": { "albums": [...], "mixes": [...] }
// (a mix can be just {"u": "https://soundcloud.com/..."}: its title is looked up).
// Lists exported from your own browser (tools/export-from-page.js): every *.json file in data/import/, same shape
// ({ "albums": [...] } and / or { "mixes": [...] }). They are treated like hand-written entries: always kept.
// Or no export at all: data/import/links.txt, one link per line (a Bandcamp album or track = an album pick, a SoundCloud
// track = a mix pick). Titles and artists are looked up once and remembered.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { warn, sleep, getText, getJSON, isChallenge } from './lib.mjs';
import { parseFanPage, parseSoundCloudLikes } from './picks-parse.mjs';
import { decode } from './bandcamp-parse.mjs';

const P = (f) => new URL('../' + f, import.meta.url);
const CFG = {
  bandcampFan: 'antonelse',            // bandcamp.com/<fan>: set to null to leave Bandcamp out
  soundcloudLikes: 'thefavela',        // soundcloud.com/<user>/likes: set to null to leave SoundCloud out
};
const readJSON = (f, dflt) => { try { return JSON.parse(readFileSync(P(f), 'utf8')); } catch { return dflt; } };
const prev = readJSON('data/picks.json', { albums: [], mixes: [] });
const manual = (readJSON('data/manual.json', {}).picks) || {};
const hide = new Set(readJSON('data/manual.json', {}).hide || []);
const status = {};

/* ---- albums: Bandcamp fan page (collection tab + wishlist tab) */
let albums = [];
if (CFG.bandcampFan) {
  const base = `https://bandcamp.com/${CFG.bandcampFan}`;
  for (const [src, url] of [['collection', base], ['wishlist', base + '/wishlist']]) {
    try {
      const html = await getText(url);
      if (isChallenge(html)) throw new Error('Bandcamp answered with a bot-check page');
      const items = parseFanPage(html);
      if (!items) throw new Error('no item data in the page (layout changed, or the list is private?)');
      const mine = items.filter((x) => x.src === src);
      albums.push(...mine); status['BC ' + src] = `${mine.length} read`;
      if (!mine.length) warn(`Bandcamp ${src}: the page has no items. Is the list public?`);
    } catch (e) {
      warn(`Bandcamp ${src}: ${e.message}. Kept the previous ${src} entries.`); status['BC ' + src] = 'kept previous';
      albums.push(...prev.albums.filter((x) => x.src === src && !x.manual));
    }
    await sleep(1200);
  }
} else albums.push(...prev.albums.filter((x) => !x.manual));

/* ---- mixes: SoundCloud likes */
let mixes = [];
if (CFG.soundcloudLikes) {
  try {
    const items = parseSoundCloudLikes(await getText(`https://soundcloud.com/${CFG.soundcloudLikes}/likes`));
    if (!items.length) throw new Error('no tracks found in the page (layout changed?)');
    mixes.push(...items); status.SC = `${items.length} read`;
  } catch (e) { warn(`SoundCloud likes: ${e.message}. Kept the previous list.`); status.SC = 'kept previous'; mixes.push(...prev.mixes.filter((x) => !x.manual)); }
} else mixes.push(...prev.mixes.filter((x) => !x.manual));

/* ---- by hand and from data/import/*.json, merge, write */
const imported = { albums: [], mixes: [] };
try {
  for (const f of readdirSync(P('data/import/')).filter((n) => n.endsWith('.json')).sort()) {
    const j = readJSON('data/import/' + f, null);
    if (!j) { warn(`data/import/${f}: not valid JSON, skipped.`); continue; }
    const str = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
    for (const x of Array.isArray(j.albums) ? j.albums : []) {
      if (x && /^https:\/\//.test(x.u || '') && str(x.t, 200)) imported.albums.push({ a: str(x.a, 120), t: str(x.t, 200), u: str(x.u, 300), src: x.src === 'wishlist' ? 'wishlist' : 'collection', ...(x.d ? { d: str(x.d, 10) } : {}) });
    }
    for (const x of Array.isArray(j.mixes) ? j.mixes : []) {
      if (x && /^https:\/\/(www\.)?soundcloud\.com\//.test(x.u || '') && str(x.t, 200)) imported.mixes.push({ a: str(x.a, 120), t: str(x.t, 200), u: str(x.u, 300) });
    }
    status['import ' + f] = 'read';
  }
} catch { /* no data/import folder: nothing to merge */ }
/* data/import/links.txt: plain links, one per line ("collection https://..." marks a Bandcamp link as owned instead of wished for) */
const titleCase = (s) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()).trim();
async function bandcampMeta(u) {
  const known = [...prev.albums].find((x) => x.u === u && !x.guess);
  if (known) return { a: known.a, t: known.t, d: known.d };
  try {
    const html = await getText(u);
    if (isChallenge(html)) throw new Error('bot-check page');
    const og = /<meta[^>]*property="og:title"[^>]*content="([^"]*)"/i.exec(html) || /<meta[^>]*content="([^"]*)"[^>]*property="og:title"/i.exec(html);
    const m = og && /^(.*), by (.+)$/s.exec(decode(og[1]));
    if (!m) throw new Error('no title in the page');
    return { t: m[1].trim(), a: m[2].trim() };
  } catch (e) {
    const url = new URL(u), slug = url.pathname.split('/').filter(Boolean)[1] || '';
    warn(`Bandcamp ${u}: ${e.message}. Title and artist guessed from the link: fix them in data/manual.json if they look wrong.`);
    return { t: titleCase(slug), a: titleCase(url.hostname.replace(/\.bandcamp\.com$/, '')), guess: true };
  } finally { await sleep(1000); }
}
try {
  for (const raw of readFileSync(P('data/import/links.txt'), 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /https?:\/\/\S+/.exec(line);
    if (!m) { warn(`links.txt: no link in "${line.slice(0, 50)}", skipped.`); continue; }
    let url; try { url = new URL(m[0]); } catch { warn(`links.txt: not a link: ${m[0]}`); continue; }
    url.search = ''; url.hash = ''; url.protocol = 'https:';
    const u = url.href.replace(/\/$/, ''), parts = url.pathname.split('/').filter(Boolean), host = url.hostname.replace(/^www\./, '');
    if (host === 'soundcloud.com') {
      if (parts.length === 2 && parts[1] !== 'sets') { const k = prev.mixes.find((x) => x.u === u && x.t); imported.mixes.push(k ? { u, t: k.t, a: k.a } : { u }); }   // a new one: title and uploader are looked up below
      else warn(`links.txt: ${u} is not a SoundCloud track (a playlist or a profile), skipped.`);
    } else if (/^(album|track)$/.test(parts[0] === undefined ? '' : parts[0])) {
      const meta = await bandcampMeta(u);
      imported.albums.push({ ...meta, u, src: /^collection\b/i.test(line) ? 'collection' : 'wishlist' });
    } else warn(`links.txt: ${u} is not a Bandcamp album or track link, skipped.`);
  }
  status['import links.txt'] = 'read';
} catch { /* no links.txt */ }
albums.push(...(manual.albums || []).map((x) => ({ src: 'wishlist', ...x, manual: true })), ...imported.albums.map((x) => ({ ...x, manual: true })));
mixes.push(...(manual.mixes || []).map((x) => ({ ...x, manual: true })), ...imported.mixes.map((x) => ({ ...x, manual: true })));
// a hand-added mix may be just a SoundCloud link: SoundCloud's oEmbed endpoint gives its title and uploader
for (const x of mixes) {
  if (!x.manual || x.t || !/^https:\/\/soundcloud\.com\//.test(x.u || '')) continue;
  try {
    const o = await getJSON('https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(x.u)), by = ` by ${o.author_name}`;
    x.t = o.title.endsWith(by) ? o.title.slice(0, -by.length) : o.title; x.a = x.a || o.author_name;
  } catch (e) { warn(`Could not read the title of ${x.u} (${e.message}). Add "t" and "a" in data/manual.json.`); }
}
const uniq = (arr) => { const seen = new Set(); return arr.filter((x) => x.u && x.t && !hide.has(x.u) && !seen.has(x.u) && seen.add(x.u)); };
const key = (d) => d || '0000';
albums = uniq(albums).sort((a, b) => key(b.d).localeCompare(key(a.d)) || a.t.localeCompare(b.t));
mixes = uniq(mixes);

const next = { albums, mixes };
if (JSON.stringify({ albums: prev.albums, mixes: prev.mixes }) === JSON.stringify(next) && existsSync(P('data/picks.js'))) console.log('No changes.', JSON.stringify(status));
else {
  const stamp = new Date().toISOString().slice(0, 10);
  writeFileSync(P('data/picks.json'), JSON.stringify({ synced: stamp, ...next }, null, 1) + '\n');
  writeFileSync(P('data/picks.js'), `/* Generated by scripts/sync-picks.mjs on ${stamp}. Do not edit: put your own additions in data/manual.json ("picks"). */\nwindow.PICKS = ${JSON.stringify({ ...next, synced: stamp }, null, 1)};\n`);
  console.log(`${albums.length} albums, ${mixes.length} mixes written (${stamp}).`, JSON.stringify(status));
}
