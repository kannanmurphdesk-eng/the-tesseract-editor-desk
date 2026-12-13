// Assistant notes inbox: JSON files dropped in /zendya-notes/ become Zendya red-pen notes.
// File shape (any of these):
//   { "notes": [ { "chapter": 3, "quote": "start of the paragraph", "text": "the note" } ], "chapterNotes": [ { "chapter": 3, "label": "Overall", "text": "..." } ] }
//   [ { "chapter": "ch03", "blockId": "ch03-...", "text": "..." } ]
// "chapter" is a number, "ch03" or "matter". Aim a note at a paragraph with "blockId" or with "quote" (part of its text).
// Notes are always added as Zendya notes. The same file never adds a note twice.
import { textHash, best, isDivider } from './model.js';

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
function findChapter(book, key) {
  if (key == null || key === '') return null;
  const k = String(key).trim().toLowerCase();
  return book.chapters.find((c) => c.id.toLowerCase() === k) || book.chapters.find((c) => String(c.number) === k.replace(/^ch(apter)?\s*/, '') && c.kind !== 'matter') || (k === 'matter' ? book.chapters.find((c) => c.kind === 'matter') : null) || null;
}
function allNoteIds(book) {
  const s = new Set();
  for (const c of book.chapters) {
    (c.notes || []).forEach((n) => s.add(n.id));
    for (const b of c.blocks) { b.notes.forEach((n) => s.add(n.id)); Object.keys(b.delNotes || {}).forEach((k) => s.add(k)); }
  }
  return s;
}
export function applyInbox(book, fileName, data, now = Date.now()) {
  const items = Array.isArray(data) ? data : [...(data.notes || []), ...(data.chapterNotes || []).map((x) => ({ ...x, chapterNote: true }))];
  const have = allNoteIds(book);
  let added = 0, unplaced = 0;
  items.forEach((it, i) => {
    const text = String(it?.text || '').trim(); if (!text) return;
    const id = 'zn-' + (it.id ? String(it.id).replace(/[^\w-]/g, '') : textHash(fileName + '|' + i + '|' + text));
    if (have.has(id)) return;
    have.add(id);
    let ch = findChapter(book, it.chapter), blk = null, label = '';
    if (it.blockId) for (const c of book.chapters) { const f = c.blocks.find((b) => b.id === it.blockId); if (f) { blk = f; ch = c; break; } }
    const needle = norm(it.quote || it.match);
    if (!blk && !it.chapterNote && needle && ch) blk = ch.blocks.find((b) => !isDivider(b) && norm(b.raw + ' ' + b.polished).includes(needle)) || null;
    const note = { id, by: 'zendya', text, resolved: false, at: now, t: { text: now, resolved: now } };
    if (blk) { blk.notes.push(note); blk.updatedAt = Math.max(blk.updatedAt || 0, now); added++; return; }
    if (!ch) { ch = book.chapters.find((c) => c.kind === 'matter') || book.chapters[0]; label = 'Zendya note (chapter not found)'; unplaced++; }
    else if (!it.chapterNote && (it.quote || it.match || it.blockId)) { label = 'Zendya note (paragraph not found: "' + String(it.quote || it.match || it.blockId).slice(0, 60) + '")'; unplaced++; }
    else label = it.label ? 'Zendya: ' + it.label : 'Zendya note';
    ch.notes = ch.notes || [];
    ch.notes.push({ ...note, label });
    added++;
  });
  return { added, unplaced };
}
