# LinkedIn Post Bookmarker

[Open the web app](https://www.mananagarwal.in/ai-tinkering/bookmarker/) · [Download the Chrome extension](https://www.mananagarwal.in/ai-tinkering/bookmarker/linkedin-post-bookmarker.zip)

Keep a searchable library of LinkedIn posts and articles in your browser. Start by pasting a post link or importing a JSON backup. The library starts empty and works without an account.

## Save and find posts

1. Paste a LinkedIn post or article URL. Links under `/posts/`, `/pulse/` and `/feed/update/urn:li:…` are supported. Use the full URL for shortened links.
2. Add a title, author, tags and notes as needed. Type a new folder name or select an existing one. **Save post** stores the bookmark in this browser.
3. Search titles, URLs, authors, notes, folders, tags or captured post text. Filter by folder, favourite or unread status.
4. Use **Edit** to revise a bookmark or move it. Deleting a folder moves its bookmarks to the first remaining folder.

The website never fetches LinkedIn pages or metadata. Only opening a saved link takes you to LinkedIn.

## Install the Chrome extension

1. Unzip the extension download or clone this repository. The extension runs directly from its source files.
2. Open `chrome://extensions` in Chrome 116 or later and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Pin **LinkedIn Post Bookmarker** and reload any open LinkedIn tabs.

Click **Save** under a post to choose a folder and add a note. Shift-click **Save** to reuse your last folder. If LinkedIn omits a post identifier, paste the permanent link into the dialog or open the post on its own page first. The toolbar popup offers recent saves, quick search and a link to **Manage library**.

## Storage and backups

The web app stores data in local storage for the current site and browser profile. The extension uses its own `chrome.storage.local` space. Each library stays separate. Clearing browser data, removing the extension or closing a private session can erase records.

To transfer a library, choose **Export JSON** in one and **Import JSON** in the other. Import merges by post URL and replaces matching entries with the imported copy. Unsupported links are skipped. **Export CSV** provides a spreadsheet-friendly copy. Both export formats can contain personal information, so store them privately.

The extension requests the `storage` permission. Its content script runs on `https://www.linkedin.com/*` to identify posts and display Save buttons. The save dialog is part of the LinkedIn page, so use the separate library editor for private notes. There are no clipboard reads, analytics or server-side storage.

## Run locally and build the extension

Use Python 3 from the repository root. No third-party packages are needed for the build.

```sh
python3 build.py
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [the local app](http://127.0.0.1:8080/). The build writes a static website and the installable archive `dist/linkedin-post-bookmarker.zip`. The ZIP includes only the extension runtime. Use `python3 build.py --out PATH` to choose another destination. Deploy the complete output folder under HTTPS at the domain root or a trailing-slash path. All assets use relative paths.

## Test

Node.js 22 or later runs the storage and manifest tests.

```sh
node --test tests/storage.test.cjs
```

The optional browser test uses Python 3, `unzip`, Chromium and Playwright.

```sh
npm install --no-save --package-lock=false playwright@1.58.2
npx playwright install chromium
node tests/browser.cjs
```

The browser test starts an isolated Chromium profile, builds a fresh ZIP and restricts the temporary extension copy to a loopback test feed. It checks the web app, persistence, desktop and mobile layouts, extension capture and two-way JSON transfer. It blocks external page requests. LinkedIn may change its markup, so live selectors in `content.js` may need updating independently of these tests.
