const $ = selector => document.querySelector(selector);
let bookmarks = [];
let folders = [];
let lastFolder = "Read later";
let activeView = "All";
let toastTimer;

async function request(message) {
  if (document.body.classList.contains("web")) return window.bookmarkRequest(message);
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "Request failed");
  return response.data;
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>'"]/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[char]);
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}

function visibleBookmarks() {
  const query = $("#search").value.trim().toLowerCase();
  const sort = $("#sort").value;
  return bookmarks.filter(item => {
    const matches = activeView === "Favorites" ? item.favorite :
      activeView === "Unread" ? !item.read : activeView === "All" || item.folder === activeView;
    const text = [item.title, item.url, item.author, item.preview, item.note, item.folder, ...(item.tags || [])];
    return matches && (!query || text.join(" ").toLowerCase().includes(query));
  }).sort((a, b) => {
    if (sort === "oldest") return new Date(a.savedAt) - new Date(b.savedAt);
    if (sort === "author" || sort === "title") return String(a[sort] || "").localeCompare(b[sort] || "");
    return new Date(b.savedAt) - new Date(a.savedAt);
  });
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function renderSidebar() {
  $("#all-count").textContent = bookmarks.length;
  $("#favorite-count").textContent = bookmarks.filter(item => item.favorite).length;
  $("#unread-count").textContent = bookmarks.filter(item => !item.read).length;
  document.querySelectorAll("[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === activeView);
    button.setAttribute("aria-pressed", button.dataset.view === activeView);
  });
  const counts = new Map();
  for (const item of bookmarks) counts.set(item.folder, (counts.get(item.folder) || 0) + 1);
  const picker = $("#mobile-folder");
  picker.replaceChildren(new Option("All folders", ""), ...folders.map(folder =>
    new Option(`${folder} (${counts.get(folder) || 0})`, folder)
  ));
  picker.value = folders.includes(activeView) ? activeView : "";
  $("#folder-list").innerHTML = folders.map(folder => `
    <button class="nav-item${activeView === folder ? " active" : ""}" data-folder="${escapeHtml(folder)}" aria-pressed="${activeView === folder}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h8l2 3h10v12H2Z"/></svg>
      <span>${escapeHtml(folder)}</span><em>${counts.get(folder) || 0}</em>
    </button>`).join("");
  $("#folders").innerHTML = folders.map(folder => `<option value="${escapeHtml(folder)}"></option>`).join("");
}

