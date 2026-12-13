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
