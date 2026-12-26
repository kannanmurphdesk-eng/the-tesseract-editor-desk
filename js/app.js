// The Tesseract Editor Desk: app shell, navigation and editing.
import { $, $$, toast, autosize, esc } from './util.js';
import * as M from './model.js';
import * as S from './store.js';
import * as R from './render.js';
import * as IO from './io.js';
import * as IMG from './images.js';
import { askPin, setForgotHandler, resetPin } from './pin.js';
import * as SYNC from './sync.js';
import { mergeBooks } from './merge.js';
import { flip } from './flip.js';
import * as MS from './manuscript.js';
import * as FMT from './fmt.js';
import * as BN from './backnotes.js';

{ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/manuscript.css'; document.head.append(l); }
let book = S.load();
const prefs = S.prefs();
let pages = M.pageList(book);
let current = 'cover';
const pageEl = $('#ted-page');

let tab = 'ms';          // 'ms' manuscript | 'notes' back notes
let editingId = null;    // paragraph open in the editor
let newParaId = null;    // v1.8.0: the paragraph just added with + Paragraph, until it is saved or discarded
let selectedId = null;   // v1.6.2: the paragraph or image tapped in the plain reading view; its controls show beneath it
const ctx = () => ({ mode: 'view', pen: 'none', tab });
const chapterOf = (id) => book.chapters.find((c) => c.id === id);
const label = (id) => chapterOf(id)?.kind === 'matter' ? 'Front and back matter' : id === 'cover' ? 'Cover' : id === 'toc' ? 'Contents' : id === 'dashboard' ? 'Dashboard' : id === 'index' ? 'Index' : 'Ch ' + chapterOf(id).number + ' · ' + chapterOf(id).title;

function renderInto(id) {
  current = id;
  const ch = chapterOf(id);
  let html = id === 'cover' ? R.cover(book) : id === 'toc' ? R.toc(book, pages) : id === 'dashboard' ? R.dashboard(book, prefs.src) : id === 'index' ? R.index(book) : R.chapter(ch, ctx());
  const i = pages.indexOf(id);
  if (id !== 'cover') html += '<footer class="ted-pfoot"><button type="button" class="ted-pnav" data-nav="-1"' + (i <= 0 ? ' disabled' : '') + '>&#8249; ' + (i > 0 ? esc(shortLabel(pages[i - 1])) : '') + '</button><span class="ted-pno">' + (i + 1) + ' / ' + pages.length + '</span><button type="button" class="ted-pnav" data-nav="1"' + (i >= pages.length - 1 ? ' disabled' : '') + '>' + (i < pages.length - 1 ? esc(shortLabel(pages[i + 1])) : '') + ' &#8250;</button></footer>';
  pageEl.innerHTML = html;
  pageEl.className = 'ted-page ted-pg-' + (ch ? 'chapter' : id) + ' ted-mode-view' + (ch ? ' ted-tab-' + tab : '');
  $('#ted-where').textContent = label(id);
  document.title = (id === 'cover' ? '' : label(id) + ' · ') + 'The Tesseract Editor Desk';
  if (location.hash !== '#/' + id) history.replaceState(null, '', '#/' + id);
  if (editingId && tab === 'ms') showEditor(editingId);
  if (selectedId && tab === 'ms' && !editingId) document.getElementById('b-' + selectedId)?.classList.add('is-selected');
  else if (tab !== 'ms' || editingId) selectedId = null;
  requestAnimationFrame(() => $$('textarea', pageEl).forEach(autosize));
  IMG.hydrate(pageEl);
}
const shortLabel = (id) => (chapterOf(id)?.kind === 'matter' ? 'Extras' : id.startsWith('ch') ? 'Ch ' + chapterOf(id).number : label(id));
const hasNotes = (ch) => ch.blocks.some((b) => b.notes.some((n) => prefs.mode === 'edit' || !n.resolved));

async function go(id, { dir, blk } = {}) {
  if (!pages.includes(id)) id = 'cover';
  if (id === current && !blk) return;
  if (editingId && id !== current) finishEdit(false);
  S.flush();
  const d = dir ?? (Math.sign(pages.indexOf(id) - pages.indexOf(current)) || 1);
  if (id === current) renderInto(id);
  else await flip(d, () => renderInto(id), { quick: prefs.mode === 'edit' });
  if (blk) { const el = document.getElementById('b-' + blk); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('is-flash'); setTimeout(() => el.classList.remove('is-flash'), 1600); } }
}
const step = (n) => { const i = pages.indexOf(current) + n; if (i >= 0 && i < pages.length) go(pages[i], { dir: n }); };

function rerender(keepScroll = true) { const y = scrollY; renderInto(current); if (keepScroll) scrollTo(0, y); }
function setMode(m) {
  prefs.mode = m; S.setPrefs(prefs);
  document.body.classList.toggle('ted-editing', m === 'edit');
  $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  rerender();
}
function setPen(p) { prefs.pen = p; S.setPrefs(prefs); $('#ted-pen').value = p; rerender(); }

