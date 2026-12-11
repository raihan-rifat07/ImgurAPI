"use strict";

const crypto = require("crypto");

const VERSION = "2.0.1";

function rid() {
  return crypto.randomBytes(8).toString("hex");
}

function meta(extra) {
  return { request_id: rid(), timestamp: new Date().toISOString(), version: VERSION, ...extra };
}

function respond(res, data, status) {
  return res.status(status || 200).json({ success: true, data, meta: meta() });
}

function respondError(res, status, code, message, details) {
  return res.status(status).json({
    success: false,
    error: { code, message, details: details || null },
    meta: meta(),
  });
}

function sourceKey(source, mediaType) {
  return crypto.createHash("sha256").update(`${mediaType}:${source}`).digest("hex");
}

function bufferKey(buffer, mediaType) {
  return crypto.createHash("sha256").update(buffer).digest("hex") + ":" + mediaType;
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|avi|wmv|flv|m4v)(\?|#|$)/i;

function guessMediaType(urlOrName) {
  return VIDEO_EXT_RE.test(urlOrName || "") ? "video" : "image";
}

function isValidMediaType(t) {
  return t === undefined || t === "image" || t === "video";
}

function isValidDestination(d) {
  return d === undefined || d === "local" || d === "imgur";
}

const EXPIRE_MS = {
  "1d":  24 * 60 * 60 * 1000,
  "1w":  7 * 24 * 60 * 60 * 1000,
  "1m":  30 * 24 * 60 * 60 * 1000,
  never: null,
};
const DEFAULT_EXPIRE = "1m";

function calcExpiresAt(option, now = Date.now()) {
  const key = Object.prototype.hasOwnProperty.call(EXPIRE_MS, option) ? option : DEFAULT_EXPIRE;
  const ms = EXPIRE_MS[key];
  return ms === null ? null : now + ms;
}

function isValidExpireOption(option) {
  return option === undefined || Object.prototype.hasOwnProperty.call(EXPIRE_MS, option);
}

const MIME_EXT = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
  "image/avif": "avif", "image/bmp": "bmp",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/x-msvideo": "avi",
};

function extFromMime(mime, mediaType) {
  return MIME_EXT[mime] || (mediaType === "video" ? "mp4" : "png");
}

const EXT_MIME = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", bmp: "image/bmp",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", avi: "video/x-msvideo",
};

/**
 * Identify media by magic bytes, not by filename/Content-Type (both are
 * attacker-controlled: an HTML file renamed .png used to be stored and
 * served as image/png). Returns { mime, media_type } or null.
 */
function sniffMedia(buf) {
  if (!buf || buf.length < 12) return null;
  const ascii = (a, b) => buf.toString("ascii", a, b);
  if (buf[0] === 0x89 && ascii(1, 4) === "PNG") return { mime: "image/png", media_type: "image" };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", media_type: "image" };
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return { mime: "image/gif", media_type: "image" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { mime: "image/webp", media_type: "image" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "AVI ") return { mime: "video/x-msvideo", media_type: "video" };
  if (ascii(0, 2) === "BM") return { mime: "image/bmp", media_type: "image" };
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { mime: "video/webm", media_type: "video" };
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (brand.startsWith("avif") || brand.startsWith("avis")) return { mime: "image/avif", media_type: "image" };
    if (brand.startsWith("qt")) return { mime: "video/quicktime", media_type: "video" };
    return { mime: "video/mp4", media_type: "video" };
  }
  return null;
}

function mimeFromFilename(name) {
  const ext = String(name || "").split(".").pop()?.toLowerCase();
  return (ext && EXT_MIME[ext]) || null;
}

const SAFE_FILENAME_RE = /^[A-Za-z0-9_-]{6,32}\.[a-z0-9]{2,5}$/;

function isSafeFilename(name) {
  return typeof name === "string" && SAFE_FILENAME_RE.test(name);
}

function genMediaId(bytes = 6) {
  return crypto.randomBytes(bytes).toString("base64url");
}

function genDeleteHash(bytes = 16) {
  return crypto.randomBytes(bytes).toString("hex");
}

function isHttpUrl(s) {
  if (typeof s !== "string") return false;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

module.exports = {
  respond, respondError, meta,
  sourceKey, bufferKey,
  guessMediaType, isValidMediaType, isValidDestination, isHttpUrl,
  calcExpiresAt, isValidExpireOption, EXPIRE_MS,
  extFromMime, mimeFromFilename, isSafeFilename, genMediaId, genDeleteHash, sniffMedia,
};
