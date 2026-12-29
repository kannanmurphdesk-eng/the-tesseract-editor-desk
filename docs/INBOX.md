# Back notes inbox (v1.13.0)

A simple way to add text to a chapter's Back notes without re-uploading the whole `book.json`.

The assistant (or anyone) creates a small JSON file in the app folder's inbox:

`/Apps/Tesseract Editor Desk/inbox/`

The app only ever sees paths inside its own app folder, so from the app's side this is `/inbox/`.

When the Editor Desk opens or syncs with Dropbox, it:

1. loads and merges `book.json` as usual,
2. lists `/inbox/` and reads each `.json` file there,
3. adds the note to that chapter's Back notes and stamps the chapter's `backNotesUpdatedAt`,
4. saves the book through the normal sync path (the previous `book.json` is backed up to `/backups/` as usual),
5. moves the processed file to `/inbox/done/`,
6. shows a short message, for example "Added 1 note from inbox to Chapter 5 back notes".

## File format

One note per file. Suggested name: `2026-12-29T0952-ch5-example.json`.

```json
{
  "id": "2026-12-29T0952-ch5-example",
  "chapter": 5,
  "text": "{{r}}Heading{{/r}}\n- A point",
  "after": "optional part of an existing back-notes line",
  "createdAt": "2026-12-29T09:52:00+05:30"
}
```

- `id`: a unique string. It stops the same note being added twice. If it is missing, the file name is used instead.
- `chapter`: 1-based by chapter order in the book (5 means Chapter 5). A chapter title also works, for example `"The Magic Machine"`. `"ch05"` and `"Chapter 5"` are accepted too.
- `text`: the text to add. `\n` starts a new line. The usual Back notes markup works: red pen `{{r}}...{{/r}}`, highlighters `{{y}}`, `{{g}}`, `{{b}}`, `{{p}}`, italic `{{i}}...{{/i}}`, and a line starting with `> ` is shown as a quote.
- `after` (optional): part of an existing Back notes line. The text is inserted straight after the first line that contains it. If `after` is missing or not found, the text is added at the end of the chapter's Back notes, with one blank line before it.
- `createdAt` (optional): when the file was made. For reference only.

## Safety

- **Never added twice.** The book keeps a top-level list `inboxApplied` of the ids already added (the last 500). A file whose id is already in the list is not applied again; it is only moved to `/inbox/done/`. So two devices, or a move that failed, cannot double-insert. Sync merges this list by joining both copies.
- **Never blocks the book.** If there is no `/inbox/` folder, nothing happens. A file that is not valid JSON, has no text, or names a chapter that does not exist is moved to `/inbox/failed/` and the rest carry on.
- If the Back notes are being edited on that device at that moment, the inbox waits for the next sync, so typing is not overwritten.
- Files are processed in file-name order.

## Dropbox permissions

No new permission is needed. The app already lists, reads, creates folders and moves files in its app folder (the older `/zendya-notes/` inbox does the same), so no new sign-in is needed.
