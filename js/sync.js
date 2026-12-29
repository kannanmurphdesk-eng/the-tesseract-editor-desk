// Dropbox sync: one book.json in the app folder, merged per field, with backups, an assistant notes inbox and images.
import { $, toast } from './util.js';
import * as S from './store.js';
import * as D from './dropbox.js';
import * as M from './model.js';
import * as IMG from './images.js';
import { mergeBooks, canon } from './merge.js';
import { applyInbox } from './inbox.js';
import { applyBackNotesInbox } from './backnotes-inbox.js';

const BOOK = '/book.json', BACKUPS = '/backups', INBOX = '/zendya-notes', MERGED = '/zendya-notes/merged', IMAGES = '/images';
const BN_INBOX = '/inbox', BN_DONE = '/inbox/done', BN_FAILED = '/inbox/failed';
const KEEP_BACKUPS = 20, DEBOUNCE = 5000, POLL = 120000;
const K_LAST = 'ted.dbx.last', K_IMGS = 'ted.dbx.imgs';
const LABEL = { synced: 'Synced', syncing: 'Syncing', offline: 'Offline', error: 'Error' };

let hooks = {}, btn = null, status = 'off', detail = '', lastAt = 0;
let timer = 0, running = null, again = false, dirty = false;

// ---------- status indicator and menu ----------
function mountUi() {
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'css/sync.css'; document.head.append(link);
  btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ted-sync'; btn.hidden = true;
  btn.innerHTML = '<i class="ted-sync-dot" aria-hidden="true"></i><span class="ted-sync-txt"></span>';
  btn.addEventListener('click', () => { if (status === 'error' || status === 'offline') toast(detail || LABEL[status]); syncNow('tap'); });
  const mb = $('#ted-menu-btn'); (mb || $('.ted-topbar')).before(btn);
  const list = $('#ted-menu .ted-menu-list');
  if (list) list.insertAdjacentHTML('beforeend',
    '<p class="ted-menu-h" id="ted-dbx-h">Dropbox sync</p>' +
    '<button type="button" data-m="dbx-connect" id="ted-dbx-connect">Connect Dropbox</button>' +
    '<button type="button" data-m="dbx-sync" id="ted-dbx-sync" hidden>Sync now</button>' +
    '<button type="button" data-m="dbx-disconnect" id="ted-dbx-disconnect" hidden>Disconnect Dropbox</button>');
}
export function refreshMenu() {
  const c = D.connected();
  $('#ted-dbx-connect').hidden = c; $('#ted-dbx-sync').hidden = !c; $('#ted-dbx-disconnect').hidden = !c;
  $('#ted-dbx-h').textContent = c ? 'Dropbox sync' + (lastAt ? ' (last synced ' + new Date(lastAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ')' : '') : 'Dropbox sync (not connected)';
}
function setStatus(s, d = '') {
  status = s; detail = d;
  if (!btn) return;
  btn.hidden = s === 'off';
  btn.dataset.state = s;
  btn.querySelector('.ted-sync-txt').textContent = LABEL[s] || '';
  btn.title = s === 'error' ? 'Dropbox sync problem: ' + d : s === 'offline' ? 'Offline. Your edits are saved here and will sync when you are back online.' : s === 'synced' && lastAt ? 'Synced with Dropbox at ' + new Date(lastAt).toLocaleTimeString('en-IN') : LABEL[s] || '';
  btn.setAttribute('aria-label', 'Dropbox: ' + (LABEL[s] || ''));
}
export const state = () => ({ status, detail, lastAt });

// ---------- scheduling ----------
function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => syncNow('timer'), ms); }
export function syncNow() {
  if (!D.connected()) return Promise.resolve();
  clearTimeout(timer);
  if (running) { again = true; return running; }
  running = run().finally(() => { running = null; if (again) { again = false; schedule(1200); } });
  return running;
}
async function run() {
  setStatus('syncing'); dirty = false;
  try { await cycle(); lastAt = Date.now(); setStatus('synced'); }
  catch (e) {
    dirty = true;
    if ((e instanceof D.DbxError && e.status === 401) || e.summary === 'invalid_grant') { D.clearTokens(); setStatus('off'); toast('Dropbox sign-in has expired. Please tap Connect Dropbox again.'); }
    else if (!navigator.onLine || e instanceof TypeError) setStatus('offline');
    else { console.error('Dropbox sync failed', e); setStatus('error', e.message || String(e)); }
  }
}

