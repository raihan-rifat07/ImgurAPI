"use strict";

const express = require("express");
const multer = require("multer");
const router = express.Router();

const svc = require("../upload-service");
const imgur = require("../imgur-client");
const { respond, respondError, isValidMediaType, isValidDestination, isValidExpireOption, isHttpUrl } = require("../helpers");
const { readLimiter, uploadLimiter } = require("../middleware/rateLimiter");

const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || 50;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 } });

function hostOf(req) {
  return `${req.protocol}://${req.get("host")}`;
}

function validationIssue(body) {
  if (body.title !== undefined && (typeof body.title !== "string" || body.title.length > 200)) {
    return "`title` must be a string of at most 200 characters.";
  }
  if (body.description !== undefined && (typeof body.description !== "string" || body.description.length > 500)) {
    return "`description` must be a string of at most 500 characters.";
  }
  if (!isValidMediaType(body.media_type)) return '`media_type` must be "image" or "video".';
  if (!isValidDestination(body.destination)) return '`destination` must be "local" or "imgur".';
  if (!isValidExpireOption(body.expire)) return '`expire` must be one of 1d, 1w, 1m, never.';
  if (body.destination === "imgur" && !process.env.IMGUR_CLIENT_ID) {
    return "This instance has no IMGUR_CLIENT_ID configured - use destination \"local\" (the default), or set one up.";
  }
  return null;
}

function mapError(res, e) {
  if (e instanceof svc.ValidationError)      return respondError(res, 400, "VALIDATION_ERROR", e.message);
  if (e && e.name === "BlockedUrlError")     return respondError(res, 400, "VALIDATION_ERROR", e.message);
  if (e instanceof imgur.NotConfiguredError) return respondError(res, 503, "NOT_CONFIGURED", e.message);
  if (e instanceof imgur.ImgurError)         return respondError(res, e.status || 502, "UPLOAD_FAILED", e.message);
  if (e && e.name === "FetchError")          return respondError(res, 502, "FETCH_FAILED", e.message);
  console.error("[imgur-api] unexpected:", e);
  return respondError(res, 500, "INTERNAL_ERROR", "Something went wrong.");
}

router.post("/url", uploadLimiter, async (req, res) => {
  const { source, media_type, title, description, destination, expire } = req.body || {};

  if (!isHttpUrl(source)) return respondError(res, 400, "VALIDATION_ERROR", "`source` must be a valid http(s) URL.");
  const issue = validationIssue(req.body || {});
  if (issue) return respondError(res, 400, "VALIDATION_ERROR", issue);

  try {
    const result = await svc.uploadUrl({
      source, mediaType: media_type, title, description, destination, expire, host: hostOf(req),
    });
    return respond(res, result, 201);
  } catch (e) {
    return mapError(res, e);
  }
});

router.post("/file", uploadLimiter, upload.single("file"), async (req, res) => {
  if (!req.file) return respondError(res, 400, "VALIDATION_ERROR", "Attach a file under the `file` field.");
  const { media_type, title, description, destination, expire } = req.body || {};
  const issue = validationIssue(req.body || {});
  if (issue) return respondError(res, 400, "VALIDATION_ERROR", issue);

  try {
    const result = await svc.uploadBuffer({
      buffer: req.file.buffer,
      filename: req.file.originalname,
      mediaType: media_type,
      title, description, destination, expire, host: hostOf(req),
    });
    return respond(res, result, 201);
  } catch (e) {
    return mapError(res, e);
  }
});

router.delete("/:deleteHash", readLimiter, async (req, res) => {
  try {
    const deleted = await svc.removeUpload(req.params.deleteHash);
    return respond(res, { deleted });
  } catch (e) {
    return mapError(res, e);
  }
});

router.get("/", readLimiter, (req, res) => {
  return respond(res, svc.recentUploads(req.query.limit));
});

router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return respondError(res, 413, "FILE_TOO_LARGE", `Files are capped at ${MAX_UPLOAD_MB}MB on this instance.`);
  }
  console.error("[imgur-api] unexpected:", err);
  return respondError(res, 500, "INTERNAL_ERROR", "Something went wrong.");
});

module.exports = router;
