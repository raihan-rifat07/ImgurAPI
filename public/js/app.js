(() => {
"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Theme ---------- */
const THEME_KEY = "imgur_api_theme_v1";
function applyTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  const btn = $("themeBtn");
  if (btn) btn.querySelector("i").className = "bi " + (t === "light" ? "bi-sun" : "bi-moon-stars");
}
applyTheme(localStorage.getItem(THEME_KEY) || "light");
$("themeBtn").onclick = () => {
  const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
  localStorage.setItem(THEME_KEY, next);
  applyTheme(next);
  toast(`Theme: ${next}`, next === "light" ? "bi-sun" : "bi-moon-stars");
};

/* ---------- Progress bar ---------- */
const progress = $("progress");
window.addEventListener("scroll", () => {
  const h = document.documentElement.scrollHeight - window.innerHeight;
  progress.style.width = (h > 0 ? (window.scrollY / h) * 100 : 0) + "%";
}, { passive: true });

/* ---------- Toasts ---------- */
function toast(msg, icon = "bi-info-circle", kind = "") {
  const el = document.createElement("div");
  el.className = "toast" + (kind ? ` ${kind}` : "");
  el.innerHTML = `<i class="bi ${icon}"></i><span>${esc(msg)}</span>`;
  $("toasts").appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, 2600);
}

/* ---------- Utils ---------- */
function formatBytes(n) {
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/* ---------- Health ---------- */
const statusPill = $("statusPill");
function checkHealth() {
  fetch("/api/v1/system/health")
    .then((r) => {
      if (!r.ok) throw new Error("unhealthy");
      statusPill.innerHTML = '<span class="dot"></span>online';
      statusPill.classList.add("online");
      statusPill.classList.remove("offline");
    })
    .catch(() => {
      statusPill.innerHTML = '<span class="dot"></span>offline';
      statusPill.classList.add("offline");
      statusPill.classList.remove("online");
    });
}
checkHealth();
setInterval(checkHealth, 30000);

/* ---------- Dropzone ---------- */
const dropzone = $("dropzone");
const dropzoneText = $("dropzoneText");
const fileInput = $("fileInput");
const fileSubmit = $("fileSubmit");
let selectedFile = null;

function selectFile(file) {
  if (!file) return;
  selectedFile = file;
  dropzone.classList.add("has-file");
  dropzoneText.textContent = `${file.name} · ${formatBytes(file.size)}`;
  fileSubmit.disabled = false;
}
fileInput.addEventListener("change", () => selectFile(fileInput.files[0]));
["dragenter", "dragover"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add("is-dragover"); }));
["dragleave", "drop"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove("is-dragover"); }));
dropzone.addEventListener("drop", (e) => { const f = e.dataTransfer.files?.[0]; if (f) selectFile(f); });

/* ---------- Media tag ---------- */
function mediaTag(item) {
  const src = esc(item.link);
  return item.media_type === "video"
    ? `<video src="${src}" controls muted playsinline></video>`
    : `<img src="${src}" alt="" loading="lazy">`;
}

/* ---------- Inline result ---------- */
const resultSection = $("resultSection");
const resultBody = $("resultBody");
const resultSub = $("resultSub");

