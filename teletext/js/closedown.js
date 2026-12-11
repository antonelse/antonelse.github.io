/* Page 999: the closedown. The teletext cousin of "Save & Exit" on the main site: the ring logo from that page (the
   same ASCII art, redrawn here as mosaics), the same sign-off typed with the same uneven rhythm, then the screen
   switches off like a tube TV. Hidden: it is not in any list. Reach it by clicking the big name on the index, or by typing
   9 9 9. Any key, or a tap, brings the service back. */
(function (g) {
  'use strict';
  const TT = g.TT, U = TT.util;
  // the art is copied unchanged from the main site's index.html
  const ART = [
    '                           oMMMMo                           ',
    "                   'MMMMM.         MMMMM'                   ",
    '                WMM,                    ,MMM                ',
    '             dMM                            MMx             ',
    '           kMx                                xMk           ',
    '         ,M0                                    0M;         ',
    "        xM,   KMMMMMMMMMMMMMMMMMMMMMM:           'Mk        ",
    '       kM.   lMMMMMMMMMMMMMMMMMMMMMMMMO           .MO       ',
    "      oM'     0MMMMMMMMMl   MMMMMMMMMMMc           .Mo      ",
    '     .Md                  .MMMMMMMMMMMMM.           oM.     ',
    '     dM                  ,MMMMX dMMMMMMMW            Mx     ',
    '     XK                 cMMMMM    MMMMMMMk           KX     ',
    '     WO                xMMMMMMO    KMMMMMM:          OW     ',
    '     XK               0MMMMMMx      oMMMMMM.         KX     ',
    '     dM.             NMMMO           ,MMMMMX         Mx     ',
    '     .Md            MMMM               MMMMMx       oM.     ',
    "      oM'          0MM;                 0MMMM;     .Mo      ",
    '       kM.                               lMMMM    .MO       ',
    "        xM,                               'MMMc  ,Mk        ",
    '         ,MK                                    0M,         ',
    '           xMk                                xMk           ',
    '             dMM                            MMd             ',
    '                WMM;                    ;MMW                ',
    '                   .MMMMM.        .MMMMM.                   ',
    "                           'MMMM'                           ",
  ];
  const AW = 60, AH = ART.length;
  const DENS = { ' ': 0, '.': 0.2, ',': 0.25, "'": 0.25, ':': 0.3, ';': 0.3, c: 0.5, l: 0.5, o: 0.55, x: 0.6, d: 0.7, k: 0.7, O: 0.8, 0: 0.8, K: 0.9, X: 0.9, N: 1, W: 1, M: 1 };
  const GRID = ART.map((row) => Array.from({ length: AW }, (_, i) => { const ch = row[i] || ' '; return ch in DENS ? DENS[ch] : 0.8; }));
  const CHAR_H = 54 / 25;                         // a character is this much taller than wide, so that the ring comes out round

  /* is this sub-pixel of a cols x rows picture lit? 3 x 3 samples of the art underneath it */
  const lit = (x, y, cols, rows) => {
    let sum = 0;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const u = Math.min(AW - 1, Math.floor((x + (i + 0.5) / 3) / (2 * cols) * AW)), v = Math.min(AH - 1, Math.floor((y + (j + 0.5) / 3) / (3 * rows) * AH));
      sum += GRID[v][u];
    }
    return sum / 9 >= 0.42;
  };

  const TEXT = 'Thank you for your attention, bye\nAphex Twin - Ziggomatic 17';
  const cd = { n: 0, done: false, off: false, timers: [], hint: null };
  const later = (fn, ms) => { const t = setTimeout(fn, ms); cd.timers.push(t); };
  const tv = () => document.getElementById('tv');

  function type() {
    if (cd.n >= TEXT.length) { cd.done = true; TT.render(); later(switchOff, 4200); return; }
    const ch = TEXT[cd.n++];
    TT.render();
    // the same rhythm as the main site: a base speed, some jitter, a pause after , . and a new line
    later(type, 28 + Math.random() * 55 + (ch === ',' ? 120 : 0) + (ch === '.' ? 220 : 0) + (ch === '\n' ? 260 : 0));
  }

  function switchOff() {
    cd.off = true;
    const el = tv(); if (el) { el.classList.remove('wake'); el.classList.add('off'); }
    const h = document.querySelector('.hint'); if (h) { cd.hint = h.textContent; h.textContent = 'closed down · press any key or tap to switch on'; }
  }
  // a tap or click on the picture, or on the dark area around it (the remote's own keys do their usual thing), brings the service back
  const wake = (e) => { if (e.target.closest && e.target.closest('#stage')) { e.preventDefault(); e.stopPropagation(); TT.go(100); } };

  const def = {
    n: 999, title: 'Closedown', custom: true, hidden: true, fast: [],
    onEnter() {
      cd.n = 0; cd.done = false; cd.off = false; cd.timers.forEach(clearTimeout); cd.timers = [];
      document.addEventListener('click', wake, true);
      later(type, 700);
    },
    onLeave() {
      cd.timers.forEach(clearTimeout); cd.timers = [];
      document.removeEventListener('click', wake, true);
      const el = tv();
      if (el && cd.off) { el.classList.remove('off'); el.classList.add('wake'); setTimeout(() => el.classList.remove('wake'), 700); }
      const h = document.querySelector('.hint'); if (h && cd.hint != null) { h.textContent = cd.hint; cd.hint = null; }
      cd.off = false;
    },
    /* any key brings the service back (a digit starts a page number as usual) */
    onKey(k) {
      if (/^[0-9]$/.test(k) || k === 'hold' || k === 'crt' || k === 'reveal') return false;
      TT.go(100); return true;
    },
    subs: () => [(S, T) => {
      const c = T.c, asp = TT.aspect || 1.5;
      // as large as fits: 17 rows high, never wider than the screen; the ring is round at the real cell shape
      const wRatio = AW / (AH * CHAR_H);                                   // art width / art height, in physical terms
      const rows = Math.min(17, Math.floor(38 / (asp * wRatio))), cols = Math.min(38, Math.round(rows * asp * wRatio));
      S.draw(2, Math.floor((40 - cols) / 2), cols, rows, (x, y) => lit(x, y, cols, rows), c.ink);
      const lines = TEXT.split('\n'), shown = TEXT.slice(0, cd.n).split('\n'), colour = [c.head, c.dim];
      const r0 = 2 + rows + 1;
      lines.forEach((full, i) => {
        const left = Math.floor((40 - full.length) / 2), t = shown[i] || '';
        S.put(r0 + i, left, t, { f: colour[i] });
        if (!cd.done && i === shown.length - 1) S.put(r0 + i, left + t.length, '_', { f: c.ink, fl: 1 });
      });
      if (cd.done) S.center(23, '— press any key to return —', { f: c.dim });
    }],
  };
  TT.pages.set(999, def);
  TT.acts.egg = () => TT.go(999);                       // the big name on page 100
})(window);