// ---------- block editing ----------
function blockCtx(el) { const host = el.closest('.ted-blk'); if (!host) return null; const f = M.findBlock(book, host.dataset.id); return f && { ...f, host }; }
function refreshChrome(host, b) {
  host.classList.toggle('is-approved', b.stage === 'approved');
  const foot = host.querySelector('.ted-ms-foot');
  if (foot) foot.outerHTML = MS.footHtml(b, b.notes.length);
  updateCount();
}
function updateCount() {
  const ch = chapterOf(current), el = pageEl.querySelector('.ted-ms-count');
  if (ch && el) { const s = M.stats(ch); el.textContent = s.approved + ' of ' + s.total + ' approved'; }
}
// ---------- manuscript editor ----------
function showEditor(id) {
  const f = M.findBlock(book, id), host = document.getElementById('b-' + id);
  if (!f || !host) { editingId = null; return; }
  if (host.querySelector('.ted-ms-ed')) return;
  editingId = id;
  host.classList.add('is-editing');
  host.querySelectorAll('.ted-p, .ted-h2, .ted-h3, .ted-quote, .ted-scene, .ted-ms-placeholder, .ted-ms-foot').forEach((el) => { el.hidden = true; });
  host.insertAdjacentHTML('beforeend', MS.editorHtml(f.b, newParaId === id));
}
// Snapshot taken when the editor opens, so Done can tell whether the text really changed and Cancel can undo.
let editStart = null;
function startSnapshot(id) {
  const f = M.findBlock(book, id); if (!f) { editStart = null; return; }
  const b = f.b, field = b.polished && b.polished.trim() ? 'polished' : 'raw';
  editStart = { id, field, value: b[field], approved: b.stage === 'approved' };
}
// Finish the open edit. cancel=true restores the text from when the editor opened.
function finishEdit(cancel = false) {
  if (!editingId) return;
  const id = editingId; editingId = null;
  if (newParaId === id) {   // v1.8.0: a brand-new paragraph that is cancelled or left empty is discarded
    newParaId = null;
    const f0 = M.findBlock(book, id);
    if (f0 && (cancel || !M.best(f0.b).trim())) {
      const ch = f0.ch; ch.blocks.splice(f0.i, 1); (ch.deleted ||= {})[id] = Date.now(); ch.orderTs = Date.now();
      editStart = null; selectedId = null; S.flush(); rerender(); return;
    }
    if (f0) toast('Paragraph added.');
  }
  const f = M.findBlock(book, id);
  if (f && editStart && editStart.id === id) {
    const b = f.b, field = editStart.field;
    if (cancel && b[field] !== editStart.value) { b[field] = editStart.value; touch(b, field); }
    const changed = b[field] !== editStart.value;
    if (!cancel && changed && b.stage === 'approved') {
      b.stage = b.polished.trim() ? 'polished' : 'raw'; delete b.approvedAt; delete b.approvedFor; touch(b, 'stage');
      toast('Edited after approval. It needs approval again.');
    }
  }
  editStart = null; selectedId = null; S.flush(); rerender();
}
function closeEditor() { finishEdit(false); }
// ---------- WYSIWYG selection ----------
// Phones drop the selection when a toolbar button is tapped, so remember the last selection inside the editor.
let savedRange = null;
document.addEventListener('selectionchange', () => {
  const sel = getSelection(); if (!sel || !sel.rangeCount) return;
  const r = sel.getRangeAt(0), ed = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement)?.closest('.ted-ms-ed');
  if (ed && ed.contains(r.endContainer)) savedRange = r.cloneRange();
});
// Keep the selection when a toolbar button is pressed (mouse and touch).
pageEl.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-fmt]')) e.preventDefault(); });
pageEl.addEventListener('mousedown', (e) => { if (e.target.closest('[data-fmt]')) e.preventDefault(); });
function editorRange(ed) {
  const sel = getSelection();
  if (sel && sel.rangeCount && ed.contains(sel.getRangeAt(0).startContainer) && ed.contains(sel.getRangeAt(0).endContainer)) return sel.getRangeAt(0);
  if (savedRange && ed.contains(savedRange.startContainer) && ed.contains(savedRange.endContainer)) { sel.removeAllRanges(); sel.addRange(savedRange); return savedRange; }
  return null;
}
const HL_COLORS = { y: '#fff1a3', g: '#c9ecc4', b: '#c6e2f5', p: '#f8cfe0' };
const closestTag = (node, ed, tags) => { let n = node.nodeType === 1 ? node : node.parentElement; while (n && n !== ed) { if (tags.includes(n.tagName)) return n; n = n.parentElement; } return null; };
function unwrap(el) { const p = el.parentNode; while (el.firstChild) p.insertBefore(el.firstChild, el); p.removeChild(el); el.parentNode?.normalize?.(); }
// Wrap the range contents in a new element and select it.
function wrapRange(range, el) {
  const frag = range.extractContents();
  el.appendChild(frag);
  range.insertNode(el);
  const sel = getSelection(); const r = document.createRange(); r.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(r); savedRange = r.cloneRange();
}
function removeMarks(root) { root.querySelectorAll('mark').forEach(unwrap); root.querySelectorAll('[style]').forEach((el) => { el.style.backgroundColor = ''; el.style.background = ''; if (!el.getAttribute('style')) el.removeAttribute('style'); }); }
// Insert node at a collapsed range, splitting any formatting ancestors (up to "outer") so the node lands outside them.
function insertSplitting(range, node, outer) {
  let parent = range.startContainer, offset = range.startOffset;
  if (parent.nodeType === 3) { const after = parent.splitText(offset); parent = after.parentNode; offset = [...parent.childNodes].indexOf(after); }
  parent.insertBefore(node, parent.childNodes[offset] || null);
  let child = node;
  while (outer && child.parentNode && child.parentNode !== outer.parentNode) {
    const par = child.parentNode;
    const tail = par.cloneNode(false);
    while (child.nextSibling) tail.appendChild(child.nextSibling);
    par.parentNode.insertBefore(tail, par.nextSibling);
    par.parentNode.insertBefore(child, tail);
    if (!par.childNodes.length) par.remove();
    if (!tail.childNodes.length) tail.remove();
  }
}
// v1.12.0: editor -> stored codes, adding the "> " quotation marker on every line while Quote is on.
function msCodes(ed) {
  const codes = FMT.htmlToCodes(ed);
  if (ed.dataset.quote !== '1' || !codes.trim()) return codes;
  return codes.split('\n').map((l) => '> ' + l).join('\n');
}
function applyFormat(btn) {
  const host = btn.closest('.ted-blk'), ed = host?.querySelector('.ted-ms-ed'); if (!ed) return;
  const kind = btn.dataset.fmt;
  ed.focus({ preventScroll: true });
  const range = editorRange(ed);
  // v1.12.0: Quote applies to the whole paragraph, so it does not need a selection.
  if (kind === 'q') {
    const c = blockCtx(ed);
    if (c && c.b.type !== 'para') { toast('Quote is for paragraphs.'); return; }
    const on = ed.dataset.quote !== '1';
    ed.dataset.quote = on ? '1' : '0';
    btn.setAttribute('aria-pressed', String(on));
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  if (!range) return;
  if (kind === 'clear') {
    if (range.collapsed) { // nothing selected: clear the whole paragraph
      const codes = FMT.plainText(FMT.htmlToCodes(ed)); ed.textContent = codes;
    } else {
      const frag = range.extractContents(); const box = document.createElement('span'); box.appendChild(frag);
      box.querySelectorAll('b, strong, i, em, s, strike, del, mark').forEach(unwrap);
      box.querySelectorAll('[style]').forEach((el) => el.removeAttribute('style'));
      const nodes = [...box.childNodes]; const first = nodes[0], last = nodes[nodes.length - 1];
      range.insertNode(box); unwrap(box);
      if (first) { const r = document.createRange(); r.setStartBefore(first); r.setEndAfter(last); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); savedRange = r.cloneRange(); }
    }
  } else if (kind === 'b' || kind === 'i' || kind === 's') {
    const tags = kind === 'b' ? ['B', 'STRONG'] : kind === 'i' ? ['I', 'EM'] : ['S', 'STRIKE', 'DEL'];
    const active = closestTag(range.commonAncestorContainer, ed, tags) || (!range.collapsed && [...ed.querySelectorAll(tags.join(','))].find((el) => range.intersectsNode(el) && el.contains(range.startContainer) && el.contains(range.endContainer)));
    if (range.collapsed) {
      document.execCommand(kind === 'b' ? 'bold' : kind === 'i' ? 'italic' : 'strikeThrough');
    } else if (active) {
      // toggle off: if the element holds exactly the selection, unwrap it; otherwise clear this format in the selection
      const rr = document.createRange(); rr.selectNodeContents(active);
      if (rr.toString() === range.toString()) { unwrap(active); }
      else { const frag = range.extractContents(); const box = document.createElement('span'); box.appendChild(frag); box.querySelectorAll(tags.join(',')).forEach(unwrap); if (tags[0] === 'B') box.querySelectorAll('[style]').forEach((el) => { el.style.fontWeight = ''; }); const nodes = [...box.childNodes]; insertSplitting(range, box, active); unwrap(box); if (nodes[0]) { const r = document.createRange(); r.setStartBefore(nodes[0]); r.setEndAfter(nodes[nodes.length - 1]); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } }
    } else {
      wrapRange(range, document.createElement(kind));
    }
  } else if (kind.length === 2 && kind[0] === 'h') {
    const col = kind[1];
    if (range.collapsed) return;
    const m = closestTag(range.startContainer, ed, ['MARK']);
    const frag = range.extractContents(); const box = document.createElement('span'); box.appendChild(frag);
    const had = m && m.classList.contains('hl-' + col);
    removeMarks(box);
    if (had) { const nodes = [...box.childNodes]; insertSplitting(range, box, m); unwrap(box); if (nodes[0]) { const r = document.createRange(); r.setStartBefore(nodes[0]); r.setEndAfter(nodes[nodes.length - 1]); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } }
    else { const mk = document.createElement('mark'); mk.className = 'hl-' + col; mk.appendChild(box); unwrap(box); range.insertNode(mk); const r = document.createRange(); r.selectNodeContents(mk); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); savedRange = r.cloneRange(); }
  }
  ed.normalize();
  ed.dispatchEvent(new Event('input', { bubbles: true }));
}
// Paste as plain text only.
pageEl.addEventListener('paste', (e) => {
  const ed = e.target.closest?.('.ted-ms-ed'); if (!ed) return;
  e.preventDefault();
  const text = (e.clipboardData || window.clipboardData).getData('text/plain').replace(/\r\n?/g, '\n');
  document.execCommand('insertText', false, text);
});
// touch(b, 'raw', ...) stamps the fields just changed, so Dropbox sync can merge them per field.
function touch(b, ...fields) { if (fields.length) M.stamp(b, ...fields); else b.updatedAt = Date.now(); S.save(); }
function redrawBlock(host, b) {
  const tmp = document.createElement('div'); tmp.innerHTML = R.blockHtml(b, ctx());
  const next = host.nextElementSibling; // insert bar
  host.replaceWith(tmp.firstElementChild);
  if (next && next.classList.contains('ted-ins')) next.remove();
  const nh = document.getElementById('b-' + b.id);
  nh.after(tmp.firstElementChild || document.createTextNode(''));
  $$('textarea', nh).forEach(autosize); IMG.hydrate(nh);
  if (prefs.pen !== 'none' && b.notes.length) pageEl.classList.add('has-margin');
  return nh;
}

