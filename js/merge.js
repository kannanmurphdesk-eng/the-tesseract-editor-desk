// Two-way merge of two copies of the book. Pure functions, no network, no DOM.
// Rule: last writer wins per field (each field has its own timestamp). Nothing is overwritten wholesale.
import { normalise, best, textHash, FORMAT } from './model.js';
import { unionApplied } from './backnotes-inbox.js';

const BF = ['raw', 'polished', 'stage', 'type', 'image', 'indexTerms'];
export const tsOf = (o, f) => (o.t && o.t[f] != null ? o.t[f] : (o.updatedAt || o.at || 0));
const js = (v) => JSON.stringify(v ?? null);
function lww(av, at, bv, bt) {
  if (at > bt) return { v: av, t: at, side: 'a' };
  if (bt > at) return { v: bv, t: bt, side: 'b' };
  if (js(av) === js(bv)) return { v: av, t: at, side: 'a' };
  return js(av) >= js(bv) ? { v: av, t: at, side: 'a' } : { v: bv, t: bt, side: 'b' }; // deterministic tie-break so both devices converge
}
const maxOf = (m) => Object.values(m).reduce((x, y) => Math.max(x, y), 0);
const blockMax = (b) => maxOf(b.t || {}) || b.updatedAt || 0;
function unionMax(a = {}, b = {}) { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = Math.max(o[k] ?? 0, v); return o; }

export function mergeNotes(an, bn, ad, bd) {
  const del = unionMax(ad, bd);
  const am = new Map(an.map((n) => [n.id, n])), bm = new Map(bn.map((n) => [n.id, n]));
  const ids = [...am.keys(), ...[...bm.keys()].filter((k) => !am.has(k))];
  const out = [];
  for (const id of ids) {
    const a = am.get(id), b = bm.get(id);
    let n;
    if (a && b) {
      const tx = lww(a.text, tsOf(a, 'text'), b.text, tsOf(b, 'text'));
      const rs = lww(a.resolved, tsOf(a, 'resolved'), b.resolved, tsOf(b, 'resolved'));
      n = { ...b, ...a, text: tx.v, resolved: rs.v, t: { text: tx.t, resolved: rs.t } };
    } else n = { ...(a || b), t: { text: tsOf(a || b, 'text'), resolved: tsOf(a || b, 'resolved') } };
    if (del[id] != null) { if (del[id] >= Math.max(n.t.text, n.t.resolved)) continue; delete del[id]; }
    out.push(n);
  }
  return { notes: out, del };
}

export function mergeBlock(a, b) {
  const o = { id: a.id, source: a.source || b.source || '', t: {} };
  const side = {};
  for (const f of BF) { const r = lww(a[f], tsOf(a, f), b[f], tsOf(b, f)); o[f] = r.v; o.t[f] = r.t; side[f] = r.side; }
  const from = side.stage === 'b' ? b : a;
  if (o.stage === 'approved') { o.approvedAt = from.approvedAt; o.approvedFor = from.approvedFor; }
  // An approval only holds for the exact text that was approved.
  if (o.stage === 'approved' && o.approvedFor && textHash(best(o)) !== o.approvedFor) {
    o.stage = o.polished && o.polished.trim() ? 'polished' : 'raw'; o.t.stage = Math.max(...BF.map((f) => o.t[f]));
    delete o.approvedAt; delete o.approvedFor;
  }
  if (o.stage !== 'approved') { delete o.approvedAt; delete o.approvedFor; }
  const nm = mergeNotes(a.notes, b.notes, a.delNotes, b.delNotes);
  o.notes = nm.notes; o.delNotes = nm.del;
  // Image blocks added by the helper script: keep their path and caption (newer block wins if both have one).
  const newer = (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a, older = newer === a ? b : a;
  { const v = newer.imagePath || older.imagePath; if (v) o.imagePath = v; }
  // Caption: last writer wins by its own stamp, so a changed or cleared caption syncs too.
  const capT = (x) => (x.t && x.t.caption) || x.updatedAt || 0;
  const cn = capT(b) > capT(a) ? b : a, co = cn === a ? b : a;
  const cap = typeof cn.caption === 'string' ? cn.caption : co.caption;
  if (cap) o.caption = cap;
  if ((a.t && a.t.caption) || (b.t && b.t.caption)) o.t.caption = Math.max(capT(a), capT(b));
  o.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0, ...Object.values(o.t));
  return o;
}

