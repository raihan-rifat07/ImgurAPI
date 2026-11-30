"use strict";

const fs = require("fs");
const path = require("path");
const axios = require("axios");

const { extFromMime, isSafeFilename, genMediaId } = require("./helpers");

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
  let res;
  try {
    res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 60000,
      maxContentLength: MAX_UPLOAD_MB * 1024 * 1024,
      // i.imgur.com (and other CDNs) 429 the default axios UA - send a
      // normal browser UA like the gallery client does.
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
          "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "image/*,video/*,*/*",
      },
    });
  } catch (e) {
    const status = e?.response?.status;
    const err = new Error(
      status
        ? `Could not fetch that URL (the remote server answered HTTP ${status}).`
        : `Could not fetch that URL (${e.message}).`
    );
    err.name = "FetchError";
    err.status = 502;
    throw err;
  }
  const mimeType = String(res.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (!/^(image|video)\//.test(mimeType)) {
    throw new NotMediaError(
      `That URL did not return an image or video (got ${mimeType || "no content type"}).`
    );
  }
  const buffer = Buffer.from(res.data);
  return { ...saveBuffer(buffer, { mediaType, mimeType }), mime_type: mimeType };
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
