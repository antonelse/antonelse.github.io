/* Teletext photo: turns a picture into coloured mosaic cells, in the browser, from the small JPEG in data/photo.js.
   Each cell is 2 x 3 sub-pixels with at most two colours out of the eight teletext colours (a foreground and a
   background), like the converters people use to make teletext art. The sub-pixel grid follows the real shape of the
   cells (TT.aspect), so a face keeps its proportions on a wide desktop screen and on a tall phone one.
   No picture, or a picture that does not decode: P.cells() returns null and the page shows its text only. */
(function (g) {
  'use strict';
  const TT = g.TT, P = (TT.photo = { ready: false, failed: false });
  const SRC = g.PHOTO && g.PHOTO.src;
  P.available = !!SRC;

  /* Tuning (the look is "riso": black, blue, magenta, cyan, white, like a two-ink print; the crop is the bust).
     cx, cy, w : centre of the crop and its width, as fractions of the picture; the height follows the shape of the grid
     black / white : share of the darkest / brightest pixels that become pure black / white (the picture is dark)
     toe : tones darker than this (0..255) become pure black, which keeps the dark background clean
     gamma : tone. local : evens out one-sided lighting. sharp / detail : small and wide unsharp mask (eyes, nose, jaw, beard)
     eq : 0..1 how much the tones are equalised, so that every colour of the ramp gets its share of the picture
     fade : 0..1 share of the height, at the bottom, that dissolves into black (0 = none), so the shirt does not turn into noise
     dith : 0..1 strength of the error-diffusion dither; 0 gives flat bands of colour
     ramp : the picture is turned into light and dark first, then painted with these colours from dark to light
       (teletext colours: 0 black, 1 red, 2 green, 3 yellow, 4 blue, 5 magenta, 6 cyan, 7 white).
       [0, 1, 3, 7] is the warm, Ceefax-like portrait; [0, 4, 6, 7] a cool one; [0, 7] white on black */
  P.opt = { ramp: [0, 4, 5, 6, 7], cx: 0.31, cy: 0.24, w: 0.47, black: 0.56, white: 0.995, gamma: 0.85, toe: 36,
    sharp: 0.8, detail: 0.9, local: 0.4, eq: 0.4, dith: 0.5, fade: 0.3 };
  const cur = () => P.opt;

  let img = null, cache = {};

  P.reset = () => { cache = {}; };

  P.load = function () {
    if (img || P.failed || !P.available || typeof Image !== 'function') return;
    img = new Image();
    img.onload = () => { P.ready = true; cache = {}; if (TT.ready && TT.photo.onready) TT.photo.onready(); };
    img.onerror = () => { P.failed = true; img = null; };
    img.src = SRC;
  };

  /* average the picture down to w x h sub-pixels, cropped to the requested window; returns Float32 rgb triples */
  function sample(w, h, aspect, o) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    let cw = Math.min(iw, o.w * iw), ch = cw / aspect;               // crop window in source pixels: fixed width, height follows the grid
    if (ch > ih) { ch = ih; cw = ch * aspect; }
    const sx = Math.max(0, Math.min(iw - cw, o.cx * iw - cw / 2)), sy = Math.max(0, Math.min(ih - ch, o.cy * ih - ch / 2));
    const k = 4, c = document.createElement('canvas');
    c.width = w * k; c.height = h * k;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(img, sx, sy, cw, ch, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data, out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
      let r = 0, gg = 0, b = 0;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const p = ((y * k + j) * c.width + xx * k + i) * 4; r += d[p]; gg += d[p + 1]; b += d[p + 2]; }
      const n = k * k, q = (y * w + xx) * 3;
      out[q] = r / n; out[q + 1] = gg / n; out[q + 2] = b / n;
    }
    return out;
  }

  /* separable box blur of an array with `ch` interleaved channels */
  function blur(src, w, h, rad, ch) {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let c = 0; c < ch; c++) {
      let acc = 0, cnt = 0;
      for (let x = -rad; x < w; x++) {
        if (x + rad < w) { acc += src[(y * w + x + rad) * ch + c]; cnt++; }
        if (x - rad - 1 >= 0) { acc -= src[(y * w + x - rad - 1) * ch + c]; cnt--; }
        if (x >= 0) tmp[(y * w + x) * ch + c] = acc / cnt;
      }
    }
    for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) {
      let acc = 0, cnt = 0;
      for (let y = -rad; y < h; y++) {
        if (y + rad < h) { acc += tmp[((y + rad) * w + x) * ch + c]; cnt++; }
        if (y - rad - 1 >= 0) { acc -= tmp[((y - rad - 1) * w + x) * ch + c]; cnt--; }
        if (y >= 0) out[(y * w + x) * ch + c] = acc / cnt;
      }
    }
    return out;
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const luma = (px, i) => 0.3 * px[i * 3] + 0.59 * px[i * 3 + 1] + 0.11 * px[i * 3 + 2];

  /* stretch the tones, flatten the lighting, bring out the features; px is changed in place */
  function tone(px, w, h, o) {
    const n = w * h;
    if (o.local) {                                                     // pull every region towards the mean, by a wide blur
      const bl = blur(px, w, h, Math.max(3, Math.round(w / 6)), 3);
      let mean = 0; for (let i = 0; i < n * 3; i++) mean += bl[i]; mean /= n * 3;
      for (let i = 0; i < n * 3; i++) px[i] = clamp(px[i] + o.local * (mean - bl[i]), 0, 255);
    }
    for (const [rad, amt] of [[1, o.sharp], [Math.max(2, Math.round(w / 22)), o.detail]]) {   // unsharp masks: small, then wide
      if (!amt) continue;
      const bl = blur(px, w, h, rad, 3);
      for (let i = 0; i < n * 3; i++) px[i] = clamp(px[i] + amt * (px[i] - bl[i]), 0, 255);
    }
    const lum = new Float32Array(n);
    for (let i = 0; i < n; i++) lum[i] = luma(px, i);
    const s = Float32Array.from(lum).sort(), lo = s[Math.floor(n * o.black)], hi = Math.max(lo + 24, s[Math.floor(n * o.white)]);
    let cdf = null;                                                    // equalised tones: the share of pixels darker than this one
    if (o.eq) {
      const hist = new Float32Array(256);
      for (let i = 0; i < n; i++) hist[clamp(Math.round(lum[i]), 0, 255)]++;
      cdf = new Float32Array(256);
      let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; cdf[v] = acc / n; }
    }
    for (let i = 0; i < n; i++) {
      const L0 = lum[i];
      let t = clamp((L0 - lo) / (hi - lo), 0, 1);
      if (cdf) t = t * (1 - o.eq) + Math.max(0, (cdf[clamp(Math.round(L0), 0, 255)] - o.black) / (1 - o.black)) * o.eq;
      let L1 = Math.pow(clamp(t, 0, 1), o.gamma) * 255;
      if (o.toe) L1 = Math.max(0, (L1 - o.toe) / (255 - o.toe) * 255);
      if (o.fade) { const y = ((i / w) | 0) / (h - 1), f = clamp((1 - y) / o.fade, 0, 1); L1 *= f * f * (3 - 2 * f); }   // bust: the bottom edge dissolves into black
      px[i * 3] = px[i * 3 + 1] = px[i * 3 + 2] = L1;                  // only the light and dark is kept: the colours come from the ramp
    }
  }

  /* Cells from the tones. Cell by cell: pick the two colours (and so the 6 on/off bits) that fit the six sub-pixels best,
     then walk the sub-pixels in order and hand the error on to the ones not yet decided (Floyd-Steinberg), scaled by dith. */
  function quantise(px, w, h, cols, rows, o) {
    const pal = o.ramp, n = pal.length, vec = pal.map((c, i) => (i / (n - 1)) * 255);
    const N = w * h, v = new Float32Array(N), done = new Uint8Array(N), out = new Array(cols * rows);
    for (let i = 0; i < N; i++) v[i] = px[i * 3];
    const d2 = (i, p) => { const t = clamp(v[i], 0, 255) - p; return t * t; };
    const NB = [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]], sub = new Array(6);
    for (let ry = 0; ry < rows; ry++) for (let cx = 0; cx < cols; cx++) {
      for (let k = 0; k < 6; k++) sub[k] = (ry * 3 + (k >> 1)) * w + cx * 2 + (k & 1);
      let best = Infinity, ba = 0, bb = 1;
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
        let e = 0;
        for (let k = 0; k < 6; k++) e += Math.min(d2(sub[k], vec[a]), d2(sub[k], vec[b]));
        if (e < best) { best = e; ba = a; bb = b; }
      }
      let bits = 0;
      for (let k = 0; k < 6; k++) {
        const i = sub[k], useB = d2(i, vec[bb]) < d2(i, vec[ba]), p = useB ? vec[bb] : vec[ba];
        if (useB) bits |= 1 << k;
        done[i] = 1;
        if (o.dith > 0) {
          const x = i % w, y = (i / w) | 0, nb = [];
          let tot = 0;
          for (const [dx, dy, wg] of NB) { const xx = x + dx, yy = y + dy; if (xx >= 0 && xx < w && yy < h && !done[yy * w + xx]) { nb.push([yy * w + xx, wg]); tot += wg; } }
          for (const [j, wg] of nb) v[j] += o.dith * (clamp(v[i], 0, 255) - p) * wg / tot;
        }
      }
      let cell;
      if (bits === 0) cell = { bits: 63, f: pal[ba], b: 0 };
      else if (bits === 63) cell = { bits: 63, f: pal[bb], b: 0 };
      else cell = { bits, f: pal[bb], b: pal[ba] };
      out[ry * cols + cx] = cell;
    }
    return out;
  }

  /* cells for a grid of cols x rows: [{ bits, f, b }] row by row, or null while the picture is still loading */
  P.cells = function (cols, rows) {
    if (!P.available || P.failed) return null;
    if (!img) P.load();
    if (!P.ready) return null;
    const asp = TT.aspect || 1.5, o = cur(), key = [cols, rows, asp.toFixed(2)].join('x');
    if (cache[key]) return cache[key];
    // physical shape of the grid: cols cells wide, rows cells high; a cell is 1 wide and `asp` high
    const w = cols * 2, h = rows * 3, px = sample(w, h, cols / (rows * asp), o);
    tone(px, w, h, o);
    return (cache[key] = quantise(px, w, h, cols, rows, o));
  };

  P.draw = function (S, r, c, cols, rows) {
    const cells = P.cells(cols, rows);
    if (!cells) return false;
    cells.forEach((k, i) => S.mos(r + ((i / cols) | 0), c + (i % cols), k.bits, { f: k.f, b: k.b }));
    return true;
  };

  if (P.available) {
    P.onready = () => { const d = TT.state; if (d.page === 101) TT.render(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => P.load()); else P.load();
  }
})(window);
