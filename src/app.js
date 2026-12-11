"use strict";

const path = require("path");
const express = require("express");
const cors = require("cors");
const compression = require("compression");

const uploadRoutes = require("./routes/upload");
const galleryRoutes = require("./routes/gallery");
const systemRoutes = require("./routes/system");
const local = require("./local-storage");
const { respond, respondError, isSafeFilename } = require("./helpers");
const { statsLogger } = require("./stats-logger");

const PUBLIC_DIR = path.join(__dirname, "..", "public");

const app = express();

app.disable("x-powered-by");
app.use(cors());
app.use(compression());
app.use(express.json({ limit: "200kb" }));
app.use(express.static(PUBLIC_DIR, { extensions: ["html"] }));
app.use(statsLogger("imgur")); // ApiHubStats usage logging (fire-and-forget, env-gated)

app.get("/media/:filename", (req, res) => {
  if (!isSafeFilename(req.params.filename)) {
    return respondError(res, 400, "INVALID_FILENAME", "Not a valid media filename.");
  }
  const buffer = local.readLocal(req.params.filename);
  if (!buffer) return respondError(res, 404, "NOT_FOUND", "That upload doesn't exist, or it's expired.");

  res.set("Cache-Control", "public, max-age=31536000, immutable");
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Content-Disposition", "inline");
  return res.type(path.extname(req.params.filename)).send(buffer);
});

app.get("/api/v1", (req, res) => {
  return respond(res, {
    name: "Imgur API",
    description: "Upload images/video, self-hosted by default (no external account needed) - Imgur is an opt-in destination when you have a Client ID.",
    endpoints: [
      "POST   /api/v1/upload/url    { source, destination?, media_type?, expire?, title?, description? }",
      "POST   /api/v1/upload/file   multipart: file, destination?, media_type?, expire?, title?, description?",
      "DELETE /api/v1/upload/:deleteHash",
      "GET    /api/v1/upload?limit=20",
      "GET    /media/:filename       (self-hosted uploads are served from here)",
      "GET    /api/v1/gallery?sort=hot|top|random&window=day|week|month|year|all",
      "GET    /api/v1/gallery/search?q=...&sort=score|time",
      "GET    /api/v1/gallery/tags?limit=20",
      "GET    /api/v1/gallery/:hash",
      "POST   /api/v1/gallery/:hash/import  { expire?, index? }",
      "GET    /api/v1/system/health",
      "GET    /api/v1/system/status",
    ],
  });
});

app.use("/api/v1/upload", uploadRoutes);
app.use("/api/v1/gallery", galleryRoutes);
app.use("/api/v1/system", systemRoutes);

app.use("/api", (req, res) => respondError(res, 404, "NOT_FOUND", "No such endpoint."));

app.use((err, req, res, next) => {
  // Body-parser client errors are not 500s.
  if (err && err.type === "entity.parse.failed") {
    return respondError(res, 400, "VALIDATION_ERROR", "Request body is not valid JSON.");
  }
  if (err && err.type === "entity.too.large") {
    return respondError(res, 413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
  }
  console.error("[imgur-api] unhandled error:", err);
  return respondError(res, 500, "INTERNAL_ERROR", "Something went wrong.");
});

module.exports = app;
