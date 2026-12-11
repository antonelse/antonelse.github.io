/* GIGANTEXT engine: 40x25 teletext screen, renderer, page navigation, input.
   No dependencies. Everything hangs off window.TT. */
(function (g) {
  'use strict';
  const COLS = 40, ROWS = 25;
  const TT = (g.TT = g.TT || {});
  Object.assign(TT, { COLS, ROWS, pages: new Map(), themes: {}, util: {} });

  const st = (TT.state = {
    page: 100, sub: 0, shown: 0, nsub: 1, pending: '', hold: false, reveal: false,
    theme: 'classic', crt: true, subAt: Date.now(), act: Date.now(), hover: false,
  });

  /* ------------------------------------------------------------------ utils */
  const pad2 = (n) => String(n).padStart(2, '0');
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const U = (TT.util = {
    pad2, DAYS, MONS,
    stamp(d) { return `${DAYS[d.getDay()]} ${pad2(d.getDate())} ${MONS[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}/${pad2(d.getSeconds())}`; },
    esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); },
    trunc(s, w) { s = String(s); return s.length <= w ? s : s.slice(0, Math.max(0, w - 1)).trimEnd() + '…'; },
    /* word wrap to width w; returns array of lines (long words are hard-split) */
    wrap(text, w) {
      const out = [];
      for (const para of String(text).split('\n')) {
        let line = '';
        for (let word of para.split(/\s+/).filter(Boolean)) {
          while (word.length > w) {
            if (line) { out.push(line); line = ''; }
            const k = Math.max(word.lastIndexOf('-', w - 1), word.lastIndexOf('/', w - 1), word.lastIndexOf('_', w - 1));   // break after an existing - / _ when there is one
            if (k >= 3) { out.push(word.slice(0, k + 1)); word = word.slice(k + 1); } else { out.push(word.slice(0, w - 1) + '-'); word = word.slice(w - 1); }
          }
          if (!line) line = word;
          else if (line.length + 1 + word.length <= w) line += ' ' + word;
          else { out.push(line); line = word; }
        }
        out.push(line);
      }
      return out;
    },
  });

  /* ------------------------------------------- 3x5 pixel font for big mosaic lettering */
  const BF = {
    A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'],
    D: ['##.', '#.#', '#.#', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'],
    G: ['.##', '#..', '#.#', '#.#', '.##'], H: ['#.#', '#.#', '###', '#.#', '#.#'], I: ['###', '.#.', '.#.', '.#.', '###'],
    J: ['..#', '..#', '..#', '#.#', '.#.'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'],
    M: ['#.#', '###', '###', '#.#', '#.#'], N: ['##.', '#.#', '#.#', '#.#', '#.#'], O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
    P: ['##.', '#.#', '##.', '#..', '#..'], Q: ['.#.', '#.#', '#.#', '###', '.##'], R: ['##.', '#.#', '##.', '#.#', '#.#'],
    S: ['.##', '#..', '.#.', '..#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'], U: ['#.#', '#.#', '#.#', '#.#', '###'],
    V: ['#.#', '#.#', '#.#', '#.#', '.#.'], W: ['#.#', '#.#', '###', '###', '#.#'], X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
    Y: ['#.#', '#.#', '.#.', '.#.', '.#.'], Z: ['###', '..#', '.#.', '#..', '###'],
    0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['##.', '..#', '.#.', '#..', '###'],
    3: ['##.', '..#', '.#.', '..#', '##.'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '##.', '..#', '##.'],
    6: ['.##', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'],
    9: ['###', '#.#', '###', '..#', '##.'], ' ': ['...', '...', '...', '...', '...'], '.': ['...', '...', '...', '...', '.#.'],
    '-': ['...', '...', '###', '...', '...'], '&': ['.#.', '#.#', '.#.', '#.#', '.##'],
  };

  /* ------------------------------------------------------------------ Screen */
  /* A cell: ch (text) or m (mosaic bits 1..63: TL=1 TR=2 ML=4 MR=8 BL=16 BR=32), colours 0..7,
     fl flash, cn conceal, dh 1=double-height top / 2=its lower half, href link. */
  const blank = () => ({ ch: ' ', m: 0, fg: 7, bg: 0, fl: 0, cn: 0, dh: 0, sm: 0, href: null });

  class Screen {
    constructor() {
      this.cells = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, blank));
    }
    clear(fg = 7, bg = 0) {
      for (const row of this.cells) for (const k of row) Object.assign(k, blank(), { fg, bg });
    }
    /* a = { f, b, fl, cn, dh, sm, href }; sm = small print (a smaller type inside the same cells, for secondary text) */
    put(r, c, str, a = {}) {
      if (r < 0 || r >= ROWS) return c;
      const fg = a.f == null ? 7 : a.f, bg = a.b == null ? 0 : a.b;
      let i = c;
      for (const ch of String(str)) {
        if (i >= 0 && i < COLS) {
          const k = this.cells[r][i];
          k.ch = ch; k.m = 0; k.fg = fg; k.bg = bg; k.fl = a.fl ? 1 : 0; k.cn = a.cn ? 1 : 0; k.dh = a.dh ? 1 : 0; k.sm = a.sm ? 1 : 0; k.href = a.href || null;
          if (a.dh && r + 1 < ROWS) {
            const d = this.cells[r + 1][i];
            Object.assign(d, blank(), { fg, bg, dh: 2, href: null });
          }
        }
        i++;
      }
      return i;
    }
    fill(r, c, w, h, a = {}) {
      for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) {
        if (y < 0 || y >= ROWS || x < 0 || x >= COLS) continue;
        Object.assign(this.cells[y][x], blank(), { fg: a.f == null ? 7 : a.f, bg: a.b == null ? 0 : a.b, href: a.href || null });
      }
    }
    mos(r, c, bits, a = {}) {
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
      Object.assign(this.cells[r][c], blank(), { m: bits, fg: a.f == null ? 7 : a.f, bg: a.b == null ? 0 : a.b, href: a.href || null });
    }
    hline(r, c, w, bits, a) { for (let i = 0; i < w; i++) this.mos(r, c + i, bits, a); }
    center(r, text, a, c0 = 0, w = COLS) { text = String(text); this.put(r, c0 + Math.max(0, Math.floor((w - text.length) / 2)), text, a); }
    right(r, text, a, last = COLS - 1) { text = String(text); this.put(r, last - text.length + 1, text, a); }
    setHref(r, c0, c1, href) { for (let c = c0; c <= c1; c++) if (r >= 0 && r < ROWS) this.cells[r][c].href = href; }
    /* big lettering from 3x5 glyphs: 2 cells wide, 2 rows tall per letter; colour per letter */
    big(r, c, text, colorFn) {
      text = String(text).toUpperCase();
      const n = text.length, bits = Array.from({ length: 2 }, () => new Array(n * 2).fill(0));
      for (let i = 0; i < n; i++) {
        const gl = BF[text[i]] || BF[' '];
        for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (gl[y][x] === '#') {
          const sx = i * 4 + x, cx = sx >> 1, ry = Math.floor(y / 3);
          bits[ry][cx] |= 1 << ((y % 3) * 2 + (sx & 1));
        }
      }
      for (let ry = 0; ry < 2; ry++) for (let cx = 0; cx < n * 2; cx++) {
        const f = typeof colorFn === 'function' ? colorFn(cx >> 1, text[cx >> 1]) : colorFn == null ? 7 : colorFn;
        if (bits[ry][cx]) this.mos(r + ry, c + cx, bits[ry][cx], { f, b: 0 });
      }
      return n * 2;
    }
    /* a picture from mosaics: fn(x, y) says whether a sub-pixel is lit (x 0..2*cols-1, y 0..3*rows-1); colour is a number or (row, col) => number */
    draw(r, c, cols, rows, fn, colour) {
      for (let ry = 0; ry < rows; ry++) for (let cx = 0; cx < cols; cx++) {
        let bits = 0;
        for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) if (fn(cx * 2 + x, ry * 3 + y)) bits |= 1 << (y * 2 + x);
        if (bits) this.mos(r + ry, c + cx, bits, { f: typeof colour === 'function' ? colour(ry, cx) : colour == null ? 7 : colour, b: 0 });
      }
    }
    /* vertical bar chart from mosaics: one column per value */
    chart(r, c, vals, o) {
      const rows = o.rows || 4, max = o.max || Math.max(...vals, 1);
      vals.forEach((v, i) => {
        const h = Math.max(v > 0 ? 1 : 0, Math.round((Math.min(v, max) / max) * rows * 3));
        const f = o.color ? o.color(v, i) : 7;
        for (let k = 0; k < rows; k++) {
          const n = Math.max(0, Math.min(3, h - 3 * k));
          const bits = n === 3 ? 63 : n === 2 ? 60 : n === 1 ? 48 : 0;
          const y = r + rows - 1 - k;
          if (bits) this.mos(y, c + i, bits, { f, b: o.bg || 0 });
        }
      });
    }
  }
  TT.Screen = Screen;

  /* ------------------------------------------------------------------ rendering */
  const sameStyle = (a, b) =>
    a.fg === b.fg && a.bg === b.bg && a.fl === b.fl && a.cn === b.cn && a.dh === b.dh && a.sm === b.sm && a.href === b.href && (a.m > 0) === (b.m > 0);

  function mosSVG(cells, c, e) {
    const n = e - c; let rects = '';
    for (let sr = 0; sr < 3; sr++) {
      let start = -1;
      for (let sc = 0; sc <= 2 * n; sc++) {
        const lit = sc < 2 * n && !!(cells[c + (sc >> 1)].m & (1 << (sr * 2 + (sc & 1))));
        if (lit && start < 0) start = sc;
        if (!lit && start >= 0) { rects += `<rect x="${start}" y="${sr}" width="${sc - start}" height="1"/>`; start = -1; }
      }
    }
    return `<svg viewBox="0 0 ${2 * n} 3" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  }

  function runHTML(cells, c, e) {
    const k = cells[c], n = e - c;
    const cls = ['s', 'f' + k.fg, 'b' + k.bg];
    if (k.fl) cls.push('fl');
    if (k.cn) cls.push('cn');
    if (k.dh === 1) cls.push('dh');
    if (k.sm) cls.push('sm');
    const w = `style="width:calc(${n}*var(--cw))"`;
    if (k.m > 0) return `<span class="${cls.join(' ')} mo" ${w}>${mosSVG(cells, c, e)}</span>`;
    let t = '';
    for (let j = c; j < e; j++) {
      const ch = cells[j].ch, cp = ch.codePointAt(0);
      if (cp >= 32 && cp < 127) t += ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch;
      else t += `<i class="x">${U.esc(ch)}</i>`;
    }
    return `<span class="${cls.join(' ')}" ${w}>${t}</span>`;
  }

  function hrefAttrs(h) {
    if (h.startsWith('act:')) return `href="#" data-act="${U.esc(h.slice(4))}"`;
    if (/^(https?:|mailto:)/.test(h)) return `href="${U.esc(h)}" target="_blank" rel="noopener"`;
    return `href="${U.esc(h)}"`;
  }

  function rowHTML(S, r) {
    const cells = S.cells[r], runs = [];
    for (let c = 0; c < COLS;) {
      let e = c + 1;
      while (e < COLS && sameStyle(cells[e], cells[c])) e++;
      runs.push([c, e]); c = e;
    }
    let html = '';
    for (let i = 0; i < runs.length;) {
      const href = cells[runs[i][0]].href;
      if (!href) { html += runHTML(cells, runs[i][0], runs[i][1]); i++; continue; }
      let inner = '';
      while (i < runs.length && cells[runs[i][0]].href === href) { inner += runHTML(cells, runs[i][0], runs[i][1]); i++; }
      html += `<a class="g" ${hrefAttrs(href)}>${inner}</a>`;
    }
    return `<div class="r">${html}</div>`;
  }

  /* ------------------------------------------------------------------ page building */
  const theme = () => TT.themes[st.theme];
  const pageNums = () => [...TT.pages.entries()].filter(([, d]) => !d.hidden).map(([n]) => n).sort((a, b) => a - b);
  const FASTCOLORS = [1, 2, 3, 6];

  function notFound(n) {
    return {
      title: 'Page not found', custom: false,
      fast: [{ n: 100, l: 'INDEX' }, { n: 110, l: 'WORK' }, { n: 230, l: 'RADIO' }, { n: 310, l: 'WEATHER' }],
      subs: () => [(S, T) => {
        const c = T.c;
        S.center(7, 'PAGE ' + n + ' NOT FOUND', { f: c.bad, b: 0, fl: 1 });
        S.center(10, 'There is nothing on this page.', { f: c.ink });
        S.center(12, 'Type another 3-digit number,', { f: c.dim });
        S.center(13, 'or press INDEX to go back to 100.', { f: c.dim });
        S.center(16, '[ 100 INDEX ]', { f: c.head, href: '#p100' });
      }],
    };
  }

  function buildScreen() {
    const T = theme(), now = new Date();
    const def = TT.pages.get(st.page) || notFound(st.page);
    const subs = def.subs(T);
    st.nsub = Math.max(1, subs.length);
    if (st.sub < 0) st.sub = st.nsub - 1;                                   // -1 = arrive on the last subpage (coming back from the page after)
    // A live page has a single "loading" subpage until its data arrives: show it, but keep the subpage that was asked for
    st.shown = st.sub >= st.nsub ? 0 : st.sub;
    const S = new Screen();
    S.clear(T.c.ink, T.c.bg);
    T.frame && T.frame(S);
    if (!def.custom) T.title(S, def.title, st.shown + 1, st.nsub, def);
    subs[st.shown](S, T, def);
    T.status && T.status(S, st, def);
    T.footer(S, TT.fastRow(def, st.page));
    T.header(S, st, now);
    return S;
  }

  /* The four coloured keys, the same on every page: red = the page before, green = the page after (the number is on the key),
     yellow = one step up, cyan = INDEX, always last and always on the right. The site has two levels: the pages of the menu
     (101, 105, 110, 130 ... 410) and, below the lists, one page per item (111, 112 ...). On a menu page "before" and "after" are the
     neighbouring menu pages by number, and yellow is a shortcut (the section a list belongs to, or MIXES); on an item page they are
     the items next to it in the same list, and yellow is the list. The index itself and the closedown page keep their own keys. */
  TT.neighbours = (def, page) => {
    const level = pageNums().filter((n) => (TT.pages.get(n) || {}).parent === def.parent), i = level.indexOf(page);
    if (i < 0) return null;
    return { prev: level[(i + level.length - 1) % level.length], next: level[(i + 1) % level.length] };
  };
  TT.fastRow = (def, page) => {
    const own = def.fast || TT.defaultFast(def);
    if (!own.length || page === 100) return own;
    const nb = TT.neighbours(def, page);
    if (!nb) return own;
    const { prev, next } = nb;
    let up;
    if (def.parent) up = own.find((f) => f.n === def.parent) || { n: def.parent, l: 'LIST' };
    else up = own.find((f) => f.n !== 100 && f.n !== page && !/^◄|►$/.test(f.l)) || (page === 230 ? { n: 235, l: 'ALBUMS' } : { n: 230, l: 'MIXES' });
    return [{ n: prev, l: '◄' + prev }, { n: next, l: next + '►' }, up, { n: 100, l: 'INDEX' }];
  };

  /* default fastext: section list / previous / next / index */
  TT.defaultFast = (def) => [
    { n: def.up || 100, l: def.upLabel || 'INDEX' }, { n: def.prev || 100, l: 'PREV' },
    { n: def.next || 100, l: 'NEXT' }, { n: 100, l: 'INDEX' },
  ];

  TT.render = function () {
    const S = (TT.S = buildScreen());
    const el = document.getElementById('screen');
    if (!el) return;
    let h = '';
    for (let r = 0; r < ROWS; r++) h += rowHTML(S, r);
    el.innerHTML = h;
    const def = TT.pages.get(st.page) || notFound(st.page);
    const sr = document.getElementById('sr-status');
    if (sr) sr.textContent = `Page ${st.page}, ${def.title}` + (st.nsub > 1 ? `, subpage ${st.shown + 1} of ${st.nsub}` : '');
    document.title = `${def.title} · P${st.page} · GIGANTEXT`;
  };

  function renderHeader() {
    if (!TT.S) return;
    const T = theme();
    T.header(TT.S, st, new Date());
    const el = document.getElementById('screen');
    if (el && el.firstElementChild) el.firstElementChild.outerHTML = rowHTML(TT.S, 0);
  }

  /* ------------------------------------------------------------------ navigation */
  let hashLock = false;
  function setHash() {
    const h = '#p' + st.page + (st.sub ? '-' + (st.sub + 1) : '');
    if (location.hash === h) return;
    hashLock = true;
    try { history.replaceState(null, '', h); } catch (e) { try { location.hash = h; } catch (e2) { /* ignore */ } }
    setTimeout(() => { hashLock = false; }, 0);
  }

  TT.go = function (n, sub, o) {
    const from = TT.pages.get(st.page), to = TT.pages.get(n);
    if (n !== st.page) { if (from && from.onLeave) from.onLeave(); if (to && to.onEnter) to.onEnter(); }   // pages can react to being opened / left
    st.page = n; st.sub = sub || 0; st.pending = ''; st.subAt = Date.now(); st.act = Date.now();
    const late = st.sub < 0, hash = !(o && o.nohash);              // sub -1 (the last subpage) is only known once the page is built
    if (hash && !late) setHash();
    TT.render();
    if (hash && late) setHash();
  };

  function fromHash() {
    const m = /^#p(\d{3})(?:-(\d+))?$/.exec(location.hash);
    if (m) TT.go(+m[1], m[2] ? +m[2] - 1 : 0, { nohash: true });
  }

  TT.setSub = function (i) {
    st.sub = (i + st.nsub) % st.nsub; st.subAt = Date.now(); setHash(); TT.render();
  };

  /* remote / keyboard, one entry point */
  let pendTimer = 0;
  TT.key = function (k) {
    st.act = Date.now();
    const cur = TT.pages.get(st.page);
    if (cur && cur.onKey && cur.onKey(k)) return;
    if (/^[0-9]$/.test(k)) {
      if (!st.pending && k === '0') return;                     // pages run 100..999 (9 starts the hidden 999)
      st.pending += k;
      clearTimeout(pendTimer);
      if (st.pending.length === 3) { TT.go(+st.pending); return; }
      pendTimer = setTimeout(() => { st.pending = ''; renderHeader(); }, 6000);
      renderHeader(); return;
    }
    const def = TT.pages.get(st.page) || notFound(st.page);
    const fast = TT.fastRow(def, st.page);
    switch (k) {
      case 'r': case 'g': case 'y': case 'c': { const f = fast['rgyc'.indexOf(k)]; if (f) TT.go(f.n); break; }
      case 'index': TT.go(100); break;
      case 'up': if (def.parent) TT.go(def.parent); else if (st.page !== 100) TT.go(100); break;                 // one level up: the list, or the index
      case 'down': {                                                                                      // one level down: the first item of a list; from the index, the first page
        const kid = pageNums().find((n) => (TT.pages.get(n) || {}).parent === st.page), nb = TT.neighbours(def, st.page);
        if (kid) TT.go(kid); else if (st.page === 100 && nb) TT.go(nb.next);
        break;
      }
      case 'left': case 'right': {                                                                        // like turning a page: the subpages first, then the page before / after
        const d = k === 'left' ? -1 : 1, n = st.shown + d, nb = TT.neighbours(def, st.page);
        if (n >= 0 && n < st.nsub) TT.setSub(n);
        else if (nb) TT.go(d < 0 ? nb.prev : nb.next, d < 0 ? -1 : 0);
        else TT.setSub(n);
        break;
      }
      case 'back': st.pending = st.pending.slice(0, -1); renderHeader(); break;
      case 'cancel': st.pending = ''; renderHeader(); break;
      case 'hold': TT.setHold(!st.hold); break;
      case 'reveal': TT.setReveal(!st.reveal); break;
      case 'crt': TT.setCrt(!st.crt); break;
    }
  };

  TT.setHold = function (v) { st.hold = v; syncControls(); TT.render(); };
  TT.setReveal = function (v) { st.reveal = v; syncControls(); };
  TT.setCrt = function (v) { st.crt = v; try { localStorage.setItem('tt.crt', v ? '1' : '0'); } catch (e) { /* ignore */ } syncControls(); };

  function syncControls() {
    const app = document.getElementById('app');
    if (app) app.dataset.theme = st.theme;
    const tv = document.getElementById('tv');
    if (tv) { tv.classList.toggle('crt', st.crt); tv.classList.toggle('reveal', st.reveal); }
    const set = (id, v) => { const b = document.getElementById(id); if (b) b.setAttribute('aria-pressed', String(v)); };
    set('btn-crt', st.crt); set('btn-hold', st.hold); set('btn-reveal', st.reveal);
  }

  /* ------------------------------------------------------------------ sizing */
  // The page is a 40x25 grid. What the viewer sees is a grid of dw x dh cells. On a TV the cells were 1.2 times
  // taller than wide (4:3 picture); a phone held upright has more height than it needs, so there the rows are
  // stretched, up to 2 times (1.45 on tablets), which makes the letters taller and easier to read while the width stays at 100%.
  // The page itself is laid out in whole pixels (--cw x --ch, so the mosaic blocks have no seams) and then scaled
  // by (--sx, --sy) to the displayed size.
  const ASPECT_MIN = 1.2;
  function fit() {
    const stage = document.getElementById('stage'), tv = document.getElementById('tv'), scr = document.getElementById('screen');
    if (!stage || !tv || !scr) return;
    const T = theme(), cs = getComputedStyle(stage);
    const aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (aw <= 0 || ah <= 0) return;
    const dw = Math.max(4, Math.min(aw / COLS, ah / (ROWS * ASPECT_MIN), 40));
    const dh = Math.min(ah / ROWS, dw * (window.innerWidth <= 640 ? 2 : 1.45));   // phones up to 2x, tablets a little
    const cw = Math.max(6, Math.round(dw)), F = cw / T.adv, ch = Math.round(F * T.lh);
    const s = tv.style;
    s.setProperty('--cw', cw + 'px'); s.setProperty('--ch', ch + 'px'); s.setProperty('--F', F + 'px');
    s.setProperty('--sx', dw / cw); s.setProperty('--sy', dh / ch); s.setProperty('--scan', Math.max(1.5, dh / 10) + 'px');
    s.width = Math.round(dw * COLS) + 'px'; s.height = Math.round(dh * ROWS) + 'px';
    // shape of one displayed cell (height / width): pictures drawn with mosaics use it to stay round
    if (Math.abs((TT.aspect || 0) - dh / dw) > 0.03) { TT.aspect = dh / dw; if (TT.ready) TT.render(); }
  }

  /* swipe left / right on the page = the ◄ ► keys: next / previous subpage, and past the last one the next page */
  function swipes(el) {
    let x0 = 0, y0 = 0, t0 = 0;
    el.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); }, { passive: true });
    el.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      if (Date.now() - t0 < 700 && Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) { TT.key(dx < 0 ? 'right' : 'left'); st.act = Date.now(); }
    }, { passive: true });
  }

  /* ------------------------------------------------------------------ boot */
  /* what the links with an act: address do (pages can add their own, e.g. TT.acts.geo) */
  TT.acts = { crt: () => TT.setCrt(!st.crt), key: (v) => TT.key(v) };

  TT.start = function () {
    try { st.crt = localStorage.getItem('tt.crt') !== '0'; } catch (e) { /* ignore */ }

    document.addEventListener('click', (e) => {
      const k = e.target.closest('[data-k]'); if (k) { TT.key(k.dataset.k); return; }
      const a = e.target.closest('a[data-act]');
      if (a) { e.preventDefault(); const [kind, val] = a.dataset.act.split(':'), fn = TT.acts[kind]; if (fn) fn(val); st.act = Date.now(); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '')) return;
      const m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Backspace: 'back', Escape: 'cancel', Home: 'index' };
      let k = m[e.key];
      if (!k && /^[0-9]$/.test(e.key)) k = e.key;
      if (!k && e.key.length === 1) {
        const l = e.key.toLowerCase();
        if ('rgyc'.includes(l)) k = l; else if (l === 'i') k = 'index'; else if (l === 'h') k = 'hold'; else if (l === 'x') k = 'reveal'; else if (l === 'k') k = 'crt';
      }
      if (k) { TT.key(k); e.preventDefault(); }
    });
    const scr = document.getElementById('screen');
    swipes(scr);
    scr.addEventListener('mouseenter', () => { st.hover = true; });
    scr.addEventListener('mouseleave', () => { st.hover = false; });
    window.addEventListener('hashchange', () => { if (!hashLock) fromHash(); });
    window.addEventListener('resize', fit);
    if (window.ResizeObserver) new ResizeObserver(fit).observe(document.getElementById('stage'));

    syncControls();
    fit();
    if (/^#p\d{3}/.test(location.hash)) fromHash(); else TT.render();
    TT.ready = true;
    document.fonts && document.fonts.ready.then(() => { fit(); });

    // clock + subpage carousel
    setInterval(() => {
      renderHeader();
      const idle = Date.now() - st.act > 40000, dwell = Date.now() - st.subAt > 20000;
      if (st.nsub > 1 && !st.hold && !st.hover && idle && dwell) TT.setSub(st.shown + 1);
    }, 1000);
  };
})(window);