// ---------- the sync cycle ----------
const bookJson = (b) => JSON.stringify({ format: b.format, version: 3, savedAt: Date.now(), book: b.book, chapters: b.chapters, ...(Array.isArray(b.inboxApplied) && b.inboxApplied.length ? { inboxApplied: b.inboxApplied } : {}) });
const hashOf = (b) => M.textHash(canon(b));
const lastInfo = () => { try { return JSON.parse(localStorage.getItem(K_LAST)) || {}; } catch { return {}; } };
const pad = (n) => String(n).padStart(2, '0');
function backupName() { const d = new Date(); return BACKUPS + '/book-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json'; }

async function backupAndPrune(remoteText) {
  await D.upload(backupName(), remoteText, 'overwrite');
  const names = (await D.listFolder(BACKUPS)).filter((e) => e['.tag'] === 'file' && /^book-\d{8}-\d{4}\.json$/.test(e.name)).map((e) => e.path_display || e.path_lower).sort();
  for (const p of names.slice(0, Math.max(0, names.length - KEEP_BACKUPS))) await D.remove(p).catch(() => {});
}

async function mergeInbox() {
  let entries;
  try { entries = await D.listFolder(INBOX); } catch (e) { if (D.isNotFound(e)) return; throw e; }
  const files = entries.filter((e) => e['.tag'] === 'file' && /\.json$/i.test(e.name));
  if (!files.length) return;
  let added = 0; const done = [], bad = [];
  for (const f of files) {
    const path = f.path_display || f.path_lower;
    try {
      const data = JSON.parse(await D.downloadText(path));
      const r = applyInbox(S.get(), f.name, data); added += r.added; done.push(path);
    } catch (e) { if (e instanceof D.DbxError || e instanceof TypeError) throw e; bad.push(path); }
  }
  if (added) { S.replaceSilent(S.get()); hooks.onApplied?.(); }
  else S.replaceSilent(S.get());
  // The notes are safe on this device now, so move the files out of the inbox.
  await D.createFolder(MERGED); await D.createFolder(INBOX + '/failed');
  for (const p of done) await D.move(p, MERGED + '/' + p.split('/').pop()).catch((e) => console.warn('inbox move', e));
  for (const p of bad) await D.move(p, INBOX + '/failed/' + p.split('/').pop()).catch(() => {});
  if (added) toast(added + ' note' + (added === 1 ? '' : 's') + ' from Zendya added.');
  if (bad.length) toast(bad.length + ' notes file could not be read. Moved to zendya-notes/failed.');
}

async function cycle() {
  await mergeInbox();
  await syncBook();
  await mergeBackNotesInbox();
  await syncImages();
  await uploadPendingPaths();
}

async function syncBook() {
  for (let attempt = 0; attempt < 4; attempt++) {
    const meta = await D.getMetadata(BOOK);
    if (!meta) { // nothing in Dropbox yet: upload this device's book
      try { const r = await D.upload(BOOK, bookJson(S.get()), 'add'); localStorage.setItem(K_LAST, JSON.stringify({ rev: r.rev, h: hashOf(S.get()) })); break; }
      catch (e) { if (D.isConflict(e)) continue; throw e; }
    }
    const last = lastInfo();
    if (last.rev === meta.rev && last.h === hashOf(S.get())) break; // nothing changed on either side
    const text = await D.downloadText(BOOK);
    let remote;
    try { remote = M.normalise(JSON.parse(text)); } catch { throw new Error('The copy in Dropbox could not be read, so nothing was overwritten.'); }
    const local = S.get();
    const merged = mergeBooks(local, remote);          // pure and synchronous: edits made meanwhile are kept
    const mc = canon(merged);
    if (mc !== canon(local)) { S.replaceSilent(merged); hooks.onApplied?.(); }
    if (mc === canon(remote)) { localStorage.setItem(K_LAST, JSON.stringify({ rev: meta.rev, h: M.textHash(mc) })); break; }
    await backupAndPrune(text);                         // back up what we are about to replace
    try { const r = await D.upload(BOOK, bookJson(merged), { '.tag': 'update', update: meta.rev }); localStorage.setItem(K_LAST, JSON.stringify({ rev: r.rev, h: M.textHash(mc) })); break; }
    catch (e) { if (D.isConflict(e)) continue; throw e; } // someone wrote in between: merge again
  }
}

