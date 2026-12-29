const { chromium } = require("playwright");
const path = require("node:path"),
  fs = require("node:fs"),
  http = require("node:http"),
  assert = require("node:assert/strict");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "bookmarker-check-"));
const root = path.join(scratch, "web");
const ext = path.join(scratch, "extension");
execFileSync("python3", [
  path.resolve(__dirname, "..", "build.py"),
  "--out",
  root,
]);
execFileSync("unzip", [
  "-q",
  path.join(root, "linkedin-post-bookmarker.zip"),
  "-d",
  ext,
]);
// Only the temporary fixture copy ever runs on localhost.
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json")));
manifest.content_scripts[0].matches = ["http://127.0.0.1/fixture*"];
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));
const server = http.createServer((req, res) => {
  if (req.url === "/fixture") {
    res.setHeader("content-type", "text/html");
    return res.end(
      "<!doctype html><html><body>" +
        [1, 2, 3]
          .map(
            (i) =>
              `<article class="feed-shared-update-v2" ${i < 3 ? 'data-urn="urn:li:activity:' + i + '"' : ""}><a href="https://www.linkedin.com/in/sample-author/">Demo Author ${i}</a><p class="update-components-text">A synthetic fixture post from an imaginary public article on team interviews.</p><div class="feed-shared-social-action-bar"><button aria-label="Like">Like</button><button aria-label="Comment">Comment</button><button aria-label="Send">Send</button></div></article>`,
          )
          .join("") +
        "</body></html>",
    );
  }
  if (!req.url.startsWith("/ai-tinkering/bookmarker/")) {
    res.statusCode = 404;
    return res.end();
  }
  let f = path.resolve(
    root,
    req.url.slice("/ai-tinkering/bookmarker/".length) || "index.html",
  );
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) {
    res.statusCode = 404;
    return res.end();
  }
  res.setHeader(
    "content-type",
    {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript",
      ".css": "text/css",
      ".zip": "application/zip",
      ".png": "image/png",
    }[path.extname(f)],
  );
  res.end(fs.readFileSync(f));
});
(async () => {
  server.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const ctx = await chromium.launchPersistentContext("", {
    headless: true,
    channel: "chromium",
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
  });
  try {
    const errors = [],
      external = [];
    ctx.setDefaultTimeout(4000);
    await ctx.route("**/*", (r) => {
      const u = r.request().url();
      if (
        u.startsWith(base + "/") ||
        u.startsWith("chrome-extension://") ||
        u.startsWith("blob:")
      )
        return r.continue();
      external.push(u);
      return r.abort();
    });
    const watch = (p) => p.on("pageerror", (e) => errors.push(String(e)));
    const p = await ctx.newPage();
    watch(p);
    await p.goto(base + "/ai-tinkering/bookmarker/");
    await p.waitForSelector("#edit-form");
    assert.equal(await p.locator(".card").count(), 0);
    for (const width of [1380, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 850 });
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    }
    await p.fill("#edit-url", "https://www.linkedin.com/posts/library-test/");
    await p.fill("#edit-title-input", "A saved title");
    await p.fill("#edit-author", "Test Author");
    await p.fill("#edit-folder", "Research");
    await p.fill("#edit-note", "First note");
    await p.fill("#edit-tags", "alpha, beta");
    await p.check("#edit-favorite");
    await p.click("#save-post");
    await p.waitForSelector(".card");
    await p.reload();
    await p.waitForSelector(".favorite.active");
    for (const width of [1380, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 850 });
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      assert.equal(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              "button, .card-action, summary, select, a.download, .search",
            ),
          ].every(
            (el) =>
              !el.getClientRects().length ||
              el.getBoundingClientRect().height >= 44,
          ),
        ),
        true,
      );
    }
    await p.selectOption("#mobile-folder", "Read later");
    assert.equal(await p.locator(".card").count(), 0);
    await p.selectOption("#mobile-folder", "Research");
    assert.equal(await p.locator(".card").count(), 1);
    await p.fill("#search", "absent");
    assert.equal(await p.locator(".card").count(), 0);
    await p.fill("#search", "alpha");
    assert.equal(await p.locator(".card").count(), 1);
    await p.click("[data-action=edit]");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("[data-action=edit]:focus").count(), 1);
    await p.keyboard.press("Enter");
    await p.fill("#edit-note", "Updated note");
    await p.keyboard.press("Control+Enter");
    await p.waitForSelector('.note:text("Updated note")');
    const downloadFile = async (page, sel) => {
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        page.click(sel),
      ]);
      assert.equal(await file.failure(), null);
      return file.path();
    };
    const backup = await downloadFile(p, "#export-json");
    await downloadFile(p, "#export-csv");
    await downloadFile(p, "[download]");
    p.once("dialog", (d) => d.accept());
    await p.click("[data-action=delete]");
    await p.waitForSelector("#edit-form");
    assert.equal(await p.locator(".card").count(), 0);
    console.log("Web library passed.");
    const sw =
      ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
    const origin = "chrome-extension://" + new URL(sw.url()).hostname;
    const feed = await ctx.newPage();
    watch(feed);
    await feed.goto(base + "/fixture");
    await feed.waitForSelector(".lpb-save-button");
    assert.equal(await feed.locator(".lpb-save-button").count(), 3);
    await feed.locator(".lpb-save-button").first().click();
    await feed.setViewportSize({ width: 320, height: 540 });
    assert.equal(await feed.locator(".lpb-close:focus").count(), 1);
    await feed.keyboard.press("Shift+Tab");
    assert.equal(await feed.locator(".lpb-primary:focus").count(), 1);
    await feed.keyboard.press("Escape");
    assert.equal(await feed.locator(".lpb-save-button:focus").count(), 1);
    await feed.locator(".lpb-save-button").first().click();
    await feed.selectOption("#lpb-folder", "Read later");
    await feed.fill("#lpb-note", "Synthetic note");
    await feed.fill("#lpb-tags", "team, team, project");
    await feed.click(".lpb-primary");
    await feed.waitForSelector('.lpb-toast:text("Post saved")');
    await feed
      .locator(".lpb-save-button")
      .nth(1)
      .click({ modifiers: ["Shift"] });
    await feed.waitForSelector('.lpb-toast:text("Saved to Read later")');
    await feed.locator(".lpb-save-button").nth(2).click();
    await feed.fill(
      "#lpb-url",
      "https://www.linkedin.com/posts/mock-third/?utm_source=fixture",
    );
    await feed.click(".lpb-primary");
    await feed.waitForSelector('.lpb-toast:text("Post saved")');
    const lib = await ctx.newPage();
    watch(lib);
    await lib.goto(origin + "/library.html");
    await lib.waitForSelector(".card");
    assert.equal(await lib.locator(".card").count(), 3);
    assert.equal(await lib.locator(".note").textContent(), "Synthetic note");
    assert.equal(await lib.locator(".tag").count(), 2);
    assert.equal(
      await lib.locator("a.card-action").first().getAttribute("href"),
      "https://www.linkedin.com/posts/mock-third/",
    );
    const pop = await ctx.newPage();
    watch(pop);
    await pop.goto(origin + "/popup.html");
    await pop.waitForSelector(".bookmark");
    assert.equal(await pop.locator(".bookmark").count(), 3);
    await pop.setViewportSize({ width: 320, height: 540 });
    assert.equal(
      await pop.evaluate(() => document.documentElement.scrollWidth),
      320,
    );
    await pop.fill("#search", "Synthetic note");
    assert.equal(await pop.locator(".bookmark").count(), 1);
    lib.once("dialog", (d) => d.accept());
    await lib.setInputFiles("#import-file", backup);
    await lib.waitForSelector('.card h2:has-text("A saved title")');
    const chromeBackup = await downloadFile(lib, "#export-json");
    await p.setInputFiles("#import-file", chromeBackup);
    await p.waitForSelector('.card h2:has-text("A saved title")');
    assert.equal(await p.locator(".card").count(), 4);
    await p.reload();
    await p.waitForSelector('.note:text("Updated note")');
    assert.equal(await p.locator(".favorite.active").count(), 1);
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    console.log("Extension fixture, popup and library passed offline.");
  } finally {
    await ctx.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    server.close();
    fs.rmSync(scratch, { recursive: true, force: true });
  });
