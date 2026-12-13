# The Tesseract Editor Desk

A book-style editor desk for the manuscript of *The Tesseract* by Kannan Mohanan.

- Plain HTML, CSS and vanilla JS. No framework, no build step.
- Works offline as a PWA (`sw.js`, bump `CACHE` on every release).
- The working copy lives in this browser's localStorage. Images live in IndexedDB.
- No manuscript text and no secrets are stored in this repo. Load the book with **Menu > Import JSON**.

## Files
- `index.html` app shell
- `css/book.css` all styles, scoped under `.ted-` class names
- `js/app.js` navigation and editing
- `js/model.js` data model (chapters, blocks, stages, notes)
- `js/render.js` page renderers (cover, contents, dashboard, chapter, index)
- `js/flip.js` page-turn animation
- `js/store.js` storage, with the `syncAdapter` seam for later cloud sync
- `js/images.js` IndexedDB images
- `js/pin.js` approval PIN (salted SHA-256)
- `js/io.js` Markdown and JSON export, JSON import

## Data format
`{ format: "tesseract-editor-desk", version: 1, book: {title, author}, chapters: [{ id, number, title, image, blocks: [{ id, type: "para"|"subheading"|"subsub", raw, polished, stage: "raw"|"polished"|"approved", notes: [{ id, by: "kannan"|"zendya", text, resolved }], indexTerms: [], image }] }] }`

## Dropbox sync

Menu, then **Connect Dropbox** (once per device). Sign in and allow access to the "Tesseract Editor Desk" app folder. No server and no secret: sign-in is OAuth2 PKCE straight from the browser, and the refresh token stays on that device.

- The book is one file, `/book.json`, in the app folder. Two devices merge field by field, newest edit wins. A newer remote edit is never overwritten by an older local one, and local edits are never dropped.
- Before each overwrite the previous `book.json` is copied to `/backups/book-YYYYMMDD-HHMM.json`. The last 20 are kept.
- Sync runs on open, about 5 seconds after you stop editing, when the tab becomes visible again, when the network returns, and every 2 minutes while open. The top bar shows Synced, Syncing, Offline or Error. Tap it to retry.
- Images are separate files in `/images/<id>.jpg`, fetched when first shown and cached on the device.
- **Assistant notes inbox.** Drop a JSON file in `/zendya-notes/`. Its notes are added as Zendya red-pen notes on the next sync, and the file moves to `/zendya-notes/merged/`. Unreadable files go to `/zendya-notes/failed/`.
  ```json
  { "notes": [ { "chapter": 3, "quote": "start of the paragraph", "text": "Tighten this." },
               { "chapter": "ch03", "blockId": "ch03-...", "text": "Aimed by block id." } ],
    "chapterNotes": [ { "chapter": 3, "label": "Overall", "text": "Good pace." } ] }
  ```
  A note whose paragraph cannot be found is kept as a chapter note, so nothing is lost. The same file never adds a note twice.
- **Forgot PIN?** on the PIN dialog asks Dropbox for a fresh sign-in, then lets you set a new PIN. The PIN itself is never sent to Dropbox.
- Import JSON now merges into the book instead of replacing it.
- App key and redirect URI are in `js/config.js`. The app key is public by design.
