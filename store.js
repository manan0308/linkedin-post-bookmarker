// Both the browser library and Chrome extension use the same validation and backup format.
function createBookmarkStore(storage) {
  const defaults = ["Read later"];
  const clean = value => String(value ?? "").trim();
  const cleanTags = tags => Array.isArray(tags) ? [...new Set(tags.map(clean).filter(Boolean))] : [];

  function linkedinUrl(input, post = true) {
    try {
      const raw = clean(input);
      const url = new URL(/^(?:www\.)?linkedin\.com\//i.test(raw) ? "https://" + raw : raw);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return "";
      if (url.hostname !== "linkedin.com" && !url.hostname.endsWith(".linkedin.com")) return "";
      const path = decodeURIComponent(url.pathname);
      if (post && !/^\/(?:feed\/update\/urn:li:(?:activity|share|ugcPost):\d+\/?$|(?:posts|pulse)\/[^/]+)/i.test(path)) return "";
      if (!post && !/^\/(?:in|company|school)\/[^/]+/i.test(path)) return "";
      url.protocol = "https:";
      url.hostname = "www.linkedin.com";
      url.hash = url.search = "";
      if (post && path.startsWith("/feed/update/")) url.pathname = path;
      if (!url.pathname.endsWith("/")) url.pathname += "/";
      return url.href;
    } catch {
      return "";
    }
  }

  function folderName(value) {
    const name = clean(value);
    if (!name) throw new Error("Folder name is required");
    if (/^(all|unread|favorites)$/i.test(name)) throw new Error("This name is reserved for a library filter.");
    return name;
  }

  function addFolder(folders, value) {
    const name = folderName(value);
    const match = folders.find(folder => folder.toLowerCase() === name.toLowerCase());
    if (match) return match;
    folders.push(name);
    return name;
  }

  function newBookmark(item, folders) {
    const url = linkedinUrl(item.url);
    if (!url) throw new Error("Use a LinkedIn post or article link.");
    const now = new Date().toISOString();
    return {
      id: crypto.randomUUID(),
      url,
      title: clean(item.title),
      author: clean(item.author) || "Unknown author",
      authorUrl: linkedinUrl(item.authorUrl, false),
      preview: clean(item.preview).slice(0, 1000),
      published: clean(item.published),
      folder: addFolder(folders, item.folder || "Read later"),
      note: clean(item.note),
      tags: cleanTags(item.tags),
      favorite: Boolean(item.favorite),
      read: Boolean(item.read),
      savedAt: now,
      updatedAt: now
    };
  }

  async function dispatch(message) {
    const data = await storage.get(["lpbBookmarks", "lpbFolders", "lpbLastFolder"]);
    let bookmarks = data.lpbBookmarks || [];
    const folders = data.lpbFolders?.length ? data.lpbFolders : [...defaults];
    const lastFolder = folders.includes(data.lpbLastFolder) ? data.lpbLastFolder : folders[0];
    const save = (extra = {}) => storage.set({ lpbBookmarks: bookmarks, lpbFolders: folders, ...extra });

    switch (message.type) {
      case "GET_DATA":
        return { bookmarks, folders, lastFolder };

      case "GET_SAVE_CONTEXT": {
        const url = linkedinUrl(message.url);
        const existing = url ? bookmarks.find(item => linkedinUrl(item.url) === url) : null;
        return { folders, lastFolder, existing };
      }

      case "SAVE_BOOKMARK": {
        const bookmark = newBookmark(message.bookmark || {}, folders);
        const index = bookmarks.findIndex(item => linkedinUrl(item.url) === bookmark.url);
        if (index < 0) {
          bookmarks.unshift(bookmark);
        } else {
          if (message.createOnly) throw new Error("You’ve already saved this link. Open the existing post to edit it.");
          const existing = bookmarks[index];
          if (!bookmark.title) bookmark.title = existing.title || "";
          if (bookmark.author === "Unknown author") bookmark.author = existing.author;
          if (!bookmark.preview) bookmark.preview = existing.preview || "";
          for (const key of ["id", "savedAt", "favorite", "read"]) bookmark[key] = existing[key];
          if (message.quick) {
            bookmark.note = existing.note;
            bookmark.tags = existing.tags;
          }
          bookmarks[index] = bookmark;
        }
        await save({ lpbLastFolder: bookmark.folder });
        return { bookmark, duplicate: index >= 0 };
      }

      case "UPDATE_BOOKMARK": {
        const bookmark = bookmarks.find(item => item.id === message.id);
        if (!bookmark) throw new Error("Bookmark not found");
        const changes = message.changes || {};
        if ("url" in changes) {
          const url = linkedinUrl(changes.url);
          if (!url) throw new Error("Use a LinkedIn post or article link.");
          if (bookmarks.some(item => item.id !== message.id && linkedinUrl(item.url) === url)) {
            throw new Error("A different bookmark already uses this link.");
          }
          bookmark.url = url;
        }
        if ("title" in changes) bookmark.title = clean(changes.title);
        if ("author" in changes) {
          const author = clean(changes.author) || "Unknown author";
          if (bookmark.author !== author) bookmark.authorUrl = "";
          bookmark.author = author;
        }
        if ("folder" in changes) bookmark.folder = addFolder(folders, changes.folder);
        if ("note" in changes) bookmark.note = clean(changes.note);
        if ("tags" in changes) bookmark.tags = cleanTags(changes.tags);
        if ("favorite" in changes) bookmark.favorite = Boolean(changes.favorite);
        if ("read" in changes) bookmark.read = Boolean(changes.read);
        bookmark.updatedAt = new Date().toISOString();
        await save();
        return bookmark;
      }

      case "DELETE_BOOKMARK":
        bookmarks = bookmarks.filter(item => item.id !== message.id);
        await save();
        return { ok: true };

      case "CREATE_FOLDER": {
        const name = addFolder(folders, message.name);
        await save();
        return { folders, name };
      }

      case "DELETE_FOLDER": {
        const index = folders.indexOf(message.name);
        if (index < 0) throw new Error("Folder not found");
        folders.splice(index, 1);
        if (!folders.length) folders.push("Read later");
        for (const item of bookmarks) {
          if (item.folder === message.name) item.folder = folders[0];
        }
        await save();
        return { bookmarks, folders };
      }

      case "IMPORT_DATA": {
        const payload = message.payload;
        if (!Array.isArray(payload?.bookmarks)) throw new Error("Invalid backup file");
        const byUrl = new Map(bookmarks.map(item => [linkedinUrl(item.url) || item.url, item]));
        let skipped = 0;
        let added = 0;
        let replaced = 0;
        if (Array.isArray(payload.folders)) {
          for (const name of payload.folders) {
            if (typeof name === "string" && name.trim()) addFolder(folders, name);
          }
        }
        for (const item of payload.bookmarks) {
          if (!linkedinUrl(item?.url)) { skipped++; continue; }
          const bookmark = newBookmark(item, folders);
          const previous = byUrl.get(bookmark.url);
          if (previous) {
            bookmark.id = previous.id;
            if (!("title" in item)) bookmark.title = previous.title || "";
            replaced++;
          } else added++;
          if (Number.isFinite(Date.parse(item.savedAt))) bookmark.savedAt = new Date(item.savedAt).toISOString();
          byUrl.set(bookmark.url, bookmark);
        }
        bookmarks = [...byUrl.values()].sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
        await save();
        return { bookmarks, folders, skipped, added, replaced };
      }

      default:
        throw new Error("Unknown request");
    }
  }

  // Prevent overlapping saves from overwriting each other.
  let queue = Promise.resolve();
  return message => {
    const result = queue.then(() => dispatch(message));
    queue = result.catch(() => {});
    return result;
  };
}
