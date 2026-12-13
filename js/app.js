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

let book = S.load();
const prefs = S.prefs();
let pages = M.pageList(book);
let current = 'cover';
const pageEl = $('#ted-page');

const ctx = () => ({ mode: prefs.mode, pen: prefs.pen });
const chapterOf = (id) => book.chapters.find((c) => c.id === id);
const label = (id) => chapterOf(id)?.kind === 'matter' ? 'Front and back matter' : id === 'cover' ? 'Cover' : id === 'toc' ? 'Contents' : id === 'dashboard' ? 'Dashboard' : id === 'index' ? 'Index' : 'Ch ' + chapterOf(id).number + ' · ' + chapterOf(id).title;

function renderInto(id) {
  current = id;
  const ch = chapterOf(id);
  let html = id === 'cover' ? R.cover(book) : id === 'toc' ? R.toc(book, pages) : id === 'dashboard' ? R.dashboard(book, prefs.src) : id === 'index' ? R.index(book) : R.chapter(ch, ctx());
  const i = pages.indexOf(id);
  if (id !== 'cover') html += '<footer class="ted-pfoot"><button type="button" class="ted-pnav" data-nav="-1"' + (i <= 0 ? ' disabled' : '') + '>&#8249; ' + (i > 0 ? esc(shortLabel(pages[i - 1])) : '') + '</button><span class="ted-pno">' + (i + 1) + ' / ' + pages.length + '</span><button type="button" class="ted-pnav" data-nav="1"' + (i >= pages.length - 1 ? ' disabled' : '') + '>' + (i < pages.length - 1 ? esc(shortLabel(pages[i + 1])) : '') + ' &#8250;</button></footer>';
  pageEl.innerHTML = html;
  pageEl.className = 'ted-page ted-pg-' + (ch ? 'chapter' : id) + ' ted-mode-' + prefs.mode + (ch && prefs.pen !== 'none' && hasNotes(ch) ? ' has-margin' : '');
  $('#ted-where').textContent = label(id);
  document.title = (id === 'cover' ? '' : label(id) + ' · ') + 'The Tesseract Editor Desk';
  if (location.hash !== '#/' + id) history.replaceState(null, '', '#/' + id);
  if (prefs.mode === 'edit') requestAnimationFrame(() => $$('textarea', pageEl).forEach(autosize));
  IMG.hydrate(pageEl);
}
const shortLabel = (id) => (chapterOf(id)?.kind === 'matter' ? 'Extras' : id.startsWith('ch') ? 'Ch ' + chapterOf(id).number : label(id));
const hasNotes = (ch) => ch.blocks.some((b) => b.notes.some((n) => prefs.mode === 'edit' || !n.resolved));

async function go(id, { dir, blk } = {}) {
  if (!pages.includes(id)) id = 'cover';
  if (id === current && !blk) return;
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
  host.className = host.className.replace(/ted-st-\w+/, 'ted-st-' + b.stage);
  host.querySelector('.ted-pill').outerHTML = R.pillHtml(b);
  host.querySelector('.ted-eb-actions').innerHTML = R.actionsHtml(b);
}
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
  const c = blockCtx(t); if (!c) return;
  const { b, host } = c;
  if (t.dataset.field) {
    b[t.dataset.field] = t.value;
    const was = b.stage;
    if (b.stage === 'approved') { b.stage = 'polished'; delete b.approvedAt; delete b.approvedFor; toast('Edited after approval. Back to Polished, needs re-approval.'); }
    else if (t.dataset.field === 'polished' && t.value.trim() && b.stage === 'raw') b.stage = 'polished';
    else if (t.dataset.field === 'polished' && !t.value.trim() && b.stage === 'polished') b.stage = 'raw';
    if (was !== b.stage) refreshChrome(host, b);
    autosize(t); touch(b, t.dataset.field, ...(was !== b.stage ? ['stage'] : []));
  } else if (t.hasAttribute('data-notefield')) {
    const n = b.notes.find((x) => x.id === t.closest('[data-note]').dataset.note); if (n) { n.text = t.value; M.stamp(n, 'text'); autosize(t); touch(b); }
  } else if (t.hasAttribute('data-terms')) {
    b.indexTerms = t.value.split(',').map((s) => s.trim()).filter(Boolean); touch(b, 'indexTerms');
  }
});
pageEl.addEventListener('change', (e) => {
  const t = e.target;
  if (t.hasAttribute('data-srcfilter')) { prefs.src = t.value; S.setPrefs(prefs); rerender(); return; }
  if (t.dataset.act === 'type') { const c = blockCtx(t); c.b.type = t.value; touch(c.b, 'type'); const nh = redrawBlock(c.host, c.b); nh.querySelector('.ted-eb-more').hidden = false; }
});

const imgInput = $('#ted-file-img');
let imgTarget = null;
imgInput.addEventListener('change', async () => {
  const file = imgInput.files[0]; imgInput.value = '';
  if (!file || !imgTarget) return;
  try {
    const id = await IMG.addFromFile(file);
    if (imgTarget.b) { imgTarget.b.image = id; touch(imgTarget.b, 'image'); redrawBlock(document.getElementById('b-' + imgTarget.b.id), imgTarget.b); }
    else { imgTarget.ch.image = id; M.stamp(imgTarget.ch, 'image'); S.save(); rerender(); }
    toast('Image added.');
  } catch (err) { toast('Could not read that image.'); console.error(err); }
});

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a, [data-go], [data-nav]');
  if (!t) return;
  if (t.dataset.go) { e.preventDefault(); go(t.dataset.go, { blk: t.dataset.blk }); return; }
  if (t.dataset.nav) { step(+t.dataset.nav); return; }
  if (t.dataset.mode) { setMode(t.dataset.mode); return; }
  const act = t.dataset.act; if (!act) return;
  const ch = chapterOf(current);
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
      if (await askPin('approve this ' + (b.type === 'para' ? 'paragraph' : 'sub-heading'))) { b.stage = 'approved'; b.approvedAt = Date.now(); b.approvedFor = M.textHash(M.best(b)); touch(b, 'stage'); refreshChrome(host, b); toast('Approved.'); }
      break;
    case 'reopen': b.stage = b.polished.trim() ? 'polished' : 'raw'; delete b.approvedAt; delete b.approvedFor; touch(b, 'stage'); refreshChrome(host, b); break;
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
  if (a && a.matches('textarea, input') && pageEl.contains(a)) return; // never redraw under the cursor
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
