let allBookmarks = [];
let allFolders = [];
let activeFolder = "All";

function request(message) {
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

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function renderFolders() {
  const counts = allBookmarks.reduce((result, item) => {
    result[item.folder] = (result[item.folder] || 0) + 1;
    return result;
  }, Object.create(null));
  document.querySelector("#folders").innerHTML = ["All", ...allFolders].map((folder) => {
    const count = folder === "All" ? allBookmarks.length : (counts[folder] || 0);
    return `<button aria-pressed="${activeFolder === folder}" class="folder-chip${folder === activeFolder ? " active" : ""}" data-folder="${escapeHtml(folder)}">${escapeHtml(folder)} · ${count}</button>`;
  }).join("");
}

function renderBookmarks() {
  const query = document.querySelector("#search").value.trim().toLowerCase();
  const filtered = allBookmarks.filter((item) => {
    const folderMatches = activeFolder === "All" || item.folder === activeFolder;
    const haystack = [item.title, item.url, item.author, item.preview, item.note, item.folder, ...(item.tags || [])].join(" ").toLowerCase();
    return folderMatches && (!query || haystack.includes(query));
  }).slice(0, 20);
  const list = document.querySelector("#bookmarks");
  const empty = document.querySelector("#empty");
  list.innerHTML = filtered.map((item) => `
    <article class="bookmark" data-id="${escapeHtml(item.id)}" tabindex="0" role="link" aria-label="Open post by ${escapeHtml(item.author)}">
      <div class="bookmark-top">
        <span class="author">${item.favorite ? "★ " : ""}${escapeHtml(item.author || "Unknown author")}</span>
        <span class="date">${formatDate(item.savedAt)}</span>
      </div>
      <p class="preview">${escapeHtml(item.title || item.preview || item.note || "LinkedIn post")}</p>
      <div class="bookmark-bottom">
        <span class="folder-label">${escapeHtml(item.folder)}</span>
        <span class="tags">${(item.tags || []).map((tag) => `#${escapeHtml(tag)}`).join(" ")}</span>
      </div>
    </article>`).join("");
  empty.hidden = filtered.length > 0;
}

function render() {
  document.querySelector("#count").textContent = `${allBookmarks.length} saved ${allBookmarks.length === 1 ? "post" : "posts"}`;
  renderFolders();
  renderBookmarks();
}

async function load() {
  const data = await request({ type: "GET_DATA" });
  allBookmarks = data.bookmarks;
  allFolders = data.folders;
  render();
}

document.querySelector("#search").addEventListener("input", renderBookmarks);
document.querySelector("#folders").addEventListener("click", (event) => {
  const button = event.target.closest("[data-folder]");
  if (!button) return;
  activeFolder = button.dataset.folder;
  for (const chip of document.querySelectorAll(".folder-chip")) {
    chip.classList.toggle("active", chip === button);
    chip.setAttribute("aria-pressed", String(chip === button));
  }
  renderBookmarks();
});
document.querySelector("#bookmarks").addEventListener("click", (event) => {
  const bookmark = allBookmarks.find((item) => item.id === event.target.closest("[data-id]")?.dataset.id);
  if (bookmark) chrome.tabs.create({ url: bookmark.url });
});
document.querySelector("#bookmarks").addEventListener("keydown", (event) => {
  if (!["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  const bookmark = allBookmarks.find((item) => item.id === event.target.closest("[data-id]")?.dataset.id);
  if (bookmark) chrome.tabs.create({ url: bookmark.url });
});
document.querySelector("#open-library").addEventListener("click", () => chrome.runtime.openOptionsPage());
document.querySelector("#manage").addEventListener("click", () => chrome.runtime.openOptionsPage());

load().catch((error) => {
  document.querySelector("#count").textContent = "Could not load";
  document.querySelector("#empty").hidden = false;
  document.querySelector("#empty span").textContent = error.message;
});
