# LinkedIn Post Bookmarker

Save LinkedIn posts into folders with notes and tags. Search by author, post text, note, folder or tag. Mark posts read, star favourites and export your library as CSV or JSON.

## Install in Chrome

1. Unzip the extension download, or clone this repository. The extension runs directly from its source files.
2. Open `chrome://extensions` in Chrome 116 or later and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Pin **LinkedIn Post Bookmarker** and reload any open LinkedIn tabs.

Click **Save** under a post, choose a folder and add an optional note. Shift-click **Save** to use your last folder. If LinkedIn omits the post identifier, paste the post’s permanent link into the dialog. You can also open the post on its own page before saving.

Click the toolbar icon to search recent saves. **Manage library** opens the full collection. Deleting a folder moves its posts to the first remaining folder. **Backup JSON** creates a local file. **Restore** merges by post URL, with the imported version replacing matching posts. Links outside supported LinkedIn post and article pages are skipped.

## What stays on your device

The only requested API permission is `storage`. A content script runs on `https://www.linkedin.com/*` to identify posts and display Save buttons. Version 1.1.0 removes automatic clipboard reads and the offscreen helper. There is no extension backend, analytics or sync service.

The library lives in `chrome.storage.local` for the current Chrome profile. The save dialog is part of the LinkedIn page, so use the separate library editor for private notes. Exports can contain personal data. Keep them private and back up the library before removing the extension.

## Run the sample library and build the ZIP

From the repository root, use Python 3 with no third-party packages.

```sh
python3 build.py
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [the sample library](http://127.0.0.1:8080/). It uses the extension’s library UI and storage logic with nine fictional posts in memory. Try editing a note, changing a folder, filtering favourites or exporting sample data. Refresh to reset. File restore and outbound post links are absent from the demo.

The build writes `dist/linkedin-post-bookmarker.zip` from an explicit list of extension files. The ZIP excludes tests, demo data and repository metadata. To publish the demo, serve the entire output directory at the root or any trailing-slash subpath. Use `python3 build.py --out PATH` to choose another destination.

## Test offline

Node.js 22 or later runs the storage and manifest tests without additional packages.

```sh
node --test tests/storage.test.cjs
```

The optional browser test uses Python 3, `unzip`, Chromium and Playwright. On macOS or Linux, install the test tools once, then run the test.

```sh
npm install --no-save --package-lock=false playwright@1.58.2
npx playwright install chromium
node tests/browser.cjs
```

The browser test builds a fresh ZIP and points a temporary copy’s content script at a simulated feed on loopback. It checks save, quick save, manual link entry, popup search, library rendering and the static demo’s edits and downloads. It blocks external page requests. A live LinkedIn session is unnecessary. LinkedIn may change its markup, so live selectors in `content.js` can need updating independently of these tests.
