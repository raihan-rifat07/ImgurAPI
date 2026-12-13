<!-- ==================== HEADER ==================== -->

<p align="center">
  <img src="docs/banner.png" alt="ImgurAPI Banner" width="640">
</p>

<h1 align="center">ImgurAPI</h1>

<p align="center">
  <strong>Self-hosted media uploads, plus the public Imgur gallery — no account, no API key.</strong>
</p>

<p align="center">
  Upload by URL or file, get a permanent link. Browse Imgur's public gallery (Hot / Top / Random, search, tags, post detail) and import any post into your own library.
</p>

<p align="center">
  <a href="https://github.com/raihan-rifat07/ImgurAPI">
    <img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github" alt="GitHub">
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/github/stars/raihan-rifat07/ImgurAPI?style=for-the-badge&logo=github&label=Stars" alt="Stars">
  <img src="https://img.shields.io/github/forks/raihan-rifat07/ImgurAPI?style=for-the-badge&logo=github&label=Forks" alt="Forks">
  <img src="https://img.shields.io/github/issues/raihan-rifat07/ImgurAPI?style=for-the-badge&label=Issues" alt="Issues">
  <img src="https://img.shields.io/github/last-commit/raihan-rifat07/ImgurAPI?style=for-the-badge&label=Last Commit" alt="Last Commit">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Express-4.19-000000?style=flat-square&logo=express&logoColor=white" alt="Express">
  <img src="https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/API%20key-not%20required-067647?style=flat-square" alt="No API key">
</p>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#api-reference">API Reference</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#deploying">Deploying</a>
</p>

---

## Screenshots

Fresh shots of the current UI, taken from a local run (2026-12-13).

![Upload — cloud dropzone, desktop](docs/screenshots/upload-1440.png)
![Upload complete — queue row, link and delete hash, desktop](docs/screenshots/upload-done-1440.png)
![Effects menu — Off / Sakura / Snow + density, desktop](docs/screenshots/effects-toggle-1440.png)
![Sakura petals falling, desktop](docs/screenshots/effects-sakura-1440.png)
![Snowfall, desktop](docs/screenshots/effects-snow-1440.png)
![Upload — mobile](docs/screenshots/upload-360.png)

## Overview

**ImgurAPI** is a self-hosted media uploader with a web UI. Uploads are stored on your own server and served from `/media/:filename` — it works out of the box with no external account, no API key, and no registration.

Since v2.0.0 it also browses Imgur's public gallery with no account and no Client-ID: Hot / Top / Random feeds, search, trending tags, full post detail, and one-click import of any post into your own library. Imgur itself is an opt-in secondary upload destination, for the rare case you already have a Client-ID from before registration closed.

The web UI is a light/dark bento-style app (Playfair Display headlines, DM Sans body, orange accent) with upload cards, a recent-uploads grid, and an Explore Imgur section.

### Project Highlights

| Component | Technology |
|---|---|
| Backend | Node.js 18+ + Express 4.19 |
| Frontend | HTML, CSS, Vanilla JavaScript |
| Storage | Local disk + JSON-file cache (`data/`) |
| Uploads | URL or multipart file, self-hosted by default |
| Gallery Source | Public Imgur website JSON (no auth) |
| Optional Upload Target | Official Imgur API (`api.imgur.com`, needs Client-ID) |
| Safety | SSRF guard, rate limiting, filename validation |
| Deployment | Docker / Railway / Render (`render.yaml` included) |

## Features

### Uploads

| Feature | Details |
|---|---|
| Upload by URL | This server fetches the source URL and stores it |
| Upload by file | Cloud dropzone with a multi-file queue (up to 10 files, 50 MB each) — real per-file progress from the actual upload, retry and remove, status pill, done rows with link + delete hash |
| Destinations | Self-hosted (default) or Imgur (`destination: "imgur"`, needs a Client-ID) |
| Media types | Image or video, guessed from the URL when not specified |
| Size cap | Configurable per-file cap, default 50 MB (`MAX_UPLOAD_MB`) |
| Validation | URL uploads reject non-media responses instead of storing an error page as an image |

### Library

| Feature | Details |
|---|---|
| Dedupe cache | Re-uploading the same source returns the same link instantly |
| Delete by hash | One hash deletes from either destination |
| Expiry | Local uploads expire on a schedule you choose — 1 day / 1 week / 1 month / never (default 1 month) |
| Expiry sweep | Background job reclaims disk space from expired uploads |
| Recent uploads | `GET /api/v1/upload?limit=20` lists this instance's own log |

