"use strict";

const cache = require("./cache");
const imgur = require("./imgur-client");
const local = require("./local-storage");
const {
  sourceKey, bufferKey, guessMediaType, calcExpiresAt, genDeleteHash, sniffMedia,
} = require("./helpers");

class ValidationError extends Error {
  constructor(message) { super(message); this.name = "ValidationError"; }
}

function buildLocalLink(host, filename) {
  return `${host}/media/${filename}`;
}

function localBase(host, saved, mediaType, mimeType) {
  return {
    id: saved.filename,
    link: buildLocalLink(host, saved.filename),
    delete_hash: genDeleteHash(),
    media_type: mediaType,
    mime_type: mimeType || null,
    width: null,
    height: null,
    size_bytes: saved.size_bytes,
    animated: false,
    mp4: null,
    rate_limit: null,
  };
}

function toRecord({ base, destination, source, title, expire }) {
  return {
    ...base,
    destination,
    source: source || null,
    title: title || null,
    uploaded_at: new Date().toISOString(),

    expires_at: destination === "local" ? calcExpiresAt(expire) : null,
  };
}

async function uploadUrl({ source, mediaType, title, description, destination, expire, host }) {
  if (!source || typeof source !== "string") throw new ValidationError("`source` (a URL) is required.");
  const type = mediaType || guessMediaType(source);
  const dest = destination === "imgur" ? "imgur" : "local";
  const key = sourceKey(`${dest}:${source}`, type);

  const cached = cache.get(key);
  if (cached) return { ...cached, cached: true };

  let base;
  if (dest === "imgur") {
    base = await imgur.uploadFromUrl({ url: source, mediaType: type, title, description });
  } else {
    try {
      const saved = await local.saveFromUrl(source, { mediaType: type });
      // saveFromUrl knows the real MIME type - pass it through instead of
      // dropping it (v1 passed undefined, so every local URL upload
      // reported mime_type: null).
      base = localBase(host, saved, saved.media_type || type, saved.mime_type);
    } catch (e) {
      if (e instanceof local.NotMediaError) throw new ValidationError(e.message);
      throw e;
    }
  }

  const record = toRecord({ base, destination: dest, source, title, expire });
  cache.set(key, record);
  return { ...record, cached: false };
}

async function uploadBuffer({ buffer, filename, mediaType, title, description, destination, expire, host }) {
  if (!buffer || !buffer.length) throw new ValidationError("No file data received.");
  const sniffed = sniffMedia(buffer);
  if (!sniffed) {
    throw new ValidationError("That file is not a supported image or video (png, jpg, gif, webp, avif, bmp, mp4, mov, webm, avi).");
  }
  if (mediaType && mediaType !== sniffed.media_type) {
    throw new ValidationError(`That file is a ${sniffed.media_type}, not a ${mediaType}.`);
  }
  const type = sniffed.media_type;
  const dest = destination === "imgur" ? "imgur" : "local";
  const key = bufferKey(buffer, `${dest}:${type}`);

  const cached = cache.get(key);
  if (cached) return { ...cached, cached: true };

  const base = dest === "imgur"
    ? await imgur.uploadFromBuffer({ buffer, filename, mediaType: type, title, description })
    : localBase(host, local.saveBuffer(buffer, { mediaType: type, mimeType: sniffed.mime }), type, sniffed.mime);

  const record = toRecord({ base, destination: dest, source: null, title, expire });
  cache.set(key, record);
  return { ...record, cached: false };
}

async function removeUpload(deleteHash) {
  if (!deleteHash) throw new ValidationError("`delete_hash` is required.");

  const match = cache.all().find((e) => e.value?.delete_hash === deleteHash);

  if (match?.value.destination === "local") {
    local.deleteLocal(match.value.id);
    cache.deleteByKey(match.key);
    return true;
  }
  // Unknown hash on a self-hosted-only instance is simply "not found" -
  // it used to fall through to Imgur and 503 NOT_CONFIGURED.
  if (!match && !process.env.IMGUR_CLIENT_ID) return false;
  return imgur.deleteImage(deleteHash);
}

function recentUploads(limit) {
  // delete_hash is the only credential that can delete an upload; the
  // public recent log must never expose it (anyone could delete anyone's
  // upload). It is returned once, to the uploader, in the upload response.
  return cache.recent(limit).map(({ delete_hash, ...rest }) => rest);
}

function sweepExpired() {
  const now = Date.now();
  let removed = 0;
  for (const { key, value } of cache.all()) {
    if (value.destination === "local" && value.expires_at && value.expires_at < now) {
      local.deleteLocal(value.id);
      cache.deleteByKey(key);
      removed++;
    }
  }
  return removed;
}

module.exports = { uploadUrl, uploadBuffer, removeUpload, recentUploads, sweepExpired, ValidationError };
