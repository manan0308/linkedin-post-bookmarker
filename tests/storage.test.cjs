const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "store.js"), "utf8");
const createStore = vm.runInThisContext(source + "\ncreateBookmarkStore");

function fixture() {
  const data = {};
  return createStore({
    get: async () => structuredClone(data),
    set: async (changes) => Object.assign(data, structuredClone(changes)),
  });
}

const link = (id) =>
  "https://www.linkedin.com/feed/update/urn:li:activity:" + id + "/";
const save = (id, extra = {}) => ({
  type: "SAVE_BOOKMARK",
  bookmark: { url: link(id), ...extra },
});

test("normalises post links, deduplicates and retains notes on quick save", async () => {
  const send = fixture();
  const initial = await send(
    save(1, {
      url: link(1) + "?utm_source=test#demo",
      tags: ["demo", "demo"],
      note: "Sample",
      folder: "Hiring",
    }),
  );
  assert.equal(initial.bookmark.url, link(1));
  assert.deepEqual(initial.bookmark.tags, ["demo"]);
  const duplicate = await send({ ...save(1), quick: true });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.bookmark.note, "Sample");
  assert.equal(duplicate.bookmark.id, initial.bookmark.id);
  assert.equal((await send({ type: "GET_DATA" })).bookmarks.length, 1);
});

test("supports edits, read status, favorites and moving a saved post", async () => {
  const send = fixture();
  const { bookmark } = await send(save(2));
  const changes = {
    favorite: true,
    read: true,
    folder: "Books",
    note: "Read again",
    tags: ["new"],
  };
  const updated = await send({
    type: "UPDATE_BOOKMARK",
    id: bookmark.id,
    changes,
  });
  for (const [key, value] of Object.entries(changes))
    assert.deepEqual(updated[key], value);
  const result = await send({ type: "DELETE_FOLDER", name: "Books" });
  assert.equal(result.bookmarks[0].folder, "Read later");
  await send({ type: "DELETE_BOOKMARK", id: bookmark.id });
  assert.equal((await send({ type: "GET_DATA" })).bookmarks.length, 0);
});

test("merges synthetic backups, skips unsupported links and regenerates imported IDs", async () => {
  const send = fixture();
  const { bookmark } = await send(save(3));
  const payload = {
    bookmarks: [
      { url: link(3), note: "Edited" },
      {
        url: "https://www.linkedin.com/posts/demo-article/",
        id: "external-id",
        tags: ["idea"],
      },
      { url: "https://example.org/posts/demo" },
    ],
  };
  const { bookmarks, skipped } = await send({ type: "IMPORT_DATA", payload });
  assert.equal(skipped, 1);
  assert.equal(bookmarks.length, 2);
  assert.equal(
    bookmarks.find((item) => item.id === bookmark.id).note,
    "Edited",
  );
  assert.equal(
    bookmarks.some((item) => item.id === "external-id"),
    false,
  );
});

test("keeps concurrent saves and limits save context to one post", async () => {
  const send = fixture();
  await Promise.all([send(save(10)), send(save(11)), send(save(12))]);
  const context = await send({ type: "GET_SAVE_CONTEXT", url: link(11) });
  assert.equal(context.existing.url, link(11));
  assert.equal(context.bookmarks, undefined);
  assert.equal((await send({ type: "GET_DATA" })).bookmarks.length, 3);
});

test("rejects unrelated links and reserved names then continues handling requests", async () => {
  const send = fixture();
  await assert.rejects(
    send(save(1, { url: "https://example.com/posts/demo" })),
    /LinkedIn/,
  );
  await assert.rejects(
    send({ type: "CREATE_FOLDER", name: "Unread" }),
    /reserved/,
  );
  await send({ type: "CREATE_FOLDER", name: "Hiring" });
  assert.equal(
    (await send({ type: "CREATE_FOLDER", name: "hiring" })).name,
    "Hiring",
  );
  assert.equal((await send({ type: "GET_DATA" })).bookmarks.length, 0);
});

test("the extension only requests storage and runs its content script on LinkedIn", () => {
  const manifest = require("../manifest.json");
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.deepEqual(manifest.content_scripts[0].matches, [
    "https://www.linkedin.com/*",
  ]);
  assert.equal(manifest.host_permissions, undefined);
});

test("edits links and titles, preserves them in backups, and avoids accidental overwrites", async () => {
  const send = fixture();
  const { bookmark } = await send(
    save(89, { title: "Original", author: "Writer" }),
  );
  await assert.rejects(
    send({ ...save(89), createOnly: true }),
    /already saved/,
  );
  await send(save(90));
  await assert.rejects(
    send({
      type: "UPDATE_BOOKMARK",
      id: bookmark.id,
      changes: { url: link(90) },
    }),
    /already uses/,
  );
  await send({
    type: "UPDATE_BOOKMARK",
    id: bookmark.id,
    changes: {
      url: "linkedin.com/posts/test/",
      title: "Revised",
      author: "Editor",
    },
  });
  const payload = await send({ type: "GET_DATA" });
  const restored = await fixture()({ type: "IMPORT_DATA", payload });
  const result = restored.bookmarks.find((item) =>
    item.url.endsWith("/posts/test/"),
  );
  assert.equal(result.title, "Revised");
  assert.equal(result.author, "Editor");
  assert.equal(restored.added, 2);
});