pageEl.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'ted-bn-ed') { saveBackNotes(t); return; }
  if (t.hasAttribute('data-bnfield')) {
    const nid = t.closest('[data-bn]').dataset.bn;
    for (const ch of book.chapters) for (const b of ch.blocks) { const n = b.notes.find((x) => x.id === nid); if (n) { n.text = t.value; M.stamp(n, 'text'); touch(b); } }
    return;
  }
  const c = blockCtx(t); if (!c) return;
  const { b, host } = c;
  if (t.dataset.field) {
    // v1.12.0: a paragraph marked Quote is stored with "> " at the start of each line (the marker the reading view already understands).
    b[t.dataset.field] = t.classList.contains('ted-ms-ed') ? msCodes(t) : FMT.cleanText(t.value);
    // Approval is checked when the edit is finished (Done), not on every keystroke.
    if (!t.classList.contains('ted-ms-ed')) autosize(t); touch(b, t.dataset.field);
  } else if (t.hasAttribute('data-notefield')) {
    const n = b.notes.find((x) => x.id === t.closest('[data-note]').dataset.note); if (n) { n.text = t.value; M.stamp(n, 'text'); autosize(t); touch(b); }
  } else if (t.hasAttribute('data-bnfield')) {
    const nid = t.closest('[data-bn]').dataset.bn;
    for (const c of book.chapters) for (const b of c.blocks) { const n = b.notes.find((x) => x.id === nid); if (n) { n.text = t.value; M.stamp(n, 'text'); touch(b); } }
  } else if (t.hasAttribute('data-terms')) {
    b.indexTerms = t.value.split(',').map((s) => s.trim()).filter(Boolean); touch(b, 'indexTerms');
  }
});
pageEl.addEventListener('change', (e) => {
  const t = e.target;
  if (t.hasAttribute('data-srcfilter')) { prefs.src = t.value; S.setPrefs(prefs); rerender(); return; }
  if (t.dataset.act === 'type') { const c = blockCtx(t); c.b.type = t.value; touch(c.b, 'type'); const nh = redrawBlock(c.host, c.b); nh.querySelector('.ted-eb-more').hidden = false; }
});


