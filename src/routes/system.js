"use strict";

const express = require("express");
const router = express.Router();

const cache = require("../cache");
const { respond } = require("../helpers");

router.get("/health", (req, res) => {
  return respond(res, { status: "ok", uptime_seconds: Math.round(process.uptime()) });
});

router.get("/status", (req, res) => {
  return respond(res, {
    configured: !!process.env.IMGUR_CLIENT_ID,
    cached_uploads: cache.size(),
  });
});

module.exports = router;
