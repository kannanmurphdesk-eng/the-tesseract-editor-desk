// Book data model: chapters hold an ordered list of blocks.
// Block types: para, subheading, subsub. Stages: raw, polished, approved.
import { uid, pad2 } from './util.js';
import { cleanText } from './fmt.js';
export const FORMAT = 'tesseract-editor-desk';
export const STAGES = ['raw', 'polished', 'approved'];
export const STAGE_LABEL = { raw: 'Raw', polished: 'Polished', approved: 'Approved' };
export const TYPES = { para: 'Paragraph', subheading: 'Sub-heading', subsub: 'Small sub-heading' };
// 'divider' is a non-manuscript marker that shows where a source version starts (Edit mode only).
export const isDivider = (b) => b.type === 'divider';
export const srcKind = (b) => (b.source ? b.source.split(':')[0].trim() : 'Typed here');
export const isMatter = (c) => c.kind === 'matter';
export const TITLES = ['Why Tesseract', 'Hey Murph', 'The Drama King', 'Fix the Feed', 'The Magic Machine',
  'This is K to Z about Productivity', 'The Art of Prioritisation', 'Rameshwaram vs Amudham',
  'Social Currency', 'Done and Dusted', 'One Step Extra'];

export function emptyBook() {
  return { format: FORMAT, version: 1, book: { title: 'The Tesseract', author: 'Kannan Mohanan' },
    chapters: TITLES.map((t, i) => ({ id: 'ch' + pad2(i + 1), number: i + 1, title: t, image: null, blocks: [], notes: [] })) };
}
const BLOCK_FIELDS = ['raw', 'polished', 'stage', 'type', 'image', 'indexTerms'];
export function newBlock(type = 'para', raw = '') {
  const n = Date.now();
  return { id: uid('b'), type, raw, polished: '', stage: 'raw', notes: [], delNotes: {}, indexTerms: [], image: null, source: '', updatedAt: n, t: Object.fromEntries(BLOCK_FIELDS.map((f) => [f, n])) };
}
export function newNote(by, text = '') { const n = Date.now(); return { id: uid('n'), by, text, resolved: false, at: n, t: { text: n, resolved: n } }; }
// Stamp the fields just changed, so sync can merge per field (last writer wins).
export function stamp(o, ...fields) {
  // Fields that have no stamp yet keep their old time, so changing one field never makes the others look new.
  o.t ||= {}; const old = o.updatedAt || o.at || 0;
  for (const f of (o.stage !== undefined ? BLOCK_FIELDS : o.blocks ? ['image'] : ['text', 'resolved'])) if (o.t[f] == null) o.t[f] = old;
  const n = Date.now(); for (const f of fields) o.t[f] = n; o.updatedAt = n;
}
// Small non-secret hash, used to tie an approval to the exact text that was approved.
export function textHash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
}
export const best = (b) => (b.polished && b.polished.trim() ? b.polished : b.raw) || '';

