importScripts("store.js");

const dispatch = createBookmarkStore(chrome.storage.local);
const postActions = new Set(["GET_SAVE_CONTEXT", "CREATE_FOLDER", "SAVE_BOOKMARK"]);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const extensionPage = sender.url?.startsWith(chrome.runtime.getURL(""));
  if (!extensionPage && !postActions.has(message?.type)) return false;
  dispatch(message)
    .then(data => sendResponse({ ok: true, data }))
    .catch(error => sendResponse({ ok: false, error: error.message }));
  return true;
});
