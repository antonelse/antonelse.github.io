/* GIGANTEXT template: CLASSIC (black screen, 8 colours, Mode 7 font). Palette lives in CSS, font metrics and
   chrome (header, title, footer, list rows, page 100) here. Page content is written with colour ROLES
   (ink, dim, head, num...) so a template can be swapped without touching the pages (see archive/ for two retired ones).
   Colour slot 0 is always the background. */
(function (g) {
  'use strict';
  const TT = g.TT, U = TT.util;
  const FASTCOL = [1, 2, 3, 6];       // red green yellow cyan

  /* ---- shared list-row painter. cfg = { left:[{key,w,f}], right:{key,f}, leader, lines } ---- */
  TT.row = function (S, r, item, i, T) {
    const cfg = T.rowCfg, c = T.c;
    let col = 1;
    for (const L of cfg.left) {
      if (L.key === 'idx' && item.noIdx) continue;
      const v = L.key === 'idx' ? String(i + 1).padStart(2, '0') : item[L.key] || '';
      if (v) S.put(r, col, U.trunc(v, L.w), { f: c[item[L.key + 'F'] || L.f] });
      if (v || L.keep) col += L.w + 1;
    }
    const R = cfg.right;
    const rv = R ? (R.key === 'idx' ? '' : item[R.key] || '') : '';
    const rLen = rv ? rv.length : 0;
    const labelMax = 39 - col - (rLen ? rLen + 1 : 0);
    let lines = U.wrap(item.label, labelMax);
    const maxL = item.lines || cfg.lines || 2;
    if (lines.length > maxL) { lines = lines.slice(0, maxL); lines[maxL - 1] = U.trunc(lines[maxL - 1] + ' …', labelMax).replace(/ …$/, '…'); }
    lines.forEach((ln, k) => S.put(r + k, col, ln, { f: c[item.role || cfg.labelF || 'ink'] }));
    if (rLen) S.put(r, 39 - rLen, rv, { f: c[item[R.key + 'F'] || R.f] });
    if (cfg.leader && rLen) {
      const x0 = col + lines[0].length + 1, n = 39 - rLen - 1 - x0;
      if (n > 0 && lines.length === 1) S.put(r, x0, cfg.leader.repeat(n), { f: c.dim });
    }
    let used = lines.length;
    if (item.sub) { S.put(r + used, col, U.trunc(item.sub, labelMax), { f: c.dim, sm: 1 }); used++; }
    if (item.href) for (let k = 0; k < used; k++) S.setHref(r + k, 1, 38, item.href);
    return used;
  };

  /* ---------------------------------------------------------------- CLASSIC */
  /* The name on the index: heavy block capitals drawn straight into the 2 x 3 mosaic grid (3 rows, 76 x 9 sub-pixels), 5 wide and
     7 tall with two-pixel strokes. The colour changes by cell row (white, cyan, blue: a cold, chrome-like fade) and the last two
     pixel rows break up into grain, as if the ink gave out. WORDMARK_BANDS and WORDMARK_GRAIN are the knobs: [7, 3, 1] is
     white-yellow-red, [6, 7, 6] cyan-white-cyan; GRAIN is the share of pixels dropped in the last two rows (0 = clean letters).
     (A broken reflection under the letters, 5 rows in all, was tried and dropped.) */
  const WORDMARK_BANDS = [7, 6, 4], WORDMARK_GRAIN = [0.12, 0.38];
  const GLYPHS = {
    A: ['.###.', '##.##', '##.##', '#####', '##.##', '##.##', '##.##'], N: ['##..#', '###.#', '#####', '#.###', '#..##', '##.##', '##.##'],
    T: ['#####', '#####', '.###.', '.###.', '.###.', '.###.', '.###.'], O: ['.###.', '##.##', '##.##', '##.##', '##.##', '##.##', '.###.'],
    I: ['##', '##', '##', '##', '##', '##', '##'], G: ['.####', '##...', '##...', '##.##', '##.##', '##.##', '.###.'],
  };
  function wordmark(S, row, col, text, bands, grain) {
    const W = 76, H = 9, bm = Array.from({ length: H }, () => new Array(W).fill(0)), placed = [];
    let x = 0, li = 0;
    for (const ch of text) {
      if (ch === ' ') { x += 2; continue; }
      const g = GLYPHS[ch]; if (!g) continue;
      placed.push({ g, x, li: li++ }); x += g[0].length + 1;
    }
    const off = Math.max(0, Math.floor((W - (x - 1)) / 2));
    placed.forEach((pl) => pl.g.forEach((line, r) => { for (let i = 0; i < line.length; i++) {
      const px = off + pl.x + i, py = 1 + r, noise = ((px * 73856093) ^ (py * 19349663) ^ (px * py * 83492791)) >>> 0;   // the same grain every time
      if (line[i] === '#' && px < W && !(py >= 6 && (noise % 1000) / 1000 < grain[py - 6])) bm[py][px] = 1;
    } }));
    for (let cy = 0; cy < 3; cy++) for (let cx = 0; cx < W / 2; cx++) {
      let bits = 0;
      for (let k = 0; k < 6; k++) if (bm[cy * 3 + (k >> 1)][cx * 2 + (k & 1)]) bits |= 1 << k;
      if (bits) S.mos(row + cy, col + cx, bits, { f: bands[cy] });
    }
    return W / 2;
  }

  const classic = {
    id: 'classic', name: 'CLASSIC', note: 'Black screen, 8 colours, mosaic lettering, 4:3 TV proportions',
    adv: 0.6, lh: 1,
    c: { bg: 0, ink: 7, dim: 6, head: 3, num: 3, link: 6, ext: 2, band: 4, bandInk: 3, good: 2, warn: 3, bad: 1, cool: 6, hdr: 0, hdrInk: 7 },
    rowCfg: { left: [{ key: 'when', w: 10, f: 'dim' }], right: { key: 'r', f: 'num' }, leader: '.', lines: 2 },
    header(S, st, now) {
      S.fill(0, 0, 40, 1, { b: 0 });
      const left = st.pending ? 'P' + (st.pending + '---').slice(0, 3) : 'P' + st.page;
      S.put(0, 0, left, { f: 7, fl: !!st.pending });
      S.put(0, 5, 'GIGANTEXT', { f: 3 });
      const right = st.page + ' ' + U.stamp(now);
      S.put(0, 40 - right.length, right, { f: 7 });
    },
    title(S, text, i, n) {
      S.fill(1, 0, 40, 2, { b: 4 });
      S.put(1, 1, U.trunc(text.toUpperCase(), n > 1 ? 31 : 37), { f: 3, b: 4, dh: 1 });
      if (n > 1) S.put(1, 40 - (`${i}/${n}`.length + 1), `${i}/${n}`, { f: 7, b: 4, dh: 1 });
    },
    status(S, st) {
      if (st.hold) S.put(23, 1, 'HOLD', { f: 1, fl: 1 });
      if (st.nsub > 1) S.right(23, `${st.shown + 1}/${st.nsub} ►`, { f: 6 }, 38);
    },
    footer(S, fast) {
      fast.forEach((f, i) => {
        const label = U.trunc(f.l, 10), pad = Math.floor((10 - label.length) / 2);
        S.put(24, i * 10, ' '.repeat(pad) + label + ' '.repeat(10 - pad - label.length), { f: FASTCOL[i], b: 0, href: '#p' + f.n });
      });
    },
    index(S, T, d) {
      const c = T.c;
      wordmark(S, 1, 1, 'ANTONIO GIGANTI', WORDMARK_BANDS, WORDMARK_GRAIN);
      for (let r = 1; r <= 3; r++) S.setHref(r, 1, 38, 'act:egg');                      // hidden: the big name is a button (see js/closedown.js)
      S.fill(4, 0, 40, 1, { b: 4 });
      S.center(4, 'AI & AUDIO ENGINEER', { f: 6, b: 4 });
      S.put(5, 1, 'ABOUT ME & WORK', { f: c.head }); S.put(5, 21, 'PROJECTS & MUSIC', { f: c.head });
      d.left.forEach((m, i) => paintMenu(S, 6 + i, 1, 18, m, c));
      d.right.forEach((m, i) => paintMenu(S, 6 + i, 21, 18, m, c));
      S.put(14, 1, 'LIVE INFO', { f: c.head });
      d.live.forEach((m, i) => paintMenu(S, 15 + i, 1, 18, m, c));
      S.put(14, 21, 'LATEST NEWS', { f: c.head });
      (d.news || []).slice(0, 2).forEach((n, k) => {
        const r = 15 + k * 2;
        S.put(r, 21, U.trunc(`${n.when} · ${n.kind}`, 18), { f: c.dim, href: n.href });
        S.put(r + 1, 21, U.trunc(n.label, 18), { f: c.ink, href: n.href });
      });
      S.put(19, 21, 'All news ► 105', { f: c.num, href: '#p105' });
      S.hline(20, 0, 40, 12, { f: 4 });
      S.put(21, 1, U.trunc(d.now || 'LIVE: weather, air quality, quakes', 38), { f: c.link, href: '#p310' });
      S.put(22, 1, 'CV ► PDF', { f: c.ext, href: 'https://antonelse.github.io/antonio_giganti_cv_2026.pdf' });
      S.put(22, 12, 'MAIL ► antonelse@proton.me', { f: c.ext, href: 'mailto:antonelse@proton.me' });
    },
  };

  function paintMenu(S, r, col, w, m, c) {
    const num = String(m.n), label = U.trunc(m.l, w - num.length - 1);
    S.put(r, col, label, { f: c.ink });
    const x0 = col + label.length + 1, n = col + w - num.length - 1 - x0;
    if (n > 0) S.put(r, x0, '.'.repeat(n), { f: c.dim });
    S.put(r, col + w - num.length, num, { f: c.num });
    S.setHref(r, col, col + w - 1, '#p' + m.n);
  }

  TT.themes.classic = classic;
})(window);
