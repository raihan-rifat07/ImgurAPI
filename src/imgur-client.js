"use strict";

const axios = require("axios");
const FormData = require("form-data");

const CONFIG = {
  BASE_URL: "https://api.imgur.com/3",
  REQUEST_TIMEOUT: 60000,
  MAX_RETRIES: 2,
  RETRY_BASE_DELAY: 1000,
};

class ImgurError extends Error {
  constructor(message, { status } = {}) {
    super(message);
    this.name = "ImgurError";
    this.status = status || 502;
  }
}
class NotConfiguredError extends Error {
  constructor() {
    super("IMGUR_CLIENT_ID is not configured.");
    this.name = "NotConfiguredError";
  }
}

function clientId() {
  return process.env.IMGUR_CLIENT_ID || "";
}

function httpClient() {
  return axios.create({
    baseURL: CONFIG.BASE_URL,
    timeout: CONFIG.REQUEST_TIMEOUT,
    headers: { Authorization: `Client-ID ${clientId()}` },
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(err) {
  return (
    err.code === "ECONNABORTED" ||
    err.code === "ECONNRESET" ||
    err.code === "ETIMEDOUT" ||
    err?.response?.status === 429 ||
    (err?.response?.status >= 500 && err?.response?.status < 600)
  );
}

function extractRateLimit(headers) {
  const num = (v) => (v === undefined ? null : Number(v));
  return {
    client_remaining: num(headers["x-ratelimit-clientremaining"]),
    client_limit:     num(headers["x-ratelimit-clientlimit"]),
    user_remaining:   num(headers["x-ratelimit-userremaining"]),
    user_limit:       num(headers["x-ratelimit-userlimit"]),
  };
}

function mapImageResponse(data, rateLimit) {
  return {
    id:          data.id,
    link:        data.link,
    delete_hash: data.deletehash || null,
    media_type:  data.animated || /^video\//.test(data.type || "") ? "video" : "image",
    mime_type:   data.type || null,
    width:       data.width ?? null,
    height:      data.height ?? null,
    size_bytes:  data.size ?? null,
    animated:    !!data.animated,
    mp4:         data.mp4 || null, 
    rate_limit:  rateLimit,
  };
}

async function post(form) {
  if (!clientId()) throw new NotConfiguredError();

  let lastErr;
  for (let attempt = 0; attempt <= CONFIG.MAX_RETRIES; attempt++) {
    try {
      const res = await httpClient().post("/image", form, { headers: form.getHeaders() });
      if (!res.data?.success || !res.data?.data?.link) {
        throw new ImgurError("Imgur did not return an uploaded link.", { status: 502 });
      }
      return mapImageResponse(res.data.data, extractRateLimit(res.headers));
    } catch (err) {
      if (err instanceof ImgurError) throw err;
      lastErr = err;
      if (isRetryable(err) && attempt < CONFIG.MAX_RETRIES) {
        await sleep(CONFIG.RETRY_BASE_DELAY * 2 ** attempt);
        continue;
      }
      const reason = err?.response?.data?.data?.error;
      const status = err?.response?.status;
      throw new ImgurError(
        typeof reason === "string" ? reason : (err.message || "Upload failed."),
        { status }
      );
    }
  }
  throw lastErr;
}

async function uploadFromUrl({ url, mediaType, title, description }) {
  const field = mediaType === "video" ? "video" : "image";
  const form = new FormData();
  form.append(field, url);
  form.append("type", "url");
  if (title) form.append("title", String(title).slice(0, 200));
  if (description) form.append("description", String(description).slice(0, 500));
  return post(form);
}

async function uploadFromBuffer({ buffer, filename, mediaType, title, description }) {
  const field = mediaType === "video" ? "video" : "image";
  const form = new FormData();
  form.append(field, buffer, filename || "upload");
  if (title) form.append("title", String(title).slice(0, 200));
  if (description) form.append("description", String(description).slice(0, 500));
  return post(form);
}

async function deleteImage(deleteHash) {
  if (!clientId()) throw new NotConfiguredError();
  try {
    const res = await httpClient().delete(`/image/${encodeURIComponent(deleteHash)}`);
    return !!res.data?.success;
  } catch (err) {
    if (err?.response?.status === 404) return false;
    throw new ImgurError(err?.response?.data?.data?.error || err.message, { status: err?.response?.status });
  }
}

module.exports = { uploadFromUrl, uploadFromBuffer, deleteImage, ImgurError, NotConfiguredError };
