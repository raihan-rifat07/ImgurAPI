"use strict";

/**
 * Read-only Imgur gallery client (v2.0.0).
 *
 * Imgur's official API (api.imgur.com/3) needs a Client-ID, and Imgur has
 * stopped issuing new ones - but the public website still serves its
 * gallery feeds, search results and item pages as plain JSON to anonymous
 * visitors, no auth at all:
 *
 *   GET https://imgur.com/gallery/hot/viral/day.json     (also top / random)
 *   GET https://imgur.com/gallery/top/viral/week.json   (window: day|week|month|year|all)
 *   GET https://imgur.com/search.json?q=cat             (score sort)
 *   GET https://imgur.com/search/time.json?q=cat         (time sort)
 *   GET https://imgur.com/gallery/<hash>.json            (item detail, album images)
 *
 * Media itself is served from i.imgur.com with no auth:
 *   https://i.imgur.com/<id>.jpg  (poster / full image)
 *   https://i.imgur.com/<id>b.jpg (small thumbnail, works for video too)
 *   https://i.imgur.com/<id>.mp4  (animated images / videos)
 *
 * Verified live 2026-11-30 (see imgur-reverse-engineering.md). Limits found
 * by probing: `?page=` is ignored by the feeds and by search (every fetch
 * returns the same rotating ~50-item pool); the hot feed ignores the window
 * (day/week/month/year/all return the same pool, 47/51 overlap) while top
 * really differs per window; comments, user-submitted feeds, tag pages
 * (/t/<tag>) and /a/<hash> are JS-rendered React shells with no anonymous
 * JSON - those stay unavailable. Voting / favouriting / commenting need a
 * logged-in Imgur account, so this module is read-only by design.
 */

const BASE_URL = "https://imgur.com";
const REQUEST_TIMEOUT_MS = 15000;
const CACHE_TTL_MS = 60 * 1000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

class GalleryError extends Error {
  constructor(message, { status } = {}) {
    super(message);
    this.name = "GalleryError";
    this.status = status || 502;
  }
}

const SORTS = ["hot", "top", "random"];
const WINDOWS = ["day", "week", "month", "year", "all"];
const SEARCH_SORTS = ["score", "time"];
const HASH_RE = /^[A-Za-z0-9]{5,10}$/;

function isValidSort(s) {
  return SORTS.includes(s);
}
function isValidWindow(w) {
  return WINDOWS.includes(w);
}
function isValidSearchSort(s) {
  return SEARCH_SORTS.includes(s);
}
function isGalleryHash(h) {
  return typeof h === "string" && HASH_RE.test(h);
}

/* ---------- tiny in-memory cache (60s per URL) ---------- */
const cache = new Map();
function cacheGet(url) {
  const entry = cache.get(url);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(url);
    return null;
  }
  return entry.data;
}
function cacheSet(url, data) {
  cache.set(url, { at: Date.now(), data });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
}
function __clearCache() {
  cache.clear();
}

/* ---------- upstream fetch ---------- */
async function fetchJson(path) {
  const cached = cacheGet(path);
  if (cached) return cached;

  // One retry: Imgur's front door occasionally drops or 429s a first hit
  // (seen live during testing) and the second attempt succeeds.
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 800));
    try {
      return await fetchJsonOnce(path);
    } catch (e) {
      lastErr = e;
      const retryable = e instanceof GalleryError && (e.status === 502 || e.status === 429);
      if (!retryable || attempt === 1) throw e;
    }
  }
  throw lastErr;
}

async function fetchJsonOnce(path) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(BASE_URL + path, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new GalleryError(
      `Could not reach imgur.com (${e.name === "AbortError" ? "timed out" : e.message}).`,
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    if (res.status === 404) {
      throw new GalleryError("No such gallery post on Imgur.", { status: 404 });
    }
    throw new GalleryError(`Imgur answered HTTP ${res.status}.`, { status: res.status });
  }
  let body;
  try {
    body = JSON.parse(await res.text());
  } catch {
    throw new GalleryError(
      "Imgur answered with something that is not JSON (the page may have changed).",
      { status: 502 }
    );
  }
  if (!body || typeof body !== "object" || body.success === false) {
    const status = body && body.status === 404 ? 404 : 502;
    throw new GalleryError(
      status === 404 ? "Imgur has no such post." : "Imgur did not return data for this request.",
      { status }
    );
  }
  cacheSet(path, body);
  return body;
}

