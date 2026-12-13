"use strict";

/**
 * The glossy cloud, ported from FileUploadWeb's Cloud.tsx.
 *
 * Pearl body with an accent liquid that rises inside it (clipped by the
 * outline). The glyph is drawn twice — accent above the liquid, white below
 * it — so it always reads. On success the liquid turns green and the arrow
 * swaps for a drawn-on check.
 *
 * Everything that moves is reached through data-part attributes and set
 * imperatively by setCloudState(): liquid y, the glyph clip rects and the
 * arrow/check visibility. No animation library — plain CSS transitions.
 */
(function (global) {
  /* Cloud outline: three overlapping circles on a flat base (bottom = 110). */
  var CLOUD_W = 170;
  var CLOUD_H = 112;
  var CLOUD_PATH = "M42 110 A30 30 0 1 1 42.05 50 A42 42 0 0 1 124.79 42.01 A34 34 0 0 1 124 110 Z";
  var CLOUD_RIM = "M12 80 A30 30 0 0 1 42.05 50 A42 42 0 0 1 124.79 42.01 A34 34 0 0 1 158 76";
  var ARROW_SHAFT = "M85 85 L85 50";
  var ARROW_HEAD = "M71.5 63 L85 49.5 L98.5 63";
  var CHECK = "M68.5 68 L80 79.5 L102 56.5";

  /* Liquid surface height (cloud-local y) for a fill of 0-1. */
  var CLOUD_BOTTOM = 110;
  var CLOUD_TOP = 10;
  function liquidY(fill) {
    return CLOUD_BOTTOM + 3 - fill * (CLOUD_BOTTOM - CLOUD_TOP + 9);
  }

  function glyph(cls, stroke) {
    return (
      '<g class="' + cls + '" fill="none" stroke="' + stroke + '" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round">' +
        '<path data-part="arrow" class="fuw__arrow" d="' + ARROW_SHAFT + '" />' +
        '<path data-part="arrow" class="fuw__arrow" d="' + ARROW_HEAD + '" />' +
        '<path data-part="check" class="fuw__check" d="' + CHECK + '" pathLength="1" />' +
      "</g>"
    );
  }

  function markup(uid) {
    var id = function (s) { return uid + "-" + s; };
    var url = function (s) { return "url(#" + id(s) + ")"; };
    var y0 = liquidY(0);
    return (
      '<svg width="' + CLOUD_W + '" height="' + CLOUD_H + '" viewBox="0 0 ' + CLOUD_W + " " + CLOUD_H + '" overflow="visible" aria-hidden="true" style="display:block">' +
        "<defs>" +
          '<clipPath id="' + id("clip") + '"><path d="' + CLOUD_PATH + '" /></clipPath>' +
          '<clipPath id="' + id("above") + '"><rect data-part="glyph-above" x="-10" y="-10" width="' + (CLOUD_W + 20) + '" height="' + (y0 + 10) + '" /></clipPath>' +
          '<clipPath id="' + id("below") + '"><rect data-part="glyph-below" x="-10" y="' + y0 + '" width="' + (CLOUD_W + 20) + '" height="140" /></clipPath>' +
          '<linearGradient id="' + id("body") + '" x1="0" y1="0" x2="0.25" y2="1">' +
            '<stop offset="0" style="stop-color:var(--fuw-cloud-top)" />' +
            '<stop offset="0.55" style="stop-color:var(--fuw-cloud-mid)" />' +
            '<stop offset="1" style="stop-color:var(--fuw-cloud-bottom)" />' +
          "</linearGradient>" +
          '<linearGradient id="' + id("liquid") + '" x1="0" y1="8" x2="0" y2="' + CLOUD_H + '" gradientUnits="userSpaceOnUse">' +
            '<stop offset="0" style="stop-color:var(--fuw-liq-top)" />' +
            '<stop offset="0.5" style="stop-color:var(--fuw-liq)" />' +
            '<stop offset="1" style="stop-color:var(--fuw-liq-bottom)" />' +
          "</linearGradient>" +
          '<radialGradient id="' + id("shade") + '" cx="0.36" cy="0.18" r="1.02">' +
            '<stop offset="0.42" stop-color="#0a1446" stop-opacity="0" />' +
            '<stop offset="1" stop-color="#0a1446" stop-opacity="0.34" />' +
          "</radialGradient>" +
          '<linearGradient id="' + id("sheen") + '" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#ffffff" stop-opacity="0.78" />' +
            '<stop offset="1" stop-color="#ffffff" stop-opacity="0" />' +
          "</linearGradient>" +
          '<radialGradient id="' + id("spec") + '">' +
            '<stop offset="0" stop-color="#ffffff" stop-opacity="0.95" />' +
            '<stop offset="1" stop-color="#ffffff" stop-opacity="0" />' +
          "</radialGradient>" +
          '<linearGradient id="' + id("rim") + '" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#ffffff" stop-opacity="1" />' +
            '<stop offset="0.75" stop-color="#ffffff" stop-opacity="0" />' +
          "</linearGradient>" +
          '<filter id="' + id("soft") + '" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" /></filter>' +
        "</defs>" +
        '<g clip-path="' + url("clip") + '">' +
          '<rect x="-6" y="-6" width="' + (CLOUD_W + 12) + '" height="' + (CLOUD_H + 12) + '" fill="' + url("body") + '" />' +
          '<rect data-part="liquid-body" class="fuw__liquid-body" x="-6" y="' + y0 + '" width="' + (CLOUD_W + 12) + '" height="' + (CLOUD_H + 12) + '" fill="' + url("liquid") + '" />' +
          '<line data-part="liquid-line" class="fuw__liquid-line" x1="-6" y1="' + y0 + '" x2="' + (CLOUD_W + 6) + '" y2="' + y0 + '" stroke="#ffffff" stroke-opacity="0.7" stroke-width="1.6" />' +
          '<rect x="-6" y="-6" width="' + (CLOUD_W + 12) + '" height="' + (CLOUD_H + 12) + '" fill="' + url("shade") + '" />' +
          '<path d="' + CLOUD_PATH + '" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="7" filter="' + url("soft") + '" />' +
          '<ellipse cx="86" cy="114" rx="64" ry="12" fill="#ffffff" opacity="0.45" filter="' + url("soft") + '" />' +
          '<ellipse cx="82" cy="26" rx="60" ry="23" fill="' + url("sheen") + '" opacity="0.85" />' +
          '<ellipse cx="60" cy="33" rx="30" ry="12" fill="' + url("spec") + '" opacity="0.9" filter="' + url("soft") + '" transform="rotate(-16 60 33)" />' +
          '<ellipse cx="51" cy="32" rx="10.5" ry="4.6" fill="#ffffff" opacity="0.95" transform="rotate(-26 51 32)" />' +
          '<ellipse cx="129" cy="57" rx="9" ry="3.8" fill="#ffffff" opacity="0.6" transform="rotate(30 129 57)" />' +
        "</g>" +
        '<path d="' + CLOUD_PATH + '" fill="none" stroke="#141c50" stroke-opacity="0.09" stroke-width="1" />' +
        '<path d="' + CLOUD_RIM + '" fill="none" stroke="' + url("rim") + '" stroke-width="2.2" stroke-linecap="round" transform="translate(0 1)" />' +
        '<g data-part="glyph">' +
          '<g clip-path="' + url("above") + '">' + glyph("", "var(--accent)") + "</g>" +
          '<g clip-path="' + url("below") + '">' + glyph("fuw__glyph-white", "#ffffff") + "</g>" +
        "</g>" +
      "</svg>"
    );
  }

  /* Move the liquid to `fill` (0-1) and split the glyph at the surface. */
  function setCloudState(root, fill) {
    var y = liquidY(Math.max(0, Math.min(1, fill)));
    var body = root.querySelector('[data-part="liquid-body"]');
    var line = root.querySelector('[data-part="liquid-line"]');
    var above = root.querySelector('[data-part="glyph-above"]');
    var below = root.querySelector('[data-part="glyph-below"]');
    if (body) { body.setAttribute("y", y); body.setAttribute("height", CLOUD_H + 12 - y); }
    if (line) { line.setAttribute("y1", y); line.setAttribute("y2", y); }
    if (above) above.setAttribute("height", y + 10);
    if (below) below.setAttribute("y", y);
  }

  global.FuwCloud = { markup: markup, setCloudState: setCloudState, liquidY: liquidY };
})(window);