// ---------- v1.13.0 Back notes inbox ----------
// Reads /inbox/*.json, adds each note to its chapter's Back notes, then moves the file to /inbox/done/.
// Never throws: a missing folder, a bad file or a network problem must not stop the book from loading or syncing.
const chapterLabel = (ch) => (ch.kind === 'matter' ? ch.title : 'Chapter ' + ch.number);
async function mergeBackNotesInbox() {
  let entries;
  try { entries = await D.listFolder(BN_INBOX); } catch (e) { if (!D.isNotFound(e)) console.warn('Back notes inbox', e); return; }
  const files = entries.filter((e) => e['.tag'] === 'file' && /\.json$/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
  if (!files.length) return;
  // Don't change the Back notes while they are being edited on this device; try again on the next sync.
  const editing = document.activeElement;
  if (editing && editing.id === 'ted-bn-ed') return;
  const done = [], bad = [], perChapter = new Map();
  let added = 0;
  for (const f of files) {
    const path = f.path_display || f.path_lower;
    let data;
    try { data = JSON.parse(await D.downloadText(path)); }
    catch (e) { if (e instanceof SyntaxError) bad.push(path); else console.warn('Back notes inbox read', path, e); continue; }
    let r;
    try { r = applyBackNotesInbox(S.get(), f.name, data); } catch (e) { console.warn('Back notes inbox apply', path, e); bad.push(path); continue; }
    if (!r.ok) { console.warn('Back notes inbox skipped', f.name, r.reason); bad.push(path); continue; }
    done.push(path);
    if (!r.skipped) { added++; perChapter.set(chapterLabel(r.chapter), (perChapter.get(chapterLabel(r.chapter)) || 0) + 1); }
  }
  if (added) {
    S.replaceSilent(S.get());          // saved on this device
    try { await syncBook(); }          // and in Dropbox, through the normal merge-and-save path
    catch (e) { console.warn('Back notes inbox save', e); S.syncAdapter.push(S.get()); }
    hooks.onApplied?.();
    const where = [...perChapter].map(([label]) => label + ' back notes');
    toast('Added ' + added + ' note' + (added === 1 ? '' : 's') + ' from inbox to ' + (where.length === 1 ? where[0] : where.slice(0, -1).join(', ') + ' and ' + where[where.length - 1]));
  }
  // Move processed files out of the inbox. If a move fails the id list still stops a second insert.
  try {
    if (done.length) await D.createFolder(BN_DONE);
    for (const p of done) await D.move(p, BN_DONE + '/' + p.split('/').pop()).catch((e) => console.warn('Back notes inbox move', e));
    if (bad.length) await D.createFolder(BN_FAILED);
    for (const p of bad) await D.move(p, BN_FAILED + '/' + p.split('/').pop()).catch((e) => console.warn('Back notes inbox move', e));
  } catch (e) { console.warn('Back notes inbox folders', e); }
}

// ---------- images ----------
const knownImgs = () => { try { return new Set(JSON.parse(localStorage.getItem(K_IMGS)) || []); } catch { return new Set(); } };
function refIds(book) { const s = new Set(); for (const c of book.chapters) { if (c.image) s.add(c.image); for (const b of c.blocks) if (b.image) s.add(b.image); } return s; }
function dataUrlToBytes(url) { const raw = atob(url.split(',')[1]); const a = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); return a; }
const blobToUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
async function syncImages() {
  const known = knownImgs(); let changed = false;
  for (const id of refIds(S.get())) {
    if (known.has(id)) continue;
    const url = await IMG.getImage(id).catch(() => null);
    if (!url) continue;                       // not on this device: fetched on demand when shown
    await D.upload(IMAGES + '/' + id + '.jpg', dataUrlToBytes(url), 'overwrite');
    known.add(id); changed = true;
  }
  if (changed) localStorage.setItem(K_IMGS, JSON.stringify([...known]));
}
async function fetchRemotePath(path) {
  if (!D.connected() || !/^\/images\/[\w .()\-]+\.(jpe?g|png|webp|gif)$/i.test(path)) return null;
  try { const blob = await D.downloadOrNull(path); return blob ? await blobToUrl(blob) : null; } catch { return null; }
}
async function fetchRemoteImage(id) {
  if (!D.connected() || !/^[\w-]+$/.test(id)) return null;
  try { const url = await blobToUrl(await D.download(IMAGES + '/' + id + '.jpg')); const k = knownImgs(); k.add(id); localStorage.setItem(K_IMGS, JSON.stringify([...k])); return url; }
  catch { return null; }
}

