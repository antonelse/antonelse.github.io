Two ways to feed the daily picks without relying on Bandcamp / SoundCloud pages that block automated visitors:

1. links.txt: paste links, one per line (easiest, works from a phone). See the comments inside it.
2. Lists exported from your own browser (see tools/export-from-page.js), as .json files:

  bandcamp-collection.json   { "albums": [ { "a": artist, "t": title, "u": url, "src": "collection" } ] }
  bandcamp-wishlist.json     the same, "src": "wishlist"
  soundcloud-likes.json      { "mixes": [ { "a": uploader, "t": title, "u": url } ] }

Every *.json file in this folder is merged into the daily-picks pool by scripts/sync-picks.mjs, next to whatever the
script could read by itself. These entries are never dropped when a page cannot be read. To remove one, add its URL
to "hide" in data/manual.json.
