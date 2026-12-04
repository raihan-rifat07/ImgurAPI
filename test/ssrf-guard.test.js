"use strict";

/**
 * Offline tests for the SSRF guard (audit fix, 2026-12-04).
 * No real network: literal-IP checks need no DNS, `localhost` resolves
 * via /etc/hosts, redirect/stream tests stub axios + dns.lookup, and the
 * local-server test proves validation happens before any socket opens.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { Readable } = require("node:stream");

const dnsPromises = require("node:dns").promises;
const axios = require("axios");

const g = require("../src/ssrf-guard");

test("isPrivateAddress: private / loopback / link-local / reserved blocked", () => {
  for (const ip of [
    "0.0.0.0", "10.0.0.5", "100.64.0.1", "127.0.0.1", "169.254.169.254",
    "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.168.1.1",
    "198.18.0.1", "198.51.100.7", "203.0.113.7", "224.0.0.1", "240.0.0.1",
    "::1", "::", "fc00::1", "fd12::1", "fe80::1", "ff02::1",
    "::ffff:127.0.0.1", "::ffff:169.254.169.254", "2001:db8::1",
  ]) assert.equal(g.isPrivateAddress(ip), true, ip);
});

test("isPrivateAddress: public addresses allowed", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "2001:4860:4860::8888"]) {
    assert.equal(g.isPrivateAddress(ip), false, ip);
  }
});

test("validateUrl: only http(s) with a host", () => {
  assert.equal(g.validateUrl("https://i.imgur.com/x.jpg").hostname, "i.imgur.com");
  assert.throws(() => g.validateUrl("ftp://93.184.216.34/x"), /Only http/);
  assert.throws(() => g.validateUrl("file:///etc/passwd"), /Only http/);
  assert.throws(() => g.validateUrl("not a url"), /not valid/);
});

test("assertPublicHost: localhost and literal private IPs blocked", async () => {
  await assert.rejects(g.assertPublicHost("localhost"), /private or reserved/);
  await assert.rejects(g.assertPublicHost("127.0.0.1"), /private or reserved/);
  await assert.rejects(g.assertPublicHost("169.254.169.254"), /private or reserved/);
});

test("fetchValidated: private host is blocked before any socket opens", async () => {
  let hits = 0;
  const server = http.createServer((req, res) => {
    hits++;
    res.writeHead(200, { "content-type": "image/png" });
    res.end(Buffer.from([0x89, 0x50]));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    await assert.rejects(
      g.fetchValidated(`http://127.0.0.1:${port}/x.png`, { maxBytes: 1024 }),
      (e) => e.name === "BlockedUrlError" && /private or reserved/.test(e.message)
    );
    assert.equal(hits, 0, "the server must never be contacted");
    await assert.rejects(
      g.fetchValidated(`http://localhost:${port}/x.png`, { maxBytes: 1024 }),
      /private or reserved/
    );
    assert.equal(hits, 0);
    await assert.rejects(
      g.fetchValidated("http://169.254.169.254/latest/meta-data/", { maxBytes: 1024 }),
      /private or reserved/
    );
  } finally {
    server.close();
  }
});

test("fetchValidated: redirect to a private host is blocked, hop never fetched", async () => {
  const origLookup = dnsPromises.lookup;
  const origGet = axios.get;
  dnsPromises.lookup = async (host) => {
    if (host === "example.com") return [{ address: "93.184.216.34", family: 4 }];
    return origLookup(host, { all: true });
  };
  axios.get = async () => ({
    status: 302,
    headers: { location: "http://169.254.169.254/latest/meta-data/" },
    data: Readable.from([]),
  });
  try {
    await assert.rejects(
      g.fetchValidated("http://example.com/start.png", { maxBytes: 1024 }),
      (e) => e.name === "BlockedUrlError" && /private or reserved/.test(e.message)
    );
  } finally {
    dnsPromises.lookup = origLookup;
    axios.get = origGet;
  }
});

test("fetchValidated: public 200 with a redirect hop in between returns the body", async () => {
  const origLookup = dnsPromises.lookup;
  const origGet = axios.get;
  dnsPromises.lookup = async (host) => {
    if (host === "example.com") return [{ address: "93.184.216.34", family: 4 }];
    return origLookup(host, { all: true });
  };
  let calls = 0;
  axios.get = async (url) => {
    calls++;
    if (calls === 1) {
      return { status: 302, headers: { location: "/final.png" }, data: Readable.from([]) };
    }
    return {
      status: 200,
      headers: { "content-type": "image/png", "content-length": "4" },
      data: Readable.from([Buffer.from([0x89, 0x50, 0x4e, 0x47])]),
    };
  };
  try {
    const out = await g.fetchValidated("http://example.com/start.png", { maxBytes: 1024 });
    assert.equal(out.mime, "image/png");
    assert.equal(out.data.length, 4);
    assert.equal(out.finalUrl, "http://example.com/final.png");
    assert.equal(calls, 2);
  } finally {
    dnsPromises.lookup = origLookup;
    axios.get = origGet;
  }
});

test("fetchValidated: streaming cap aborts mid-body, and the remote status never leaks", async () => {
  const origLookup = dnsPromises.lookup;
  const origGet = axios.get;
  dnsPromises.lookup = async (host) => {
    if (host === "example.com") return [{ address: "93.184.216.34", family: 4 }];
    return origLookup(host, { all: true });
  };
  axios.get = async () => ({
    status: 200,
    headers: { "content-type": "image/png" },
    data: Readable.from([Buffer.alloc(600), Buffer.alloc(600)]),
  });
  try {
    await assert.rejects(
      g.fetchValidated("http://example.com/big.png", { maxBytes: 1024 }),
      (e) => e.name === "FetchError" && /larger than/.test(e.message) && !/200/.test(e.message)
    );
  } finally {
    dnsPromises.lookup = origLookup;
    axios.get = origGet;
  }
  // non-200: generic message, no status in it
  axios.get = async () => ({
    status: 404, headers: {}, data: Readable.from([]),
  });
  dnsPromises.lookup = async (host) => {
    if (host === "example.com") return [{ address: "93.184.216.34", family: 4 }];
    return origLookup(host, { all: true });
  };
  try {
    await assert.rejects(
      g.fetchValidated("http://example.com/missing.png", { maxBytes: 1024 }),
      (e) => e.name === "FetchError" && e.message === "Could not fetch that URL."
    );
  } finally {
    dnsPromises.lookup = origLookup;
    axios.get = origGet;
  }
});

test("saveFromUrl: private URL blocked, nothing saved (DATA_DIR isolated)", async () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "imgur-ssrf-"));
  process.env.DATA_DIR = tmp;
  const local = require("../src/local-storage");
  await assert.rejects(
    local.saveFromUrl("http://127.0.0.1:9/x.png", { mediaType: "image" }),
    (e) => e.name === "BlockedUrlError"
  );
  const mediaDir = path.join(tmp, "media");
  assert.equal(fs.existsSync(mediaDir) ? fs.readdirSync(mediaDir).length : 0, 0);
  fs.rmSync(tmp, { recursive: true, force: true });
});