function renderCards() {
  const visible = visibleBookmarks();
  $(".shell").classList.toggle("is-empty", !bookmarks.length && folders.length <= 1);
  $("#view-title").textContent = activeView === "All" ? "All posts" : activeView;
  $("#result-count").textContent = bookmarks.length
    ? `${visible.length} ${visible.length === 1 ? "post" : "posts"} · Saved in this browser`
    : "Saved in this browser";
  $("#controls").hidden = !bookmarks.length;
  $("#add-post").hidden = !$("#edit-form").hidden;
  $("#delete-folder").hidden = !folders.includes(activeView) || (folders.length === 1 && activeView === "Read later");
  $("#bookmark-grid").innerHTML = visible.map(item => `
    <article class="card" data-id="${escapeHtml(item.id)}">
      <div class="card-head">
        <div class="author-wrap">
          <span class="published">${escapeHtml(item.folder)} · ${escapeHtml(formatDate(item.savedAt))}</span>
          <h2><a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title || item.preview?.slice(0, 72) || "LinkedIn post")}</a></h2>
          ${item.author && item.author !== "Unknown author" ? `<span class="author">${escapeHtml(item.author)}</span>` : ""}
        </div>
        <button class="favorite${item.favorite ? " active" : ""}" data-action="favorite" title="Favorite" aria-label="Favorite" aria-pressed="${Boolean(item.favorite)}">★</button>
      </div>
      ${item.preview && (item.title || item.preview.length > 72) ? `<p class="preview">${escapeHtml(item.preview)}</p>` : ""}
      ${item.note ? `<p class="note">${escapeHtml(item.note)}</p>` : ""}
      <div class="tags">${(item.tags || []).map(tag => `<span class="tag">#${escapeHtml(tag)}</span>`).join("")}</div>
      <div class="card-foot">
        <a class="card-action original" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>
        <button class="card-action" data-action="read">${item.read ? "Mark unread" : "Mark read"}</button>
        <button class="card-action" data-action="edit">Edit</button>
        <button class="card-action delete" data-action="delete">Delete</button>
      </div>
    </article>`).join("");
  $("#empty").hidden = !bookmarks.length || visible.length > 0;
}

function render() {
  const focused = document.activeElement;
  const oldId = focused.closest(".card")?.dataset.id;
  const action = focused.dataset.action;
  const folder = focused.dataset.folder;
  renderSidebar();
  renderCards();
  // Rebuilding a card or folder list must not send keyboard users back to the top.
  if (folder) {
    const button = [...document.querySelectorAll("#folder-list button")].find(el => el.dataset.folder === folder);
    (button || $("#new-folder")).focus({preventScroll:true});
  } else if (oldId && action) {
    const card = [...document.querySelectorAll(".card")].find(el => el.dataset.id === oldId);
    (card?.querySelector(`[data-action="${action}"]`) || $("#view-title")).focus({preventScroll:true});
  }
}

async function load() {
  const data = await request({ type: "GET_DATA" });
  bookmarks = data.bookmarks;
  folders = data.folders;
  lastFolder = data.lastFolder;
  if (!["All", "Favorites", "Unread", ...folders].includes(activeView)) activeView = "All";
  if (!bookmarks.length && $("#edit-form").hidden) openEditor(null, false);
  render();
}

function openEditor(item, focus = true) {
  $("#edit-title").textContent = item ? "Edit post" : bookmarks.length ? "Save a post" : "Save your first post";
  $("#edit-id").value = item?.id || "";
  $("#edit-url").value = item?.url || "";
  $("#edit-title-input").value = item?.title || "";
  $("#edit-author").value = item?.author === "Unknown author" ? "" : item?.author || "";
  $("#edit-folder").value = item?.folder || (folders.includes(activeView) ? activeView : lastFolder);
  $("#edit-note").value = item?.note || "";
  $("#edit-tags").value = (item?.tags || []).join(", ");
  $("#edit-favorite").checked = item ? item.favorite : activeView === "Favorites";
  $("#save-post").textContent = item ? "Save changes" : "Save post";
  $("#cancel-edit").hidden = !bookmarks.length;
  $("#save-error").hidden = true;
  $("#edit-form").hidden = false;
  $("#add-post").hidden = true;
  if (focus) {
    $("#edit-form").scrollIntoView({ block: "start" });
    $(item ? "#edit-title-input" : "#edit-url").focus({preventScroll:true});
  }
}

function closeEditor() {
  $("#edit-form").reset();
  $("#edit-form").hidden = true;
  $("#edit-id").value = "";
  $("#add-post").hidden = false;
}

function chooseView(name) {
  activeView = name;
  $("#search").value = "";
  if (!bookmarks.length && folders.includes(name)) $("#edit-folder").value = name;
  if (!bookmarks.length) $("#edit-favorite").checked = name === "Favorites";
  render();
}

$("#smart-folders").addEventListener("click", event => {
  const button = event.target.closest("[data-view]");
  if (button) chooseView(button.dataset.view);
});
$("#folder-list").addEventListener("click", event => {
  const button = event.target.closest("[data-folder]");
  if (button) chooseView(button.dataset.folder);
});
$("#mobile-folder").addEventListener("change", event => chooseView(event.target.value || "All"));
$("#clear-filters").addEventListener("click", () => chooseView("All"));
$("#search").addEventListener("input", renderCards);
$("#sort").addEventListener("change", renderCards);
$("#add-post").addEventListener("click", () => openEditor(null));
$("#cancel-edit").addEventListener("click", () => {
  const id = $("#edit-id").value;
  closeEditor();
  const card = [...document.querySelectorAll(".card")].find(el => el.dataset.id === id);
  (card?.querySelector("[data-action=edit]") || $("#add-post")).focus();
});
$("#edit-form").addEventListener("keydown", event => {
  if (event.isComposing) return;
  if (event.key === "Escape" && !$("#cancel-edit").hidden) {
    event.preventDefault();
    $("#cancel-edit").click();
  }
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    if (!$("#save-post").disabled) $("#edit-form").requestSubmit();
  }
});
$("#edit-form").addEventListener("input", () => { $("#save-error").hidden = true; });
$("#edit-folder").addEventListener("focus", event => event.target.select());

$("#new-folder").addEventListener("click", async () => {
  const name = prompt("New folder name");
  if (!name?.trim()) return;
  const data = await request({ type: "CREATE_FOLDER", name });
  folders = data.folders;
  if (!$("#edit-form").hidden) $("#edit-folder").value = data.name;
  chooseView(data.name);
});

$("#delete-folder").addEventListener("click", async () => {
  const fallback = folders.find(folder => folder !== activeView) || "Read later";
  if (!confirm(`Delete “${activeView}”? Its posts will move to “${fallback}”.`)) return;
  await request({ type: "DELETE_FOLDER", name: activeView });
  if ($("#edit-folder").value === activeView) $("#edit-folder").value = fallback;
  activeView = "All";
  await load();
  showToast("Folder deleted");
});

$("#bookmark-grid").addEventListener("click", async event => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  const id = event.target.closest("[data-id]")?.dataset.id;
  const item = bookmarks.find(bookmark => bookmark.id === id);
  if (!action || !item) return;
  if (action === "edit") return openEditor(item);
  if (action === "delete") {
    if (!confirm("Delete this bookmark?")) return;
    await request({ type: "DELETE_BOOKMARK", id });
    if ($("#edit-id").value === id) closeEditor();
    showToast("Bookmark deleted");
  } else {
    const changes = action === "favorite" ? { favorite: !item.favorite } : { read: !item.read };
    await request({ type: "UPDATE_BOOKMARK", id, changes });
    if ($("#edit-id").value === id && action === "favorite") $("#edit-favorite").checked = changes.favorite;
  }
  await load();
});

$("#edit-form").addEventListener("submit", async event => {
  event.preventDefault();
  const id = $("#edit-id").value;
  const bookmark = {
    url: $("#edit-url").value.trim(),
    title: $("#edit-title-input").value,
    author: $("#edit-author").value,
    folder: $("#edit-folder").value,
    note: $("#edit-note").value,
    tags: $("#edit-tags").value.split(","),
    favorite: $("#edit-favorite").checked
  };
  if ($("#save-post").disabled) return;
  $("#save-post").disabled = true;
  try {
    if (id) await request({ type: "UPDATE_BOOKMARK", id, changes: bookmark });
    else await request({ type: "SAVE_BOOKMARK", bookmark, createOnly: true });
    closeEditor();
    $("#search").value = "";
    activeView = "All";
    await load();
    $("#view-title").focus({preventScroll:true});
    $("#view-title").scrollIntoView({block:"nearest"});
    showToast(id ? "Bookmark updated" : "Post saved");
  } catch (error) {
    $("#save-error").textContent = error.message;
    $("#save-error").hidden = false;
    $("#save-error").scrollIntoView({block:"nearest"});
  } finally {
    $("#save-post").disabled = false;
  }
});

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  showToast(`Download requested for ${filename}`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

$("#export-json").addEventListener("click", async () => {
  const { folders, bookmarks } = await request({ type: "GET_DATA" });
  const payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), folders, bookmarks }, null, 2);
  download(`linkedin-bookmarks-${new Date().toISOString().slice(0, 10)}.json`, payload, "application/json");
});

$("#export-csv").addEventListener("click", async () => {
  const { bookmarks } = await request({ type: "GET_DATA" });
  const header = ["Title", "Author", "Post URL", "Author URL", "Folder", "Tags", "Note", "Preview", "Published", "Saved at", "Favorite", "Read"];
  const rows = bookmarks.map(item => [item.title, item.author, item.url, item.authorUrl, item.folder, (item.tags || []).join("; "), item.note, item.preview, item.published, item.savedAt, item.favorite, item.read]);
  const csv = [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n");
  download(`linkedin-bookmarks-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${csv}`, "text/csv;charset=utf-8");
});

$("#import-json").addEventListener("click", () => $("#import-file").click());
$("#import-file").addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    if (!Array.isArray(payload?.bookmarks)) throw new Error("Choose a bookmark backup.");
    if (bookmarks.length && !confirm("Merge this backup? Imported posts will replace entries with the same link.")) return;
    const result = await request({ type: "IMPORT_DATA", payload });
    if (result.bookmarks.length) closeEditor();
    $("#search").value = "";
    activeView = "All";
    await load();
    showToast(`${result.added} added · ${result.replaced} updated · ${result.skipped} skipped`);
  } catch (error) {
    showToast(`Import failed. ${error.message}`);
  } finally {
    event.target.value = "";
  }
});

window.addEventListener("unhandledrejection", event => showToast(event.reason?.message || "Could not save your changes."));
window.addEventListener("librarychange", load);
if (!document.body.classList.contains("web")) {
  chrome.storage.onChanged.addListener((_, area) => { if (area === "local") load(); });
}
load().catch(error => {
  $("#load-error").textContent = `Could not load your library. ${error.message}`;
  $("#load-error").hidden = false;
});