// ---------- public API ----------
export function init(h) {
  hooks = h; mountUi(); IMG.setRemote(fetchRemoteImage);
  IMG.setRemotePath(fetchRemotePath);
  S.syncAdapter.name = 'dropbox';
  S.syncAdapter.push = () => { if (!D.connected()) return; dirty = true; schedule(DEBOUNCE); };
  document.addEventListener('visibilitychange', () => {
    if (!D.connected()) return;
    if (document.visibilityState === 'visible') syncNow('visible'); else if (dirty) syncNow('hidden');
  });
  addEventListener('online', () => syncNow('online'));
  addEventListener('offline', () => { if (D.connected()) setStatus('offline'); });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow('poll'); }, POLL);
  if (D.connected()) { setStatus('syncing'); setTimeout(() => syncNow('open'), 300); }
}
export async function handleRedirect() {
  let r;
  try { r = await D.finishAuthFromUrl(); } catch (e) { r = { ok: false, error: e instanceof TypeError ? 'No internet connection. Try Connect Dropbox again when you are online.' : e.message }; }
  if (!r) return null;
  if (!r.ok) { toast('Dropbox sign-in did not finish: ' + r.error); return r; }
  toast('Dropbox connected. Syncing...');
  setStatus('syncing'); syncNow('connected');
  return r;
}
export async function action(a) {
  if (a === 'dbx-connect') { S.flush(); await D.startAuth(); }
  if (a === 'dbx-sync') { await syncNow('menu'); if (status === 'synced') toast('Synced with Dropbox.'); else if (status !== 'syncing') toast(detail || LABEL[status] || ''); }
  if (a === 'dbx-disconnect' && confirm('Disconnect Dropbox on this device? The book stays here and in Dropbox. You can connect again any time.')) {
    await D.disconnect(); localStorage.removeItem(K_LAST); localStorage.removeItem(K_IMGS); setStatus('off'); toast('Dropbox disconnected on this device.');
  }
}
// Forgot PIN: needs a fresh Dropbox sign-in (Dropbox asks for the password again), then a new PIN is set.
export async function forgotPin() {
  if (!confirm('Forgot your PIN? You will sign in to Dropbox again to prove it is you, then set a new PIN.')) return;
  S.flush(); await D.startAuth({ forceReauth: true, after: 'resetpin' });
}

// Upload images added from the Manuscript that are still waiting (offline or not connected when added).
async function uploadPendingPaths() {
  if (!D.connected() || !navigator.onLine) return;
  for (const p of IMG.pendingPaths()) {
    const url = await IMG.getImage(IMG.pathKeyOf(p)).catch(() => null);
    if (!url) { IMG.unqueuePath(p); continue; }
    try { await D.upload(p, IMG.dataUrlBytes(url), 'add'); }
    catch (e) { if (!(D.isConflict(e))) throw e; }   // already there
    IMG.unqueuePath(p);
  }
}
export const isConnected = () => D.connected();
export const syncSoon = () => { if (D.connected()) schedule(300); };
