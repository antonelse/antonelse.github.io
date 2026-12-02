# antonelse portfolio — deploy instructions

Single-file site: everything is in `index.html` (fonts, favicon, avatar images
embedded as base64). No build step, no dependencies. `attribution.html`,
`privacy.html` and `crates.html` are separate standalone pages that share the
same embedded fonts/theme.

## Deploy on GitHub Pages

1. Create a **public** repo named `antonelse.github.io` (gives you the root
   domain `https://antonelse.github.io/`; any other name works, just lives at
   `.../<repo-name>/` instead).
2. Push these files to the repo root: `index.html`, `og-image.png`,
   `robots.txt`, `sitemap.xml`, `attribution.html`, `privacy.html`,
   `crates.html`, `antonio_giganti_cv_2026.pdf` (the CV download button in the About section links to it).
3. **Settings → Pages → Source**: Deploy from a branch, `main`, `/ (root)`.
4. Live in a minute or two, at the URL GitHub shows you.

### Custom domain (optional)

1. Add a `CNAME` file in the repo root containing just `yourdomain.com`.
2. DNS at your registrar: apex domain → four `A` records to
   `185.199.108.153` / `.109.153` / `.110.153` / `.111.153`; `www` → `CNAME`
   record to `antonelse.github.io`.
3. **Settings → Pages**: enter the custom domain, enable **Enforce HTTPS**
   once available.
4. If you switch domains, update `robots.txt`, `sitemap.xml`, and the
   `og:url` / `canonical` / `og:image` tags in `index.html`.

## Editing content

Everything (WORK, EDUCATION, PROJECTS, PUBLICATIONS, AWARDS, INFLUENCES)
lives in the `SITE_DATA` object near the top of the `<script>` block —
search for `SITE_DATA`. Each section is a plain array of objects; the page
builds tables/cards from them automatically. **No HTML to write or copy.**

- Add/edit/remove an entry → add/edit/remove its object in the array.
- Reorder → reorder the objects (STEP numbers 00, 01, 02… are automatic).
  `WORK` and every `PROJECTS.*` array are ordered newest-first — keep new
  entries in that order (ties broken by whichever ended later). The `code`
  field (e.g. `SMPL_01`, `AUD_01`, `VID_01`) runs the other way: number 01
  is the *oldest* item, counting up to the newest — so adding a new entry
  at the top means bumping every existing code in that array by one and
  giving the new entry the highest number. Cosmetic, not derived automatically.

| Section | Fields |
|---|---|
| `WORK`, `EDUCATION`, `AWARDS` | `role, org, period, desc` |
| `PUBLICATIONS` | `role, url, org, period, desc` — `role` links when `url` is set |
| `PROJECTS.*`, `INFLUENCES.*` | `code, meta, title, desc, tags, linkText, linkUrl` |