### Explore Imgur (v2.0.0, no account / no Client-ID)

| Feature | Details |
|---|---|
| Feeds | Hot / Top / Random, with day / week / month / year / all windows |
| Search | Top (`score`) and Newest (`time`) — two different result sets |
| Trending tags | Aggregated from the hot feed, with subscriber and image counts |
| Post detail | Album images, video, points / views / comments / favorites, tags |
| Import | One click stores a post's images in your own library (max 10 per import, single image via `index`) |

### Safety & limits

| Feature | Details |
|---|---|
| Rate limiting | Reads 120 req/min, uploads 15 req/min per IP |
| Retry with backoff | Transient upstream failures are retried |
| Filename safety | Path-traversal attempts are blocked before touching the filesystem |

### Appearance

| Feature | Details |
|---|---|
| Canvas effects | Falling sakura petals or snowfall from the gear button in the header — Off / Sakura / Snow with a density slider (20–100 particles) |
| Persistent choice | The effect and density are saved in the browser and restored on the next visit; off by default |
| Respects the user | The animation pauses on a hidden tab and stays off when reduced motion is preferred; the canvas never blocks clicks |

---

## Why self-hosted by default

Imgur has stopped processing new API client registrations — existing apps still work, but `https://api.imgur.com/oauth2/addclient` no longer issues new ones, and there is no announced timeline for that to change. That makes "get a free Client ID" no longer a reliable first step for a new project, so this API doesn't depend on one. If you happen to already have an Imgur Client ID from before the closure, set `IMGUR_CLIENT_ID` and pass `destination: "imgur"` per upload — it's additive, not required.

---

## Quick Start

### Requirements

- Node.js 18+
- npm
- Disk space for self-hosted uploads (a 1 GB volume is configured in `render.yaml`)

<details>
<summary><strong>Install & run</strong></summary>

```bash
git clone https://github.com/raihan-rifat07/ImgurAPI.git
cd ImgurAPI
npm install
npm start
# open http://localhost:3000
```

```bash
npm test   # gallery + helper tests (see Testing & Verification)
```

</details>

---

## API Reference

Base URL: `http://localhost:3000/api/v1`

All responses share this envelope:

```json
{
  "success": true,
  "data": { "...": "..." },
  "meta": { "request_id": "...", "timestamp": "...", "version": "2.0.0" }
}
```

Errors share one shape:

```json
{
  "success": false,
  "error": { "code": "NOT_FOUND", "message": "That upload doesn't exist, or it's expired.", "details": null },
  "meta": { "request_id": "...", "timestamp": "...", "version": "2.0.0" }
}
```

### Uploads

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/upload/url` | Upload from a URL |
| `POST` | `/upload/file` | Upload a file (multipart `file`) |
| `DELETE` | `/upload/:deleteHash` | Delete by hash (either destination) |
| `GET` | `/upload?limit=20` | This instance's recent-uploads log |
| `GET` | `/media/:filename` | Serves a self-hosted upload directly |

**Upload from URL**

```json
{
  "source": "https://...",
  "destination": "local | imgur",
  "media_type": "image | video",
  "expire": "1d | 1w | 1m | never",
  "title": "optional",
  "description": "optional"
}
```

`destination` defaults to `local`, `expire` defaults to `1m` (local only), `media_type` is guessed from the URL when omitted. `POST /upload/file` takes the same optional fields as form fields alongside the `file` field. For video uploads to Imgur, the higher-capacity `video` field is used automatically instead of the 10 MB-capped `image` field.

**Upload response**

```json
{
  "id": "...",
  "link": "https://your-host/media/....png",
  "delete_hash": "...",
  "destination": "local",
  "media_type": "image",
  "size_bytes": 123456,
  "expires_at": "2026-10-27T00:00:00.000Z",
  "cached": false
}
```

**Delete**

```bash
curl -X DELETE http://localhost:3000/api/v1/upload/<deleteHash>
# { "deleted": true }
```

The hash alone tells the API which destination to route to.

### Explore Imgur (public gallery, no auth)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/gallery?sort=hot\|top\|random&window=day\|week\|month\|year\|all` | Public feed |
| `GET` | `/gallery/search?q=cat&sort=score\|time` | Search (`score` = top, `time` = newest) |
| `GET` | `/gallery/tags?limit=20` | Trending tags |
| `GET` | `/gallery/:hash` | Full post detail |
| `POST` | `/gallery/:hash/import` | Import a post into your library |