export function mergeChapter(a, b) {
  const img = lww(a.image, tsOf(a, 'image'), b.image, tsOf(b, 'image'));
  const out = { id: a.id, number: a.number, title: a.title, kind: a.kind, image: img.v, t: { image: img.t }, orderTs: Math.max(a.orderTs || 0, b.orderTs || 0),
    sources: [...new Set([...(a.sources || []), ...(b.sources || [])])] };
  const deleted = unionMax(a.deleted, b.deleted);
  const am = new Map(a.blocks.map((x) => [x.id, x])), bm = new Map(b.blocks.map((x) => [x.id, x]));
  const all = new Map();
  for (const id of new Set([...am.keys(), ...bm.keys()])) {
    const x = am.get(id), y = bm.get(id);
    const blk = x && y ? mergeBlock(x, y) : { ...(x || y), t: { ...(x || y).t } };
    if (deleted[id] != null) { if (deleted[id] >= blockMax(blk)) continue; delete deleted[id]; }
    all.set(id, blk);
  }
  const aIds = a.blocks.map((x) => x.id), bIds = b.blocks.map((x) => x.id);
  const aT = a.orderTs || 0, bT = b.orderTs || 0;
  const bWins = bT > aT || (bT === aT && aIds.join() !== bIds.join() && bIds.join() > aIds.join());
  const [baseIds, otherIds] = bWins ? [bIds, aIds] : [aIds, bIds];
  const res = baseIds.filter((id) => all.has(id));
  const inRes = new Set(res);
  let prev = null;
  for (const id of otherIds) {
    if (!all.has(id)) continue;
    if (!inRes.has(id)) { res.splice(prev ? res.indexOf(prev) + 1 : 0, 0, id); inRes.add(id); }
    prev = id;
  }
  out.blocks = res.map((id) => all.get(id));
  out.deleted = deleted;
  const nm = mergeNotes(a.notes, b.notes, a.delNotes, b.delNotes);
  out.notes = nm.notes;   // old notes are kept as they are
  // v1.7.0 Back notes page: last writer wins by its own timestamp.
  if (typeof a.backNotes === 'string' || typeof b.backNotes === 'string') {
    const bn = lww(typeof a.backNotes === 'string' ? a.backNotes : '', a.backNotesUpdatedAt || 0, typeof b.backNotes === 'string' ? b.backNotes : '', b.backNotesUpdatedAt || 0);
    out.backNotes = bn.v; out.backNotesUpdatedAt = bn.t;
  }
  return out;
}

export function mergeBooks(local, remote) {
  const L = normalise(JSON.parse(JSON.stringify(local))), R = normalise(JSON.parse(JSON.stringify(remote)));
  const rm = new Map(R.chapters.map((c) => [c.id, c])), lm = new Map(L.chapters.map((c) => [c.id, c]));
  const chapters = L.chapters.map((c) => (rm.has(c.id) ? mergeChapter(c, rm.get(c.id)) : c));
  for (const c of R.chapters) if (!lm.has(c.id)) chapters.push(c);
  const out = { format: FORMAT, version: 3, book: L.book, chapters };
  // v1.13.0: keep the union of applied inbox ids from both copies.
  if (Array.isArray(L.inboxApplied) || Array.isArray(R.inboxApplied)) out.inboxApplied = unionApplied(L.inboxApplied, R.inboxApplied);
  return out;
}

// Stable text form for equality checks (sorted keys, no volatile fields).
export function canon(book) {
  const sort = (v) => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sort(v[k])])) : v;
  const { chapters, book: meta, inboxApplied } = book;
  return JSON.stringify(sort({ meta, chapters, ...(Array.isArray(inboxApplied) && inboxApplied.length ? { inboxApplied } : {}) }));
}
