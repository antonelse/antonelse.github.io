# GIGANTEXT

A portfolio laid out as a teletext service (page numbers, coloured fastext keys, Mode 7 font, always-on CRT overlay; no toolbar and no on-screen remote: keyboard, taps and swipes).
Plain HTML + JavaScript, no build step, no dependencies. Open `index.html` through any static server, e.g. `python3 -m http.server`.

## Pages
`100` index · `101` about · `105` latest news · `110` work · `130` education · `140` publications · `160` awards ·
`200` projects · `210` software · `230` radio & mixes · `235` albums · `240` audio timeline · `250` video ·
`300` live · `310` weather · `320` air quality · `330` sun & moon · `340` earthquakes · `400` influences · `410` daily picks · `411` albums to pick from · `412` mixes to pick from ·
`800` info · `880` privacy · `890` credits · `999` closedown (hidden, see below)

## Where the data comes from
| Data | File | Kept up to date by |
|---|---|---|
| Work, education, papers, awards, software/audio/video projects, influences | `data/site-data.js` | GitHub Action, `scripts/sync-site-data.mjs`: reads `SITE_DATA` from the portfolio's `index.html` (the one in the parent folder, else the published site). Edit the content there, not here. |
| Mixes (Mixcloud, hearthis, SoundCloud, Rocket Radio) and albums (Bandcamp) | `data/library.js`, `data/library.json` | GitHub Action, `scripts/sync-library.mjs` |
| Pool of the daily picks: Bandcamp wishlist + collection, SoundCloud likes of `thefavela` | `data/picks.js`, `data/picks.json` | GitHub Action, `scripts/sync-picks.mjs` |
| Hand-written additions / date fixes / hidden items | `data/manual.json` | by hand |
| Offline copy of the live pages | `data/snapshot.js` | GitHub Action, `scripts/sync-snapshot.mjs` |
| Portrait on page 101 | `data/photo.js` | `scripts/sync-site-data.mjs` copies the colour picture the main site already embeds (`AVATAR_REAL`); `js/photo.js` draws it as mosaics in the browser |
| Lists exported from your own browser (Bandcamp collection / wishlist, SoundCloud likes) | `data/import/*.json` | by hand, with `tools/export-from-page.js` (see "Daily picks" below) |
| Weather, air quality, earthquakes | requested by the visitor's browser when a live page is opened | Open-Meteo, INGV |

