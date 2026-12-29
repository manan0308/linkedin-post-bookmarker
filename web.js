// One atomic write per change. Web Locks prevent two open tabs from racing.
(() => {
  const key = "linkedin-post-bookmarker:v1";
  const read = () => JSON.parse(localStorage.getItem(key) || "{}");
  const dispatch = createBookmarkStore({
    async get() { return read(); },
    async set(changes) {
      try {
        localStorage.setItem(key, JSON.stringify({ ...read(), ...changes }));
      } catch {
        throw new Error("Unable to save. Check browser storage permissions and available space.");
      }
    }
  });
  window.bookmarkRequest = message => navigator.locks
    ? navigator.locks.request(key, () => dispatch(message))
    : dispatch(message);
  window.addEventListener("storage", event => {
    if (!event.key || event.key === key) window.dispatchEvent(new Event("librarychange"));
  });
})();
