// Book data model: chapters hold an ordered list of blocks.
// Block types: para, subheading, subsub. Stages: raw, polished, approved.
import { uid, pad2 } from './util.js';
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
export function newBlock(type = 'para', raw = '') {
  return { id: uid('b'), type, raw, polished: '', stage: 'raw', notes: [], indexTerms: [], image: null, updatedAt: Date.now() };
}
export function newNote(by, text = '') { return { id: uid('n'), by, text, resolved: false, at: Date.now() }; }
export const best = (b) => (b.polished && b.polished.trim() ? b.polished : b.raw) || '';

export function normalise(data) {
  if (!data || data.format !== FORMAT || !Array.isArray(data.chapters)) throw new Error('This file is not a Tesseract Editor Desk export.');
  const base = emptyBook();
  base.book = { ...base.book, ...(data.book || {}) };
  base.chapters = data.chapters.map((c, i) => ({
    id: c.id || 'ch' + pad2(i + 1), number: c.number || i + 1, title: c.title || TITLES[i] || 'Chapter ' + (i + 1),
    image: c.image || null, kind: c.kind === 'matter' ? 'matter' : undefined,
    notes: (c.notes || []).map((n) => ({ id: n.id || uid('n'), by: n.by === 'kannan' ? 'kannan' : 'zendya', label: n.label || '', text: n.text || '', resolved: !!n.resolved, at: n.at || Date.now() })),
    blocks: (c.blocks || []).map((b) => ({
      id: b.id || uid('b'), type: TYPES[b.type] || b.type === 'divider' ? b.type : 'para', source: b.source || '', raw: b.raw ?? '', polished: b.polished ?? '',
      stage: STAGES.includes(b.stage) ? b.stage : 'raw',
      notes: (b.notes || []).map((n) => ({ id: n.id || uid('n'), by: n.by === 'kannan' ? 'kannan' : 'zendya', text: n.text || '', resolved: !!n.resolved, at: n.at || Date.now() })),
      indexTerms: Array.isArray(b.indexTerms) ? b.indexTerms.filter(Boolean) : [],
      image: b.image || null, updatedAt: b.updatedAt || Date.now(), approvedAt: b.approvedAt,
    })),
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