// Block ids must be unique inside a chapter (older imports repeated some). Later repeats get a stable suffix.
function dedupeIds(blocks) { const seen = new Set(); for (const b of blocks) { let id = b.id, k = 1; while (seen.has(id)) id = b.id + '~' + ++k; b.id = id; seen.add(id); } return blocks; }
const normNote = (n) => ({ id: n.id || uid('n'), by: n.by === 'kannan' ? 'kannan' : 'zendya', ...(n.label ? { label: n.label } : {}), text: n.text || '', resolved: !!n.resolved, at: n.at || Date.now(), t: n.t && typeof n.t === 'object' ? { ...n.t } : {} });
export function normalise(data) {
  if (!data || data.format !== FORMAT || !Array.isArray(data.chapters)) throw new Error('This file is not a Tesseract Editor Desk export.');
  const base = emptyBook();
  base.book = { ...base.book, ...(data.book || {}) };
  // v1.13.0 Back notes inbox: ids of inbox notes already added, so a note is never added twice.
  if (Array.isArray(data.inboxApplied)) base.inboxApplied = [...new Set(data.inboxApplied.filter((x) => typeof x === 'string'))].slice(-500);
  base.chapters = data.chapters.map((c, i) => ({
    id: c.id || 'ch' + pad2(i + 1), number: c.number || i + 1, title: c.title || TITLES[i] || 'Chapter ' + (i + 1),
    image: c.image || null, kind: c.kind === 'matter' ? 'matter' : undefined,
    t: c.t && typeof c.t === 'object' ? { ...c.t } : {}, orderTs: c.orderTs || 0, deleted: c.deleted && typeof c.deleted === 'object' ? { ...c.deleted } : {},
    sources: Array.isArray(c.sources) ? c.sources.slice() : [],
    notes: (c.notes || []).map(normNote),
    ...(typeof c.backNotes === 'string' ? { backNotes: cleanText(c.backNotes), backNotesUpdatedAt: Number(c.backNotesUpdatedAt) || 0 } : {}),   // v1.7.0 Back notes page
    blocks: dedupeIds((c.blocks || []).map((b) => ({
      id: b.id || uid('b'), type: TYPES[b.type] || b.type === 'divider' || b.type === 'image' ? b.type : 'para', source: b.source || '', raw: cleanText(b.raw ?? ''), polished: cleanText(b.polished ?? ''),
      stage: STAGES.includes(b.stage) ? b.stage : 'raw',
      notes: (b.notes || []).map(normNote), delNotes: b.delNotes && typeof b.delNotes === 'object' ? { ...b.delNotes } : {},
      indexTerms: Array.isArray(b.indexTerms) ? b.indexTerms.filter(Boolean) : [],
      image: b.image || null, ...(typeof b.imagePath === 'string' && b.imagePath ? { imagePath: b.imagePath } : {}), ...(typeof b.caption === 'string' ? { caption: cleanText(b.caption) } : {}), updatedAt: b.updatedAt || 0, t: b.t && typeof b.t === 'object' ? { ...b.t } : undefined, approvedAt: b.approvedAt, approvedFor: b.approvedFor,
    }))),
  }));
  return base;
}

export function stats(ch, src = 'all') {
  const s = { raw: 0, polished: 0, approved: 0, total: 0, notes: 0, pending: 0, pct: 0, cnotes: src === 'all' ? (ch.notes || []).filter((n) => !n.resolved).length : 0 };
  for (const b of ch.blocks) {
    if (isDivider(b) || (src !== 'all' && srcKind(b) !== src)) continue;
    s[b.stage]++; s.total++;
    s.notes += b.notes.filter((n) => !n.resolved).length;
  }
  s.pending = s.total - s.approved;
  s.pct = s.total ? Math.round((s.approved / s.total) * 100) : 0;
  return s;
}
export function totals(book, src = 'all') {
  const t = { raw: 0, polished: 0, approved: 0, total: 0, notes: 0, pending: 0, pct: 0, cnotes: 0 };
  for (const c of book.chapters) { const s = stats(c, src); for (const k of ['raw', 'polished', 'approved', 'total', 'notes', 'pending', 'cnotes']) t[k] += s[k]; }
  t.pct = t.total ? Math.round((t.approved / t.total) * 100) : 0;
  return t;
}
export const pageList = (book) => ['cover', 'toc', 'dashboard', ...book.chapters.filter((c) => !isMatter(c)).map((c) => c.id), ...book.chapters.filter(isMatter).map((c) => c.id), 'index'];
export function sourceKinds(book) {
  const m = new Map();
  for (const c of book.chapters) for (const b of c.blocks) if (!isDivider(b)) m.set(srcKind(b), (m.get(srcKind(b)) || 0) + 1);
  const order = ['Google Doc', 'Kindle', 'Notion', 'Typed here'];
  return [...m.entries()].sort((a, b) => (order.indexOf(a[0]) + 1 || 9) - (order.indexOf(b[0]) + 1 || 9));
}
export function findBlock(book, id) {
  for (const c of book.chapters) { const i = c.blocks.findIndex((b) => b.id === id); if (i > -1) return { ch: c, b: c.blocks[i], i }; }
  return null;
}
