/**
 * effects/particles.js — particle model for the canvas effects engine.
 *
 * Original, zero-dependency code written for ImgurAPI. No third-party
 * code, no npm packages. Pure functions: no DOM access here, so the
 * motion can be unit-tested in plain Node.
 *
 * Two kinds:
 *  - "sakura": pink petals that fall, sway side to side and tumble
 *    (rotate) as they fall.
 *  - "snow": soft white flakes that drift down with a gentle wobble.
 */

"use strict";

/* Clamp a number into [min, max]. */
function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/* Pick a random number in [min, max). `rand` defaults to Math.random so
 * tests can inject a deterministic source. */
function randRange(min, max, rand) {
  return min + (rand || Math.random)() * (max - min);
}

const SAKURA_COLORS = ["#f6a5c0", "#f9c2d4", "#ef7fa8", "#fbd9e6", "#f191b4"];
const SNOW_COLORS = ["#ffffff", "#f4f8ff", "#e8f1ff"];

/**
 * Create one particle of `kind` ("sakura" | "snow") for a viewport of
 * width `w` and height `h`. `startAnywhere` seeds the particle at a
 * random height so the first frame is already full instead of empty.
 */
function createParticle(kind, w, h, startAnywhere, rand) {
  const r = rand || Math.random;
  if (kind === "sakura") {
    return {
      kind: "sakura",
      x: randRange(-20, w + 20, r),
      y: startAnywhere ? randRange(-20, h, r) : randRange(-40, -10, r),
      size: randRange(7, 15, r),          // petal length in px
      fall: randRange(0.35, 1.05, r),     // px per ms (scaled by dt)
      swayAmp: randRange(14, 42, r),      // sideways sway amplitude px
      swaySpeed: randRange(0.0006, 0.0016, r), // sway phase speed /ms
      phase: randRange(0, Math.PI * 2, r),
      angle: randRange(0, Math.PI * 2, r),
      spin: randRange(-0.0012, 0.0012, r), // rotation /ms
      color: SAKURA_COLORS[Math.floor(r() * SAKURA_COLORS.length)],
      alpha: randRange(0.75, 1, r),
    };
  }
  // snow
  return {
    kind: "snow",
    x: randRange(-20, w + 20, r),
    y: startAnywhere ? randRange(-20, h, r) : randRange(-40, -10, r),
    size: randRange(1.6, 4.6, r),         // flake radius in px
    fall: randRange(0.25, 0.85, r),
    swayAmp: randRange(8, 26, r),
    swaySpeed: randRange(0.0004, 0.0012, r),
    phase: randRange(0, Math.PI * 2, r),
    angle: 0,
    spin: 0,
    color: SNOW_COLORS[Math.floor(r() * SNOW_COLORS.length)],
    alpha: randRange(0.6, 0.95, r),
  };
}

/**
 * Advance one particle by `dt` milliseconds. `wind` is a global
 * horizontal drift in px/ms (positive = blowing right). `t` is the
 * absolute clock in ms, used for the sway sine. Particles that fall
 * below the viewport wrap back to the top with a fresh x.
 */
function updateParticle(p, dt, wind, t, w, h) {
  p.phase += p.swaySpeed * dt;
  p.y += p.fall * dt;
  p.x += (Math.sin(p.phase) * p.swayAmp * 0.0016 + wind) * dt;
  p.angle += p.spin * dt;
  if (p.y > h + 24) {
    p.y = -24;
    p.x = randRange(-20, w + 20);
  }
  if (p.x > w + 24) p.x = -24;
  if (p.x < -24) p.x = w + 24;
}

/**
 * Draw one particle on `ctx`. Sakura is a small two-lobed petal drawn
 * with bezier curves; snow is a soft circle with a faint halo.
 */
function drawParticle(ctx, p) {
  ctx.save();
  ctx.globalAlpha = p.alpha;
  if (p.kind === "sakura") {
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.color;
    const s = p.size;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.55);
    ctx.bezierCurveTo(s * 0.62, -s * 0.55, s * 0.62, s * 0.35, 0, s * 0.55);
    ctx.bezierCurveTo(-s * 0.62, s * 0.35, -s * 0.62, -s * 0.55, 0, -s * 0.55);
    ctx.fill();
    // Petal notch at the tip.
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.moveTo(0, s * 0.55);
    ctx.lineTo(-s * 0.14, s * 0.28);
    ctx.lineTo(s * 0.14, s * 0.28);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = p.alpha * 0.35;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* Density is clamped to 20-100 particles, per the feature spec. */
function clampDensity(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 40;
  return Math.round(clamp(v, 20, 100));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { createParticle, updateParticle, drawParticle, clampDensity, clamp };
}