function showResult(item) {
  const dest = item.destination === "imgur" ? "imgur" : "local";
  resultSub.textContent = `${dest} · ${formatSizeLabel(item)}`;
  resultBody.innerHTML = `
    <div class="result-media">${mediaTag(item)}</div>
    <div class="result-row">
      <span class="label">Link</span>
      <a class="value" href="${esc(item.link)}" target="_blank" rel="noopener" id="resLink">${esc(item.link)}</a>
      <button class="copy-btn" data-copy="resLink"><i class="bi bi-clipboard"></i>Copy</button>
    </div>
    <div class="result-row">
      <span class="label">Delete</span>
      <span class="value" id="resHash">${esc(item.delete_hash || "n/a")}</span>
      <button class="copy-btn" data-copy="resHash"><i class="bi bi-clipboard"></i>Copy</button>
      <button class="copy-btn danger" id="resDelete"><i class="bi bi-trash"></i>Delete</button>
    </div>
    <div class="result-meta">
      <span><i class="bi bi-hdd"></i>${dest}</span>
      <span class="dot"></span>
      <span><i class="bi bi-file-earmark"></i>${formatBytes(item.size_bytes || 0)}</span>
      ${item.cached ? '<span class="dot"></span><span><i class="bi bi-clock-history"></i>cached</span>' : ""}
      ${item.expires_at ? `<span class="dot"></span><span><i class="bi bi-calendar"></i>expires ${new Date(item.expires_at).toLocaleDateString()}</span>` : ""}
    </div>
  `;
  resultSection.hidden = false;
  resultSection.scrollIntoView({ behavior: "smooth", block: "nearest" });

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.onclick = () => {
      const el = $(btn.dataset.copy);
      const text = el.tagName === "A" ? el.href : el.textContent;
      navigator.clipboard?.writeText(text).then(() => {
        toast("Copied to clipboard", "bi-check-circle", "success");
      }).catch(() => toast("Copy failed", "bi-x-circle", "error"));
    };
  });

  $("resDelete").onclick = async () => {
    if (!item.delete_hash) return;
    if (!confirm("Delete this upload? This cannot be undone.")) return;
    try {
      const res = await fetch(`/api/v1/upload/${encodeURIComponent(item.delete_hash)}`, { method: "DELETE" });
      const body = await res.json();
      if (body?.data?.deleted) {
        resultSection.hidden = true;
        toast("Upload deleted", "bi-trash", "success");
        loadRecent();
      } else {
        toast("Couldn't delete — may already be gone", "bi-x-circle", "error");
      }
    } catch {
      toast("Couldn't reach the API", "bi-x-circle", "error");
    }
  };
}

function formatSizeLabel(item) {
  const parts = [];
  if (item.size_bytes) parts.push(formatBytes(item.size_bytes));
  if (item.cached) parts.push("cached");
  return parts.join(" · ") || "ready";
}

$("resultClose").onclick = () => { resultSection.hidden = true; };

/* ---------- Upload by URL ---------- */
$("urlForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const source = $("urlSource").value.trim();
  if (!source) return;

  const btn = $("urlSubmit");
  const old = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Uploading…';

  try {
    const res = await fetch("/api/v1/upload/url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source,
        media_type: $("urlMediaType").value || undefined,
        title: $("urlTitle").value.trim() || undefined,
      }),
    });
    const body = await res.json();
    if (!res.ok || !body.success) {
      toast(body?.error?.message || "Upload failed", "bi-x-circle", "error");
      return;
    }
    showResult(body.data);
    loadRecent();
    toast("Upload complete", "bi-check-circle", "success");
  } catch {
    toast("Couldn't reach the API", "bi-x-circle", "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = old;
  }
});

/* ---------- Upload by file ---------- */
$("fileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!selectedFile) return;

  const btn = $("fileSubmit");
  const old = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Uploading…';

  try {
    const form = new FormData();
    form.append("file", selectedFile);
    const title = $("fileTitle").value.trim();
    if (title) form.append("title", title);

    const res = await fetch("/api/v1/upload/file", { method: "POST", body: form });
    const body = await res.json();
    if (!res.ok || !body.success) {
      toast(body?.error?.message || "Upload failed", "bi-x-circle", "error");
      return;
    }
    showResult(body.data);
    loadRecent();
    toast("Upload complete", "bi-check-circle", "success");

    selectedFile = null;
    fileInput.value = "";
    dropzone.classList.remove("has-file");
    dropzoneText.textContent = "Drop a photo or video here";
    fileSubmit.disabled = true;
  } catch {
    toast("Couldn't reach the API", "bi-x-circle", "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = old;
  }
});

