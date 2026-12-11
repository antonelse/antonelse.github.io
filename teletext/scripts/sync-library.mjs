#!/usr/bin/env node
// Builds the site's library of releases: every mix / radio show and every Bandcamp release, newest first,
// each with its own link. Output: data/library.json (state, used on the next run) and data/library.js (read by the site).
//
//   node scripts/sync-library.mjs          (Node 18+, no dependencies)
//
// Sources (all public pages or key-less APIs):
//   Mixcloud API · hearthis.at API · SoundCloud playlist page · Rocket Radio (its own GraphQL API) · Bandcamp pages
// A source that fails (network, a bot challenge, a changed page) never wipes data: its previous entries are kept
// and a warning is printed (shown as an annotation in the GitHub Action run).
// Hand-written additions and corrections live in data/manual.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { parseMusicGrid, parseRelease } from './bandcamp-parse.mjs';
import { warn, sleep, getJSON, getText, isChallenge } from './lib.mjs';

const P = (f) => new URL('../' + f, import.meta.url);
const CFG = {
  mixcloud: 'antonelse',
  hearthis: 'antonelse',
  soundcloud: { user: 'antonelse', set: 'mixes' },   // set to null to leave SoundCloud out altogether
  // Rocket Radio series slugs (rocketradiolive.com/series/<slug>) and which of their episodes are HZZØ's: the NSV series
  // has other curators and no artist data. HZZØ's run starts at NSV Worldwide 006 (Feb 2017); a title naming him also counts.
  rocketRadio: { base: 'https://rocketradiolive.com', series: ['nsv'], mine: (t) => /hzz|h\.z\.z/i.test(t) || +((/NSV Worldwide\s+(\d+)/i.exec(t) || [])[1]) >= 6 },
  bandcamp: 'https://antonelse.bandcamp.com',
};
const clean = (s) => String(s || '').replace(/^\s*\|\s*/, '').replace(/\s+/g, ' ').trim();
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/* ---------------------------------------------------------------- mixes */
async function mixcloud() {
  const out = [];
  let url = `https://api.mixcloud.com/${CFG.mixcloud}/cloudcasts/?limit=100`;
  while (url) {
    const j = await getJSON(url);
    for (const x of j.data || []) {
      let t = clean(x.name), d = x.created_time.slice(0, 10);
      // "FEP001 | sept '17": the monthly mixes made for RadioCULT. The month in the title is the real one
      // (the upload date can be months later), so use it and give the series a readable name.
      const f = /^FEP\s*(\d+)\s*\|\s*([a-z]+)\.?\s*'?(\d\d)\b/i.exec(t);
      if (f && MONTHS[f[2].toLowerCase()]) { d = `20${f[3]}-${String(MONTHS[f[2].toLowerCase()]).padStart(2, '0')}`; t = `FEP${f[1].padStart(3, '0')} · for RadioCULT`; }
      out.push({ d, t, p: 'MC', u: x.url });
    }
    url = j.paging && j.paging.next;
  }
  return out;
}

async function hearthis() {
  const out = [];
  for (let page = 1; page < 20; page++) {
    const j = await getJSON(`https://api-v2.hearthis.at/${CFG.hearthis}/?type=tracks&page=${page}&count=50`);
    if (!Array.isArray(j) || !j.length) break;
    for (const x of j) out.push({ d: (x.release_date || x.created_at || '').slice(0, 10), t: clean(x.title), p: 'HT', u: x.permalink_url || x.uri });
  }
  return out;
}

