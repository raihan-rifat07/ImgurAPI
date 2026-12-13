"use strict";

/**
 * Offline tests for the canvas effects particle model
 * (public/js/effects/particles.js). Pure math, no DOM — runs in Node.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createParticle, updateParticle, clampDensity } = require("../public/js/effects/particles");

/* Deterministic rand: cycles 0.1, 0.5, 0.9 so tests are stable. */
function seqRand() {
  const vals = [0.1, 0.5, 0.9];
  let i = 0;
  return () => vals[i++ % vals.length];
}

test("sakura particle spawns inside the viewport with a pink petal", () => {
  const p = createParticle("sakura", 800, 600, true, seqRand());
  assert.equal(p.kind, "sakura");
  assert.ok(p.x >= -20 && p.x <= 820);
  assert.ok(p.y >= -20 && p.y <= 600);
  assert.ok(p.size >= 7 && p.size <= 15);
  assert.ok(/^#f/.test(p.color), p.color);
  assert.ok(p.fall > 0 && p.spin !== 0);
});

test("snow particle spawns as a small white flake with no spin", () => {
  const p = createParticle("snow", 800, 600, true, seqRand());
  assert.equal(p.kind, "snow");
  assert.ok(p.size >= 1.6 && p.size <= 4.6);
  assert.equal(p.spin, 0);
  assert.ok(p.color.startsWith("#f") || p.color.startsWith("#e"));
});

test("update moves the particle down and wraps it to the top", () => {
  const p = createParticle("snow", 800, 600, false, seqRand());
  const y0 = p.y;
  updateParticle(p, 100, 0, 0, 800, 600);
  assert.ok(p.y > y0, "falls down");
  p.y = 630; // below viewport + margin
  updateParticle(p, 16, 0, 1000, 800, 600);
  assert.equal(p.y, -24);
  assert.ok(p.x >= -20 && p.x <= 820);
});

test("wind pushes particles sideways", () => {
  const calm = createParticle("snow", 800, 600, true, seqRand());
  const windy = { ...calm };
  updateParticle(calm, 1000, 0, 0, 800, 600);
  updateParticle(windy, 1000, 0.05, 0, 800, 600);
  assert.ok(windy.x > calm.x, `windy ${windy.x} > calm ${calm.x}`);
});

test("clampDensity keeps density in 20-100", () => {
  assert.equal(clampDensity(40), 40);
  assert.equal(clampDensity(1), 20);
  assert.equal(clampDensity(500), 100);
  assert.equal(clampDensity("abc"), 40);
  assert.equal(clampDensity(20), 20);
  assert.equal(clampDensity(100), 100);
});
