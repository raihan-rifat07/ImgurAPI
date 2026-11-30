# Imgur API

A self-hosted media uploader. Works out of the box with **no external
account, no API key, no registration** - uploads are stored on your own
server and served from `/media/:filename`. Imgur is available as an
opt-in secondary destination, for the rare case you have a Client ID
from before registration closed (see "Why self-hosted by default" below).

The web UI is a light/dark bento-style app (Playfair Display headlines,
DM Sans body, orange accent) with upload cards, a recent-uploads grid,
and — since v2.0.0 — an Explore Imgur section.
> **v2.0.0 (2026-11-30) — Imgur reverse-engineered.** The real site was
> probed live and the public gallery is now browsable with no account and
> no Client-ID: Hot / Top / Random feeds, search (Top + Newest), trending
> tags, full post detail (album images, video, stats, tags), and one-click
> import of any post into your own library. See
> `imgur-reverse-engineering.md` for the full probe report — endpoints,
> what works anonymously, and what stays login-only. The UI is unchanged
> (same bento/light-dark design); a new "Explore Imgur" section was added
> in the same style. Also fixed: URL uploads now reject non-media
> responses (an HTML error page used to be stored as a `.png`) and respect
> the `MAX_UPLOAD_MB` cap (was hard-coded 250MB), the real MIME type is
> now reported for URL uploads, and `i.imgur.com` fetches send a browser
> User-Agent (axios's default UA gets a 429 there).

## Features

- Upload by URL (this server fetches it) or by file (drag-and-drop or
  multipart) - self-hosted by default, zero configuration required
- Optional `destination: "imgur"` per upload if you have a working
  Client ID (uses the higher-capacity `video` field automatically for
  video instead of the 10MB-capped `image` field)
- Dedupe cache: re-uploading the same source returns the same link
  instantly instead of storing (or re-uploading) it twice
- Delete-by-hash for both destinations; self-hosted uploads also expire
  on a schedule you choose (1 day / 1 week / 1 month / never) with a
  background sweep that reclaims the disk space
- Rate limiting, a configurable per-file size cap, retry-with-backoff on
  transient failures
- **Explore Imgur (v2.0.0, no account / no Client-ID needed)** - browse
  the public gallery: Hot / Top / Random feeds with day/week/month/year/
  all windows, search (Top + Newest sorts), trending tags, and full post
  detail (album images, video, points/views/comments/favorites, tags).
  Any post can be imported into your own library with one click
  (`POST /api/v1/gallery/:hash/import`, max 10 images per import) -
  dedupe, expiry and delete-hash all apply, same as a normal upload.

## Why self-hosted by default

Imgur has stopped processing new API client registrations - existing
apps still work, but `https://api.imgur.com/oauth2/addclient` no longer
issues new ones, and there's no announced timeline for that to change.
That makes "get a free Client ID" no longer a reliable first step for a
new project, so this API doesn't depend on one. If you or your bot's
maintainer happen to already have an Imgur Client ID from before the
closure, you can still set `IMGUR_CLIENT_ID` and pass
`destination: "imgur"` per upload - it's additive, not required.

## Quick start

```bash
npm install
npm start
# open http://localhost:3000
```

## API

**`POST /api/v1/upload/url`**
```json
{
  "source": "https://...",
  "destination": "local | imgur (optional, default local)",
  "media_type": "image | video (optional, guessed from the URL)",
  "expire": "1d | 1w | 1m | never (optional, default 1m - local only)",
  "title": "optional", "description": "optional"
}
```

**`POST /api/v1/upload/file`** - multipart: `file`, plus the same optional
fields above as form fields.

Both return:
```json
{
  "id": "...", "link": "https://your-host/media/....png", "delete_hash": "...",
  "destination": "local", "media_type": "image", "size_bytes": 123456,
  "expires_at": "2026-10-27T00:00:00.000Z", "cached": false
}
```

**`DELETE /api/v1/upload/:deleteHash`** → `{ "deleted": true|false }` -
works for both destinations; the hash alone tells this API which one to
route to.

**`GET /api/v1/upload?limit=20`** - this instance's own recent-uploads log.

**`GET /media/:filename`** - serves self-hosted uploads directly.

**`GET /api/v1/gallery?sort=hot|top|random&window=day|week|month|year|all`**
- the public Imgur feed, no auth. `?page=` does not exist upstream -
every fetch returns the same rotating ~50-item pool.

**`GET /api/v1/gallery/search?q=cat&sort=score|time`** - Imgur search.
`score` = top results, `time` = newest (a completely different set).

**`GET /api/v1/gallery/tags?limit=20`** - trending tags aggregated from
the hot feed, with subscriber / image counts.

**`GET /api/v1/gallery/:hash`** - full post detail: title, account,
score/ups/downs/points, views, comments, favorites, tags, and the
playable image list (video as `.mp4` with a `.jpg` poster).

**`POST /api/v1/gallery/:hash/import`** - `{ expire?, index? }` - fetch
a post's images from `i.imgur.com` and store them locally. Max 10 images
per call; `index` imports a single image.

**`GET /api/v1/system/health`**, **`GET /api/v1/system/status`**

## What's verified vs. not

- `node --check` passes on every backend and frontend file.
- `npm test` - **7 assertions, all passing** (`test/gallery.test.js`,
  offline, fixtures are real Imgur responses captured live 2026-11-30):
  feed-item and album/single detail normalization, tag parsing, validators.
- Live server test 2026-11-30 (local, port 3100): gallery hot 51 items,
  top/week 60, random 60, search `cat` 53 (score) / 52 (time),
  tags (funny 6.79M subscribers), detail album `oal3jeD` (1 image, mp4),
  detail single `UXCBWlW` (animated gif -> mp4), bad hash -> 404
  NOT_FOUND, bad sort / empty search -> 400. Import of `oal3jeD`
  saved the 4,709,356-byte mp4 locally and served it back byte-identical
  from `/media/`; delete removed it (404 after). URL upload of an HTML
  page -> 400 ("did not return an image or video"); URL upload of a real
  jpg -> 200 with the real `mime_type: image/jpeg`. File upload (1x1 PNG)
  -> 200. Playwright UI (desktop + 390px mobile): Explore grid 51 items,
  18 tag chips, detail modal opens with correct stats and video, search
  `cat` 53 items, Save-to-library from the UI added an item to Recent,
  0 page errors. (Google Fonts / bootstrap-icons / i.imgur.com thumbnails
  fail to load inside this VM's headless browser only - its proxy rejects
  the browser's connections; curl and Node fetch the same URLs fine, and
  a real browser / Render is unaffected.)
- Pure logic in `src/helpers.js` (cache-key hashing, media-type guessing,
  expiry math, destination/media-type/expire validators, filename-safety
  regex, MIME mapping, ID/hash generation) - **47 assertions, all
  passing**.
- `src/cache.js` (get/set/update/recent/delete-by-key) - **14 assertions
  passing**, plus a **separate real restart test** confirming data
  actually survives a fresh process (no native dependency here, so this
  ran genuinely end-to-end).
- `src/local-storage.js` - **real file-system round trips** (save real
  bytes, read them back byte-for-byte, delete, confirm gone) - **10
  assertions, all passing** - including two specific **path-traversal
  attempts that were correctly blocked before touching the filesystem**.
- `src/upload-service.js` (the local/imgur destination split, dedupe
  keyed per-destination, unified delete-hash routing, the expiry sweep
  only ever touching local/expired rows) - **26 assertions, all
  passing**, run against a stand-in for both Imgur and the network layer
  since this sandbox has neither.
- **Not verified here:** any real call to `api.imgur.com` (only relevant
  if you set `IMGUR_CLIENT_ID`), and the Docker build itself - `axios`,
  `express`, `multer`, and `form-data` aren't installable in this
  sandbox. The self-hosted path (the default) is the one most heavily
  exercised above precisely because it's the one everyone will actually
  use. The gallery feeds are anonymous Imgur website JSON, not the
  official API - if Imgur changes those page endpoints, the gallery
  routes return 502 `GALLERY_UPSTREAM` instead of bad data.

## Deploying

**Docker**
```bash
docker build -t imgur-api .
docker run -p 3000:3000 -v imgur-api-data:/app/data imgur-api
```
No environment variables are required for this to work.

**Railway** - `railway up`. Add a **Volume** at `/app/data` so uploads
survive redeploys - without one, a redeploy clears self-hosted uploads
(losing them, not breaking anything).

## Project structure

```
├── server.js                 also runs the periodic expiry sweep
├── src/
│   ├── app.js                 Express app, static UI, /media/:filename
│   ├── cache.js                 JSON-file dedupe/recent-uploads store
│   ├── helpers.js               hashing, expiry math, validation
│   ├── local-storage.js         self-hosted file save/read/delete
│   ├── imgur-client.js          optional: talks to api.imgur.com
│   ├── imgur-gallery.js         read-only public gallery (no auth)
│   ├── upload-service.js        orchestrates destination + cache + expiry
│   ├── middleware/rateLimiter.js
│   └── routes/{upload,gallery,system}.js
├── test/                       node:test, real-response fixtures
└── public/                     bento-style web UI (upload + Explore Imgur)
```
