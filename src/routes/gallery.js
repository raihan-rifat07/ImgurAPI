"use strict";

const express = require("express");
const router = express.Router();

const gallery = require("../imgur-gallery");
const svc = require("../upload-service");
const { respond, respondError, isValidExpireOption } = require("../helpers");
const { readLimiter, uploadLimiter } = require("../middleware/rateLimiter");

const MAX_IMPORT_IMAGES = 10;

function hostOf(req) {
  return `${req.protocol}://${req.get("host")}`;
}

function mapError(res, e) {
  if (e instanceof gallery.GalleryError) {
    const code = e.status === 404 ? "NOT_FOUND" : "GALLERY_UPSTREAM";
    return respondError(res, e.status || 502, code, e.message);
  }
  if (e instanceof svc.ValidationError) {
    return respondError(res, 400, "VALIDATION_ERROR", e.message);
  }
  if (e && e.name === "BlockedUrlError") {
    return respondError(res, 400, "VALIDATION_ERROR", e.message);
  }
  if (e && e.name === "FetchError") {
    return respondError(res, 502, "FETCH_FAILED", e.message);
  }
  console.error("[imgur-api] gallery unexpected:", e);
  return respondError(res, 500, "INTERNAL_ERROR", "Something went wrong.");
}

/* NOTE: /search and /tags must be registered before /:hash. */

router.get("/", readLimiter, async (req, res) => {
  const sort = req.query.sort || "hot";
  const window = req.query.window || "day";
  if (!gallery.isValidSort(sort)) {
    return respondError(res, 400, "VALIDATION_ERROR", "`sort` must be one of hot, top, random.");
  }
  if (!gallery.isValidWindow(window)) {
    return respondError(res, 400, "VALIDATION_ERROR", "`window` must be one of day, week, month, year, all.");
  }
  try {
    const items = await gallery.listFeed(sort, window);
    return respond(res, { sort, window, count: items.length, items });
  } catch (e) {
    return mapError(res, e);
  }
});

router.get("/search", readLimiter, async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const sort = req.query.sort || "score";
  if (!q || q.length > 200) {
    return respondError(res, 400, "VALIDATION_ERROR", "`q` (a search term, 1-200 chars) is required.");
  }
  if (!gallery.isValidSearchSort(sort)) {
    return respondError(res, 400, "VALIDATION_ERROR", "`sort` must be score or time.");
  }
  try {
    const items = await gallery.searchGallery(q, sort);
    return respond(res, { q, sort, count: items.length, items });
  } catch (e) {
    return mapError(res, e);
  }
});

router.get("/tags", readLimiter, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
  try {
    const tags = await gallery.trendingTags(limit);
    return respond(res, { count: tags.length, tags });
  } catch (e) {
    return mapError(res, e);
  }
});

router.get("/:hash", readLimiter, async (req, res) => {
  if (!gallery.isGalleryHash(req.params.hash)) {
    return respondError(res, 400, "VALIDATION_ERROR", "`hash` must be an Imgur gallery id (5-10 letters/digits).");
  }
  try {
    const item = await gallery.getItem(req.params.hash);
    return respond(res, item);
  } catch (e) {
    return mapError(res, e);
  }
});

/**
 * Import a gallery post into this instance's own library: every image (or
 * the one at `index`) is fetched from i.imgur.com and stored locally via
 * the normal upload path, so dedupe + expiry + delete-hash all apply.
 * Body: { expire?: "1d|1w|1m|never", index?: number }
 */
router.post("/:hash/import", uploadLimiter, async (req, res) => {
  if (!gallery.isGalleryHash(req.params.hash)) {
    return respondError(res, 400, "VALIDATION_ERROR", "`hash` must be an Imgur gallery id (5-10 letters/digits).");
  }
  const { expire, index } = req.body || {};
  if (!isValidExpireOption(expire)) {
    return respondError(res, 400, "VALIDATION_ERROR", "`expire` must be one of 1d, 1w, 1m, never.");
  }
  try {
    const item = await gallery.getItem(req.params.hash);
    let images = item.images || [];
    if (index !== undefined) {
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0 || i >= images.length) {
        return respondError(res, 400, "VALIDATION_ERROR", "`index` is out of range for this post.");
      }
      images = [images[i]];
    }
    const truncated = images.length > MAX_IMPORT_IMAGES;
    const picked = images.slice(0, MAX_IMPORT_IMAGES);
    const imported = [];
    for (const img of picked) {
      const record = await svc.uploadUrl({
        source: img.link,
        mediaType: img.animated ? "video" : "image",
        title: item.title || undefined,
        description: img.description || undefined,
        destination: "local",
        expire,
        host: hostOf(req),
      });
      imported.push({ ...record, imgur_id: img.id });
    }
    return respond(res, {
      id: item.id,
      title: item.title,
      total_images: item.images.length,
      imported_count: imported.length,
      truncated,
      imported,
    }, 201);
  } catch (e) {
    return mapError(res, e);
  }
});

module.exports = router;
