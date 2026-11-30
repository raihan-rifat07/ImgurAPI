# Imgur — reverse engineering report (ImgurAPI v2.0.0)

Probed live 2026-11-30, logged out, from this VM. The uploaded project
(`ImgurAPI-main.zip`, v1.0.0) was a self-hosted uploader: upload by URL or
file, local storage + optional Imgur destination via `IMGUR_CLIENT_ID`,
dedupe cache, delete-by-hash, expiry sweep. UI unchanged (bento light/dark
design); v2.0.0 adds the public gallery on top of it.

## What the real site is

- **Home (`imgur.com/`)** — React shell (6.6 KB HTML, JS app). No SSR data.
- **Gallery** — the old server-rendered pages still exist
  (`/gallery/hot/viral/day` returns 60 `div.post` cards), but the same
  pages also serve **plain JSON** with `.json` appended — no auth, no
  Client-ID. This is what v2.0.0 uses.
- **Image/album pages (`/gallery/<hash>`, `/a/<hash>`)** — React shell;
  the `.json` variant of the gallery URL carries the data instead.
- **User profiles (`/user/<name>`), tag pages (`/t/<tag>`), comments**
  — React shells, no anonymous JSON found. Login-only areas.
- **Official API (`api.imgur.com/3`)** — 401 without `Authorization:
  Client-ID ...`. Imgur has stopped issuing new Client-IDs, so the
  official API is not a path for new projects (the v1 README already
  says this). The anonymous website JSON is the working route.

## Anonymous JSON endpoints (verified)

| Endpoint | Result |
|---|---|
| `GET /gallery/hot/viral/{day,week,month,year,all}.json` | 51 items |
| `GET /gallery/top/viral/{window}.json` | 60 items; windows really differ |
| `GET /gallery/random/viral/day.json` | 60 items, same pool as hot |
| `GET /gallery/<hash>.json` | `{data:{image:{...}}}` — detail + album images |
| `GET /search.json?q=<q>` | 53 items (score sort) |
| `GET /search/time.json?q=<q>` | 52 items (time sort, 0 overlap with score) |
| `GET /gallery/<hash>/comments.json`, `/t/<tag>.json`, `/user/<name>.json`, `/a/<hash>.json` | React shell (6.6 KB) — not available |
| `GET /gallery/hot/viral/day.json?page=1` | page param ignored (47/51 overlap with page 0) |
| `GET /search.json?q=cat&page=1` | page param ignored (53/53 overlap) |

- Hot feed ignores the window (day/week/month/year/all return the same
  rotating pool, 47/51 overlap). Top differs per window (day `lSgLqR9`,
  week `Yws1PKb`, all `aN41TB5`). Random returns the same pool as hot.
- Every feed fetch returns the same rotating ~50–60-item pool — there is
  **no real pagination** on the anonymous endpoints.
- The anonymous feed is SFW-only (0 `nsfw` items seen).

## Feed item shape (real fields)

`id, hash, account_id, account_url, title, score, ups, downs, points,
views` (string, e.g. `"7612"`), `comment_count, favorite_count, nsfw,
is_album, album_cover (+width/height), num_images, timestamp,
gallery_datetime, hot_datetime, ext, mimetype, width, height, animated,
looping, has_sound, tags` (legacy `["0","0"]`), `galleryTags` (the real
tag list — see below), `adConfig`.

**Tags are rich objects:** `tag, display, subscribers, images,
background_hash, thumbnail_hash, metadata {title, description, accent,
is_promoted}`. Example: `aww` — 3,756,020 subscribers, 698,877 images,
" The cutest and most adorable things on the internet", accent `60AEBB`.
28/51 hot items carry `galleryTags`.

**Albums:** `album_images: {count, images: [{hash, title, description,
has_sound, width, height, size, ext, animated, prefer_video, looping,
datetime, processing:{status}}]}`. **Single images:** `album_images` is
`null`; the image is described by the item's own fields. Trap: the feed
says `animated:false` for an album whose cover is really an mp4 — only
the detail's `album_images[].ext` tells the truth.

## Direct media (verified 200)

- `https://i.imgur.com/<id>.jpg` — full image / video poster
- `https://i.imgur.com/<id>b.jpg` — small thumbnail (works for video too)
- `https://i.imgur.com/<id>.mp4` — animated images / videos
  (verified: `lzz2Obq.mp4`, 4,709,356 bytes, `video/mp4`)
- `m.jpg / l.jpg / h.jpg` thumbnails also exist.
- Note: `i.imgur.com` answers **429 to axios's default UA** — a browser
  User-Agent is required (fixed in v2.0.0, see below).

## Pages / UI of the real site

- Nav: Hot, Top (day/week/month/year/all), User Submitted, Random, Tags.
- Gallery cards: thumbnail, title on hover, points, up/down arrows,
  `album · N views` line, tag chips (`data-gallery-tags`).
- Item page: title, account, points/views/comments/favorites, tag chips,
  album image strip, comment count. Voting / favouriting / commenting /
  uploading need a logged-in account — read-only here by design.

## What v2.0.0 adds

New module `src/imgur-gallery.js` (native `fetch`, browser UA, 15 s
timeout, 1 retry, 60 s in-memory cache) + `src/routes/gallery.js`:

- `GET /api/v1/gallery?sort=hot|top|random&window=day|week|month|year|all`
- `GET /api/v1/gallery/search?q=...&sort=score|time`
- `GET /api/v1/gallery/tags?limit=20` — trending tags aggregated from the
  hot feed's `galleryTags`, sorted by subscribers
- `GET /api/v1/gallery/:hash` — normalized detail (video as `.mp4` +
  `.jpg` poster, album image list, tags, stats)
- `POST /api/v1/gallery/:hash/import {expire?, index?}` — saves a post's
  images into the local library (max 10/call) through the normal upload
  path, so dedupe + expiry + delete-hash apply
- UI: "Explore Imgur" section in the same design (Hot/Top/Random
  segmented control, window select, search + sort, trending tag chips,
  grid reusing the recent-uploads cards) + detail modal (media, thumbs
  for albums, stats, tags, Open on Imgur / Download / Save to my library
  / Copy link). Bad hashes → 404, bad params → 400, upstream failure →
  502 `GALLERY_UPSTREAM` (never fake data).
- `npm test` — 7 offline assertions on real captured responses
  (`test/gallery.test.js` + `test/fixtures.json`).

## Bugs found in v1 and fixed

1. **URL uploads stored anything as an image.** `saveFromUrl` saved
   whatever the remote server answered — an HTML error page became a
   `.png`. Now the content-type must be `image/*` or `video/*`, else
   400 `VALIDATION_ERROR` ("That URL did not return an image or video").
2. **URL uploads ignored the size cap.** `maxContentLength` was hard-coded
   250 MB while multipart files were capped at `MAX_UPLOAD_MB` (50). Now
   both use `MAX_UPLOAD_MB`.
3. **URL uploads reported `mime_type: null`.** `upload-service` passed
   `undefined` instead of the MIME type `saveFromUrl` already knew. Now
   passed through (verified: `image/jpeg`).
4. **i.imgur.com 429s axios.** The default `axios/1.x` UA gets
   `HTTP 429` from `i.imgur.com`, which made gallery import fail with a
   bare 500. `saveFromUrl` now sends a browser UA + `Accept`, and fetch
   failures surface as 502 `FETCH_FAILED` with the remote status instead
   of `INTERNAL_ERROR`.
5. **Upstream 404 became 502.** A bad gallery hash now returns
   404 `NOT_FOUND`; the gallery fetch retries once on 502/429 (Imgur
   occasionally drops a first hit).
6. **Docs/README were wrong.** README claimed a "terminal-styled black
   background, orange accent, monospace" UI — the actual UI is a
   light/dark bento app (Playfair/DM Sans). Docs said `expire` is a
   "number / TTL in seconds" — it is the string `1d|1w|1m|never`. Both
   fixed; docs now cover all 12 endpoints.
7. **Hidden modal blocked all clicks (found by the Playwright UI test).**
   `.modal-overlay{display:flex}` overrode the `hidden` attribute, so
   the invisible overlay sat over the whole page. Fixed with
   `.modal-overlay[hidden]{display:none}`.

## Verified (2026-11-30, local server port 3100)

- `npm test`: 7/7 pass. `node --check`: all backend + frontend files pass.
- Gallery: hot 51, top/week 60, random 60, search `cat` 53 (score) /
  52 (time), tags `funny:6,794,614`, detail album `oal3jeD` (1 image,
  mp4 link), detail single `UXCBWlW` (gif → mp4), bad hash → 404,
  bad sort / empty search → 400.
- Import `oal3jeD`: mp4 saved locally (4,709,356 bytes, byte-identical),
  served 200 from `/media/`, delete → 404 after.
- URL upload of `https://example.com/` → 400; of a real jpg → 200,
  `mime_type: image/jpeg`; file upload (1×1 PNG) → 200.
- Playwright UI, desktop + 390 px mobile: Explore grid 51 items, 18 tag
  chips, detail modal opens (377 points · 7.6k views · 31 comments ·
  61 favorites, video + poster), search `cat` 53 items, Save-to-library
  from the UI added an item to Recent, 0 page errors. Note: inside this
  VM the headless browser cannot reach any external host
  (`ERR_TUNNEL_CONNECTION_FAILED` for Google Fonts, jsdelivr and
  i.imgur.com thumbnails alike) — curl and Node fetch the same URLs
  fine, so this is the VM browser's proxy handling, not the app; a real
  browser / Render is unaffected.

## Known limits

- No pagination upstream (`?page=` ignored) — feeds return the rotating
  pool; "Refresh" re-rolls it.
- No comments, no user-submitted feeds, no tag-page feeds anonymously
  (React shells); no voting/favouriting/commenting (login-only).
- Gallery depends on Imgur's anonymous website JSON — if Imgur changes
  those endpoints, gallery routes return 502 `GALLERY_UPSTREAM`.
- Official `api.imgur.com` upload still needs a pre-existing
  `IMGUR_CLIENT_ID` (new registrations closed); unchanged from v1.
- Docker build not verified in this VM (same as v1).

## Deploy

`npm install && npm start` (port 3000), or Docker
(`docker build -t imgur-api .`, volume at `/app/data`), or Render via
`render.yaml` (Docker env, health check `/api/v1/system/health`).
No env vars required; `IMGUR_CLIENT_ID` stays optional.