/* ---------- Recent uploads ---------- */
async function loadRecent() {
  const grid = $("recentGrid");
  grid.innerHTML = `
    <div class="skeleton"><div class="skeleton-inner"></div></div>
    <div class="skeleton"><div class="skeleton-inner"></div></div>
    <div class="skeleton"><div class="skeleton-inner"></div></div>
    <div class="skeleton"><div class="skeleton-inner"></div></div>
    <div class="skeleton"><div class="skeleton-inner"></div></div>
  `;
  try {
    const res = await fetch("/api/v1/upload?limit=24");
    const body = await res.json();
    const items = body?.data || [];
    if (!items.length) {
      grid.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i class="bi bi-cloud-arrow-up"></i></div>
          <div class="empty-title">No uploads yet</div>
          <div class="empty-sub">Your recent uploads will appear here.</div>
        </div>`;
      return;
    }
    grid.innerHTML = items.map((item, i) => {
      const dest = item.destination === "imgur" ? "imgur" : "local";
      const title = item.title || item.id || "";
      return `
        <a class="recent-item" href="${esc(item.link)}" target="_blank" rel="noopener" style="animation-delay:${Math.min(i * 30, 500)}ms">
          ${mediaTag(item)}
          <div class="overlay"></div>
          <span class="meta">${esc(title)}</span>
          <span class="badge ${dest}">${dest}</span>
        </a>`;
    }).join("");
  } catch {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" style="color:var(--danger)"><i class="bi bi-exclamation-triangle"></i></div>
        <div class="empty-title">Couldn't load recent uploads</div>
        <div class="empty-sub">Check your connection and try again.</div>
      </div>`;
  }
}
loadRecent();

$("refreshRecent").onclick = () => {
  const icon = $("refreshRecent").querySelector("i");
  icon.style.transform = "rotate(360deg)";
  setTimeout(() => { icon.style.transform = ""; }, 500);
  loadRecent();
  toast("Refreshed", "bi-arrow-repeat");
};

/* ---------- Explore Imgur (v2.0.0) ---------- */
const galGrid = $("galGrid");
const galTagsEl = $("galTags");
const galSearchInput = $("galSearch");
const galSearchSort = $("galSearchSort");
const galClearBtn = $("galClearBtn");
let galSort = "hot";
let galWindow = "day";
let galQuery = "";
let galDetail = null;
let galImgIdx = 0;

function fmtNum(n) {
  n = Number(n) || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function galMediaTag(item) {
  const cover = item.cover || {};
  return `<img src="${esc(cover.thumb || cover.link || "")}" alt="${esc(item.title || "")}" loading="lazy">`;
}

function galBadge(item) {
  if (item.is_album) return `<span class="badge">album · ${item.num_images || "?"}</span>`;
  if (item.cover && item.cover.animated) return `<span class="badge">video</span>`;
  return `<span class="badge">image</span>`;
}

async function loadGallery() {
  if (!galGrid) return;
  galGrid.innerHTML = `
    <div class="skeleton"><div class="skeleton-inner"></div></div>
    <div class="skeleton"><div class="skeleton-inner"></div></div>
    <div class="skeleton"><div class="skeleton-inner"></div></div>
    <div class="skeleton"><div class="skeleton-inner"></div></div>
    <div class="skeleton"><div class="skeleton-inner"></div></div>
  `;
  const url = galQuery
    ? `/api/v1/gallery/search?q=${encodeURIComponent(galQuery)}&sort=${galSearchSort.value}`
    : `/api/v1/gallery?sort=${galSort}&window=${galWindow}`;
  try {
    const res = await fetch(url);
    const body = await res.json();
    const items = body?.data?.items || [];
    if (!items.length) {
      galGrid.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i class="bi bi-search"></i></div>
          <div class="empty-title">Nothing found</div>
          <div class="empty-sub">Try a different search, or another feed.</div>
        </div>`;
      return;
    }
    galGrid.innerHTML = items.map((item, i) => `
      <button class="recent-item gallery-item" data-hash="${esc(item.id)}" style="animation-delay:${Math.min(i * 30, 500)}ms">
        ${galMediaTag(item)}
        <div class="overlay"></div>
        ${galBadge(item)}
        <span class="points"><i class="bi bi-arrow-up"></i>${fmtNum(item.points)}</span>
        <span class="meta">${esc(item.title || "Untitled")}</span>
      </button>`).join("");
    galGrid.querySelectorAll(".gallery-item").forEach((el) => {
      el.addEventListener("click", () => openDetail(el.dataset.hash));
    });
  } catch {
    galGrid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" style="color:var(--danger)"><i class="bi bi-exclamation-triangle"></i></div>
        <div class="empty-title">Couldn't load Imgur</div>
        <div class="empty-sub">Check your connection and try again.</div>
      </div>`;
  }
}

async function loadTags() {
  if (!galTagsEl) return;
  try {
    const res = await fetch("/api/v1/gallery/tags?limit=18");
    const body = await res.json();
    const tags = body?.data?.tags || [];
    galTagsEl.innerHTML = tags.map((t) => `
      <button class="tag-chip" data-tag="${esc(t.tag)}">#${esc(t.display)}<small>${fmtNum(t.subscribers)}</small></button>`).join("");
    galTagsEl.querySelectorAll(".tag-chip").forEach((el) => {
      el.addEventListener("click", () => {
        galQuery = el.dataset.tag;
        galSearchInput.value = galQuery;
        galClearBtn.hidden = false;
        loadGallery();
        $("exploreSection").scrollIntoView({ behavior: "smooth" });
      });
    });
  } catch { /* tags are a bonus - the grid works without them */ }
}

function galDetailMedia(img) {
  if (!img) return "";
  return img.animated
    ? `<video src="${esc(img.link)}" poster="${esc(img.poster)}" controls autoplay muted loop playsinline></video>`
    : `<img src="${esc(img.link)}" alt="">`;
}

function renderDetailMedia() {
  const media = $("galModalMedia");
  const thumbs = $("galModalThumbs");
  const imgs = galDetail.images || [];
  media.innerHTML = galDetailMedia(imgs[galImgIdx]);
  thumbs.innerHTML = imgs.length > 1 ? imgs.map((img, i) => `
    <button data-idx="${i}" class="${i === galImgIdx ? "active" : ""}" title="${esc(img.title || `Image ${i + 1}`)}">
      <img src="${esc(img.thumb)}" alt="" loading="lazy">
    </button>`).join("") : "";
  thumbs.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => { galImgIdx = Number(btn.dataset.idx); renderDetailMedia(); });
  });
  const img = imgs[galImgIdx];
  const dl = $("galDownload");
  if (img) {
    dl.href = img.link;
    dl.setAttribute("download", `${img.id}${img.animated ? ".mp4" : (img.ext || ".jpg")}`);
  }
}

