// Fictional posts written for this demo. Edits disappear when the tab is reloaded.
(() => {
  const samples = [
    ["Mira Das", "Writing ideas", "I used to edit the headline first. Now I ask a colleague which sentence they would quote to a friend, then try opening with that sentence.", ["writing", "editing"], "Try this on Friday’s draft.", true, false],
    ["Aman Rao", "Hiring", "We give design candidates one screen to critique and ten minutes to ask questions. The questions tell us which assumptions they would test first.", ["design", "interviews"], "", false, false],
    ["Zoya Mehta", "Read later", "An afternoon in our support inbox convinced me to rename one button. Three different customers used exactly the same words for it.", ["product", "research"], "Look through the last five support threads.", false, true],
    ["Dev Patel", "Investing", "Our book club is comparing how three businesses describe their busiest season. We’re reading the customer stories before opening the spreadsheets.", ["reading", "business"], "", true, true],
    ["Isha Sen", "Gyaan", "For each project on my desk I keep one line describing what I’m waiting for. It makes it much easier to pick up the thread after a holiday.", ["habits", "planning"], "Add a waiting column to the weekly list.", true, false],
    ["Kabir Jain", "Hiring", "Before the interview panel meets, everyone writes down one specific example from the conversation. We compare evidence before discussing a score.", ["teams", "interviews"], "", false, true],
    ["Nina Roy", "Read later", "I spent Saturday building a small shelf for my desk. A cardboard model helped me catch a mistake with the monitor height before cutting any wood.", ["making", "prototype"], "", false, false],
    ["Arjun Gill", "Writing ideas", "Here’s a prompt for the next team newsletter. Pick an ordinary decision from this week and describe the one thing that made it difficult.", ["newsletter", "writing"], "Ask the team for a story.", false, true],
    ["Diya Kapoor", "Investing", "I keep a notebook of questions after each company presentation. Six months later I reopen it and mark the questions the next report answered.", ["notes", "research"], "", false, false]
  ];
  const data = {
    lpbBookmarks: samples.map(([author, folder, preview, tags, note, favorite, read], i) => ({
      id: 'sample-' + i, url: '#sample-' + i, author, folder, preview, tags, note, favorite, read,
      savedAt: new Date(Date.UTC(2026, 7, 25 - i, 9)).toISOString()
    }))
  };
  const dispatch = createBookmarkStore({
    async get() { return structuredClone(data); },
    async set(changes) { Object.assign(data, structuredClone(changes)); }
  });
  window.demoRequest = message => {
    if (["SAVE_BOOKMARK", "IMPORT_DATA"].includes(message.type)) throw new Error("Sample library only");
    return dispatch(message);
  };
  document.querySelector("#reset-demo").addEventListener("click", () => location.reload());
})();
