"use strict";

/**
 * Build-time minifier for the served frontend.
 *
 * Runs ONLY during the production image build (Dockerfile: `RUN npm run build`
 * after NODE_ENV=production is set). It minifies the public JS/CSS in place
 * inside the image, so the deployed service serves minified bundles only.
 *
 * The readable source stays in the repo for maintenance and is NEVER
 * committed minified - this script refuses to run unless NODE_ENV=production,
 * so a local `npm run build` cannot clobber your working copy.
 *
 * Targets: public/js/app.js, public/css/styles.css and the vendored
 * sileo/gooey-search-tabs JS + CSS. No sourcemaps are emitted.
 */
const fs = require("fs");
const path = require("path");
const { minify } = require("terser");
const CleanCSS = require("clean-css");

const ROOT = path.join(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");

const JS_FILES = [
  "js/app.js",
  "js/effects/particles.js",
  "js/effects/engine.js",
  "js/effects/controls.js",
  "js/file-upload-web/files.js",
  "js/file-upload-web/cloud.js",
  "js/file-upload-web/upload-client.js",
  "js/file-upload-web/upload-queue.js",
  "js/file-upload-web/file-upload-web.js",
  "vendor/sileo-toast.js",
  "vendor/gooey-search-tabs.js",
];

const CSS_FILES = [
  "css/styles.css",
  "css/file-upload-web.css",
  "css/effects.css",
  "vendor/sileo-toast.css",
  "vendor/gooey-search-tabs.css",
];

async function minifyJs(rel) {
  const file = path.join(PUBLIC_DIR, rel);
  const src = fs.readFileSync(file, "utf8");
  const out = await minify(src, { format: { comments: false } });
  if (out.error) throw new Error(`${rel}: ${out.error.message}`);
  fs.writeFileSync(file, out.code, "utf8");
  console.log(`[minify] ${rel}: ${src.length} -> ${out.code.length} bytes`);
}

function minifyCss(rel) {
  const file = path.join(PUBLIC_DIR, rel);
  const src = fs.readFileSync(file, "utf8");
  const out = new CleanCSS({ level: 2 }).minify(src);
  if (out.errors.length) throw new Error(`${rel}: ${out.errors.join("; ")}`);
  fs.writeFileSync(file, out.styles, "utf8");
  console.log(`[minify] ${rel}: ${src.length} -> ${out.styles.length} bytes`);
}

async function main() {
  if (process.env.NODE_ENV !== "production") {
    console.log("[minify] skipped: NODE_ENV is not production (source stays readable).");
    return;
  }
  for (const rel of JS_FILES) await minifyJs(rel);
  for (const rel of CSS_FILES) minifyCss(rel);
  console.log("[minify] done - served JS/CSS is minified, repo source untouched.");
}

main().catch((err) => {
  console.error("[minify] FAILED:", err.message);
  process.exit(1);
});
