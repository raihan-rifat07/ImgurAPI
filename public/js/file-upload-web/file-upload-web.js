"use strict";

/**
 * FileUploadWeb dropzone, ported to vanilla JS for ImgurAPI.
 *
 * Structure mirrors the React original (FileUpload.tsx + Well.tsx +
 * parts.tsx), without React, GSAP or Motion:
 *
 *   header  — title / subtitle that follow the queue phase
 *   well    — the cloud dropzone; the liquid inside the cloud rises with
 *             REAL total upload progress, turns green + shows a check on done
 *   queue   — one row per file: mini tile, name, live "x of y MB" + %,
 *             retry on failure, remove
 *   pill    — footer button: Browse files / Uploading n of m (accent fill)
 *             / n failed · Retry / Done
 *
 * Uploads go through the real XHR client (upload-client.js) to
 * POST /api/v1/upload/file — never the mock uploader.
 */
(function (global) {
  var Files = global.FuwFiles;
  var Cloud = global.FuwCloud;
  var Queue = global.FuwUploadQueue;

  /* Tile stack spots inside the well (well coordinates, from layout.ts). */
  var STACK = [
    { x: 166, y: 204, rotation: -2 },
    { x: 181, y: 207, rotation: 8 },
    { x: 151, y: 209, rotation: -9 },
    { x: 172, y: 211, rotation: 4 },
    { x: 160, y: 212, rotation: -5 },
  ];
  var WELL_W = 332;
  var WELL_H = 256;

  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  /* ---- file tiles (from parts.tsx FileTile, 64x82) ---- */
  function tileHTML(info) {
    var ext = Files.extOf(info.name);
    if (info.kind === "image" && info.thumb) {
      return '<div class="fuw__tile fuw__tile--image"><img src="' + esc(info.thumb) + '" alt="" draggable="false">' +
        '<span class="fuw__ext fuw__ext--glass">' + esc(ext) + "</span></div>";
    }
    if (info.kind === "video") {
      return '<div class="fuw__tile fuw__tile--video">' +
        (info.thumb ? '<img src="' + esc(info.thumb) + '" alt="" draggable="false">' : "") +
        '<span class="fuw__tile-play"><i class="bi bi-play-fill"></i></span>' +
        '<span class="fuw__ext fuw__ext--glass">' + esc(ext) + "</span></div>";
    }
    /* Documents: white page, folded corner, label and lines of text. */
    var tag = info.kind === "pdf" ? "#F2453D" : "#6B7280";
    return '<div class="fuw__tile">' +
      '<div style="position:absolute;inset-inline:9px;top:12px;display:flex;flex-direction:column;gap:4px">' +
        '<span style="height:4px;width:30px;border-radius:99px;background:#2b2d3a;opacity:.85"></span>' +
        '<span style="height:3px;width:40px;border-radius:99px;background:#c9ccd6"></span>' +
        '<span style="height:3px;width:36px;border-radius:99px;background:#c9ccd6"></span>' +
        '<span style="margin-top:2px;display:flex;height:16px;align-items:flex-end;gap:3px">' +
          [7, 12, 9, 15, 11].map(function (h, i) {
            return '<span style="width:5px;border-radius:1.5px;height:' + h + 'px;background:' + (i === 3 ? tag : tag + "47") + '"></span>';
          }).join("") +
        "</span>" +
        '<span style="height:3px;width:38px;border-radius:99px;background:#dcdee6"></span>' +
      "</div>" +
      '<span class="fuw__fold"></span>' +
      '<span class="fuw__ext" style="background:linear-gradient(180deg,' + tag + "d9," + tag + ')">' + esc(ext) + "</span></div>";
  }

  function miniTileHTML(info) {
    return '<div class="fuw__mini">' + tileHTML(info) + "</div>";
  }

  function mount(el, opts) {
    opts = opts || {};
    var uid = "fuw-" + Math.random().toString(36).slice(2, 8);
    var getTitle = opts.getTitle || function () { return undefined; };
    var onUploaded = opts.onUploaded || function () {};
    var reported = {}; /* item id -> true once its server record was reported */

    var queue = Queue.createQueue(onChange);

    el.classList.add("fuw");
    el.innerHTML =
      '<div class="fuw__head">' +
        '<div style="min-width:0;flex:1">' +
          '<div class="fuw__display fuw__title" data-part="title">Upload files</div>' +
          '<div class="fuw__subtitle" data-part="subtitle">' + esc(Files.LIMIT_LABEL) + "</div>" +
        "</div>" +
        '<div class="fuw__glass fuw__badge"><i class="bi bi-shield-check"></i>Self-hosted</div>' +
      "</div>" +
      '<div class="fuw__well" data-part="well" role="button" tabindex="0" aria-label="Drop files here, or press Enter to browse">' +
        '<svg class="fuw__ring" aria-hidden="true"><rect x="1.5" y="1.5" rx="24.5" /></svg>' +
        '<div class="fuw__inner">' +
          '<div class="fuw__cloud-shadow" aria-hidden="true"></div>' +
          '<div class="fuw__tray" data-part="tray" aria-hidden="true"></div>' +
          '<div class="fuw__cloud" data-part="cloud">' + Cloud.markup(uid) + "</div>" +
          '<div class="fuw__hint" data-part="hint">' +
            '<div class="fuw__display fuw__hint-title" data-part="hint-title">Drag &amp; drop files here</div>' +
            '<div class="fuw__hint-sub">or <button type="button" class="fuw__browse" data-part="browse">browse</button> from your device</div>' +
          "</div>" +
        "</div>" +
      "</div>" +
      '<div class="fuw__queue"><div class="fuw__rows" data-part="rows"></div></div>' +
      '<button type="button" class="fuw__pill" data-part="pill" data-mode="idle" aria-label="Browse files">' +
        '<span class="fuw__pill-fill" data-part="pill-fill"><span class="fuw__pill-label" data-part="pill-label-fill"></span></span>' +
        '<span class="fuw__pill-label" data-part="pill-label"></span>' +
      "</button>" +
      '<input type="file" multiple accept="' + Files.ACCEPT + '" hidden data-part="input">' +
      '<div class="fuw__sr" aria-live="polite" data-part="announce"></div>';

    var well = el.querySelector('[data-part="well"]');
    var cloud = el.querySelector('[data-part="cloud"]');
    var tray = el.querySelector('[data-part="tray"]');
    var hint = el.querySelector('[data-part="hint"]');
    var hintTitle = el.querySelector('[data-part="hint-title"]');
    var rowsEl = el.querySelector('[data-part="rows"]');
    var pill = el.querySelector('[data-part="pill"]');
    var pillFill = el.querySelector('[data-part="pill-fill"]');
    var pillLabel = el.querySelector('[data-part="pill-label"]');
    var pillLabelFill = el.querySelector('[data-part="pill-label-fill"]');
    var input = el.querySelector('[data-part="input"]');
    var titleEl = el.querySelector('[data-part="title"]');
    var subtitleEl = el.querySelector('[data-part="subtitle"]');
    var announceEl = el.querySelector('[data-part="announce"]');

    var lastSig = null;
    var dragDepth = 0;

    function browse() { input.click(); }

    function addFiles(fileList) {
      var files = Array.prototype.slice.call(fileList || []);
      if (!files.length) return;
      var room = Files.MAX_FILES - queue.getItems().filter(function (i) { return i.status !== "rejected"; }).length;
      if (room <= 0) { announceEl.textContent = "Only " + Files.MAX_FILES + " files at a time"; return; }
      if (files.length > room) announceEl.textContent = "Only " + Files.MAX_FILES + " files at a time — first " + room + " added";
      queue.add(files.slice(0, room).map(Files.fromFile), getTitle);
    }

    /* ---- drag & drop ---- */
    well.addEventListener("dragenter", function (e) { e.preventDefault(); dragDepth++; well.classList.add("is-dragover"); hintTitle.textContent = "Release to upload"; });
    well.addEventListener("dragover", function (e) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
    well.addEventListener("dragleave", function () {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) { well.classList.remove("is-dragover"); hintTitle.textContent = "Drag & drop files here"; }
    });
    well.addEventListener("drop", function (e) {
      e.preventDefault();
      dragDepth = 0;
      well.classList.remove("is-dragover");
      hintTitle.textContent = "Drag & drop files here";
      addFiles(e.dataTransfer.files);
    });
    well.addEventListener("click", function (e) {
      if (e.target.closest("[data-part='browse']")) return;
      browse();
    });
    well.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); browse(); }
    });
    el.querySelector('[data-part="browse"]').addEventListener("click", function (e) { e.stopPropagation(); browse(); });
    input.addEventListener("change", function () { addFiles(input.files); input.value = ""; });

    /* ---- status pill ---- */
    pill.addEventListener("click", function () {
      var mode = pill.dataset.mode;
      if (mode === "idle") browse();
      else if (mode === "attention") queue.retry(undefined, getTitle);
      else if (mode === "done") queue.reset();
    });

    /* ---- rendering ---- */
    function rowView(item) {
      if (item.status === "rejected") return "rejected";
      if (item.status === "failed") return "failed";
      if (item.status === "done") return "done";
      if (item.status === "uploading") return "uploading";
      return "waiting";
    }

    function rowMeta(item, view) {
      var size = Files.formatSize(item.info.size);
      if (view === "waiting") return esc(size) + " · Up next";
      if (view === "uploading") return '<span data-row-meta="' + item.id + '">0 of ' + esc(size) + "</span>";
      if (view === "done") return esc(size) + " · Uploaded";
      if (view === "failed") return '<span class="fuw__row-meta--bad">' + esc(item.error || "Connection lost") + " · tap Retry</span>";
      return '<span class="fuw__row-meta--bad">' + esc(item.error || "Not allowed") + "</span>";
    }

    function rowSide(item, view) {
      if (view === "uploading") return '<span class="fuw__row-pct" data-row-pct="' + item.id + '">0%</span>';
      if (view === "done") return '<span class="fuw__row-done"><i class="bi bi-check-lg"></i></span>';
      if (view === "failed") return '<button type="button" class="fuw__row-btn" data-retry="' + item.id + '"><i class="bi bi-arrow-repeat"></i>Retry</button>';
      if (view === "waiting") return '<button type="button" class="fuw__icon-btn" data-remove="' + item.id + '" aria-label="Remove ' + esc(item.info.name) + '"><i class="bi bi-x-lg"></i></button>';
      return '<button type="button" class="fuw__icon-btn fuw__icon-btn--bad" data-remove="' + item.id + '" aria-label="Remove ' + esc(item.info.name) + '"><i class="bi bi-exclamation-circle"></i></button>';
    }

    function emptyHTML() {
      return '<div class="fuw__empty">' +
        '<div class="fuw__empty-tiles">' + miniTileHTML({ name: "photo.pdf", kind: "pdf" }) + miniTileHTML({ name: "clip.mp4", kind: "video" }) + "</div>" +
        '<div class="fuw__empty-title">Photos and videos</div>' +
        '<div class="fuw__empty-sub">Up to 50 MB each · <b>' + Files.MAX_FILES + " files</b> at a time</div>" +
      "</div>";
    }

    /* Rebuild rows only when the item set / statuses change; progress ticks
       update the existing nodes in place (updateProgress). */
    function renderRows(items) {
      var sig = items.map(function (i) { return i.id + ":" + i.status + ":" + (i.error || ""); }).join("|");
      if (sig === lastSig) return;
      lastSig = sig;
      if (!items.length) { rowsEl.innerHTML = emptyHTML(); return; }
      rowsEl.innerHTML = items.map(function (item, i) {
        var view = rowView(item);
        return '<div class="fuw__row" data-row="' + item.id + '" data-view="' + view + '" style="animation-delay:' + Math.min(i * 70, 350) + 'ms">' +
          miniTileHTML(item.info) +
          '<div class="fuw__row-body">' +
            '<div class="fuw__row-name">' + esc(item.info.name) + "</div>" +
            '<div class="fuw__row-meta">' + rowMeta(item, view) + "</div>" +
          "</div>" +
          '<div class="fuw__row-side">' + rowSide(item, view) + "</div>" +
        "</div>";
      }).join("");
    }

    rowsEl.addEventListener("click", function (e) {
      var retryBtn = e.target.closest("[data-retry]");
      if (retryBtn) { queue.retry(retryBtn.dataset.retry, getTitle); return; }
      var removeBtn = e.target.closest("[data-remove]");
      if (removeBtn) queue.remove(removeBtn.dataset.remove);
    });

    /* Tiles stacked on the tray under the cloud's mouth. */
    function renderTray(items) {
      var stack = items.filter(function (i) { return i.status === "queued" || i.status === "uploading" || i.status === "failed"; });
      tray.innerHTML = stack.slice(0, 5).map(function (item) {
        var spot = STACK[Math.min(item.slot, STACK.length - 1)];
        return '<div class="fuw__tray-tile" style="left:' + (spot.x - 32) + "px;top:" + (spot.y - 41) + "px;transform:rotate(" + spot.rotation + 'deg)">' +
          tileHTML(item.info) +
          (item.status === "failed" ? '<span class="fuw__tile-alert"><i class="bi bi-exclamation-lg"></i></span>' : "") +
        "</div>";
      }).join("");
    }

    function pillContent(mode, label, pct) {
      var icon = mode === "idle" ? '<i class="bi bi-folder-symlink"></i>' : mode === "done" ? '<i class="bi bi-check-lg"></i>' : "";
      var text = '<span class="fuw__pill-label-text">' + icon + esc(label) + "</span>";
      var right = mode === "uploading" ? '<span class="fuw__pill-pct" data-part="pill-pct">' + pct + "%</span>"
        : mode === "attention" ? '<span class="fuw__pill-label-text"><i class="bi bi-arrow-repeat"></i>Retry</span>' : "";
      return { text: text, right: right };
    }

    function onChange(items, phase, progress) {
      /* Header copy follows the phase (from useUploadFlow.ts). */
      var valid = items.filter(function (i) { return i.status !== "rejected"; });
      var failed = items.filter(function (i) { return i.status === "failed"; }).length;
      var rejected = items.filter(function (i) { return i.status === "rejected"; }).length;
      var bytes = valid.reduce(function (n, i) { return n + i.info.size; }, 0);
      var title = "Upload files";
      var subtitle = Files.LIMIT_LABEL;
      if (phase === "done") {
        title = rejected ? valid.length + " file" + (valid.length === 1 ? "" : "s") + " uploaded" : "All files uploaded";
        subtitle = rejected ? rejected + " skipped · over 50 MB" : valid.length + " · " + Files.formatSize(bytes) + " · just now";
      } else if (phase === "attention") {
        if (failed) { title = failed + " upload failed"; subtitle = "Check your connection and retry"; }
        else { title = "Nothing to upload"; subtitle = "Those files can't be uploaded"; }
      } else if (phase === "uploading") {
        title = "Uploading files";
        subtitle = valid.length + " · " + Files.formatSize(bytes);
      }
      titleEl.textContent = title;
      subtitleEl.textContent = subtitle;

      hint.hidden = items.length !== 0;
      renderRows(items);
      renderTray(items);

      /* Pill mode + label. The fill only grows while uploading. */
      var mode = phase === "uploading" ? "uploading" : phase === "done" ? "done" : phase === "attention" && failed ? "attention" : "idle";
      var label = mode === "idle" ? "Browse files" : mode === "done" ? "Done" : mode === "attention" ? failed + " failed" : "";
      if (mode === "uploading") {
        var inFlight = items.filter(function (i) { return i.status === "uploading" || i.status === "done"; }).length;
        label = "Uploading " + Math.max(1, inFlight) + " of " + valid.length;
      }
      var total = mode === "uploading" ? queue.totalProgress() : 0;
      var pct = Math.round(total * 100);
      var content = pillContent(mode, label, pct);
      pill.dataset.mode = mode;
      pill.disabled = mode === "uploading";
      pill.setAttribute("aria-label", label);
      pillLabel.innerHTML = content.text + content.right;
      pillLabelFill.innerHTML = content.text + content.right;
      pillLabelFill.style.width = pill.offsetWidth + "px";
      el.style.setProperty("--total", total);

      /* Cloud: liquid follows real total progress; done turns it green. */
      el.classList.toggle("is-done", phase === "done");
      Cloud.setCloudState(cloud, phase === "done" ? 1 : total);

      updateProgress(items, progress);

      /* Report each finished upload once, with its real server record. */
      items.forEach(function (item) {
        if (item.status === "done" && !reported[item.id]) {
          reported[item.id] = true;
          onUploaded(item, queue.getResult(item.id));
        }
      });
    }

    /* Per-frame progress: row wash, % and "x of y MB" — no DOM rebuild. */
    function updateProgress(items, progress) {
      items.forEach(function (item) {
        var row = rowsEl.querySelector('[data-row="' + item.id + '"]');
        if (!row) return;
        var p = progress.get(item.id) || 0;
        row.style.setProperty("--p", item.status === "uploading" || item.status === "done" ? p : 0);
        var pctEl = row.querySelector('[data-row-pct="' + item.id + '"]');
        if (pctEl) pctEl.textContent = Math.round(p * 100) + "%";
        var metaEl = row.querySelector('[data-row-meta="' + item.id + '"]');
        if (metaEl) metaEl.textContent = Files.formatSent(p, item.info.size);
      });
      var pillPct = pill.querySelector('[data-part="pill-pct"]');
      if (pillPct) pillPct.textContent = Math.round(queue.totalProgress() * 100) + "%";
    }

    onChange([], "empty", new Map());

    return {
      reset: function () { queue.reset(); },
      addFiles: addFiles,
    };
  }

  global.FileUploadWeb = { mount: mount };
})(window);