async function openDetail(hash) {
  try {
    const res = await fetch(`/api/v1/gallery/${encodeURIComponent(hash)}`);
    const body = await res.json();
    if (!res.ok || !body.success) {
      toast(body?.error?.message || "Couldn't open that post", "bi-x-circle", "error");
      return;
    }
    galDetail = body.data;
    galImgIdx = 0;
    $("galModalTitle").textContent = galDetail.title || "Untitled";
    $("galModalSub").textContent = `${galDetail.is_album ? `album · ${galDetail.images.length} images` : "image"} · by ${galDetail.account || "unknown"} · ${galDetail.datetime ? new Date(galDetail.datetime).toLocaleDateString() : ""}`;
    renderDetailMedia();
    $("galModalStats").innerHTML = `
      <span><i class="bi bi-arrow-up"></i>${fmtNum(galDetail.points)} points</span>
      <span><i class="bi bi-eye"></i>${fmtNum(galDetail.views)} views</span>
      <span><i class="bi bi-chat"></i>${fmtNum(galDetail.comment_count)} comments</span>
      <span><i class="bi bi-heart"></i>${fmtNum(galDetail.favorite_count)} favorites</span>
      ${galDetail.nsfw ? '<span><i class="bi bi-exclamation-triangle"></i>nsfw</span>' : ""}`;
    $("galModalTags").innerHTML = (galDetail.tags || []).map((t) => `
      <button class="tag-chip" data-tag="${esc(t.tag)}">#${esc(t.display)}</button>`).join("");
    $("galModalTags").querySelectorAll(".tag-chip").forEach((el) => {
      el.addEventListener("click", () => {
        closeDetail();
        galQuery = el.dataset.tag;
        galSearchInput.value = galQuery;
        galClearBtn.hidden = false;
        loadGallery();
      });
    });
    $("galOpenImgur").href = galDetail.gallery_url;
    $("galModal").hidden = false;
    document.body.style.overflow = "hidden";
  } catch {
    toast("Couldn't reach the API", "bi-x-circle", "error");
  }
}

