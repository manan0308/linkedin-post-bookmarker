# LinkedIn Post Bookmarker

[Run locally](#run-the-browser-library-locally) · [Install the Chrome extension](#install-the-optional-chrome-extension) · [More projects](https://www.mananagarwal.in/ai-tinkering/)

Save LinkedIn posts and articles, put them in folders and find them later by title, author, tag or note. Paste links into a local browser library or save directly from your feed with the Chrome extension. Each version stores your bookmarks in your own browser profile.

## Run the browser library locally

Use Git and Python 3.10 or newer. The build uses only the standard library.

```sh
git clone https://github.com/manan0308/linkedin-post-bookmarker.git
cd linkedin-post-bookmarker
python3 build.py
python3 -m http.server 8071 --bind 127.0.0.1 --directory dist
```

Open [your local library](http://127.0.0.1:8071/). Keep the terminal open while you use it. Stop the server with Ctrl+C. To return, run the last command from the same directory and open the same address in the same browser profile.

## Save your first post

1. Copy a post or article link from LinkedIn and paste it into **LinkedIn link**. Use a full link containing `/posts/`, `/pulse/` or `/feed/update/urn:li:`. For a shortened link, open it first and copy the final address.
2. Add a title and author if you want them searchable. Choose a folder or type a new name, add notes or comma-separated tags and select **Save post**.
3. Use **Add post** for another link. Search your saved posts, filter by folder, check **Favorites** or mark a post as read. Select **Edit** to change its details.

While editing, press Ctrl+Enter or Command+Enter to save. Escape cancels an edit.

Already have a backup? Select **Import JSON** to load it. Deleting a folder moves its bookmarks to the first remaining folder.

## Choose where to save

| | Web app | Chrome extension |
| --- | --- | --- |
| Best for | Pasting links on this computer | Saving directly from the LinkedIn feed in desktop Chrome |
| Post details | You enter the title and author. The app does not fetch LinkedIn pages. | The extension can capture visible text and the author alongside the link. |
| Storage | Local storage for this site and browser profile | The extension’s own Chrome profile storage |

**The libraries are separate.** To move bookmarks between the web app, extension or another device, choose **Export JSON** in the source library, then **Import JSON** in the destination. Import merges by URL. The imported version replaces a matching record, and unsupported links are skipped. Export your current library first if you want to keep both versions.

**Export CSV** creates a spreadsheet copy. Both export buttons include the entire library, even with filters active. Keep backups private. Clearing site data, removing the extension or closing a private browsing session may erase your saved posts.

## Install the optional Chrome extension

1. [Download the source ZIP](https://github.com/manan0308/linkedin-post-bookmarker/archive/refs/heads/main.zip) and extract it. Keep the folder containing `manifest.json` on your computer. If you have already cloned the repository, use the checkout instead. You can also unpack `dist/linkedin-post-bookmarker.zip` after building locally.
2. In Chrome 116 or later, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Pin **LinkedIn Post Bookmarker**, refresh LinkedIn and select **Save** beneath a post. Use the toolbar icon to search recent saves or open **Manage library**.

Shift-click **Save** to reuse the last folder. If LinkedIn omits a post identifier, paste its permanent link or open the post on its own page. If LinkedIn changes its feed layout and the button disappears, the web app still accepts links.

The extension requests the `storage` permission and runs a content script on `https://www.linkedin.com/*` to display Save buttons. Its save dialog appears inside the LinkedIn page. For private notes, use the separate library editor. Neither version reads your clipboard or uploads your library to a server.

## Development and self-hosting

- Edit `library.html`, `library.css` and `library.js` for the shared library. `store.js` validates bookmarks and implements backup merging. `web.js` handles browser storage.
- Extension-specific code lives in `background.js`, `content.js` and the popup files. After changes, reload the extension and refresh the LinkedIn tab.
- Run `python3 build.py` again after edits. To choose a different output folder, run `python3 build.py --out PATH`. Publish that complete directory under HTTPS at the site root or a path ending in a slash. Assets and the ZIP use relative links.

### Tests

Run the storage and manifest checks with Node.js 22 or later.

```sh
node --test tests/storage.test.cjs
```

The optional browser test also needs Python 3, `unzip`, Playwright and Chromium. On macOS or Linux run these commands from the repository root.

```sh
npm install --no-save --package-lock=false playwright@1.58.2
npx playwright install chromium
node tests/browser.cjs
```

The test runs in a disposable Chromium profile. It exercises the web library, mobile layouts, multi-visit persistence, extension capture, exports and two-way JSON transfer. Only the test extension’s match pattern changes, pointing to a local feed. The test blocks external page requests and cannot verify the current LinkedIn feed layout.