// ---------- Manuscript images ----------
const imgDlg = $('#ted-imgdlg');
let imgDlgState = null;
async function openImageDialog(file, target) {
  let url;
  if (!target.captionFor) { try { url = await IMG.shrinkToJpeg(file); } catch { toast('Could not read that image.'); return; } }
  imgDlgState = { url, target };
  $('#ted-imgdlg-title').textContent = target.captionFor ? 'Caption' : 'Add image';
  $('#ted-imgdlg-ok').textContent = target.captionFor ? 'Save caption' : 'Add image';
  const prev = $('#ted-imgdlg-preview');
  if (target.captionFor) { prev.hidden = true; prev.removeAttribute('src'); } else { prev.hidden = false; prev.src = url; }
  $('#ted-imgdlg-caption').value = target.caption || '';
  imgDlg.showModal();
  $('#ted-imgdlg-caption').focus();
}
function uniqueImagePath(chId) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
  const used = new Set(); for (const c of book.chapters) for (const b of c.blocks) if (b.imagePath) used.add(b.imagePath);
  let p = '/images/' + chId + '-' + stamp + '.jpg', n = 2;
  while (used.has(p)) p = '/images/' + chId + '-' + stamp + '-' + n++ + '.jpg';
  return p;
}
$('#ted-imgdlg-cancel').addEventListener('click', () => { imgDlgState = null; imgDlg.close(); });
$('#ted-imgdlg-ok').addEventListener('click', async () => {
  const st = imgDlgState; if (!st) return; imgDlgState = null;
  const caption = FMT.cleanText($('#ted-imgdlg-caption').value).trim();
  imgDlg.close();
  if (st.target.captionFor) {
    const live = M.findBlock(book, st.target.captionFor)?.b; if (!live) return;
    if (caption) live.caption = caption; else delete live.caption;
    M.stamp(live, 'caption'); S.save(); rerender(); return;
  }
  const afterId = st.target.msAfter;
  const f = M.findBlock(book, afterId); if (!f) { toast('That paragraph is no longer there.'); return; }
  const path = uniqueImagePath(f.ch.id);
  await IMG.putImage(IMG.pathKeyOf(path), st.url);
  IMG.queuePath(path);
  const ts = Date.now();
  const blk = { id: 'img-' + ts.toString(36) + '-' + Math.random().toString(36).slice(2, 8), type: 'image', source: '', raw: '', polished: '', stage: 'raw', notes: [], delNotes: {}, indexTerms: [], image: null, imagePath: path, updatedAt: ts, t: {} };
  if (caption) blk.caption = caption;
  const ch = f.ch; const i = ch.blocks.findIndex((x) => x.id === afterId);
  ch.blocks.splice(i + 1, 0, blk); ch.orderTs = ts;
  S.save(); rerender();
  const el = document.getElementById('b-' + blk.id); el?.scrollIntoView({ block: 'center' });
  const online = navigator.onLine && SYNC.isConnected?.();
  toast(online ? 'Image added.' : 'Image saved on this device. It will upload to Dropbox when online.');
  SYNC.syncSoon?.();
});
const imgInput = $('#ted-file-img');
let imgTarget = null;
imgInput.addEventListener('change', async () => {
  const file = imgInput.files[0]; imgInput.value = '';
  if (!file || !imgTarget) return;
  if (imgTarget.msAfter) { await openImageDialog(file, imgTarget); return; }
  try {
    const id = await IMG.addFromFile(file);
    const tb = imgTarget.b && M.findBlock(book, imgTarget.b.id)?.b, tc = imgTarget.ch && chapterOf(imgTarget.ch.id); // re-find: a sync may have replaced the book
    if (tb) { tb.image = id; touch(tb, 'image'); const h = document.getElementById('b-' + tb.id); if (h) redrawBlock(h, tb); }
    else if (tc) { tc.image = id; M.stamp(tc, 'image'); S.save(); rerender(); }
    toast('Image added.');
  } catch (err) { toast('Could not read that image.'); console.error(err); }
});

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a, [data-go], [data-nav]');
  if (!t) return;
  if (t.dataset.go) { e.preventDefault(); go(t.dataset.go, { blk: t.dataset.blk }); return; }
  if (t.dataset.nav) { step(+t.dataset.nav); return; }
  if (t.dataset.tab) { if (tab !== t.dataset.tab) { saveBackNotes(); finishEdit(false); tab = t.dataset.tab; rerender(false); scrollTo(0, 0); } return; }
  if (t.dataset.fmt) { applyFormat(t); return; }
  if (t.dataset.act === 'bn-red') { toggleRedPen(); return; }
  if (t.dataset.act === 'bn-hl') { toggleBnHighlight(t.dataset.hl); return; }
  if (t.dataset.act === 'bn-italic') { toggleBnItalic(); return; }
  if (t.dataset.act === 'bn-quote') { toggleBnQuote(); return; }
  if (t.dataset.act === 'ms-add-para') {
    const c = blockCtx(t);
    if (editingId) finishEdit(false);
    const ch2 = c ? c.ch : chapterOf(current); if (!ch2) return;
    const nb = M.newBlock('para', '');
    const at = c ? c.i + 1 : ch2.blocks.length;
    ch2.blocks.splice(at, 0, nb); ch2.orderTs = Date.now(); S.save();
    newParaId = nb.id; editingId = nb.id; startSnapshot(nb.id); rerender();
    const ed = document.querySelector('.ted-ms-ed'); if (ed) { ed.focus({ preventScroll: true }); document.getElementById('b-' + nb.id)?.scrollIntoView({ block: 'center' }); }
    return;
  }
  const act = t.dataset.act; if (!act) return;
  const ch = chapterOf(current);
  if (act === 'bn-jump') { const blk = t.dataset.blk; tab = 'ms'; finishEdit(false); if (current) { rerender(false); } const el = document.getElementById('b-' + blk); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('is-flash'); setTimeout(() => el.classList.remove('is-flash'), 1800); } return; }
  if (act === 'bn-resolve' || act === 'bn-del') {
    const nid = t.dataset.note;
    for (const c of [ch]) {
      const cn = (c.notes || []).find((n) => n.id === nid);
      if (cn && act === 'bn-resolve') { cn.resolved = !cn.resolved; M.stamp(cn, 'resolved'); S.save(); rerender(); return; }
      for (const b of c.blocks) { const n = b.notes.find((x) => x.id === nid); if (!n) continue;
        if (act === 'bn-resolve') { n.resolved = !n.resolved; M.stamp(n, 'resolved'); touch(b); }
        else { if (!confirm('Delete this note?')) return; b.notes = b.notes.filter((x) => x.id !== nid); (b.delNotes ||= {})[nid] = Date.now(); touch(b); }
        rerender(); return; }
    }
    return;
  }
  if (act === 'chimg-add') { imgTarget = { ch }; imgInput.click(); return; }
  if (act === 'chimg-del') { if (confirm('Remove the chapter image?')) { IMG.delImage(ch.image); ch.image = null; M.stamp(ch, 'image'); S.save(); rerender(); } return; }
  if (act === 'add') {
    const after = t.closest('.ted-ins').dataset.after;
    const nb = M.newBlock(t.dataset.type);
    const i = after ? ch.blocks.findIndex((b) => b.id === after) + 1 : 0;
    ch.blocks.splice(i, 0, nb); ch.orderTs = Date.now(); S.save(); rerender();
    document.querySelector('#b-' + nb.id + ' .ted-ta-raw')?.focus({ preventScroll: false });
    return;
  }
  if (act === 'cnote-resolve') { const n = ch.notes.find((x) => x.id === t.closest('[data-cnote]').dataset.cnote); n.resolved = !n.resolved; M.stamp(n, 'resolved'); S.save(); const open = t.closest('details').open; rerender(); if (open) document.querySelector('.ted-cnotes').open = true; return; }
  const c = blockCtx(t); if (!c) return;
  const { b, host } = c;
  switch (act) {
    case 'up': case 'down': {
      const arr = c.ch.blocks, i = c.i, j = act === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]]; c.ch.orderTs = Date.now(); S.save();
      const top = host.getBoundingClientRect().top; rerender();
      const nh = document.getElementById('b-' + b.id); scrollBy(0, nh.getBoundingClientRect().top - top);
      nh.classList.add('is-flash'); setTimeout(() => nh.classList.remove('is-flash'), 700);
      break;
    }
    case 'del':
      if (!confirm('Delete this ' + M.TYPES[b.type].toLowerCase() + '? This cannot be undone.')) return;
      c.ch.blocks.splice(c.i, 1); (c.ch.deleted ||= {})[b.id] = Date.now(); if (b.image) IMG.delImage(b.image); S.save(); rerender(); break;
    case 'more': { const m = host.querySelector('.ted-eb-more'); m.hidden = !m.hidden; t.setAttribute('aria-expanded', String(!m.hidden)); break; }
    case 'stage':
      if (b.stage === 'approved') { toast('Approved. Use Reopen to change it.'); return; }
      b.stage = b.stage === 'raw' ? 'polished' : 'raw'; touch(b, 'stage'); refreshChrome(host, b); break;
    case 'approve':
      if (!M.best(b).trim()) { toast('Write something first.'); return; }
    { // The PIN dialog is async. A Dropbox sync may swap in a merged copy of the book meanwhile, so re-find the paragraph afterwards.
      const seen = M.textHash(M.best(b)), id = b.id;
      if (!(await askPin('approve this ' + (b.type === 'para' ? 'paragraph' : 'sub-heading')))) break;
      const live = M.findBlock(book, id)?.b;
      if (!live) { toast('That paragraph is no longer there.'); break; }
      if (M.textHash(M.best(live)) !== seen) { toast('This paragraph changed on another device. Please read it again and approve.'); break; }
      live.stage = 'approved'; live.approvedAt = Date.now(); live.approvedFor = seen; touch(live, 'stage');
      const h = document.getElementById('b-' + id); if (h) refreshChrome(h, live); toast('Approved.');
      break;
    }
    case 'ms-edit': editingId = b.id; startSnapshot(b.id); rerender(); document.querySelector('.ted-ms-ed')?.focus({ preventScroll: true }); break;
    case 'ms-done': closeEditor(); break;
    case 'ms-cancel': finishEdit(true); break;
    case 'ms-image': imgTarget = { msAfter: b.id }; imgInput.click(); break;
    case 'img-caption': imgTarget = null; openImageDialog(null, { captionFor: b.id, caption: b.caption || '' }); break;
    case 'ms-del': {
      // v1.10.0: Delete from the tapped paragraph's controls. Same removal and ch.deleted record as the old delete, so sync does not bring it back.
      const kind = b.type === 'para' ? 'paragraph' : 'sub-heading';
      if (!confirm('Delete this ' + kind + '?' + (b.stage === 'approved' ? ' It is approved.' : '') + ' This cannot be undone.')) break;
      const id = b.id;
      // An approved paragraph is protected by Kannan's PIN, the same PIN that approves it.
      if (b.stage === 'approved' && !(await askPin('delete this approved ' + kind))) break;
      const live = M.findBlock(book, id);   // a sync may have replaced the book while a dialog was open
      if (!live) { toast('That ' + kind + ' is no longer there.'); break; }
      if (live.b.stage === 'approved' && b.stage !== 'approved' && !(await askPin('delete this approved ' + kind))) break;
      const again = M.findBlock(book, id); if (!again) { toast('That ' + kind + ' is no longer there.'); break; }
      again.ch.blocks.splice(again.i, 1); (again.ch.deleted ||= {})[id] = Date.now(); again.ch.orderTs = Date.now();
      if (again.b.image) IMG.delImage(again.b.image);
      if (again.b.imagePath) IMG.unqueuePath(again.b.imagePath);
      if (selectedId === id) selectedId = null;
      S.save(); rerender(); toast(kind[0].toUpperCase() + kind.slice(1) + ' deleted.');
      break;
    }
    case 'img-remove': {
      if (!confirm('Remove this image from the chapter?')) break;
      const ch = c.ch; ch.blocks.splice(c.i, 1); (ch.deleted ||= {})[b.id] = Date.now(); ch.orderTs = Date.now();
      if (b.imagePath) IMG.unqueuePath(b.imagePath);
      S.save(); rerender(); toast('Image removed.'); break;
    }
    case 'note': {
      const n = M.newNote(t.dataset.by); b.notes.push(n); touch(b);
      if (prefs.pen !== 'both' && prefs.pen !== n.by) { prefs.pen = prefs.pen === 'none' ? n.by : 'both'; S.setPrefs(prefs); $('#ted-pen').value = prefs.pen; }
      const nh = redrawBlock(host, b); nh.querySelector('[data-note="' + n.id + '"] textarea')?.focus(); break;
    }
    case 'note-resolve': { const n = b.notes.find((x) => x.id === t.closest('[data-note]').dataset.note); n.resolved = !n.resolved; M.stamp(n, 'resolved'); touch(b); redrawBlock(host, b); break; }
    case 'note-del': { if (!confirm('Delete this note?')) return; const nid = t.closest('[data-note]').dataset.note; b.notes = b.notes.filter((x) => x.id !== nid); (b.delNotes ||= {})[nid] = Date.now(); touch(b); redrawBlock(host, b); break; }
    case 'img-add': imgTarget = { b }; imgInput.click(); break;
    case 'img-del': if (confirm('Remove this image?')) { IMG.delImage(b.image); b.image = null; touch(b, 'image'); redrawBlock(host, b); } break;
  }
});

