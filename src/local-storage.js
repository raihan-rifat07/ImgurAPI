"use strict";

const fs = require("fs");
const path = require("path");

const { extFromMime, isSafeFilename, genMediaId, sniffMedia } = require("./helpers");
const { fetchValidated, BlockedUrlError } = require("./ssrf-guard");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const MEDIA_DIR = path.join(DATA_DIR, "media");
// Same cap the upload routes enforce for multipart files - URL fetches
// used to ignore it (250MB hard-coded) and stored whatever the remote
// server answered, including HTML error pages, as a .png.
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || 50;

class NotMediaError extends Error {
  constructor(message) {
    super(message);
    this.name = "NotMediaError";
  }
}

function ensureDir() {
  if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
}

function filenameFor(mediaType, mimeType) {
  return `${genMediaId()}.${extFromMime(mimeType, mediaType)}`;
}

function saveBuffer(buffer, { mediaType, mimeType }) {
  ensureDir();
  const filename = filenameFor(mediaType, mimeType);
  fs.writeFileSync(path.join(MEDIA_DIR, filename), buffer);
  return { filename, size_bytes: buffer.length };
}

async function saveFromUrl(url, { mediaType }) {
  // SSRF guard (audit fix, 2026-12-04): fetchValidated resolves the host
  // and rejects private/loopback/link-local/reserved addresses on the URL
  // and on every redirect hop (max 5), streams with the 50 MB cap enforced
  // while reading, and returns generic errors — no remote HTTP status leak.
  // BlockedUrlError (400) passes through untouched so the routes map it to
  // VALIDATION_ERROR; FetchError (502) is already generic.
  const fetched = await fetchValidated(url, {
    maxBytes: MAX_UPLOAD_MB * 1024 * 1024,
    timeoutMs: 60000,
    // i.imgur.com (and other CDNs) 429 the default axios UA - send a
    // normal browser UA like the gallery client does.
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "image/*,video/*,*/*",
    },
  });
  const mimeType = fetched.mime;
  if (!/^(image|video)\//.test(mimeType)) {
    throw new NotMediaError(
      `That URL did not return an image or video (got ${mimeType || "no content type"}).`
    );
  }
  const buffer = Buffer.from(fetched.data);
  // Content-Type is remote-controlled; verify the actual bytes are media.
  const sniffed = sniffMedia(buffer);
  if (!sniffed) {
    throw new NotMediaError("That URL did not return a supported image or video.");
  }
  return { ...saveBuffer(buffer, { mediaType: sniffed.media_type, mimeType: sniffed.mime }), mime_type: sniffed.mime, media_type: sniffed.media_type };
}

function pathFor(filename) {
  return path.join(MEDIA_DIR, filename);
}

function readLocal(filename) {
  if (!isSafeFilename(filename)) return null;
  const p = pathFor(filename);
  return fs.existsSync(p) ? fs.readFileSync(p) : null;
}

function deleteLocal(filename) {
  if (!isSafeFilename(filename)) return false;
  const p = pathFor(filename);
  if (!fs.existsSync(p)) return false;
  fs.unlinkSync(p);
  return true;
}

function existsLocal(filename) {
  return isSafeFilename(filename) && fs.existsSync(pathFor(filename));
}

module.exports = { saveBuffer, saveFromUrl, readLocal, deleteLocal, existsLocal, NotMediaError };
