"use strict";

const rateLimit = require("express-rate-limit");
const { respondError } = require("../helpers");

function reject(message) {
  return (req, res) => respondError(res, 429, "RATE_LIMITED", message);
}

const readLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  handler: reject("Too many requests. Try again in a moment."),
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 15, 
  standardHeaders: true,
  legacyHeaders: false,
  handler: reject("Too many uploads. Try again in a moment."),
});

module.exports = { readLimiter, uploadLimiter };