// ---------- toolbar, menu ----------
$('#ted-pen').value = prefs.pen;
$('#ted-pen').addEventListener('change', (e) => setPen(e.target.value));
const menu = $('#ted-menu');
$('#ted-menu-btn').addEventListener('click', () => { $('#ted-copy-ch').disabled = !chapterOf(current); SYNC.refreshMenu(); menu.showModal(); });
menu.addEventListener('click', async (e) => {
  if (e.target === menu) { menu.close(); return; }
  const a = e.target.closest('[data-m]')?.dataset.m; if (!a) return;
  menu.close();
  const stamp = new Date().toISOString().slice(0, 10);
  if (a === 'md') IO.download('the-tesseract-' + stamp + '.md', IO.bookMd(book), 'text/markdown');
  if (a === 'json') IO.download('the-tesseract-' + stamp + '.json', await IO.bookJson(book), 'application/json');
  if (a === 'import') $('#ted-file-json').click();
  if (a === 'copy') { const ok = await IO.copyText(IO.chapterMd(chapterOf(current))); toast(ok ? 'Chapter copied as Markdown.' : 'Could not copy.'); }
  if (a.startsWith('dbx-')) { SYNC.action(a); return; }
  if (a === 'dashboard' || a === 'index' || a === 'toc') go(a);
  if (a === 'pin') { if (await askPin('change your PIN', { force: true })) { localStorage.removeItem('ted.pin.v1'); await askPin('set a new PIN', { force: true }); toast('PIN changed.'); } }
});
$('#ted-file-json').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const next = await IO.parseImport(await file.text());
    if (!confirm('Merge "' + file.name + '" into the book on this device? Newer edits already on this device are kept. Export a JSON copy first if you want a backup.')) return;
    book = S.replace(mergeBooks(S.get(), next)); pages = M.pageList(book); renderInto(pages.includes(current) ? current : 'toc');
    toast('Imported.');
  } catch (err) { alert(err.message || 'Could not import that file.'); }
});
window.addEventListener('hashchange', () => { const id = location.hash.replace('#/', ''); if (id && id !== current && pages.includes(id)) go(id); });

