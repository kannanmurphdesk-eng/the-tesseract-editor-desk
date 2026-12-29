// v1.13.0 Back notes inbox: small JSON files dropped in /inbox/ add text to a chapter's Back notes.
// File shape (one note per file):
//   { "id": "unique-string", "chapter": 5, "text": "line1\nline2", "after": "optional part of an existing back-notes line", "createdAt": "ISO" }
// "chapter" is 1-based by chapter order, or a chapter title. Without "after" (or when it is not found) the text goes at the end,
// with one blank line before it. Applied ids are remembered in the book's top-level "inboxApplied" list, so a note is never added twice.
import { cleanText } from './fmt.js';
import { bnPlain } from './backnotes.js';

export const INBOX_APPLIED_CAP = 500;
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

export function findInboxChapter(book, key) {
  const chs = book.chapters || [];
  if (typeof key === 'number' || (typeof key === 'string' && /^\s*(ch(apter)?\s*)?\d+\s*$/i.test(key))) {
    const n = typeof key === 'number' ? key : Number(String(key).replace(/^\s*ch(apter)?\s*/i, ''));
    if (!Number.isInteger(n) || n < 1) return null;
    const byOrder = chs[n - 1];
    if (byOrder && byOrder.kind !== 'matter') return byOrder;
    return chs.find((c) => c.number === n && c.kind !== 'matter') || null;
  }
  if (typeof key === 'string' && key.trim()) {
    const k = norm(key);
    return chs.find((c) => norm(c.title) === k) || chs.find((c) => String(c.id).toLowerCase() === k) || null;
  }
  return null;
}

// Returns { ok, id, chapter, reason }. Mutates book only when the note is applied.
export function applyBackNotesInbox(book, fileName, data, now = Date.now()) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'not a note object' };
  const text = cleanText(data.text ?? '').replace(/^\n+|\n+$/g, '');
  if (!text.trim()) return { ok: false, reason: 'no text' };
  const id = String(data.id ?? '').trim() || 'file:' + fileName;
  const applied = Array.isArray(book.inboxApplied) ? book.inboxApplied : [];
  if (applied.includes(id)) return { ok: true, skipped: true, id };
  const ch = findInboxChapter(book, data.chapter);
  if (!ch) return { ok: false, reason: 'chapter not found', id };
  const cur = typeof ch.backNotes === 'string' ? ch.backNotes : '';
  const after = typeof data.after === 'string' ? data.after.trim() : '';
  let next = null;
  if (after) {
    const lines = cur.split('\n');
    let i = lines.findIndex((l) => l.includes(after));
    if (i < 0) i = lines.findIndex((l) => bnPlain(l).includes(after));
    if (i < 0) { const a = norm(after); i = lines.findIndex((l) => norm(bnPlain(l)).includes(a)); }
    if (i >= 0) { lines.splice(i + 1, 0, ...text.split('\n')); next = lines.join('\n'); }
  }
  if (next == null) next = cur.trim() ? cur.replace(/\s+$/, '') + '\n\n' + text : text;
  ch.backNotes = next;
  ch.backNotesUpdatedAt = now;
  book.inboxApplied = [...applied, id].slice(-INBOX_APPLIED_CAP);
  return { ok: true, id, chapter: ch };
}

// Union of two applied-id lists: older side first, then ids only the other side has. Capped at the last 500.
export function unionApplied(a, b) {
  const A = Array.isArray(a) ? a.filter((x) => typeof x === 'string') : [];
  const B = Array.isArray(b) ? b.filter((x) => typeof x === 'string') : [];
  const out = [...A];
  const seen = new Set(A);
  for (const x of B) if (!seen.has(x)) { out.push(x); seen.add(x); }
  return out.slice(-INBOX_APPLIED_CAP);
}
