(() => {
  const POST_SELECTORS = [
    ".feed-shared-update-v2",
    "[data-view-name='feed-full-update']",
    "[data-view-name='feed-full-update-legacy']",
    ".fie-impression-container",
    "[data-urn*='urn:li:activity']",
    "[data-id*='urn:li:activity']",
    "article"
  ];
  const BAR_SELECTORS = [
    ".feed-shared-social-action-bar",
    ".social-details-social-activity .feed-shared-social-action-bar",
    "[class*='social-action-bar']"
  ];
  const INTERACTIVE_SELECTOR = "button, [role='button'], [role='menuitem'], a[aria-label]";
  const MARKER = "data-lpb-ready";
  let scanTimer;

  function sendMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
        if (!response?.ok) return reject(new Error(response?.error || "Extension request failed"));
        resolve(response.data);
      });
    });
  }

  function cleanText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function pageBaseUrl() {
    return location.origin && location.origin !== "null" ? location.origin : "https://www.linkedin.com";
  }

  function linkedinUrl(raw) {
    if (!raw) return "";
    try {
      const url = new URL(raw, pageBaseUrl());
      return url.protocol === "https:" && (url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com")) ? url.href : "";
    } catch {
      return "";
    }
  }

  function normalizePostUrl(raw) {
    try {
      const url = new URL(raw, pageBaseUrl());
      url.hash = "";
      ["trk", "trackingId", "lipi", "midToken", "midSig"].forEach((key) => url.searchParams.delete(key));
      [...url.searchParams.keys()].filter((key) => key.startsWith("utm_")).forEach((key) => url.searchParams.delete(key));
      if (url.hostname.endsWith("linkedin.com") && !url.pathname.endsWith("/")) url.pathname += "/";
      return url.href;
    } catch {
      return raw;
    }
  }

  function urnToUrl(value) {
    const raw = String(value || "");
    const variants = [raw];
    try { variants.push(decodeURIComponent(raw)); } catch { /* Already decoded. */ }
    for (const variant of variants) {
      const match = variant.match(/urn:li:(?:activity|share|ugcPost):\d+/i);
      if (match) return `https://www.linkedin.com/feed/update/${match[0]}/`;
    }
    return "";
  }

  function findPostUrl(post) {
    for (const attr of ["data-urn", "data-id", "data-entity-urn"]) {
      const direct = urnToUrl(post.getAttribute(attr));
      if (direct) return direct;
    }
    if (/linkedin\.com\/(feed\/update\/urn:li:activity:|posts\/)/.test(location.href)) {
      return normalizePostUrl(location.href);
    }

    const candidates = [];
    for (const anchor of post.querySelectorAll("a[href]")) {
      const href = linkedinUrl(anchor.href);
      const embeddedUrn = urnToUrl(href);
      if (embeddedUrn) return embeddedUrn;
      if (/linkedin\.com\/feed\/update\/urn:li:(?:activity|share|ugcPost):\d+/i.test(href)) candidates.unshift(href);
      else if (/linkedin\.com\/posts\//.test(href)) candidates.push(href);
    }
    if (candidates.length) return normalizePostUrl(candidates[0]);

    for (const element of [post, ...post.querySelectorAll("[data-urn], [data-id], [data-entity-urn], [data-view-tracking-scope]")]) {
      for (const attr of ["data-urn", "data-id", "data-entity-urn", "data-view-tracking-scope"]) {
        const url = urnToUrl(element.getAttribute?.(attr));
        if (url) return url;
      }
    }

    const markupUrn = urnToUrl(post.outerHTML);
    if (markupUrn) return markupUrn;
    return "";
  }

  function findMoreMenuControl(post) {
    return [...post.querySelectorAll(INTERACTIVE_SELECTOR)].find((element) =>
      /more actions|control menu|overflow|ellipsis/i.test(controlDescription(element))
    );
  }

  function textFrom(post, selectors) {
    for (const selector of selectors) {
      const value = cleanText(post.querySelector(selector)?.innerText);
      if (value) return value;
    }
    return "";
  }

  function extractMetadata(post) {
    const authorLink = [...post.querySelectorAll("a[href*='/in/'], a[href*='/company/']")].find((anchor) => cleanText(anchor.innerText));
    const author = textFrom(post, [
      ".update-components-actor__name",
      ".feed-shared-actor__name",
      "[data-anonymize='person-name']",
      ".update-components-actor__title"
    ]) || cleanText(authorLink?.innerText).split("\n")[0] || "Unknown author";
    const preview = textFrom(post, [
      ".update-components-text",
      ".feed-shared-update-v2__description",
      ".feed-shared-inline-show-more-text",
      "[data-test-id='main-feed-activity-card__commentary']"
    ]).slice(0, 1000);
    const published = textFrom(post, [
      ".update-components-actor__sub-description",
      ".feed-shared-actor__sub-description",
      "time"
    ]);
    return {
      author,
      authorUrl: linkedinUrl(authorLink?.href),
      preview,
      published
    };
  }

  function showToast(message) {
    document.querySelector(".lpb-toast")?.remove();
    const toast = document.createElement("div");
    toast.className = "lpb-toast";
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2600);
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>'"]/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
    })[char]);
  }

  async function showSaveDialog(post, button) {
    document.querySelector(".lpb-overlay")?.remove();
    const url = findPostUrl(post);
    const metadata = extractMetadata(post);
    const { folders, existing, lastFolder } = await sendMessage({ type: "GET_SAVE_CONTEXT", url });
    const alreadySaved = Boolean(existing);

    const overlay = document.createElement("div");
    overlay.className = "lpb-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Save LinkedIn post");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `
      <form class="lpb-dialog" aria-label="Save LinkedIn post">
        <div class="lpb-dialog-head">
          <h2>${alreadySaved ? "Update saved post" : "Save LinkedIn post"}</h2>
          <button class="lpb-close" type="button" aria-label="Close">×</button>
        </div>
        <div class="lpb-captured">${escapeHtml(metadata.author)} · ${escapeHtml(metadata.preview || "LinkedIn post")}</div>
        ${url ? "" : '<label class="lpb-label" for="lpb-url">LinkedIn post link</label><input id="lpb-url" type="url" placeholder="https://www.linkedin.com/posts/…" required>'}
        <label class="lpb-label" for="lpb-folder">Folder</label>
        <div class="lpb-folder-row">
          <select id="lpb-folder">${folders.map((folder) => `<option>${escapeHtml(folder)}</option>`).join("")}</select>
          <button class="lpb-secondary" id="lpb-new-folder" type="button">+ Folder</button>
        </div>
        <label class="lpb-label" for="lpb-note">Note (optional)</label>
        <textarea id="lpb-note" placeholder="Why are you saving this?"></textarea>
        <label class="lpb-label" for="lpb-tags">Tags (optional, comma-separated)</label>
        <input id="lpb-tags" placeholder="leadership, startups">
        <button class="lpb-primary" type="submit">${alreadySaved ? "Update bookmark" : "Save bookmark"}</button>
        <div class="lpb-status" aria-live="polite">${url ? "Link captured" : "Paste this post’s link or open its own page and save there."}</div>
      </form>`;

    const close = () => {
      if (!overlay.isConnected) return;
      overlay.remove();
      button.focus({ preventScroll: true });
    };
    overlay.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.stopPropagation();
        event.preventDefault();
        close();
      } else if (event.key === "Tab") {
        const controls = overlay.querySelectorAll("button:enabled, input:enabled, select:enabled, textarea:enabled");
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && event.target === first || !event.shiftKey && event.target === last) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    });
    overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
    overlay.querySelector(".lpb-close").addEventListener("click", close);
    if (lastFolder && folders.includes(lastFolder)) overlay.querySelector("#lpb-folder").value = lastFolder;
    if (existing) {
      overlay.querySelector("#lpb-folder").value = existing.folder;
      overlay.querySelector("#lpb-note").value = existing.note || "";
      overlay.querySelector("#lpb-tags").value = (existing.tags || []).join(", ");
    }
    overlay.querySelector("#lpb-new-folder").addEventListener("click", async () => {
      const name = prompt("New folder name");
      if (!name?.trim()) return;
      let result;
      try { result = await sendMessage({ type: "CREATE_FOLDER", name }); }
      catch (error) { showToast(error.message); return; }
      const select = overlay.querySelector("#lpb-folder");
      select.innerHTML = result.folders.map((folder) => `<option>${escapeHtml(folder)}</option>`).join("");
      select.value = result.name;
    });
    overlay.querySelector("form").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!event.isTrusted) return;
      const submit = overlay.querySelector(".lpb-primary");
      const status = overlay.querySelector(".lpb-status");
      submit.disabled = true;
      status.dataset.kind = "";
      try {
        status.textContent = "Saving…";
        const result = await sendMessage({
          type: "SAVE_BOOKMARK",
          bookmark: {
            ...metadata,
            url: url || overlay.querySelector("#lpb-url").value,
            folder: overlay.querySelector("#lpb-folder").value,
            note: overlay.querySelector("#lpb-note").value,
            tags: overlay.querySelector("#lpb-tags").value.split(",").map((tag) => tag.trim()).filter(Boolean)
          }
        });
        button.dataset.saved = "true";
        close();
        showToast(result.duplicate ? "Bookmark updated" : "Post saved");
      } catch (error) {
        status.dataset.kind = "error";
        status.textContent = error.message;
        submit.disabled = false;
      }
    });
    document.body.appendChild(overlay);
    overlay.querySelector(url ? ".lpb-close" : "#lpb-url").focus();
  }

  async function quickSavePost(post, button) {
    if (button.dataset.busy === "true") return;
    button.dataset.busy = "true";
    try {
      const url = findPostUrl(post);
      if (!url) return await showSaveDialog(post, button);
      const data = await sendMessage({ type: "GET_SAVE_CONTEXT", url });
      const result = await sendMessage({
        type: "SAVE_BOOKMARK",
        quick: true,
        bookmark: {
          ...extractMetadata(post),
          url,
          folder: data.lastFolder || data.folders[0] || "Read later",
          note: "",
          tags: []
        }
      });
      button.dataset.saved = "true";
      showToast(result.duplicate ? "Bookmark updated" : `Saved to ${result.bookmark.folder}`);
    } catch (error) {
      showToast(error.message);
    } finally {
      delete button.dataset.busy;
    }
  }

  function makeButton(post) {
    const slot = document.createElement("div");
    slot.className = "lpb-slot";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lpb-save-button";
    button.title = "Save this post to a folder · Shift-click for quick save";
    button.setAttribute("aria-label", "Save this LinkedIn post");
    button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6.5 4.75A1.75 1.75 0 0 1 8.25 3h7.5a1.75 1.75 0 0 1 1.75 1.75V21L12 17.35 6.5 21V4.75Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span>Save</span>`;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted) return;
      if (event.shiftKey) quickSavePost(post, button);
      else showSaveDialog(post, button).catch((error) => showToast(error.message));
    });
    slot.appendChild(button);
    return slot;
  }

  function locatePost(element) {
    let stablePost = null;
    for (const selector of POST_SELECTORS) {
      const post = element.closest(selector);
      if (post) {
        stablePost = post;
        break;
      }
    }
    let current = element.parentElement;
    let bestCandidate = null;
    while (current && current !== document.body) {
      const sendCount = [...current.querySelectorAll(INTERACTIVE_SELECTOR)]
        .filter((control) => /^send$/i.test(cleanText(control.getAttribute("aria-label")))).length;
      if (sendCount > 1) break;
      const hasComment = current.querySelector("[aria-label='Comment' i]");
      const textLength = cleanText(current.innerText).length;
      if (sendCount === 1 && hasComment && textLength >= 40) {
        bestCandidate = current;
        if (findMoreMenuControl(current)) return current;
      }
      current = current.parentElement;
    }
    return stablePost || bestCandidate;
  }

  function controlDescription(element) {
    const attributes = ["aria-label", "title", "data-control-name", "data-view-name", "data-testid"]
      .map((name) => element.getAttribute(name) || "")
      .join(" ");
    return cleanText(`${attributes} ${element.textContent || ""} ${element.innerHTML || ""}`);
  }

  function findSendControls() {
    return [...document.querySelectorAll(INTERACTIVE_SELECTOR)].filter((element) => {
      if (element.closest(".lpb-slot")) return false;
      return /\bsend\b|share.{0,30}private message/i.test(controlDescription(element));
    });
  }

  function findActionHost(control, post) {
    let current = control.parentElement;
    while (current && current !== post) {
      const controls = current.querySelectorAll(INTERACTIVE_SELECTOR).length;
      if (controls >= 3 && controls <= 10) return current;
      current = current.parentElement;
    }
    return control.parentElement;
  }

  function directChildContaining(host, element) {
    let child = element;
    while (child.parentElement && child.parentElement !== host) child = child.parentElement;
    return child;
  }

  function findLikelyActionHost(post) {
    const candidates = [...post.querySelectorAll("div, section")].filter((element) => {
      const count = element.querySelectorAll(":scope > button, :scope > [role='button'], :scope > a[aria-label], :scope > div > button, :scope > div > [role='button'], :scope > div > a[aria-label]").length;
      return count >= 3 && count <= 8;
    });
    return candidates.at(-1) || null;
  }

  function scan() {
    for (const sendControl of findSendControls()) {
      if (sendControl.hasAttribute(MARKER)) continue;
      const post = locatePost(sendControl);
      if (!post || post.querySelector(".lpb-slot")) continue;
      const host = findActionHost(sendControl, post);
      if (!host) continue;
      const sendItem = directChildContaining(host, sendControl);
      sendControl.setAttribute(MARKER, "true");
      sendItem.insertAdjacentElement("afterend", makeButton(post));
    }

    const bars = new Set(BAR_SELECTORS.flatMap((selector) => [...document.querySelectorAll(selector)]));
    for (const bar of bars) {
      if (bar.hasAttribute(MARKER) || bar.querySelector(".lpb-slot")) continue;
      const post = locatePost(bar);
      if (!post) continue;
      bar.setAttribute(MARKER, "true");
      bar.appendChild(makeButton(post));
    }

    const posts = new Set(POST_SELECTORS.flatMap((selector) => [...document.querySelectorAll(selector)]));
    for (const post of posts) {
      if (post.querySelector(".lpb-slot")) continue;
      const actionHost = findLikelyActionHost(post);
      if (!actionHost) continue;
      const slot = makeButton(post);
      slot.classList.add("lpb-fallback-slot");
      actionHost.appendChild(slot);
    }
  }

  const observer = new MutationObserver(() => {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 180);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