- `tags`: optional, omit (or `[]`) for no chips.
- `desc`: escape `"` as `\"` (it's a JS string, not raw HTML).
- `AWARDS.period`: year only (no month) for consistency with other sections.

**CONTACTS is the one exception** — it's not in `SITE_DATA`. It is a boxed `.contact` block near the end of the `<body>`, containing a single `.contact-line` with the email. Edit that line directly.

## Crates page (`crates.html`)

A separate standalone page (same pattern as `attribution.html` /
`privacy.html`) for running, open-ended lists — things that get added to
over time rather than a dated post. Linked from the DIGGING card in `INFLUENCES` (`SITE_DATA.INFLUENCES.DIGGING`,
one entry, `linkUrl: "crates.html"` — edit like any other INFLUENCES entry).

The page itself is **not** SITE_DATA-driven: each entry is a plain
`<li class="crate-item">` written directly in the `<ul class="crate-list">`
markup, grouped under a `<details class="crate">` per topic. To add a new
topic, copy a `<details>` block, give it a unique `id`, and add a matching
jump link in `<nav class="crate-nav">`; to add an entry, copy an
`<li class="crate-item">` inside the relevant list.

## Open loose ends

- **PROJECTS → SOFTWARE → Analog Shutterino**, and **VIDEO → METRO / Ozne
  Production**: `linkUrl: "#"`, no public link yet — update in `SITE_DATA`.

## Page behavior, good to know

- **Navmenu**: all sections start collapsed; the active link tracks a fixed
  reference line near the top of the viewport as you scroll (not a plain
  visibility check, so it stays correct even when sections have very
  different heights). Each link has a small inline pixel icon before its
  label (`.nav-ico`, plain SVG, same `currentColor`/crisp-edges style as the
  favicon bitmaps). On wide screens (≥1320px) it becomes a 108px-wide
  sidebar fixed to the left of the content, with EDUCATION/PROJECTS/
  PUBLICATIONS/AWARDS/INFLUENCES/CONTACTS shown as the shortened
  EDU/PROJ/PUBS/AWRD/INFL/CNTCT to fit — section headers stay full-length
  everywhere.
- **⌃⌄ ALL** (topbar chip, next to MENU): lit, with the glyph flipped to
  "collapse", while every section is open; unlit with the "expand" glyph
  otherwise. A click opens everything (or closes everything if it's all
  already open). Its state is read from the sections themselves, so it also
  follows header clicks and menu jumps. Click a section header to toggle just
  that one. MENU is an outlined chip that fills while the dropdown is open;
  the other chips are filled when on (CRT, and theme when light).
- **Topbar** has two groups: MENU/ALL on the left, theme/CRT/REC on the
  right. It stays on a single row from ~340px up (on phones, ≤640px, the
  decorative REC ■ and its separator are hidden to make that fit); below
  ~340px the two groups don't fit side by side and wrap onto two rows.
- **Lissajous** (`LJ`): drag the mouse over the canvas to change the a:b
  ratio; phase drifts slowly on its own for extra shape variety. - After ~60s idle, an ASCII tunnel screensaver kicks in; any input dismisses it.
- **Generative background**: a `<canvas id="bgCA">` fixed behind the page runs
  a Brian's Brain cellular automaton (off → on with exactly 2 firing
  neighbours; on → dying → off) — 6px cells, ~8 fps, in the theme's `--lcd`
  colour, at 7% opacity (`#bgCA { opacity }` in the CSS; the cell size, FPS and
  density are constants at the top of the script). Clicking the empty side
  margins drops a few live cells. It deliberately ignores the OS "Reduce
  motion" setting (very faint decoration, and the rest of the page animates
  regardless); to honour it, skip the `requestAnimationFrame` loop when
  `matchMedia('(prefers-reduced-motion: reduce)').matches`. `.screen` is
  `position:relative; z-index:1` so the page stacks above the canvas. Code: the
  "Generative background" block at the end of the last `<script>`.
- **Lazy player embeds**: the four iframes in PROJECTS (Bandcamp, hearthis,
  Mixcloud, SoundCloud) use `data-src` instead of `src` and are only loaded
  the first time the PROJECTS section is opened (header click, ALL or menu) —
  each is a full third-party page worth ~55 MB of RAM, and the section starts
  collapsed. To add another embed there, give it `data-src` too. Script: the
  "Lazy player embeds" block at the end of the last `<script>`.
- Top bar **REC ■** is purely decorative (no actual recording). The site has
  no audio of its own any more (the old PLAY/MUTE/BPM/level-meter tracker
  controls, hover synth blips and arrow-key row cursor were removed); sound
  only comes from the embedded players, which are third-party iframes.
- Footer **"SAVE & EXIT"** is an easter egg (ASCII logo + typed message).
  Next to it, **Attribution**, **Privacy** and **CV** link to their
  standalone files/pages.
- Title ("ANTONIO GIGANTI") is `contenteditable` and self-heals: edit or
  clear it, wait 1.8s after you stop, it retypes the real name (rebuilds
  stripped `<span>`s if needed). Native caret is hidden here (iOS renders it
  oversized with the custom pixel font) — the blinking block next to the
  text is the real cursor indicator.

## Files

| File | Purpose |
|---|---|
| `index.html` | Entire site — HTML, CSS, JS, fonts, favicon, avatar images |
| `attribution.html` | Credits page — fonts owed (license requirement) + inspiration links |
| `privacy.html` | Privacy policy — plain description of what the site does/doesn't collect |
| `crates.html` | Running, open-ended lists (not SITE_DATA-driven, see "Crates page" above) |
| `og-image.png` | Social preview image (LinkedIn, Twitter, Slack, etc.) |
| `robots.txt` | Search engine indexing permissions |
| `sitemap.xml` | Search engine discovery — update URL if using a custom domain |

## Credits / licenses

- **Elektron Pixel Font** (display font, embedded in every HTML file) — © 2008
  savingaurora, [CC BY-SA 3.0](http://creativecommons.org/licenses/by-sa/3.0/),
  via [FontStruct](http://fontstruct.com/fontstructions/show/70152/elektron-pixel-font).
  Unofficial fan recreation, not affiliated with Elektron (the company).
  Attribution required by the license — kept both here and on the live
  `attribution.html` page; keep this note if you redistribute the site.
- **JetBrains Mono** (body font) — [SIL OFL 1.1](https://scripts.sil.org/OFL),
  no attribution required. Self-hosted as base64-embedded woff2 in every HTML
  file (not loaded from Google Fonts) so no visitor data is sent to Google on
  page load.
- No repo-wide LICENSE file: this is a personal portfolio with personal bio,
  photos and CV content, not open-source software — all rights reserved.
