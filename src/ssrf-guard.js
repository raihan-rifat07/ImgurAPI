"use strict";

/**
 * SSRF guard for user-supplied URLs (audit fix, 2026-12-04).
 *
 * POST /api/v1/upload/url (and the gallery import POST /:hash/import, which
 * funnels through the same svc.uploadUrl) used to hand any http(s) URL to
 * axios.get with default redirect-following and no host/IP validation:
 * http://169.254.169.254/, http://localhost:<port>/ and any internal
 * address were fetched, saved to disk and served back under /media/.
 * The remote HTTP status also leaked into the error message.
 *
 * Pattern mirrors Mediahost's src/core/http.js fetchRemote (same author):
 *  - scheme must be http(s), host must be present
 *  - literal IPs are rejected when private / loopback / link-local /
 *    reserved / multicast (incl. IPv4-mapped IPv6 ::ffff:a.b.c.d)
 *  - hostnames are resolved with dns.lookup and rejected when ANY
 *    returned address is in one of those ranges (fail closed)
 *  - redirects are followed manually (axios maxRedirects: 0), at most
 *    MAX_REDIRECTS hops, every hop re-validated the same way
 *  - the body is streamed with a byte cap enforced WHILE streaming
 *    (no buffer-then-check); a declared Content-Length over the cap
 *    aborts before the body is read
 *  - errors are generic: no remote HTTP status or upstream text leaks
 *
 * Caveat (same as the Mediahost reference): validation happens at
 * resolve time, not at connect time — a record whose answer changes
 * between the lookup and the TCP connect (TOCTOU rebinding) is not
 * caught. Full pinning would need an IP-literal connect with Host/SNI
 * override; the resolve-time check plus per-hop re-validation is the
 * bar the audit asked for.
 */

const dns = require("node:dns").promises;
const net = require("node:net");
const axios = require("axios");
const { Readable } = require("node:stream");

const MAX_REDIRECTS = 5;

class BlockedUrlError extends Error {
  constructor(message) {
    super(message);
    this.name = "BlockedUrlError";
    this.status = 400;
  }
}

class FetchError extends Error {
  constructor(message) {
    super(message);
    this.name = "FetchError";
    this.status = 502;
  }
}

function isPrivateAddress(address) {
  const addr = String(address || "").toLowerCase();
  if (net.isIPv4(addr)) {
    const [a, b] = addr.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true;           // link-local (cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;             // incl. 192.0.2.x TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && Number(addr.split(".")[2]) === 100) return true;
    if (a === 203 && b === 0 && Number(addr.split(".")[2]) === 113) return true;
    if (a >= 224) return true;                         // multicast + reserved
    return false;
  }
  if (net.isIPv6(addr)) {
    if (addr === "::1" || addr === "::") return true;
    // IPv4-mapped / 6to4 / Teredo: judge the embedded IPv4 address.
    const mapped = addr.match(/^(?:::ffff:|0:0:0:0:0:ffff:)(.+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    const sixToFour = addr.match(/^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4}):/);
    if (sixToFour) {
      const a = parseInt(sixToFour[1], 16), b = parseInt(sixToFour[2], 16);
      return isPrivateAddress(`${a >> 8}.${a & 0xff}.${b >> 8}.${b & 0xff}`);
    }
    if (addr.startsWith("fc") || addr.startsWith("fd")) return true; // unique-local
    if (addr.startsWith("fe8") || addr.startsWith("fe9") ||
        addr.startsWith("fea") || addr.startsWith("feb")) return true; // link-local
    if (addr.startsWith("ff")) return true; // multicast
    if (addr.startsWith("2001:db8:")) return true; // documentation
    if (addr.startsWith("64:ff9b:")) return true;  // NAT64 prefix
    return false;
  }
  return true; // not a parseable IP at all: fail closed
}

async function assertPublicHost(hostname) {
  const host = String(hostname || "").replace(/\.$/, "").toLowerCase();
  if (!host) throw new BlockedUrlError("That URL has no host.");
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) {
      throw new BlockedUrlError("That URL points to a private or reserved address.");
    }
    return;
  }
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true });
  } catch {
    throw new BlockedUrlError("Could not resolve that URL's host.");
  }
  if (!addrs || !addrs.length) {
    throw new BlockedUrlError("Could not resolve that URL's host.");
  }
  for (const a of addrs) {
    if (isPrivateAddress(a.address)) {
      throw new BlockedUrlError("That URL points to a private or reserved address.");
    }
  }
}

function validateUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new BlockedUrlError("That URL is not valid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedUrlError("Only http(s) URLs are supported.");
  }
  if (!url.hostname) throw new BlockedUrlError("That URL has no host.");
  return url;
}

/**
 * GET a user-supplied URL with the SSRF guard. Returns
 * { data: Buffer, mime, finalUrl }. Throws BlockedUrlError (400) when the
 * URL or any redirect hop points at a private/reserved address, and a
 * generic FetchError (502) for any fetch failure — the remote HTTP status
 * is deliberately NOT included in the message.
 */
async function fetchValidated(rawUrl, { maxBytes, timeoutMs = 60000, headers = {} } = {}) {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = validateUrl(current);
    await assertPublicHost(url.hostname);
    let res;
    try {
      res = await axios.get(url.toString(), {
        responseType: "stream",
        timeout: timeoutMs,
        maxRedirects: 0, // manual: every hop is re-validated below
        validateStatus: () => true,
        headers,
      });
    } catch {
      throw new FetchError("Could not fetch that URL.");
    }
    const status = res.status;
    if (status >= 300 && status < 400 && res.headers.location) {
      if (res.data && typeof res.data.destroy === "function") res.data.destroy();
      if (hop === MAX_REDIRECTS) throw new BlockedUrlError("That URL redirects too many times.");
      current = new URL(res.headers.location, url).toString();
      continue;
    }
    if (status !== 200) {
      if (res.data && typeof res.data.destroy === "function") res.data.destroy();
      throw new FetchError("Could not fetch that URL.");
    }
    const declared = Number(res.headers["content-length"] || 0);
    if (maxBytes && declared > maxBytes) {
      if (res.data && typeof res.data.destroy === "function") res.data.destroy();
      throw new FetchError(`That file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`);
    }
    const chunks = [];
    let total = 0;
    try {
      for await (const chunk of res.data) {
        total += chunk.length;
        if (maxBytes && total > maxBytes) {
          if (typeof res.data.destroy === "function") res.data.destroy();
          throw new FetchError(`That file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`);
        }
        chunks.push(chunk);
      }
    } catch (e) {
      if (e instanceof FetchError) throw e;
      throw new FetchError("Could not fetch that URL.");
    }
    return {
      data: Buffer.concat(chunks),
      mime: String(res.headers["content-type"] || "").split(";")[0].trim().toLowerCase(),
      finalUrl: url.toString(),
    };
  }
  throw new BlockedUrlError("That URL redirects too many times.");
}

module.exports = {
  MAX_REDIRECTS,
  BlockedUrlError,
  FetchError,
  isPrivateAddress,
  assertPublicHost,
  validateUrl,
  fetchValidated,
  // exported for tests that stub the transport
  _stream: Readable,
};