// ---------- keys and swipe ----------
const typing = (el) => el && (el.matches('input, textarea, select, [contenteditable]'));
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || typing(document.activeElement) || document.querySelector('dialog[open]')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
});
let sx = 0, sy = 0, st = 0, track = false;
const stage = $('#ted-stage');
stage.addEventListener('touchstart', (e) => {
  track = e.touches.length === 1 && !typing(e.target) && !e.target.closest('.ted-eb-more, button, select');
  if (!track) return;
  sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = performance.now();
}, { passive: true });
stage.addEventListener('touchend', (e) => {
  if (!track) return; track = false;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy, dt = performance.now() - st;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8 && dt < 700 && !getSelection().toString()) step(dx < 0 ? 1 : -1);
}, { passive: true });

// ---------- Dropbox sync ----------
function onSyncApplied() {
  book = S.get(); pages = M.pageList(book);          // edits from now on go to the merged book
  if (!pages.includes(current)) { renderInto('toc'); return; }
  const a = document.activeElement;
  if (a && a.matches('textarea, input, [contenteditable]') && pageEl.contains(a)) return; // never redraw under the cursor
  rerender();
}
setForgotHandler(SYNC.forgotPin);
SYNC.init({ onApplied: onSyncApplied });
const authDone = SYNC.handleRedirect(); // strips ?code=... from the address at once, then finishes sign-in
authDone.then((r) => { if (r?.ok && r.after === 'resetpin') resetPin().then((ok) => ok && toast('New PIN set.')); });

// ---------- start ----------
document.body.classList.toggle('ted-editing', prefs.mode === 'edit');
$$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === prefs.mode)));
const start = location.hash.replace('#/', '');
renderInto(pages.includes(start) ? start : 'cover');
window.tedDebug = { get book() { return book; }, go, setMode, setPen, step };

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !new URLSearchParams(location.search).has('nosw')) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('A new version is ready.', { label: 'Refresh', run: () => { w.postMessage('skipWaiting'); } }); });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; S.flush(); location.reload(); } });
}

// ---------- v1.6.2: plain book reading; tap a paragraph or image to reveal its controls ----------
(() => {
  let down = null;
  const interactive = 'button, a, input, textarea, select, label, [contenteditable], dialog';
  pageEl.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
  pageEl.addEventListener('click', (e) => {
    if (tab !== 'ms' || !chapterOf(current) || editingId) return;
    if (e.target.closest(interactive)) return;
    const d = down; down = null;
    if (d && (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 600)) return; // a drag or long-press, not a tap
    const sel = getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim()) return;   // the user is selecting text
    const host = e.target.closest('.ted-ms-blk');
    const id = host && !host.classList.contains('is-editing') && host.querySelector('.ted-ms-foot') ? host.dataset.id : null;
    const next = id && id !== selectedId ? id : null;
    if (next === selectedId) return;
    pageEl.querySelectorAll('.ted-ms-blk.is-selected').forEach((el) => el.classList.remove('is-selected'));
    selectedId = next;
    if (next) document.getElementById('b-' + next)?.classList.add('is-selected');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && selectedId) { selectedId = null; pageEl.querySelectorAll('.ted-ms-blk.is-selected').forEach((el) => el.classList.remove('is-selected')); }
  });
})();

// ---------- v1.7.0 Back notes page ----------
let bnTimer = null;
function saveBackNotes(ed = document.getElementById('ted-bn-ed')) {
  clearTimeout(bnTimer); bnTimer = null;
  const ch = chapterOf(current); if (!ed || !ch) return;
  const codes = BN.bnCodesFromDom(ed);
  if ((ch.backNotes ?? '') === codes) return;
  ch.backNotes = codes; ch.backNotesUpdatedAt = Date.now(); S.save();
}
function scheduleBackNotes(ed) { clearTimeout(bnTimer); bnTimer = setTimeout(() => saveBackNotes(ed), 400); }
pageEl.addEventListener('focusout', (e) => { if (e.target.id === 'ted-bn-ed') saveBackNotes(e.target); });
// Paste as plain text only, so no outside formatting or HTML gets in.
pageEl.addEventListener('paste', (e) => {
  const ed = e.target.closest?.('#ted-bn-ed'); if (!ed) return;
  e.preventDefault();
  const text = (e.clipboardData || window.clipboardData)?.getData('text/plain') || '';
  document.execCommand('insertText', false, text);
});
let bnRange = null;
const bnSelIn = (ed) => { const s = getSelection(); if (!s || !s.rangeCount) return null; const r = s.getRangeAt(0); return ed.contains(r.commonAncestorContainer) ? r : null; };
document.addEventListener('selectionchange', () => {
  const ed = document.getElementById('ted-bn-ed'); if (!ed) return;
  const r = bnSelIn(ed); if (r) bnRange = r.cloneRange();
  const btn = pageEl.querySelector('.ted-bnp-red');
  if (btn && r) { btn.setAttribute('aria-pressed', String(!!markOf(r.startContainer, ed) || [...ed.querySelectorAll('mark.hl-r')].some((m) => !r.collapsed && r.intersectsNode(m)))); }
  if (r) for (const hb of pageEl.querySelectorAll('.ted-bnp-hl')) { const col = hb.dataset.hl; hb.setAttribute('aria-pressed', String(!r.collapsed && !!bnColourAt(r.startContainer, ed, col))); }
});
// Keep the selection when the Red pen button is pressed (mouse and touch).
pageEl.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-act="bn-red"], [data-act="bn-hl"], [data-act="bn-italic"], [data-act="bn-quote"]')) e.preventDefault(); });
pageEl.addEventListener('mousedown', (e) => { if (e.target.closest('[data-act="bn-hl"], [data-act="bn-italic"], [data-act="bn-quote"]')) e.preventDefault(); });
function markOf(node, ed) { const el = node.nodeType === 1 ? node : node.parentElement; const m = el?.closest('mark.hl-r'); return m && ed.contains(m) ? m : null; }
function unwrapMark(m) { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); m.remove(); p.normalize(); }
function toggleRedPen() {
  const ed = document.getElementById('ted-bn-ed'); if (!ed) return;
  const range = bnSelIn(ed) || (bnRange && ed.contains(bnRange.commonAncestorContainer) ? bnRange : null);
  ed.focus({ preventScroll: true });
  if (!range || range.collapsed) { toast('Select some words first, then tap Red pen.'); return; }
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
  const touched = [...ed.querySelectorAll('mark.hl-r')].filter((m) => range.intersectsNode(m) && m.textContent && range.toString().includes(m.textContent.slice(0, 1)) );
  const all = [...ed.querySelectorAll('mark.hl-r')].filter((m) => { const rr = document.createRange(); rr.selectNodeContents(m); return range.compareBoundaryPoints(Range.END_TO_START, rr) < 0 && range.compareBoundaryPoints(Range.START_TO_END, rr) > 0; });
  if (all.length) {
    const anchor = range.cloneRange();
    // v1.10.0: a red mark that also carries a colour keeps the colour when the red pen is removed.
    all.forEach((m) => { if (/\bhl-[ygbp]\b/.test(m.className)) m.classList.remove('hl-r'); else unwrapMark(m); });
    try { sel.removeAllRanges(); sel.addRange(anchor); bnRange = anchor.cloneRange(); } catch { bnRange = null; }
  } else {
    const frag = range.extractContents();
    const mk = document.createElement('mark'); mk.className = 'hl-r'; mk.appendChild(frag);
    range.insertNode(mk); mk.normalize();
    const r = document.createRange(); r.selectNodeContents(mk); sel.removeAllRanges(); sel.addRange(r); bnRange = r.cloneRange();
  }
  ed.normalize();
  saveBackNotes(ed);
}


