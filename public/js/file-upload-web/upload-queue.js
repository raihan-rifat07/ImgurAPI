"use strict";

/**
 * The real uploader, independent of any animation — ported from
 * FileUploadWeb's useUploadQueue.ts to vanilla JS.
 *
 * Validates files, uploads them one at a time through the real XHR client,
 * keeps per-file progress in a Map (read by the visuals), lets you retry,
 * remove and cancel, and reports phase changes (empty / uploading /
 * attention / done) through onChange.
 */
(function (global) {
  var Files = global.FuwFiles;
  var Client = global.FuwUploadClient;

  function createQueue(onChange) {
    var items = [];
    var phase = "empty";
    var progress = new Map(); /* id -> fraction 0-1 (real XHR progress) */
    var results = new Map(); /* id -> server upload record */
    var aborts = new Map(); /* id -> AbortController */
    var nextId = 0;
    var batch = 0;
    var lastGetTitle = null; /* title getter remembered across pump() calls */

    function emit() { if (onChange) onChange(items.slice(), phase, progress); }
    function setPhase(p) { phase = p; emit(); }
    function patch(id, change) {
      items = items.map(function (it) { return it.id === id ? Object.assign({}, it, change) : it; });
      emit();
    }

    function settle() {
      if (items.some(function (i) { return i.status === "queued" || i.status === "uploading"; })) return;
      var valid = items.filter(function (i) { return i.status !== "rejected"; });
      if (!valid.length) { setPhase(items.length ? "attention" : "empty"); return; }
      if (valid.some(function (i) { return i.status === "failed"; })) { setPhase("attention"); return; }
      setPhase("done");
    }

    function pump(getTitle) {
      getTitle = getTitle || lastGetTitle;
      if (getTitle) lastGetTitle = getTitle;
      if (items.some(function (i) { return i.status === "uploading"; })) return;
      var next = null;
      for (var k = 0; k < items.length; k++) {
        if (items[k].status === "queued") { next = items[k]; break; }
      }
      if (!next) return settle();
      setPhase("uploading");
      var ctrl = new AbortController();
      aborts.set(next.id, ctrl);
      progress.set(next.id, 0);
      patch(next.id, { status: "uploading", error: undefined });
      var b = batch;
      var item = next;
      Client.uploadFile(item.info.file, {
        title: getTitle ? getTitle() : undefined,
        signal: ctrl.signal,
        onProgress: function (p) { progress.set(item.id, p); emit(); },
      }).then(function (record) {
        if (b !== batch) return;
        aborts.delete(item.id);
        progress.set(item.id, 1);
        results.set(item.id, record);
        patch(item.id, { status: "done" });
        pump(getTitle);
      }, function (err) {
        if (b !== batch) return;
        aborts.delete(item.id);
        if (err && err.code === "aborted") return;
        patch(item.id, { status: "failed", error: err instanceof Error ? err.message : "Upload failed" });
        pump(getTitle);
      });
    }

    /* Validate and queue files; returns the new items (rejected ones included). */
    function add(fileInfos, getTitle) {
      if (phase === "done") reset();
      var fresh = [];
      fileInfos.forEach(function (info) {
        if (items.some(function (e) { return e.info.name === info.name && e.info.size === info.size && e.status !== "rejected"; })) return;
        var id = "f" + (++nextId);
        var tooBig = info.size > Files.MAX_BYTES;
        var unsupported = info.kind === "other";
        var error = tooBig
          ? "Too large · " + (info.size / 1048576).toFixed(0) + " MB (max 50 MB)"
          : unsupported ? "This file type isn't supported" : undefined;
        fresh.push({ id: id, info: info, status: error ? "rejected" : "queued", error: error, slot: items.length + fresh.length });
      });
      if (!fresh.length) return fresh;
      items = items.concat(fresh);
      emit();
      pump(getTitle);
      if (!fresh.some(function (f) { return f.status === "queued"; })) settle();
      return fresh;
    }

    function retry(id, getTitle) {
      var target = null;
      for (var k = 0; k < items.length; k++) {
        if (items[k].status === "failed" && (!id || items[k].id === id)) { target = items[k]; break; }
      }
      if (!target) return;
      patch(target.id, { status: "queued", error: undefined });
      setPhase("uploading");
      pump(getTitle);
    }

    function remove(id) {
      var ctrl = aborts.get(id);
      if (ctrl) ctrl.abort();
      aborts.delete(id);
      progress.delete(id);
      results.delete(id);
      var item = null;
      items.forEach(function (i) { if (i.id === id) item = i; });
      if (item && item.info.thumb && item.info.thumb.indexOf("blob:") === 0) URL.revokeObjectURL(item.info.thumb);
      items = items.filter(function (i) { return i.id !== id; });
      if (!items.length) { setPhase("empty"); return; }
      emit();
      pump();
    }

    function reset() {
      batch++;
      aborts.forEach(function (c) { c.abort(); });
      aborts.clear();
      progress.clear();
      results.clear();
      items.forEach(function (i) {
        if (i.info.thumb && i.info.thumb.indexOf("blob:") === 0) URL.revokeObjectURL(i.info.thumb);
      });
      items = [];
      setPhase("empty");
    }

    /* Total progress across the batch (0-1), from real per-file fractions. */
    function totalProgress() {
      var valid = items.filter(function (i) { return i.status !== "rejected"; });
      if (!valid.length) return 0;
      var doneBytes = 0;
      var totalBytes = 0;
      valid.forEach(function (i) {
        totalBytes += i.info.size;
        doneBytes += i.info.size * (progress.get(i.id) || 0);
      });
      return totalBytes ? doneBytes / totalBytes : 0;
    }

    return {
      add: add, retry: retry, remove: remove, reset: reset,
      getItems: function () { return items.slice(); },
      getPhase: function () { return phase; },
      getProgress: function () { return progress; },
      getResult: function (id) { return results.get(id); },
      totalProgress: totalProgress,
    };
  }

  global.FuwUploadQueue = { createQueue: createQueue };
})(window);
