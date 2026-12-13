"use strict";

/**
 * File info helpers — what the uploader needs to know about a file.
 * Ported from FileUploadWeb's files.ts; ImgurAPI only accepts images and
 * videos, so `other` (e.g. PDF) is rejected by the queue.
 */
(function (global) {
  var MB = 1024 * 1024;

  var ACCEPT = "image/*,video/*";
  var MAX_BYTES = 50 * 1024 * 1024; // matches the server's MAX_UPLOAD_MB default
  var MAX_FILES = 10;
  var LIMIT_LABEL = "PNG, JPG, GIF or MP4 · up to 50 MB";

  function kindOf(file) {
    if (file.type.indexOf("image/") === 0) return "image";
    if (file.type.indexOf("video/") === 0) return "video";
    return "other";
  }

  function fromFile(file) {
    var kind = kindOf(file);
    return {
      name: file.name,
      size: file.size,
      kind: kind,
      file: file,
      thumb: kind === "image" ? URL.createObjectURL(file) : undefined,
    };
  }

  function formatSize(bytes) {
    if (bytes >= MB) return (bytes / MB).toFixed(1) + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }

  /* "1.6 of 4.2 MB" while a file is going up. */
  function formatSent(fraction, bytes) {
    if (bytes >= MB) return ((bytes * fraction) / MB).toFixed(1) + " of " + (bytes / MB).toFixed(1) + " MB";
    return Math.round((bytes * fraction) / 1024) + " of " + Math.max(1, Math.round(bytes / 1024)) + " KB";
  }

  function extOf(name) {
    return (name.split(".").pop() || "").toUpperCase().slice(0, 4);
  }

  global.FuwFiles = { ACCEPT: ACCEPT, MAX_BYTES: MAX_BYTES, MAX_FILES: MAX_FILES, LIMIT_LABEL: LIMIT_LABEL, kindOf: kindOf, fromFile: fromFile, formatSize: formatSize, formatSent: formatSent, extOf: extOf };
})(window);