// ---------- v1.10.0 Back notes highlighters (yellow, green, blue, pink) ----------
const BN_COLOURS = ['y', 'g', 'b', 'p'];
const bnColourOf = (m) => { const c = /\bhl-([ygbp])\b/.exec(m.className || ''); return c ? c[1] : null; };
function bnColourAt(node, ed, col) {
  let n = node.nodeType === 1 ? node : node.parentElement;
  while (n && n !== ed) { if (n.tagName === 'MARK' && bnColourOf(n) === col) return n; n = n.parentElement; }
  return null;
}
function bnColourAncestor(node, ed) {
  let n = node.nodeType === 1 ? node : node.parentElement;
  while (n && n !== ed) { if (n.tagName === 'MARK' && bnColourOf(n)) return n; n = n.parentElement; }
  return null;
}
// Drop colour `col` (or every colour if col is null) from marks inside root, keeping any red pen.
function bnStripColour(root, col) {
  for (const m of [...root.querySelectorAll('mark')]) {
    const c = bnColourOf(m);
    if (!c || (col && c !== col)) continue;
    m.classList.remove('hl-' + c);
    if (!m.classList.contains('hl-r')) unwrapMark(m);
  }
}
function toggleBnHighlight(col) {
  const ed = document.getElementById('ted-bn-ed'); if (!ed || !BN_COLOURS.includes(col)) return;
  const range = bnSelIn(ed) || (bnRange && ed.contains(bnRange.commonAncestorContainer) ? bnRange : null);
  ed.focus({ preventScroll: true });
  if (!range || range.collapsed) { toast('Select some words first, then tap a highlighter.'); return; }
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
  // Same rule as the manuscript: if the selection starts inside this colour, the tap removes it; otherwise it applies it.
  const had = !!bnColourAt(range.startContainer, ed, col);
  const outer = bnColourAncestor(range.startContainer, ed);
  const frag = range.extractContents();
  const box = document.createElement('span'); box.appendChild(frag);
  let node;
  if (had) { bnStripColour(box, col); node = box; }
  else {
    bnStripColour(box, null);   // one colour at a time
    const mk = document.createElement('mark'); mk.className = 'hl-' + col;
    while (box.firstChild) mk.appendChild(box.firstChild);
    node = mk;
  }
  const kids = [...node.childNodes];
  // The selection sat inside a colour mark, so the mark itself stayed in the editor around the extracted text.
  // Split that mark so the changed text lands outside it (red pen marks around it are kept).
  if (outer) insertSplitting(range, node, outer);
  else range.insertNode(node);
  for (const m of [...ed.querySelectorAll('mark')]) if (!m.textContent && !m.querySelector('br')) m.remove();   // empty leftovers
  if (node === box) unwrapMark(box);
  ed.normalize();
  try {
    const live = kids.filter((k) => k.isConnected);
    if (live.length) { const r = document.createRange(); r.setStartBefore(live[0]); r.setEndAfter(live[live.length - 1]); sel.removeAllRanges(); sel.addRange(r); bnRange = r.cloneRange(); }
  } catch { bnRange = null; }
  saveBackNotes(ed);
}

