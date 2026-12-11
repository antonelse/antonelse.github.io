// Pure parsers for Bandcamp pages (kept apart so they can be tested without network access).
export const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export const toISO = (s) => { const t = Date.parse(s); if (Number.isNaN(t)) return ''; const d = new Date(t); return d.toISOString().slice(0, 10); };

export function parseMusicGrid(html, base) {
  const urls = new Set();
  const add = (p) => { if (/^\/(album|track)\//.test(p)) urls.add(base + p); };
  const m = /data-client-items="([^"]*)"/.exec(html);
  if (m) { try { for (const it of JSON.parse(decode(m[1]))) if (it.page_url) add(it.page_url); } catch { /* fall back to links below */ } }
  for (const x of html.matchAll(/href="(\/(?:album|track)\/[^"?#]+)(?:[?#][^"]*)?"/g)) add(x[1]);
  return [...urls];
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
export function parseRelease(html, url) {
  let title = '', date = '', kind = /\/track\//.test(url) ? 'track' : 'album';
  for (const m of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)) {
    try {
      const j = JSON.parse(m[1]);
      if (j.name && j.datePublished) { title = j.name; date = toISO(j.datePublished); kind = /Recording/.test([].concat(j['@type']).join()) ? 'track' : 'album'; break; }
    } catch { /* next block */ }
  }
  if (!date) {
    const tm = /data-tralbum="([^"]*)"/.exec(html);
    if (tm) { try { const t = JSON.parse(decode(tm[1])); date = toISO((t.current && t.current.release_date) || t.album_release_date || ''); title = title || (t.current && t.current.title) || ''; } catch { /* ignore */ } }
  }
  if (!title) { const h = /<meta property="og:title" content="([^"]*)"/.exec(html); if (h) title = decode(h[1]).replace(/,\s*by .*$/, ''); }
  return title ? { d: date, t: clean(decode(title)), u: url, k: kind } : null;
}


