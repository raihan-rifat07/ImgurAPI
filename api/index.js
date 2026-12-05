"use strict";

// Vercel serverless entry for ImgurAPI (PasteBin pattern).
// Thin re-export only — the whole app lives in src/app.js (Express).
// server.js stays the local/Render entrypoint (listen + sweep timer).

module.exports = require("../src/app");