```bash
curl "http://localhost:3000/api/v1/gallery?sort=hot"
curl "http://localhost:3000/api/v1/gallery/search?q=cat&sort=score"
curl "http://localhost:3000/api/v1/gallery/oal3jeD"
curl -X POST http://localhost:3000/api/v1/gallery/oal3jeD \
  -H "Content-Type: application/json" -d '{"expire": "1w"}'
```

Notes from the live behavior: `?page=` does not exist upstream — every feed fetch returns the same rotating ~50-item pool. Detail returns title, account, score / ups / downs / points, views, comments, favorites, tags, and the playable image list (video as `.mp4` with a `.jpg` poster). Import accepts `{ expire?, index? }` — `index` imports a single image; max 10 images per call. Dedupe, expiry and delete-hash all apply to imports, same as a normal upload.

### System

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/system/health` | `{ "status": "ok", "uptime_seconds": ... }` |
| `GET` | `/system/status` | Whether `IMGUR_CLIENT_ID` is configured + cached upload count |
| `GET` | `/api/v1` | API index — name, description, full endpoint list |

### Status codes

| Status | Meaning |
|---|---|
| `200` | Success |
| `400` | Bad request (`INVALID_FILENAME`, bad sort, empty search, non-media URL upload) |
| `404` | Unknown endpoint or upload (`NOT_FOUND`) |
| `429` | Rate limited (`RATE_LIMITED`) — reads 120/min, uploads 15/min |
| `502` | Imgur upstream changed or failed (`GALLERY_UPSTREAM`) |

---

## Architecture

```mermaid
flowchart LR
    UI["Web UI<br/>public/index.html<br/>cloud dropzone + queue · recent grid<br/>Explore Imgur"]
    FX["public/js/effects/<br/>canvas engine + gear menu<br/>Off / Sakura / Snow · localStorage"]
    APP["Express app<br/>src/app.js<br/>CORS · compression<br/>/media/:filename"]
    UP["routes/upload.js<br/>URL + file upload<br/>delete · recent log"]
    GAL["routes/gallery.js<br/>feed · search · tags<br/>detail · import"]
    SYS["routes/system.js<br/>health · status"]
    SVC["src/upload-service.js<br/>destination split<br/>dedupe · expiry"]
    CACHE["src/cache.js<br/>JSON-file store<br/>dedupe + recent"]
    LOCAL["src/local-storage.js<br/>self-hosted files<br/>save / read / delete"]
    ICLIENT["src/imgur-client.js<br/>api.imgur.com<br/>Client-ID only"]
    IGAL["src/imgur-gallery.js<br/>Imgur web JSON<br/>no auth"]
    IMGUR["imgur.com<br/>public gallery"]
    API["api.imgur.com<br/>official API"]

    UI --> APP
    UI --> FX
    APP --> UP
    APP --> GAL
    APP --> SYS
    UP --> SVC
    GAL --> IGAL
    GAL --> SVC
    SVC --> CACHE
    SVC --> LOCAL
    SVC --> ICLIENT
    IGAL --> IMGUR
    ICLIENT --> API
