"use strict";

/**
 * Real upload client — replaces FileUploadWeb's MOCK lib/upload.ts.
 *
 * POSTs the file to the project's own endpoint (POST /api/v1/upload/file)
 * with XMLHttpRequest so upload.onprogress reports REAL bytes sent. No
 * fixed timing, no fake URL: the returned link comes from the server.
 */
(function (global) {
  function UploadError(message, code) {
    var err = new Error(message);
    err.name = "UploadError";
    err.code = code; /* connection_lost | aborted | validation | server */
    return err;
  }

  /**
   * Upload one file. onProgress receives the real fraction (0-1) from the
   * browser's upload progress events. Resolves with the server's upload
   * record ({ id, link, delete_hash, ... }). Aborts via the AbortSignal.
   */
  function uploadFile(file, opts) {
    opts = opts || {};
    var onProgress = opts.onProgress || function () {};
    var signal = opts.signal;
    var title = opts.title;

    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      var done = false;

      function fail(err) {
        if (done) return;
        done = true;
        reject(err);
      }

      if (signal) {
        if (signal.aborted) return fail(UploadError("Upload cancelled", "aborted"));
        signal.addEventListener("abort", function () {
          xhr.abort();
          fail(UploadError("Upload cancelled", "aborted"));
        }, { once: true });
      }

      xhr.open("POST", "/api/v1/upload/file", true);

      xhr.upload.onprogress = function (e) {
        if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
      };

      xhr.onload = function () {
        var body = null;
        try { body = JSON.parse(xhr.responseText || "null"); } catch (e) { /* fall through */ }
        if (xhr.status >= 200 && xhr.status < 300 && body && body.success) {
          onProgress(1);
          resolve(body.data);
          return;
        }
        var message = (body && body.error && body.error.message) || "Upload failed";
        if (xhr.status === 413) message = "File is too large for this instance";
        fail(UploadError(message, xhr.status === 400 ? "validation" : "server"));
      };

      xhr.onerror = function () { fail(UploadError("Connection lost", "connection_lost")); };
      xhr.ontimeout = function () { fail(UploadError("Connection lost", "connection_lost")); };

      var form = new FormData();
      form.append("file", file);
      if (title) form.append("title", title);
      xhr.send(form);
    });
  }

  global.FuwUploadClient = { uploadFile: uploadFile, UploadError: UploadError };
})(window);
