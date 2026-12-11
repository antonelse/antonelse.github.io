/* GIGANTEXT: export a list from a page you are looking at, in your own browser, while logged in as yourself.
   Use it for the pages the daily-picks Action cannot read (Bandcamp and SoundCloud show automated visitors a bot check):

     1. Open the page:   bandcamp.com/antonelse            (collection)
                         bandcamp.com/antonelse/wishlist   (wishlist)
                         soundcloud.com/thefavela/likes    (the likes you want to pick mixes from)
     2. Open the browser console (F12 / Cmd+Opt+J) and paste this whole file, press Enter.
        (Chrome asks you to type "allow pasting" the first time.)
     3. It scrolls the page until everything is loaded (about a minute for a long list), then downloads a .json file
        and copies the same text to the clipboard.
     4. Put the file into  teletext/data/import/  and commit it. `node scripts/sync-picks.mjs` (and the daily Action)
        merge every file in that folder into the picks. Run it again whenever the list has grown.

   It only reads what the page already shows you. Nothing is sent anywhere. It is written from the markup of those two
   sites as I know it, and has been run against a hand-made copy of that markup, not against the live pages: if a site
   has changed, it says so and exports nothing rather than something wrong. */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const abs = (h) => { try { const u = new URL(h, location.href); u.search = ''; u.hash = ''; return u.href.replace(/^http:/, 'https:'); } catch (e) { return ''; } };
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const host = location.hostname.replace(/^www\./, '');
  const isBC = /(^|\.)bandcamp\.com$/.test(host), isSC = host === 'soundcloud.com';
  if (!isBC && !isSC) { console.warn('GIGANTEXT export: open a Bandcamp fan page (collection or wishlist) or a SoundCloud likes page first.'); return; }

  /* scroll to the bottom until the number of items stops growing; press any "show more" button on the way */
  async function loadAll(count) {
    let last = -1, still = 0;
    for (let i = 0; i < 150 && still < 4; i++) {
      document.querySelectorAll('button.show-more, .show-more, .collection-items .view-all-button').forEach((b) => { if (visible(b)) b.click(); });
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(1000);
      const n = count(); still = n === last ? still + 1 : 0; last = n;
      if (i % 5 === 4) console.log(`GIGANTEXT export: ${n} found so far...`);
    }
    window.scrollTo(0, 0);
    return last;
  }

  let out;
  if (isBC) {
    // a collection or wishlist: <li class="collection-item-container"> with a link, a title and "by artist"
    const rows = () => [...document.querySelectorAll('li.collection-item-container')].filter(visible);
    const list = /\/wishlist\/?$/.test(location.pathname) ? 'wishlist' : 'collection';
    const n = await loadAll(() => rows().length);
    const items = [], seen = new Set();
    for (const li of rows()) {
      const a = li.querySelector('a.item-link') || li.querySelector('a[href*="/album/"], a[href*="/track/"]');
      const t = clean((li.querySelector('.collection-item-title') || a || {}).textContent).replace(/\s*\(gift given\)\s*$/i, '');
      const by = clean((li.querySelector('.collection-item-artist') || {}).textContent).replace(/^by\s+/i, '');
      const u = a ? abs(a.href) : '';
      if (!u || !t || !/\/(album|track)\//.test(u) || seen.has(u)) continue;         // merch and bundles have other paths
      seen.add(u); items.push({ a: by, t, u });
    }
    if (!items.length) { console.warn('GIGANTEXT export: no albums found. Is this a fan page (collection or wishlist)? Has the markup changed?'); return; }
    out = { name: `bandcamp-${list}.json`, data: { albums: items.map((x) => ({ ...x, src: list })) } };
    console.log(`GIGANTEXT export: ${items.length} ${list} items (the page said ${n} rows).`);
  } else {
    // SoundCloud likes: .soundList__item with a title link /artist/track and an uploader link
    const rows = () => [...document.querySelectorAll('.soundList__item, li.soundList__item')];
    const n = await loadAll(() => rows().length);
    const items = [], seen = new Set();
    for (const el of rows()) {
      const a = el.querySelector('a.soundTitle__title');
      if (!a) continue;
      const u = abs(a.href), parts = new URL(u).pathname.split('/').filter(Boolean);
      if (parts.length !== 2 || parts[1] === 'sets' || seen.has(u)) continue;         // playlists are not mixes
      const by = el.querySelector('a.soundTitle__username');
      seen.add(u); items.push({ a: clean(by && by.textContent) || parts[0], t: clean(a.textContent), u });
    }
    if (!items.length) { console.warn('GIGANTEXT export: no tracks found. Open soundcloud.com/<name>/likes and wait for the list to appear. Has the markup changed?'); return; }
    out = { name: 'soundcloud-likes.json', data: { mixes: items } };
    console.log(`GIGANTEXT export: ${items.length} tracks (the page said ${n} rows).`);
  }

  const text = JSON.stringify(out.data, null, 1) + '\n';
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: out.name });
  document.body.appendChild(link); link.click(); link.remove();
  try { await navigator.clipboard.writeText(text); console.log('GIGANTEXT export: copied to the clipboard as well.'); } catch (e) { /* the download is enough */ }
  console.log(`GIGANTEXT export: saved ${out.name}. Put it in teletext/data/import/ and commit it.`);
})();