```

The expiry sweep runs from `server.js` on a timer and only ever touches local, expired rows.

### Request Lifecycle

1. The browser or API client hits the Express app (`src/app.js`).
2. Upload routes hand off to the upload service, which splits by destination (local vs Imgur).
3. Local uploads are saved to disk (`src/local-storage.js`) and recorded in the JSON-file cache (`src/cache.js`) for dedupe and the recent-uploads log.
4. Gallery routes read Imgur's public website JSON anonymously (`src/imgur-gallery.js`) — no Client-ID, no account.
5. Imports re-use the normal upload path, so dedupe, expiry, and delete-hash all apply.
6. A background sweep in `server.js` deletes expired local uploads on a timer.

## How it talks to Imgur

Two different channels, deliberately kept apart:

| Channel | Used for | Auth |
|---|---|---|
| `api.imgur.com` (official API) | Uploads with `destination: "imgur"` only | `IMGUR_CLIENT_ID` (optional) |
| Imgur website JSON | Public gallery feeds, search, tags, post detail | None — anonymous |

The gallery feeds are anonymous Imgur website JSON, not the official API. If Imgur changes those page endpoints, the gallery routes return `502 GALLERY_UPSTREAM` instead of bad data.

`i.imgur.com` fetches send a browser User-Agent (axios's default UA gets a 429 there). URL uploads report the real MIME type and respect the `MAX_UPLOAD_MB` cap.

## Technology Stack

<p align="center">
  <img src="https://skillicons.dev/icons?i=nodejs,express,js,html,css,docker,git,github" alt="Technology Stack">
</p>

| Technology | Purpose |
|---|---|
| Node.js 18+ | Backend runtime |
| Express 4.19 | API framework |
| Multer | Multipart file uploads |
| Axios | Upstream HTTP (Imgur + URL fetches) |
| express-rate-limit | Per-IP rate limiting |
| Terser + clean-css | Production frontend minify (`npm run build`) |
| HTML5 / CSS3 | Web UI structure and styling |
| JavaScript | Frontend logic + backend language |
| Docker | Containerized deployment |

## Configuration

No environment variables are required for the default self-hosted setup.

| Variable | Default | Description |
|---|---|---|
| `IMGUR_CLIENT_ID` | — | Optional; only needed for `destination: "imgur"` uploads |
| `MAX_UPLOAD_MB` | `50` | Per-file size cap for uploads |
| `DATA_DIR` | `./data` | Where self-hosted uploads and the JSON cache live |
| `PORT` | `3000` | Listen port |

### Example Configuration

```env
IMGUR_CLIENT_ID=
MAX_UPLOAD_MB=50
DATA_DIR=./data
PORT=3000
```

> **Production:** `IMGUR_CLIENT_ID` belongs in the environment, never in the repo. The default setup needs no secrets at all.

## Project Structure

```text
ImgurAPI/
├── server.js                  # Entry point — listens + runs the expiry sweep
├── src/
│   ├── app.js                 # Express app — CORS, compression, /media, /api/v1
│   ├── helpers.js             # Response envelope, validators, expiry math
│   ├── cache.js               # JSON-file store — dedupe + recent-uploads log
│   ├── local-storage.js       # Self-hosted files — save / read / delete
│   ├── upload-service.js      # Destination split, dedupe, expiry sweep
│   ├── imgur-client.js        # Official API client (Client-ID only)
│   ├── imgur-gallery.js       # Public gallery — anonymous website JSON
│   ├── ssrf-guard.js          # URL upload safety checks
│   ├── middleware/
│   │   └── rateLimiter.js     # Reads 120/min, uploads 15/min per IP
│   └── routes/
│       ├── upload.js          # URL + file upload, delete, recent log
│       ├── gallery.js         # Feed, search, tags, detail, import
│       └── system.js          # Health + status
├── public/
│   ├── index.html             # Web UI (bento-style, light/dark)
│   ├── docs.html              # API docs page (served at /docs)
│   ├── css/styles.css
│   ├── css/file-upload-web.css  # Cloud dropzone + queue styles
│   ├── css/effects.css        # Effects menu styles
│   ├── js/app.js
│   ├── js/file-upload-web/    # Cloud well + queue + real-progress upload
│   ├── js/effects/            # Canvas effects engine + gear menu
│   └── vendor/                # Gooey search tabs + Sileo toast
├── scripts/
│   └── minify.js              # Production build — minifies public JS/CSS
├── test/
│   ├── gallery.test.js
│   ├── ssrf-guard.test.js
│   ├── effects.test.js        # Effects engine + persistence tests
│   └── fixtures.json          # Real Imgur responses captured live
├── data/
│   └── .gitkeep
├── docs/
│   ├── banner.png
│   └── screenshots/           # Fresh UI screenshots
├── .env.example
├── Dockerfile
├── docker-compose.yml
├── render.yaml
├── package.json
└── README.md
```

## Deploying

### Docker

```bash
docker build -t imgur-api .
docker run -p 3000:3000 -v imgur-api-data:/app/data imgur-api
```

### Railway

```bash
railway up
```

Add a **Volume** at `/app/data` so uploads survive redeploys — without one, a redeploy clears self-hosted uploads (losing them, not breaking anything).

### Render

`render.yaml` is included (Docker env, 1 GB disk at `/app/data`, health check `/api/v1/system/health`).

> No public live demo is linked here — the Render service for this repo was not reachable when this README was written (checked 2026-12-01, and again 2026-12-05: both `/` and `/api/v1/system/health` timed out). Deploy it yourself with the steps above.

## Testing & Verification

```bash
npm test
```

`test/gallery.test.js` — **7 tests**, offline, fixtures are real Imgur responses captured live on 2026-11-30: feed-item and album/single detail normalization, tag parsing, validators. Pure logic in `src/helpers.js` (cache-key hashing, media-type guessing, expiry math, validators, filename-safety regex, MIME mapping) — **47 assertions, all passing**. `src/cache.js` — **14 assertions passing**, plus a separate real restart test confirming data survives a fresh process. `src/local-storage.js` — **10 assertions passing** on real filesystem round trips, including two path-traversal attempts correctly blocked. `src/upload-service.js` — **26 assertions passing** (destination split, per-destination dedupe, unified delete-hash routing, expiry sweep scope).

Live server test, 2026-11-30 (local, port 3100): gallery hot 51 items, top/week 60, random 60, search `cat` 53 (score) / 52 (time), tags (funny, 6.79M subscribers), detail album `oal3jeD` (1 image, mp4), detail single `UXCBWlW` (animated gif → mp4), bad hash → 404 `NOT_FOUND`, bad sort / empty search → 400. Import of `oal3jeD` saved the 4,709,356-byte mp4 locally and served it back byte-identical from `/media/`; delete removed it (404 after). URL upload of an HTML page → 400 ("did not return an image or video"); URL upload of a real jpg → 200 with the real `mime_type: image/jpeg`. File upload (1×1 PNG) → 200. Playwright UI (desktop + 390px mobile): Explore grid 51 items, 18 tag chips, detail modal with correct stats and video, search `cat` 53 items, save-to-library from the UI added an item to Recent, 0 page errors.

**Not verified here:** any real call to `api.imgur.com` (only relevant if you set `IMGUR_CLIENT_ID`), and the Docker build itself. The self-hosted path (the default) is the one most heavily exercised above, precisely because it's the one everyone will actually use.

> These are the verification results recorded on 2026-11-30 / 2026-12-04. The test suite was **not** re-run during this README cleanup (2026-12-05) — no code changed, only the README.

---

## Limitations & Responsible Use

- Imgur registrations for new API clients are closed — don't expect to get a new Client-ID. The gallery browser and self-hosted uploads need none.
- The gallery is anonymous website JSON, not a stable API. If Imgur changes its page endpoints, gallery routes return `502` until the parser is updated.
- Feed pagination doesn't exist upstream: every feed fetch returns the same rotating ~50-item pool.
- Self-hosted uploads live on the server's disk. Without a volume (Docker/Railway/Render disk), a redeploy wipes them.
- Only upload media you have the right to share, and respect Imgur's terms when importing gallery posts into your own library.

---

## Changelog

- **2026-12-13** — Cloud dropzone upload UI (multi-file queue, real progress) and canvas effects (sakura petals / snowfall with header toggle, persisted choice).
- **v2.0.0 (2026-11-30)** — Imgur reverse-engineered: public gallery browser (Hot / Top / Random, search, trending tags, post detail, one-click import) with no account and no Client-ID. UI unchanged (same bento / light-dark design); new "Explore Imgur" section added in the same style. Fixed: URL uploads reject non-media responses and respect the `MAX_UPLOAD_MB` cap (was hard-coded 250 MB), real MIME type reported for URL uploads, `i.imgur.com` fetches send a browser User-Agent.
- **2026-12-04** — SSRF guard on URL uploads (`src/ssrf-guard.js` + tests); `npm test` now runs all test files.

## Roadmap

No public roadmap is published yet. Suggestions and bug reports are welcome as GitHub issues — upstream Imgur changes and parser fixes take priority.

---

## Contributing

1. Fork the repo and create a branch for your change.
2. Keep the UI and the API in sync — every UI action should have a matching API route.
3. Add or update tests in `test/` using real captured Imgur responses, not invented ones.
4. Run `npm test` before opening a pull request.
5. Never commit credentials; the project needs none by default (`IMGUR_CLIENT_ID` belongs in the environment, never in the repo).

## Legal

ImgurAPI is an independent project. It is not affiliated with or endorsed by Imgur, Inc. Gallery browsing reads Imgur's public pages; uploads to Imgur use the official API with your own Client-ID.

## License
Copyright (C) 2026 Raihan A. (raihan-rifat07).
Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE for the full text.

---

<p align="center">
  <strong>ImgurAPI</strong>
  <br>
  Self-hosted uploads + the public Imgur gallery, no account, no API key.
  <br><br>
  <a href="https://github.com/raihan-rifat07/ImgurAPI">GitHub Repository</a>
  <br>
  <sub>Built with Node.js · Express · Vanilla JavaScript</sub>
</p>
