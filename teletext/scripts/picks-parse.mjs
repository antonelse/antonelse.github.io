// Pure parsers for the "daily picks" sources (kept apart so they can be tested without network access).
// Both were written from the structure of the public pages and could not be run against the live pages from the
// build environment (bot checks / robots rules), so the first Action run is the real test: an empty result is
// reported as a warning and the previous list is kept.
import { decode, toISO } from './bandcamp-parse.mjs';

const clean = (s) => decode(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/* A Bandcamp fan page (bandcamp.com/<fan> or /<fan>/wishlist) carries the first batch of items as JSON in
   <div id="pagedata" data-blob="...">: item_cache.collection and item_cache.wishlist, keyed by item. Only the
   first batch is read: the rest is loaded through /api/, which robots.txt asks automated clients not to use. */
export function parseFanPage(html) {
  const m = /<div[^>]*id="pagedata"[^>]*data-blob="([^"]*)"/.exec(html) || /<div[^>]*data-blob="([^"]*)"[^>]*id="pagedata"/.exec(html);
  if (!m) return null;
  let blob; try { blob = JSON.parse(decode(m[1])); } catch { return null; }
  const cache = blob.item_cache || {}, out = [];
  for (const src of ['collection', 'wishlist']) {
    for (const it of Object.values(cache[src] || {})) {
      if (!it || !it.item_url || !it.item_title) continue;
      const type = String(it.item_type || it.tralbum_type || 'album').toLowerCase();
      if (!/^(album|track|a|t)$/.test(type)) continue;                       // merch, bundles
      out.push({ a: clean(it.band_name), t: clean(it.item_title), u: String(it.item_url).replace(/^http:/, 'https:'), src, d: toISO(it.added || it.purchased || '') });
    }
  }
  return out;
}

/* The likes page of a SoundCloud profile lists its first tracks in a <noscript> block:
   <h2 itemprop="name"><a itemprop="url" href="/artist/track-slug">Title</a></h2> followed by the uploader's link.
   Playlists (/artist/sets/...) are skipped. */
export function parseSoundCloudLikes(html) {
  const out = [], seen = new Set();
  const re = /<h2[^>]*itemprop="name"[^>]*>\s*<a[^>]*itemprop="url"[^>]*href="(\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const marks = [...html.matchAll(re)];
  marks.forEach((x, i) => {
    const path = x[1], parts = path.split('/').filter(Boolean);
    if (parts.length !== 2 || parts[1] === 'sets' || seen.has(path)) return;
    seen.add(path);
    const after = html.slice(x.index + x[0].length, i + 1 < marks.length ? marks[i + 1].index : x.index + x[0].length + 600);
    const by = /<a[^>]*href="\/([^"\/?#]+)"[^>]*>([^<]+)<\/a>/.exec(after);
    out.push({ a: by ? clean(by[2]) : parts[0], t: clean(x[2]), u: 'https://soundcloud.com' + path });
  });
  return out;
}