// SoundCloud has no key-less API. The public playlist page carries its tracks as embedded JSON, but only the
// first five are fully described; later ones are bare ids that need an API key. Those are reported, and can be
// added by hand to data/manual.json.
// The playlist page only describes its first few tracks; the others come as bare ids ("stubs").
// A stub is resolved through SoundCloud's key-less oEmbed endpoint (gives the title), then its permalink is
// rebuilt from the title and verified (the oEmbed answer for that URL must name the same track id).
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
async function oembed(url) { return getJSON('https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(url)); }
async function resolveStub(id) {
  const o = await oembed(`https://api.soundcloud.com/tracks/${id}`);
  const base = (o.author_url || '').replace(/\/$/, '');
  const noBy = o.title.replace(/\s+by\s+[^/]+$/i, '');
  const tries = [...new Set([noBy.replace(/\./g, ''), noBy, o.title.replace(/\./g, ''), o.title].map(slug))];
  for (const s of tries) {
    try {
      const u = `${base}/${s}`, j = await oembed(u);
      if (new RegExp(`tracks%2F${id}\\b`).test(j.html || '')) {
        let d = '';
        try {                                                          // the track's own page knows the upload date
          const m = /window\.__sc_hydration\s*=\s*(\[.*?\]);\s*<\/script>/s.exec(await getText(u));
          const snd = m && JSON.parse(m[1]).find((x) => x.hydratable === 'sound');
          d = snd ? (snd.data.display_date || snd.data.created_at || '').slice(0, 10) : '';
        } catch { /* date stays empty, the title may carry it */ }
        return { title: noBy, url: u, d };
      }
    } catch { /* wrong guess, try the next spelling */ }
  }
  return { title: o.title, url: '', d: '' };
}

async function soundcloud() {
  const { user, set } = CFG.soundcloud;
  const html = await getText(`https://soundcloud.com/${user}/sets/${set}`);
  const m = /window\.__sc_hydration\s*=\s*(\[.*?\]);\s*<\/script>/s.exec(html);
  if (!m) throw new Error('SoundCloud page has no embedded data (layout changed?)');
  const pl = JSON.parse(m[1]).find((x) => x.hydratable === 'playlist');
  if (!pl || !pl.data || !Array.isArray(pl.data.tracks)) throw new Error('SoundCloud playlist not found in the page');
  const manualIds = new Set((manual.mixes || []).map((x) => String(x.scId || '')));
  const add = (t, d, u) => {
    const dm = /\b(\d\d)\.(\d\d)\.(\d\d)\b/.exec(t);                 // "... 20.07.23": the date of the show beats the upload date
    return { d: dm ? `20${dm[3]}-${dm[2]}-${dm[1]}` : d, t: clean(t), p: 'SC', u: u.replace(/^http:/, 'https:') };
  };
  const out = [];
  for (const t of pl.data.tracks) {
    if (t.title && t.permalink_url) { out.push(add(t.title, (t.display_date || t.created_at || '').slice(0, 10), t.permalink_url)); continue; }
    if (!t.id || manualIds.has(String(t.id))) continue;                // not described, but already listed by hand
    try {
      const r = await resolveStub(t.id);
      if (r.url) out.push(add(r.title, r.d, r.url));
      else warn(`SoundCloud: track ${t.id} "${r.title}" of the "${set}" playlist has no readable link. Add it to data/manual.json (mixes, with "scId": ${t.id}).`);
    } catch (e) { warn(`SoundCloud: track ${t.id} of the "${set}" playlist could not be resolved (${e.message}). Add it to data/manual.json (mixes, with "scId": ${t.id}).`); }
  }
  return out;
}

async function rocketRadio() {
  const { base, series, mine } = CFG.rocketRadio, out = [];
  const gql = async (query, variables) => {
    const j = await getJSON(`${base}/api/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
    if (j.errors && !j.data) throw new Error(j.errors[0].message);
    return j.data;
  };
  for (const slug of series) {
    const s = (await gql('query($s:String){Series(where:{slug:{equals:$s}}){docs{id}}}', { s: slug })).Series.docs[0];
    if (!s) throw new Error(`Rocket Radio series "${slug}" not found`);
    for (let page = 1, pages = 1; page <= pages; page++) {
      const e = (await gql('query($id:JSON,$page:Int){Episodes(where:{series:{equals:$id}},sort:"-startDate",page:$page){totalPages docs{slug title startDate}}}', { id: s.id, page })).Episodes;
      pages = e.totalPages;
      for (const x of e.docs.filter((y) => mine(y.title))) {
        let t = clean(x.title).replace(/\s+-\s+/g, ' · ');
        if (!/hzz/i.test(t)) t += ' · by Hzzø';                       // the early episodes do not say whose mix it is
        out.push({ d: x.startDate.slice(0, 10), t, p: 'RR', u: `${base}/episodes/${x.slug}` });
      }
    }
  }
  return out;
}

/* ---------------------------------------------------------------- albums (Bandcamp) */
async function bandcamp(known) {
  const base = CFG.bandcamp;
  const grid = await getText(`${base}/music`);
  if (isChallenge(grid)) throw new Error('Bandcamp answered with a bot-check page instead of the discography, so albums were not refreshed');
  const urls = parseMusicGrid(grid, base);
  if (!urls.length) throw new Error('no releases found on the Bandcamp /music page (layout changed?)');
  const out = [];
  for (const u of urls) {
    const prev = known.get(u);
    if (prev && /^\d{4}-\d\d/.test(prev.d)) { out.push(prev); continue; }   // already dated: do not ask again
    await sleep(700);
    const page = await getText(u);
    if (isChallenge(page)) throw new Error('Bandcamp started a bot-check part-way: album dates not refreshed');
    const r = parseRelease(page, u);
    if (r) out.push(r); else warn(`Bandcamp: could not read ${u}`);
  }
  return out;
}

/* ---------------------------------------------------------------- state, merge, write */
const readJSON = (f, dflt) => { try { return JSON.parse(readFileSync(P(f), 'utf8')); } catch { return dflt; } };
const yearOf = (meta) => { const m = /(\d{4})(?:\s*[–-]\s*(\d{2,4}))?/.exec(meta || ''); return !m ? '' : m[2] ? (m[2].length === 2 ? '20' + m[2] : m[2]) : m[1]; };
// Albums known from the old site (title + year only). Used until Bandcamp itself can be read.
function seedAlbums() {
  const ctx = { window: {} }; vm.createContext(ctx);
  vm.runInContext(readFileSync(P('data/site-data.js'), 'utf8'), ctx);
  return (ctx.window.SITE_DATA.PROJECTS.AUDIO || [])
    .filter((x) => /bandcamp\.com\/(album|track)\//.test(x.linkUrl || ''))
    .map((x) => ({ d: yearOf(x.meta), t: x.title, u: x.linkUrl, k: 'album' }));
}
// sort key: unknown month or day counts as the newest of its period
const key = (d) => { const [y = '0000', m = '99', dd = '99'] = (d || '').split('-'); return `${y}-${m}-${dd}`; };
const byNewest = (a, b) => key(b.d).localeCompare(key(a.d)) || a.t.localeCompare(b.t);
const uniq = (arr) => { const seen = new Set(); return arr.filter((x) => x.u && x.t && !seen.has(x.u) && seen.add(x.u)); };

const prev = readJSON('data/library.json', { mixes: [], albums: [], albumsFrom: 'seed' });
const manual = readJSON('data/manual.json', {});
const status = {};

const mixSources = { MC: mixcloud, HT: hearthis, ...(CFG.soundcloud ? { SC: soundcloud } : {}), RR: rocketRadio };
let mixes = [];
for (const [tag, fn] of Object.entries(mixSources)) {
  try { const r = await fn(); mixes.push(...r); status[tag] = `${r.length} fetched`; }
  catch (e) { warn(`${tag}: ${e.message}. Kept the previous ${tag} entries.`); status[tag] = 'kept previous'; mixes.push(...prev.mixes.filter((x) => x.p === tag)); }
}
mixes.push(...(manual.mixes || []));

let albums = prev.albums && prev.albums.length ? prev.albums : seedAlbums(), albumsFrom = prev.albumsFrom || 'seed';
try {
  albums = await bandcamp(new Map(prev.albums.map((a) => [a.u, a])));
  albumsFrom = 'bandcamp'; status.BC = `${albums.length} fetched`;
} catch (e) { warn(`BC: ${e.message}. Kept the previous album list (${albumsFrom}).`); status.BC = 'kept previous'; }


for (const x of [...mixes, ...albums]) { const o = (manual.dates || {})[x.u]; if (o) x.d = o; }   // hand-fixed dates win over every source
const hide = new Set(manual.hide || []);
mixes = uniq(mixes).filter((x) => !hide.has(x.u)).sort(byNewest);
albums = uniq(albums).filter((x) => !hide.has(x.u)).sort(byNewest);

const next = { mixes, albums, albumsFrom };
if (JSON.stringify({ mixes: prev.mixes, albums: prev.albums, albumsFrom: prev.albumsFrom }) === JSON.stringify(next) && existsSync(P('data/library.js'))) {
  console.log('No changes.', JSON.stringify(status));
} else {
  const stamp = new Date().toISOString().slice(0, 10);
  writeFileSync(P('data/library.json'), JSON.stringify({ synced: stamp, ...next }, null, 1) + '\n');
  writeFileSync(P('data/library.js'),
    `/* Generated by scripts/sync-library.mjs on ${stamp}. Do not edit: add things to data/manual.json instead. */\n` +
    `window.MIXES = ${JSON.stringify(mixes, null, 1)};\nwindow.ALBUMS = ${JSON.stringify(albums, null, 1)};\n` +
    `window.LIB_SYNCED = '${stamp}';\nwindow.LIB_ALBUMS_FROM = '${albumsFrom}';\n`);
  console.log(`${mixes.length} mixes, ${albums.length} albums written (${stamp}).`, JSON.stringify(status));
}