function closeDetail() {
  $("galModal").hidden = true;
  document.body.style.overflow = "";
  galDetail = null;
}

$("galModalClose").onclick = closeDetail;
$("galModal").addEventListener("click", (e) => { if (e.target === $("galModal")) closeDetail(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("galModal").hidden) closeDetail(); });

$("galImport").onclick = async () => {
  if (!galDetail) return;
  const btn = $("galImport");
  const old = btn.innerHTML;
  btn.innerHTML = '<span class="spinner"></span>Saving…';
  btn.disabled = true;
  try {
    const res = await fetch(`/api/v1/gallery/${encodeURIComponent(galDetail.id)}/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const body = await res.json();
    if (!res.ok || !body.success) {
      toast(body?.error?.message || "Import failed", "bi-x-circle", "error");
      return;
    }
    toast(`Saved ${body.data.imported_count} image${body.data.imported_count === 1 ? "" : "s"} to your library`, "bi-check-circle", "success");
    loadRecent();
  } catch {
    toast("Couldn't reach the API", "bi-x-circle", "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = old;
  }
};

$("galCopyLink").onclick = () => {
  if (!galDetail) return;
  navigator.clipboard?.writeText(galDetail.gallery_url).then(() => {
    toast("Copied to clipboard", "bi-check-circle", "success");
  }).catch(() => toast("Copy failed", "bi-x-circle", "error"));
};

$("galSortSeg").querySelectorAll("button").forEach((btn) => {
  btn.addEventListener("click", () => {
    $("galSortSeg").querySelectorAll("button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    galSort = btn.dataset.sort;
    galQuery = "";
    galSearchInput.value = "";
    galClearBtn.hidden = true;
    loadGallery();
  });
});
$("galWindow").addEventListener("change", (e) => {
  galWindow = e.target.value;
  galQuery = "";
  galSearchInput.value = "";
  galClearBtn.hidden = true;
  loadGallery();
});
function runGalSearch() {
  const q = galSearchInput.value.trim();
  if (!q) return;
  galQuery = q;
  galClearBtn.hidden = false;
  loadGallery();
}
$("galSearchBtn").onclick = runGalSearch;
galSearchInput.addEventListener("keydown", (e) => { if (e.key === "Enter") runGalSearch(); });
$("galClearBtn").onclick = () => {
  galQuery = "";
  galSearchInput.value = "";
  galClearBtn.hidden = true;
  loadGallery();
};
$("galRefresh").onclick = () => { loadGallery(); loadTags(); toast("Refreshed", "bi-arrow-repeat"); };

loadTags();
loadGallery();

$("refreshBtn").onclick = () => {
  loadRecent();
  toast("Refreshed", "bi-arrow-repeat");
};

})();
