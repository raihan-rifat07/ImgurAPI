/**
 * effects/controls.js — header gear menu for the canvas effects.
 *
 * Original, zero-dependency code written for ImgurAPI. Wires the gear
 * button in the nav to a small popover (Off / Sakura / Snow + density
 * slider), persists the choice in localStorage, and drives the engine.
 * Default is OFF. Uses the project's own --accent for the active state.
 */

"use strict";

(function () {
  const STORAGE_KEY = "imgur_api_effects_v1";
  const DEFAULTS = { effect: "off", density: 40 };

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      const effect = parsed.effect === "sakura" || parsed.effect === "snow" ? parsed.effect : "off";
      const density = typeof window.clampDensity === "function"
        ? window.clampDensity(parsed.density)
        : Math.min(100, Math.max(20, Math.round(Number(parsed.density) || 40)));
      return { effect, density };
    } catch (e) {
      return { ...DEFAULTS };
    }
  }

  function saveSettings(s) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch (e) { /* storage unavailable (private mode) — effects still work for the session */ }
  }

  function init() {
    const canvas = document.getElementById("effectsCanvas");
    const btn = document.getElementById("effectsBtn");
    const pop = document.getElementById("effectsPopover");
    if (!canvas || !btn || !pop || typeof window.ImgurEffectsEngine !== "function") return;

    const settings = loadSettings();
    const engine = new window.ImgurEffectsEngine(canvas);
    const reduced = engine.reducedMotion;

    const densityInput = document.getElementById("effectsDensity");
    const densityValue = document.getElementById("effectsDensityValue");
    const radios = Array.from(pop.querySelectorAll('input[name="effectsChoice"]'));

    function syncUI() {
      radios.forEach((r) => { r.checked = r.value === settings.effect; });
      densityInput.value = String(settings.density);
      densityValue.textContent = String(settings.density);
      btn.classList.toggle("active", settings.effect !== "off");
      btn.title = settings.effect === "off"
        ? "Effects: off"
        : `Effects: ${settings.effect} (${settings.density})`;
    }

    function apply() {
      saveSettings(settings);
      engine.setDensity(settings.density);
      engine.setEffect(settings.effect);
      syncUI();
    }

    radios.forEach((r) => {
      r.addEventListener("change", () => {
        settings.effect = r.value;
        apply();
      });
    });

    densityInput.addEventListener("input", () => {
      settings.density = Number(densityInput.value);
      densityValue.textContent = densityInput.value;
      apply();
    });

    // Popover open/close.
    function closePopover() {
      pop.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    }
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = pop.hidden;
      pop.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (e) => {
      if (!pop.hidden && !pop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
        closePopover();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePopover();
    });

    if (reduced) {
      const note = document.getElementById("effectsReducedNote");
      if (note) note.hidden = false;
    }

    apply();
    // Test / automation hook: lets a headless check drive the effect
    // without clicking through the menu.
    window.__imgurEffects = {
      engine,
      settings,
      set: (effect, density) => {
        settings.effect = effect;
        if (density != null) settings.density = density;
        apply();
      },
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
