// ApiHubStats logger — Node/Express middleware (CommonJS).
// Fire-and-forget: never awaits the collector, never blocks a response.
// No-op when COLLECTOR_URL or STATS_KEY env is missing. Collector down
// => requests keep working normally (errors swallowed).
// Usage:
//   const { statsLogger } = require("./stats-logger");
//   app.use(statsLogger("music")); // place AFTER express.static to skip asset noise
"use strict";

const SENSITIVE = /(key|token|password|authorization|api_key|secret|passwd|auth)/i;

function redactQuery(query) {
  const out = {};
  for (const [k, v] of Object.entries(query || {})) out[k] = SENSITIVE.test(k) ? "***" : v;
  return out;
}
function redactPath(p) {
  // DELETE /api/v1/upload/<delete_hash> - the hash is a credential.
  p = (p || "").replace(/(\/upload\/)[^/?]+/, "$1***");
  const q = (p || "").indexOf("?");
  if (q === -1) return p || "";
  const qs = p.slice(q + 1).split("&").map((pair) => {
    const k = pair.split("=")[0];
    return SENSITIVE.test(k || "") ? `${k}=***` : pair;
  });
  return p.slice(0, q + 1) + qs.join("&");
}
function sendEvent(event) {
  const url = process.env.COLLECTOR_URL, key = process.env.STATS_KEY;
  if (!url || !key) return; // env-gated no-op
  fetch(`${url.replace(/\/$/, "")}/api/event`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Stats-Key": key },
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(500),
  }).catch(() => {}); // collector down => swallow, API unaffected
}

function statsLogger(apiId) {
  return (req, res, next) => {
    if (!process.env.COLLECTOR_URL || !process.env.STATS_KEY) return next();
    const started = Date.now();
    const bodySize = Number(req.headers["content-length"] || 0);
    res.on("finish", () => {
      if (req.path.startsWith("/static/") || req.path === "/favicon.ico") return;
      sendEvent({
        api: apiId, endpoint: req.route?.path || req.path, method: req.method,
        path: redactPath(req.originalUrl || req.url), query: redactQuery(req.query),
        ip: (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || "",
        ua: req.headers["user-agent"] || "", referer: req.headers.referer || "",
        origin: req.headers.origin || "", status: res.statusCode, ms: Date.now() - started,
        size: Number(res.getHeader("content-length") || 0),
        headers: { "content-type": req.headers["content-type"] || "", accept: req.headers.accept || "" },
        bodySize, bodyType: req.headers["content-type"] || "",
        rateLimited: res.statusCode === 429, error: res.statusCode >= 400 ? `HTTP ${res.statusCode}` : "",
        ts: new Date().toISOString(),
      });
    });
    next();
  };
}
module.exports = { statsLogger };
