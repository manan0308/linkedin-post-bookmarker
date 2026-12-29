let bookmarks = [];
let folders = [];
let activeView = "All";
let toastTimer;

const preview = document.body.hasAttribute("data-demo");

function request(message) {
  if (preview) return window.demoRequest(message);
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
      if (!response?.ok) return reject(new Error(response?.error || "Request failed"));
      resolve(response.data);
    });
  });
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[char]);
}

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function visibleBookmarks() {
  const query = document.querySelector("#search").value.trim().toLowerCase();
  const sort = document.querySelector("#sort").value;
  const filtered = bookmarks.filter((item) => {
    let viewMatches = true;
    if (activeView === "Favorites") viewMatches = item.favorite;
    else if (activeView === "Unread") viewMatches = !item.read;
    else if (activeView !== "All") viewMatches = item.folder === activeView;
    const haystack = [item.author, item.preview, item.note, item.folder, ...(item.tags || [])].join(" ").toLowerCase();
    return viewMatches && (!query || haystack.includes(query));
  });
  return filtered.sort((a, b) => {
    if (sort === "oldest") return new Date(a.savedAt) - new Date(b.savedAt);
    if (sort === "author") return String(a.author).localeCompare(String(b.author));
    return new Date(b.savedAt) - new Date(a.savedAt);
  });
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function renderSidebar() {
  document.querySelector("#all-count").textContent = bookmarks.length;
  document.querySelector("#favorite-count").textContent = bookmarks.filter((item) => item.favorite).length;
  document.querySelector("#unread-count").textContent = bookmarks.filter((item) => !item.read).length;
  document.querySelectorAll("[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === activeView));
  const counts = bookmarks.reduce((result, item) => {
    result[item.folder] = (result[item.folder] || 0) + 1;
    return result;
  }, Object.create(null));
  document.querySelector("#folder-list").innerHTML = folders.map((folder) => `
    <button class="nav-item${activeView === folder ? " active" : ""}" data-folder="${escapeHtml(folder)}">
      <span>${escapeHtml(folder)}</span><em>${counts[folder] || 0}</em>
    </button>`).join("");
}

function renderCards() {
  const visible = visibleBookmarks();
  document.querySelector("#view-title").textContent = activeView === "All" ? "All posts" : activeView;
  document.querySelector("#result-count").textContent = `${visible.length} ${visible.length === 1 ? "post" : "posts"}`;
  document.querySelector("#delete-folder").hidden = ["All", "Favorites", "Unread"].includes(activeView);
  const grid = document.querySelector("#bookmark-grid");
  grid.innerHTML = visible.map((item) => `
    <article class="card" data-id="${escapeHtml(item.id)}">
      <div class="card-head">
        <div class="author-wrap">
          <a class="author" href="${escapeHtml(item.authorUrl || item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.author || "Unknown author")}</a>
          <span class="published">${escapeHtml(item.published || `Saved ${formatDate(item.savedAt)}`)}</span>
        </div>
        <button class="favorite${item.favorite ? " active" : ""}" data-action="favorite" title="Favorite" aria-label="Favorite" aria-pressed="${Boolean(item.favorite)}">★</button>
      </div>
      <p class="preview">${escapeHtml(item.preview || "LinkedIn post")}</p>
      ${item.note ? `<p class="note">${escapeHtml(item.note)}</p>` : ""}
      <div class="tags">${(item.tags || []).map((tag) => `<span class="tag">#${escapeHtml(tag)}</span>`).join("")}</div>
      <div class="card-foot">
        <span class="folder-badge">${escapeHtml(item.folder)}</span>
        <button class="card-action" data-action="read">${item.read ? "Mark unread" : "Mark read"}</button>
        <button class="card-action" data-action="edit">Edit</button>
        <a class="card-action" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">Open</a>
        <button class="card-action delete" data-action="delete">Delete</button>
      </div>
    </article>`).join("");
  if (preview) {
    grid.querySelectorAll("a").forEach(link => {
      if (link.classList.contains("author")) {
        link.removeAttribute("href");
        link.removeAttribute("target");
      } else {
        link.remove();
      }
    });
  }
  document.querySelector("#empty").hidden = visible.length > 0;
}

function render() {
  renderSidebar();
  renderCards();
}

async function load() {
  const data = await request({ type: "GET_DATA" });
  bookmarks = data.bookmarks;
  folders = data.folders;
  render();
}

function openEditor(item) {
  document.querySelector("#edit-id").value = item.id;
  document.querySelector("#edit-preview").textContent = `${item.author} · ${item.preview || "LinkedIn post"}`;
  document.querySelector("#edit-folder").innerHTML = folders.map((folder) => `<option>${escapeHtml(folder)}</option>`).join("");
  document.querySelector("#edit-folder").value = item.folder;
  document.querySelector("#edit-note").value = item.note || "";
  document.querySelector("#edit-tags").value = (item.tags || []).join(", ");
  document.querySelector("#edit-overlay").hidden = false;
  document.querySelector("#edit-note").focus();
}

function closeEditor() {
  document.querySelector("#edit-overlay").hidden = true;
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.querySelector("#smart-folders").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (!button) return;
  activeView = button.dataset.view;
  render();
});

document.querySelector("#folder-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-folder]");
  if (!button) return;
  activeView = button.dataset.folder;
  render();
});

document.querySelector("#search").addEventListener("input", renderCards);
document.querySelector("#sort").addEventListener("change", renderCards);

document.querySelector("#new-folder").addEventListener("click", async () => {
  const name = prompt("New folder name");
  if (!name?.trim()) return;
  let data;
  try { data = await request({ type: "CREATE_FOLDER", name }); }
  catch (error) { showToast(error.message); return; }
  folders = data.folders;
  activeView = data.name;
  render();
  showToast("Folder created");
});

document.querySelector("#delete-folder").addEventListener("click", async () => {
  if (!confirm(`Delete “${activeView}”? Its posts will be moved to another folder.`)) return;
  const data = await request({ type: "DELETE_FOLDER", name: activeView });
  bookmarks = data.bookmarks;
  folders = data.folders;
  activeView = "All";
  render();
  showToast("Folder deleted");
});

document.querySelector("#bookmark-grid").addEventListener("click", async (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  const id = event.target.closest("[data-id]")?.dataset.id;
  const item = bookmarks.find((bookmark) => bookmark.id === id);
  if (!action || !item) return;
  if (action === "edit") return openEditor(item);
  if (action === "delete") {
    if (!confirm("Delete this bookmark?")) return;
    await request({ type: "DELETE_BOOKMARK", id });
    bookmarks = bookmarks.filter((bookmark) => bookmark.id !== id);
    render();
    return showToast("Bookmark deleted");
  }
  const changes = action === "favorite" ? { favorite: !item.favorite } : { read: !item.read };
  const updated = await request({ type: "UPDATE_BOOKMARK", id, changes });
  bookmarks = bookmarks.map((bookmark) => bookmark.id === id ? updated : bookmark);
  render();
});

document.querySelector("#edit-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = document.querySelector("#edit-id").value;
  const updated = await request({
    type: "UPDATE_BOOKMARK",
    id,
    changes: {
      folder: document.querySelector("#edit-folder").value,
      note: document.querySelector("#edit-note").value.trim(),
      tags: document.querySelector("#edit-tags").value.split(",").map((tag) => tag.trim()).filter(Boolean)
    }
  });
  bookmarks = bookmarks.map((item) => item.id === id ? updated : item);
  closeEditor();
  render();
  showToast("Bookmark updated");
});

document.querySelector("#close-edit").addEventListener("click", closeEditor);
document.querySelector("#cancel-edit").addEventListener("click", closeEditor);
document.querySelector("#edit-overlay").addEventListener("click", (event) => {
  if (event.target.id === "edit-overlay") closeEditor();
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeEditor(); });

document.querySelector("#export-json").addEventListener("click", () => {
  const payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), folders, bookmarks }, null, 2);
  download(`linkedin-bookmarks-${new Date().toISOString().slice(0, 10)}.json`, payload, "application/json");
  showToast("JSON backup downloaded");
});

document.querySelector("#export-csv").addEventListener("click", () => {
  const header = ["Author", "Post URL", "Author URL", "Folder", "Tags", "Note", "Preview", "Published", "Saved at", "Favorite", "Read"];
  const rows = bookmarks.map((item) => [item.author, item.url, item.authorUrl, item.folder, (item.tags || []).join("; "), item.note, item.preview, item.published, item.savedAt, item.favorite, item.read]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  download(`linkedin-bookmarks-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${csv}`, "text/csv;charset=utf-8");
  showToast("CSV exported");
});

document.querySelector("#import-json")?.addEventListener("click", () => document.querySelector("#import-file").click());
document.querySelector("#import-file")?.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    const data = await request({ type: "IMPORT_DATA", payload });
    bookmarks = data.bookmarks;
    folders = data.folders;
    activeView = "All";
    render();
    showToast(data.skipped ? `Merged backup. Skipped ${data.skipped} unsupported links.` : "Backup restored and merged");
  } catch (error) {
    showToast(`Restore failed: ${error.message}`);
  } finally {
    event.target.value = "";
  }
});

window.addEventListener("unhandledrejection", event => {
  showToast(event.reason?.message || "Could not save your changes.");
});

load().catch((error) => showToast(`Could not load library: ${error.message}`));