// ---------- v1.12.0 Back notes: Italic and Quote ----------
const bnRangeNow = (ed) => bnSelIn(ed) || (bnRange && ed.contains(bnRange.commonAncestorContainer) ? bnRange : null);
const bnItalicAt = (node, ed) => { let n = node.nodeType === 1 ? node : node.parentElement; while (n && n !== ed) { if (n.tagName === 'I' || n.tagName === 'EM') return n; n = n.parentElement; } return null; };
// Move node out of every <i>/<em> around it. Ancestors between the node and the italic (marks) move out together with it, so they stay on the text.
function liftOutOfItalics(node, ed) {
  for (;;) {
    let it = node.parentElement;
    while (it && it !== ed && it.tagName !== 'I' && it.tagName !== 'EM') it = it.parentElement;
    if (!it || it === ed) return;
    let branch = node;
    while (branch.parentNode !== it) branch = branch.parentNode;
    const tail = it.cloneNode(false);
    while (branch.nextSibling) tail.appendChild(branch.nextSibling);
    const head = it.cloneNode(false);
    while (it.firstChild && it.firstChild !== branch) head.appendChild(it.firstChild);
    const par = it.parentNode;
    if (head.childNodes.length) par.insertBefore(head, it);
    par.insertBefore(branch, it);
    if (tail.childNodes.length) par.insertBefore(tail, it);
    it.remove();
  }
}
function toggleBnItalic() {
  const ed = document.getElementById('ted-bn-ed'); if (!ed) return;
  const range = bnRangeNow(ed);
  ed.focus({ preventScroll: true });
  if (!range) { toast('Tap in the notes first, then tap Italic.'); return; }
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
  if (range.collapsed) {
    // no words selected: switch italic on or off for the words typed next
    document.execCommand('italic');
  } else {
    // Italic is on when the selection starts inside italics, or when the selection covers italic words (e.g. a red-pen mark wrapped around the italics).
    const active = bnItalicAt(range.startContainer, ed) || [...ed.querySelectorAll('i, em')].find((el) => el.textContent && range.intersectsNode(el) && el.contains(range.startContainer) && el.contains(range.endContainer)) || null;
    const frag = range.extractContents();
    const box = document.createElement('span'); box.appendChild(frag);
    let node;
    if (active) { box.querySelectorAll('i, em').forEach(unwrap); node = box; }
    else { const it = document.createElement('i'); while (box.firstChild) it.appendChild(box.firstChild); node = it; }
    const kids = [...node.childNodes];
    // Put the text back where it was, then lift it out of any italics around it, keeping the marks (red pen, colour) that sit between.
    range.insertNode(node);
    if (active) liftOutOfItalics(node, ed);
    if (node === box) unwrap(box);
    for (const x of [...ed.querySelectorAll('i, em')]) if (!x.textContent && !x.querySelector('br')) x.remove();
    try {
      const live = kids.filter((k) => k.isConnected);
      if (live.length) { const r = document.createRange(); r.setStartBefore(live[0]); r.setEndAfter(live[live.length - 1]); sel.removeAllRanges(); sel.addRange(r); bnRange = r.cloneRange(); }
    } catch { bnRange = null; }
  }
  ed.normalize();
  saveBackNotes(ed);
}
const BN_LINE_BLOCKS = new Set(['DIV', 'P', 'LI', 'PRE', 'H1', 'H2', 'H3', 'H4']);
// Split the notes into visual lines. Each line is a list of boundary points {node, offset} in document order.
function bnVisualLines(ed) {
  const lines = [[]];
  const add = (pt) => lines[lines.length - 1].push(pt);
  const brk = () => { if (lines[lines.length - 1].length) lines.push([]); };
  const walk = (node) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) {
        const v = ch.nodeValue;
        for (let k = 0; k < v.length; k++) { if (v[k] === '\n') brk(); else add({ node: ch, offset: k, end: k + 1 }); }
        continue;
      }
      if (ch.nodeType !== 1) continue;
      if (ch.tagName === 'BR') { lines.push([]); continue; }
      const blk = BN_LINE_BLOCKS.has(ch.tagName) || ch.tagName === 'BLOCKQUOTE';
      if (blk) brk();
      if (BN_LINE_BLOCKS.has(ch.tagName) && ch.childNodes.length === 1 && ch.firstChild.nodeName === 'BR') { lines.push([]); continue; }
      walk(ch);
      if (blk && ch.nextSibling) brk();
    }
  };
  walk(ed);
  return lines.filter((l, i) => l.length || i < lines.length - 1);
}
const bnQuoteOf = (pt, ed) => { let n = pt.node.nodeType === 1 ? pt.node : pt.node.parentElement; while (n && n !== ed) { if (n.tagName === 'BLOCKQUOTE') return n; n = n.parentElement; } return null; };
function bnPointRange(pts) {
  const r = document.createRange();
  const a = pts[0], z = pts[pts.length - 1];
  r.setStart(a.node, a.offset); r.setEnd(z.node, z.end);
  return r;
}
function toggleBnQuote() {
  const ed = document.getElementById('ted-bn-ed'); if (!ed) return;
  const range = bnRangeNow(ed);
  ed.focus({ preventScroll: true });
  if (!range) { toast('Tap in the notes first, then tap Quote.'); return; }
  const lines = bnVisualLines(ed);
  const touched = [];
  lines.forEach((pts, i) => {
    if (!pts.length) {
      // blank line: touched only when the caret is on it
      return;
    }
    const lr = bnPointRange(pts);
    const hit = range.collapsed
      ? range.compareBoundaryPoints(Range.START_TO_END, lr) >= 0 && range.compareBoundaryPoints(Range.END_TO_START, lr) <= 0
      : range.compareBoundaryPoints(Range.END_TO_START, lr) < 0 && range.compareBoundaryPoints(Range.START_TO_END, lr) > 0;
    if (hit) touched.push(i);
  });
  if (!touched.length) {
    // caret on a blank line, or empty notes: insert an empty quotation line to type into
    if (!ed.textContent.trim() && !ed.querySelector('blockquote')) {
      const bq = document.createElement('blockquote'); bq.className = 'ted-bn-quote'; bq.appendChild(document.createElement('br'));
      ed.appendChild(bq);
      const r = document.createRange(); r.setStart(bq, 0); r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); bnRange = r.cloneRange();
      saveBackNotes(ed);
    } else toast('Put the cursor on the line to quote, then tap Quote.');
    return;
  }
  const allQuoted = touched.every((i) => lines[i].every((pt) => bnQuoteOf(pt, ed)));
  // Work from the stored codes, line by line, so highlights and italic on those lines are kept.
  const codes = BN.bnCodesFromDom(ed).split('\n');
  // Map visual lines to stored lines: both are in the same order.
  for (const i of touched) {
    if (i >= codes.length) continue;
    if (allQuoted) codes[i] = codes[i].replace(/^>(?: |$)/, '');
    else if (!/^>(?: |$)/.test(codes[i])) codes[i] = '> ' + codes[i];
  }
  ed.innerHTML = BN.bnHtml(codes.join('\n')) || '';
  // put the caret at the end of the last touched line
  try {
    const after = bnVisualLines(ed)[touched[touched.length - 1]];
    const sel = getSelection();
    if (after && after.length) { const r = bnPointRange(after); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); bnRange = r.cloneRange(); }
    else bnRange = null;
  } catch { bnRange = null; }
  saveBackNotes(ed);
}

// ---------- v1.7.0 cover page: version number and Refresh ----------
async function refreshApp(btn) {
  if (btn.disabled) return;
  btn.disabled = true; btn.textContent = 'Refreshing…';
  saveBackNotes(); S.flush();
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      if (reg) {
        await reg.update().catch(() => {});
        const w = reg.waiting || reg.installing;
        if (w) {
          // a new version is ready: activate it; controllerchange reloads the page
          if (reg.waiting) reg.waiting.postMessage('skipWaiting');
          else w.addEventListener('statechange', () => { if (w.state === 'installed' && reg.waiting) reg.waiting.postMessage('skipWaiting'); });
          setTimeout(() => location.reload(), 4000);   // safety net if activation does not reload
          return;
        }
      }
    }
    if (SYNC.isConnected() && navigator.onLine) { await SYNC.syncNow(); toast('Synced.'); }
    else toast('Up to date.');
    setTimeout(() => location.reload(), 900);
  } catch (e) { console.error(e); location.reload(); }
}
document.addEventListener('click', (e) => { const t = e.target.closest('[data-act="refresh-app"]'); if (t) refreshApp(t); });
