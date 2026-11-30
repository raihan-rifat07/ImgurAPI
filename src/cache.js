"use strict";

const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const FILE = path.join(DATA_DIR, "cache.json");
const MAX_ENTRIES = 500;

function load() {
  try {
    const raw = fs.readFileSync(FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return []; 
  }
}

function persist(entries) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(entries), "utf8");
}

let entries = load();
let index = new Map(entries.map((e) => [e.key, e]));

function get(key) {
  const hit = index.get(key);
  return hit ? hit.value : null;
}

function set(key, value) {
  const existing = index.get(key);
  if (existing) {
    existing.value = value;
  } else {
    const entry = { key, value, created_at: Date.now() };
    entries.push(entry);
    index.set(key, entry);
    if (entries.length > MAX_ENTRIES) {
      const dropped = entries.shift();
      index.delete(dropped.key);
    }
  }
  persist(entries);
}

function recent(limit = 20) {
  const capped = Math.min(Math.max(Number(limit) || 20, 1), 100);
  return entries.slice(-capped).reverse().map((e) => e.value);
}

function all() {
  return entries.map((e) => ({ key: e.key, value: e.value }));
}

function deleteByKey(key) {
  const had = index.has(key);
  if (had) {
    index.delete(key);
    entries = entries.filter((e) => e.key !== key);
    persist(entries);
  }
  return had;
}

function size() {
  return entries.length;
}

function __reset() {
  entries = [];
  index = new Map();
}

module.exports = { get, set, recent, all, deleteByKey, size, __reset };