/* ---------- normalizers ---------- */
function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toISO(s) {
  if (!s || typeof s !== "string") return null;
  const d = new Date(s.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function mediaLink(id, ext) {
  return `https://i.imgur.com/${id}${ext || ".jpg"}`;
}
function thumbLink(id) {
  return `https://i.imgur.com/${id}b.jpg`;
}
function mp4Link(id) {
  return `https://i.imgur.com/${id}.mp4`;
}

/** One image inside an album (album_images[].images entry). */
function normalizeImage(raw) {
  const id = raw.hash;
  const animated = !!raw.animated || raw.ext === ".mp4" || !!raw.prefer_video;
  return {
    id,
    title: raw.title || null,
    description: raw.description || null,
    width: raw.width ?? null,
    height: raw.height ?? null,
    size_bytes: raw.size ?? null,
    animated,
    looping: !!raw.looping,
    has_sound: !!raw.has_sound,
    ext: raw.ext || null,
    link: animated ? mp4Link(id) : mediaLink(id, raw.ext),
    image_link: mediaLink(id, raw.ext),
    poster: mediaLink(id, ".jpg"),
    mp4: animated ? mp4Link(id) : null,
    thumb: thumbLink(id),
  };
}

/** A single (non-album) gallery image, described by the item itself. */
function singleImage(raw) {
  const id = raw.hash;
  const animated = !!raw.animated;
  const ext = raw.ext || ".jpg";
  return {
    id,
    title: raw.title || null,
    description: raw.description || null,
    width: raw.width ?? null,
    height: raw.height ?? null,
    size_bytes: raw.size ?? null,
    animated,
    looping: !!raw.looping,
    has_sound: !!raw.has_sound,
    ext,
    link: animated ? mp4Link(id) : mediaLink(id, ext),
    image_link: mediaLink(id, ext),
    poster: mediaLink(id, ".jpg"),
    mp4: animated ? mp4Link(id) : null,
    thumb: thumbLink(id),
  };
}

function normalizeTag(t) {
  const meta = t.metadata || {};
  return {
    tag: t.tag,
    display: t.display || t.tag,
    subscribers: toNum(t.subscribers),
    images: toNum(t.images),
    description: meta.description || null,
    accent: meta.accent || null,
    background: t.background_hash ? thumbLink(t.background_hash) : null,
    nsfw: t.nsfw === "1" || t.nsfw === 1 || t.nsfw === true,
  };
}

function dedupeTags(tags) {
  const seen = new Map();
  for (const t of tags || []) {
    if (!t || !t.tag) continue;
    const norm = normalizeTag(t);
    const prev = seen.get(norm.tag);
    if (!prev || norm.subscribers > prev.subscribers) seen.set(norm.tag, norm);
  }
  return [...seen.values()];
}

function coverFrom(raw) {
  if (raw.is_album && raw.album_cover) {
    return {
      id: raw.album_cover,
      thumb: thumbLink(raw.album_cover),
      link: mediaLink(raw.album_cover, ".jpg"),
      width: raw.album_cover_width ?? null,
      height: raw.album_cover_height ?? null,
      animated: null, // the feed does not say whether an album cover is video
    };
  }
  const animated = !!raw.animated;
  return {
    id: raw.hash,
    thumb: thumbLink(raw.hash),
    link: animated ? mp4Link(raw.hash) : mediaLink(raw.hash, raw.ext),
    width: raw.width ?? null,
    height: raw.height ?? null,
    animated,
  };
}

/** A feed/search item: everything the grid needs, nothing it doesn't. */
function normalizeItem(raw) {
  return {
    id: raw.hash,
    title: raw.title || "",
    description: raw.description || "",
    account: raw.account_url || null,
    score: raw.score ?? null,
    ups: raw.ups ?? null,
    downs: raw.downs ?? null,
    points: raw.points ?? null,
    views: toNum(raw.views),
    comment_count: raw.comment_count ?? 0,
    favorite_count: raw.favorite_count ?? 0,
    nsfw: !!raw.nsfw,
    is_album: !!raw.is_album,
    num_images: raw.num_images ?? null,
    datetime: toISO(raw.gallery_datetime || raw.timestamp),
    gallery_url: `https://imgur.com/gallery/${raw.hash}`,
    cover: coverFrom(raw),
    tags: dedupeTags(raw.galleryTags),
  };
}

/** A full item: normalizeItem + the playable image list. */
function normalizeDetail(raw) {
  const item = normalizeItem(raw);
  const albumImages = raw.album_images && Array.isArray(raw.album_images.images)
    ? raw.album_images.images
    : null;
  item.images = albumImages ? albumImages.map(normalizeImage) : [singleImage(raw)];
  return item;
}

/* ---------- public API ---------- */
async function listFeed(sort = "hot", window = "day") {
  const body = await fetchJson(`/gallery/${sort}/viral/${window}.json`);
  if (!Array.isArray(body.data)) {
    throw new GalleryError("Imgur returned an unexpected feed shape.", { status: 502 });
  }
  return body.data.map(normalizeItem);
}

async function searchGallery(q, sort = "score") {
  const body = await fetchJson(`/search/${sort}.json?q=${encodeURIComponent(q)}`);
  if (!Array.isArray(body.data)) {
    throw new GalleryError("Imgur returned an unexpected search shape.", { status: 502 });
  }
  return body.data.map(normalizeItem);
}

async function getItem(hash) {
  const body = await fetchJson(`/gallery/${hash}.json`);
  const raw = body.data && body.data.image;
  if (!raw || !raw.hash) {
    throw new GalleryError("No such gallery post on Imgur.", { status: 404 });
  }
  return normalizeDetail(raw);
}

/** Trending tags, aggregated from the tags attached to hot-feed items. */
async function trendingTags(limit = 20) {
  const body = await fetchJson("/gallery/hot/viral/day.json");
  const byTag = new Map();
  for (const raw of Array.isArray(body.data) ? body.data : []) {
    for (const tag of dedupeTags(raw.galleryTags)) {
      const prev = byTag.get(tag.tag);
      if (!prev || tag.subscribers > prev.subscribers) byTag.set(tag.tag, tag);
    }
  }
  return [...byTag.values()]
    .sort((a, b) => b.subscribers - a.subscribers)
    .slice(0, Math.min(Math.max(limit || 20, 1), 50));
}

module.exports = {
  listFeed,
  searchGallery,
  getItem,
  trendingTags,
  normalizeItem,
  normalizeDetail,
  normalizeImage,
  normalizeTag,
  isValidSort,
  isValidWindow,
  isValidSearchSort,
  isGalleryHash,
  GalleryError,
  __clearCache,
};
