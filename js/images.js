// Images live in IndexedDB as compressed JPEG data URLs. Blocks and chapters keep only the image id.
// With Dropbox connected, images are also stored as /images/<id>.jpg and fetched on demand (setRemote).
import { uid } from './util.js';
const DB = 'ted-images', ST = 'images';
let dbp;
let remote = null;
export const setRemote = (fn) => { remote = fn; };
function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => { const t = d.transaction(ST, mode); const s = t.objectStore(ST); const r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); });
}
export const getImage = (id) => tx('readonly', (s) => s.get(id));
export const putImage = (id, url) => tx('readwrite', (s) => s.put(url, id));
export const delImage = (id) => tx('readwrite', (s) => s.delete(id));
export async function allImages() {
  const d = await db();
  return new Promise((res) => { const out = {}; const t = d.transaction(ST); t.objectStore(ST).openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); }; });
}
export async function addFromFile(file, max = 1400, q = 0.8) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const id = uid('img');
  await putImage(id, c.toDataURL('image/jpeg', q));
  return id;
}
// Images referenced by path (block.imagePath, e.g. "/images/ch03-scene.jpg" in the Dropbox app folder).
// The file is fetched through the Dropbox API and kept in IndexedDB, so it still shows when offline.
let remotePath = null;
export const setRemotePath = (fn) => { remotePath = fn; };
const pathKey = (p) => 'path:' + p;
export async function hydratePaths(root) {
  for (const img of root.querySelectorAll('img[data-imgpath]:not([src])')) {
    const p = img.dataset.imgpath;
    let url = await getImage(pathKey(p)).catch(() => null);
    if (remotePath && navigator.onLine) { const fresh = await remotePath(p).catch(() => null); if (fresh) { url = fresh; putImage(pathKey(p), fresh).catch(() => {}); } }
    if (url) img.src = url; else img.closest('figure')?.classList.add('is-missing');
  }
}

export async function hydrate(root) {
  hydratePaths(root);
  for (const img of root.querySelectorAll('img[data-img]:not([src])')) {
    let url = await getImage(img.dataset.img).catch(() => null);
    if (!url && remote) { url = await remote(img.dataset.img).catch(() => null); if (url) putImage(img.dataset.img, url).catch(() => {}); }
    if (url) img.src = url; else img.closest('figure')?.remove();
  }
}

// ---------- images added from the Manuscript (block.imagePath) ----------
export const pathKeyOf = (p) => 'path:' + p;
// Downscale a photo so its long edge is at most max px, and return a JPEG data URL.
export async function shrinkToJpeg(file, max = 1600, q = 0.84) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL('image/jpeg', q);
}
export const dataUrlBytes = (url) => { const raw = atob(url.split(',')[1]); const a = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); return a; };
// Upload queue for images added while offline or before Dropbox is connected.
const PEND = 'ted-img-pending';
export const pendingPaths = () => { try { return JSON.parse(localStorage.getItem(PEND)) || []; } catch { return []; } };
const setPending = (a) => localStorage.setItem(PEND, JSON.stringify([...new Set(a)]));
export const queuePath = (p) => setPending([...pendingPaths(), p]);
export const unqueuePath = (p) => setPending(pendingPaths().filter((x) => x !== p));
