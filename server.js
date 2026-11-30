"use strict";

const app = require("./src/app");
const { sweepExpired } = require("./src/upload-service");

const PORT = process.env.PORT || 3000;
const SWEEP_INTERVAL_MS = 15 * 60 * 1000; 

if (!process.env.IMGUR_CLIENT_ID) {
  console.log(
    "[imgur-api] IMGUR_CLIENT_ID not set - running in self-hosted-only mode " +
    "(uploads are stored on this server and served from /media/:filename). " +
    "This is the default, working-out-of-the-box mode."
  );
}

app.listen(PORT, () => {
  console.log(`[imgur-api] listening on :${PORT}`);
});

setInterval(() => {
  try {
    const removed = sweepExpired();
    if (removed > 0) console.log(`[imgur-api] swept ${removed} expired upload(s)`);
  } catch (e) {
    console.error("[imgur-api] sweep failed:", e.message);
  }
}, SWEEP_INTERVAL_MS).unref();