Live information uses only two public services: **Open-Meteo** (open-source weather API fed by national weather-service
models; its air-quality and pollen data come from the EU's Copernicus CAMS service) and **INGV**, Italy's national institute
of geophysics and volcanology (earthquakes). Sun and moon are computed in the browser. Each live page names its source.

- **Weather (310) and air quality (320)** cover the same six places (`CITIES` in `js/live.js`): an overview table, then one page
  per place (select a row, or use ► for each in turn). An air-quality page has the big European AQI with its band and the
  coloured 0-100+ scale, the five pollutants as bars, pollen, and the next 24 hours as a two-row chart with the highest and lowest value.
- **Sun and moon (330)**: sunrise, sunset and daylight for the six places, then one page per place with a 24-hour day bar and the
  moon (phase, lit share, age, next full and new moon). Everything is calculated in the browser with the Astronomical Almanac's
  low-precision formulas (checked against a reference library: sunrise and sunset within a minute, phase times within about ten
  minutes), so it works offline and nothing is requested. "► Use my location" asks the browser for a position, only when pressed;
  it adds a page for that position, in the visitor's own time zone. The position is kept in memory for that tab: not sent, not saved.
  Open-Meteo has no moon data, so there is no site to fetch it from.

## Putting it online

**As a folder of the portfolio repository (recommended).** Copy the `teletext/` folder into the root of the repo (without
its `.github/` and `deploy/` folders) and copy `deploy/sync-teletext.yml` to `.github/workflows/sync-teletext.yml`.
(If you unzipped `gigantext-for-portfolio-repo.zip` at the repo root, both are already in place.)
GitHub Pages then serves it at `https://antonelse.github.io/teletext/` and nothing of the main site is touched. The Action also runs
whenever `index.html` changes, so edits to the main site show up here within a minute or two.
Check Settings → Actions → General → Workflow permissions allows the workflow to write (the file asks for `contents: write`).

**As a repository of its own** (e.g. `gigantext`): put the project at the repo root; `.github/workflows/sync-data.yml` is
the workflow. With Pages on, the address is `https://antonelse.github.io/gigantext/`. The site content is then read from the
published portfolio (`CFG.siteUrl` in `scripts/sync-site-data.mjs`).

Why not a branch: Pages publishes one branch only and scheduled workflows run only on the default branch.

### The Action (`.github/workflows/sync-data.yml`, or `deploy/sync-teletext.yml` for the folder layout)
Runs every day at 05:23 UTC and on demand (Actions tab, "Run workflow"). It runs the four scripts, each in its own step so one failure does not stop the others, and commits what changed.
A source that cannot be read (network, a bot check, a changed page) never wipes data: its previous entries are kept and a
warning shows up on the run. Things to know:

- **Bandcamp** sometimes answers automated requests with a bot-check page. The script does not try to get around it: it keeps
  the previous album list and warns. Fix or fill a date by hand under `dates` in `data/manual.json` (`{"<url>": "2026-03"}`, works for mixes and albums).
- **SoundCloud** has no key-less API. The `mixes` playlist page describes only its first five tracks; the others arrive as
  bare ids, so the script resolves each through SoundCloud's oEmbed endpoint (title), rebuilds the permalink and checks
  it names the same track id. If a link cannot be recovered you get a warning with the id: add the mix by hand to
  `data/manual.json` (`mixes`, with `"scId": <id>` so the warning stops).
- **Rocket Radio** hosts the NSV series with several curators and no artist data on most episodes. HZZØ's run is NSV Worldwide
  006 (Feb 2017) onwards, so only those are kept (rule `CFG.rocketRadio.mine` in `scripts/sync-library.mjs`: number 6 or higher,
  or a title naming HZZØ). Change the rule if the numbering ever changes; extra episodes can also be added by hand in
  `data/manual.json` (`mixes`, tag `RR`).
- **Daily picks** (page 410): the album comes from the Bandcamp fan page's wishlist and collection tabs (first batch of
  each: the rest is loaded through `/api/`, which Bandcamp's robots.txt asks automated clients to avoid), the mix from the
  likes page of `thefavela` on SoundCloud (only what that page shows without JavaScript, which may be very few tracks: a
  test run read just one). The Bandcamp reader has only been tested on a hand-made sample of the page (the real page answered
  with a bot check); if a source fails you get a warning and the pool is simply not refreshed. The dependable way to build the
  pools is by hand under `picks` in `data/manual.json`: `{"a":"artist","t":"title","u":"url","src":"wishlist"}` for an album,
  and for a mix just `{"u":"https://soundcloud.com/..."}` (its title is looked up). One pick per day, the same for everybody
  (Milan date); every entry comes up once per round.
- **Just paste links** (no export, works from a phone): add links to `data/import/links.txt`, one per line: a Bandcamp album or track
  link becomes an album pick (start the line with `collection` if you own it), a SoundCloud track link becomes a mix pick. The daily
  Action looks up the title and artist once and remembers them; if Bandcamp blocks that lookup the title is guessed from the
  link and a warning says so (correct it in `data/manual.json`).
- **Exporting the lists from your own browser** (the dependable way for Bandcamp and SoundCloud). Open your Bandcamp collection,
  then the wishlist, and the SoundCloud likes page in the browser you are logged in with, paste `tools/export-from-page.js` in the
  console, wait for it to scroll to the end and save the `.json` it downloads into `data/import/` (names and format in the
  `README.txt` there), then commit. Everything in that folder is merged into the pool and never dropped; run it again when the
  lists have grown. It reads only what the page shows you and sends nothing anywhere. It has been run against hand-made copies of
  the two pages, not the live ones: if a site changes its markup it says so and exports nothing.

### Checklist: keeping Bandcamp and the daily picks fed (what to do by hand)
The Action cannot read Bandcamp: on the first run it answered with a bot-check page. The script never tries to get around it; it keeps
the previous data and prints a warning. So Bandcamp is fed by hand, in the easiest way that works:
1. **Daily picks, from a phone (about 20 seconds per album).** In the Bandcamp app: Share → Copy link. Open `teletext/data/import/links.txt` on
   github.com (or the GitHub app), paste the link on a new line, commit. Start the line with `collection ` if you own the album, otherwise it
   counts as wishlist. Do the same with SoundCloud track links for mixes. The next Action run (daily at 05:23 UTC, or Actions → "Sync teletext
   data" → Run workflow) looks up title and artist and adds them to the pool.
2. **A new release of yours (page 235 and the news).** Bandcamp is not read, so add it in `data/manual.json`. The albums already listed stay.
3. **Bulk, now and then.** Run `tools/export-from-page.js` in the console on your Bandcamp collection, wishlist and SoundCloud likes pages
   (logged in), save the downloaded `.json` in `data/import/`, commit.
4. **If a run shows warnings** ("bot-check page"): nothing is lost, the old data stays. Run it again later, Bandcamp answers only some of the time.

- Set `CFG.bandcampFan` / `CFG.soundcloudLikes` in `scripts/sync-picks.mjs`, or `CFG.soundcloud` in `scripts/sync-library.mjs`, to `null` to leave a source out.
- The weather places live in `js/live.js` (`CITIES`); the snapshot script reads them from there.

### Run the scripts yourself
```bash
node scripts/sync-site-data.mjs
node scripts/sync-library.mjs
node scripts/sync-picks.mjs
node scripts/sync-snapshot.mjs --force
```
Node 18+, no packages to install.

## The portrait (page 101)
`js/photo.js` turns the picture in `data/photo.js` into teletext mosaics when the page opens: it crops (the bust: face and hand), evens out the
one-sided stage light, brings out the features (two unsharp masks, tone equalising), fades the bottom edge into black and paints it with
five colours (black, blue, magenta, cyan, white: a two-ink "riso" print). Every cell has two colours and 2 x 3 sub-pixels; cell by cell the
best pair of colours is chosen and the error is handed on to the neighbours (Floyd-Steinberg), which gives much more detail than a fixed dither.
The grid follows the real shape of the cells on the visitor's screen, so the face is not stretched on a phone.

The page shows the portrait on the left with the bio wrapped around it; `portraitSub` in `js/pages.js` picks the largest picture that still
lets the whole bio fit on the screen (about 270 cells, against about 240 before, depending on the screen). There is one look, one crop and one layout.
To change them edit `P.opt` at the top of `js/photo.js`: `ramp` (teletext colours from dark to light: 0 black, 1 red, 2 green, 3 yellow,
4 blue, 5 magenta, 6 cyan, 7 white; `[0, 1, 3, 7]` is a warm, Ceefax-like portrait), `cx`, `cy`, `w` (centre and width of the crop as fractions
of the picture) and the tone options (`black`, `white`, `gamma`, `toe`, `local`, `sharp`, `detail`, `eq`, `fade`, `dith`), all explained in the comment.
Without `data/photo.js` the page simply has no portrait.

## Hidden page 999: closedown
The teletext version of "Save & Exit": the ring logo from the main site (same ASCII art, redrawn as mosaics), "Thank you for your
attention, bye / Aphex Twin - Ziggomatic 17" typed with the same uneven rhythm, then the screen switches off like a tube TV.
Any key or tap brings the service back. It is not in any list and the arrow keys skip it. Find it by: clicking the big name on the index (it
has no hover effect and looks like plain lettering), typing 9 9 9, or pressing REVEAL on the credits page (890), where a hidden line says where to click.

## Keys and navigation
- The four coloured keys are the same on every page: red = the page before (its number is on the key), green = the page after, yellow = one step up
  (the list an item belongs to, the section a list belongs to, or a shortcut), cyan = INDEX, always last (right-hand end). The site has two levels:
  menu pages (101, 105, 110, 130 ... 410) and, below the lists, one page per item (111, 112 ...). On a menu page red/green are the neighbouring menu
  pages by number; on an item page they are the items next to it in the same list. The index (100) and the closedown page keep their own keys.
  The rule lives in `TT.fastRow` in `js/engine.js`; a page's own `fast:` list is only used for the yellow shortcut.
- ◄ ► (and left/right, or a swipe) turn the page like a book: first the subpages (the `1/2 ►` mark at the right of row 23), then, past the last
  one, the page after (past the first one, the page before, arriving on its last subpage). The pages they lead to are the red and green keys.
- ▲ ▼ (and up/down) move between levels: ▲ goes up (an item to its list, a menu page to the INDEX), ▼ goes down (a list to its first item, the INDEX to
  page 101). The logic is in `TT.key` and `TT.neighbours` in `js/engine.js`.

## Tests and the share preview
- `node tests/data.mjs` (no browser, no network): the data files, the parsers of the sync scripts and the page head. The sync Action runs it before it commits.
- `node tests/smoke.mjs`: opens the site in Chromium and checks every page and subpage, the keys and swipes, page 999, the page without photo, offline live pages and the phone layout.
  Needs Playwright (`npm i --no-save playwright && npx playwright install chromium`). `deploy/test-teletext.yml` runs both on every push that touches `teletext/`.
- `preview.png` (1200 x 630) is the picture shown when the link is shared; the `og:` tags in `index.html` point to it. Remake it with `node tools/make-preview.mjs`
  (it is a screenshot of the index). The tags hold the final address, `https://antonelse.github.io/teletext/`: change it if the site lives elsewhere.

## Phones and tablets
The page is always 40 columns by 25 rows. On a phone held upright it fills the full width and the rows are stretched (up to 2x, 1.45x on tablets) so the letters are taller and easier to read; held sideways it uses the whole height. There is no toolbar and no on-screen keypad: type page numbers on a keyboard, tap any line or the coloured bar, swipe left/right to turn the page. Swipe left or right on the page to turn it (the ◄ ► keys); tap any row that is a link.

## Templates
Only CLASSIC ships. The C64 and LCD templates tried during design are kept in `archive/templates-c64-lcd/`.

## Credits
Bedstead (bjh21, CC0) for the Mode 7 look. Weather and air quality: Open-Meteo.com (CC BY 4.0, Copernicus CAMS). Earthquakes: INGV (CC BY 4.0).
Inspired by Teletext 64 Ultimate and ryanocallaghan.com.
