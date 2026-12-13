/**
 * effects/engine.js — canvas animation loop for the effects engine.
 *
 * Original, zero-dependency code written for ImgurAPI. Owns the
 * <canvas>, the requestAnimationFrame loop, resizing (with
 * devicePixelRatio), pausing when the tab is hidden, and respecting
 * prefers-reduced-motion. The particle math lives in particles.js.
 *
 * One effect runs at a time: "off" | "sakura" | "snow".
 */

"use strict";

/* global createParticle, updateParticle, drawParticle, clampDensity */

(function () {
  // particles.js is a plain script (not a module) in the browser, so its
  // helpers live on the global scope; in Node they are required instead.
  const P = typeof module !== "undefined" && module.exports
    ? require("./particles.js")
    : { createParticle, updateParticle, drawParticle, clampDensity };

  function prefersReducedMotion() {
    return typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  class EffectsEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.effect = "off";
      this.density = 40;
      this.particles = [];
      this.wind = 0.02; // gentle global drift, px/ms
      this.rafId = 0;
      this.lastTs = 0;
      this.running = false;
      this.reducedMotion = prefersReducedMotion();
      this._onResize = () => this.resize();
      this._onVisibility = () => {
        if (document.hidden) this.pause();
        else if (this.effect !== "off" && !this.reducedMotion) this.resume();
      };
      window.addEventListener("resize", this._onResize);
      document.addEventListener("visibilitychange", this._onVisibility);
      this.resize();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.width = w;
      this.height = h;
      // Re-seed so a resize never leaves a half-empty sky.
      if (this.effect !== "off") this.seed();
    }

    seed() {
      this.particles = [];
      for (let i = 0; i < this.density; i++) {
        this.particles.push(P.createParticle(this.effect, this.width, this.height, true));
      }
    }

    /** Switch effect. "off" stops the loop and clears the canvas. */
    setEffect(effect) {
      if (effect !== "sakura" && effect !== "snow") effect = "off";
      this.effect = effect;
      if (effect === "off" || this.reducedMotion) {
        this.pause();
        this.clear();
        return;
      }
      this.seed();
      this.resume();
    }

    /** Density: particle count, clamped to 20-100. */
    setDensity(n) {
      this.density = P.clampDensity(n);
      if (this.effect !== "off" && !this.reducedMotion) this.seed();
      return this.density;
    }

    clear() {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }

    resume() {
      if (this.running || this.effect === "off" || this.reducedMotion) return;
      this.running = true;
      this.lastTs = performance.now();
      const tick = (ts) => {
        if (!this.running) return;
        const dt = Math.min(ts - this.lastTs, 50); // clamp tab-switch jumps
        this.lastTs = ts;
        this.clear();
        for (const p of this.particles) {
          P.updateParticle(p, dt, this.wind, ts, this.width, this.height);
          P.drawParticle(this.ctx, p);
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    pause() {
      this.running = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    destroy() {
      this.pause();
      window.removeEventListener("resize", this._onResize);
      document.removeEventListener("visibilitychange", this._onVisibility);
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { EffectsEngine, prefersReducedMotion };
  } else {
    window.ImgurEffectsEngine = EffectsEngine;
  }
})();
