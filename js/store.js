// Storage. localStorage is the working copy on this device.
// syncAdapter is the seam for a later cloud sync (planned: a separate Dropbox app over OAuth2 PKCE).
// It must stay a no-op until that version; never put tokens or secrets in this repo.
import { emptyBook, normalise } from './model.js';
const KEY = 'ted.book.v1';
const PREFS = 'ted.prefs.v1';

export const syncAdapter = {
  name: 'none',
  async pull() { return null; },      // later: fetch remote JSON, return it for merge
  async push(_book) { /* later: upload JSON to the sync folder */ },
};

let book = null;
let timer = 0;
export function load() {
  try { const raw = localStorage.getItem(KEY); book = raw ? normalise(JSON.parse(raw)) : emptyBook(); }
  catch (e) { console.warn('Could not read saved book, starting fresh', e); book = emptyBook(); }
  return book;
}
export function replace(next) { book = next; flush(); return book; }
export function save() { clearTimeout(timer); timer = setTimeout(flush, 300); }
export function flush() {
  clearTimeout(timer);
  if (!book) return;
  try { localStorage.setItem(KEY, JSON.stringify(book)); } catch (e) { console.error(e); alert('Could not save on this device. Storage may be full.'); }
  syncAdapter.push(book);
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

const DEF_PREFS = { mode: 'view', pen: 'both', src: 'all' };
export function prefs() { try { return { ...DEF_PREFS, ...JSON.parse(localStorage.getItem(PREFS) || '{}') }; } catch { return { ...DEF_PREFS }; } }
export function setPrefs(p) { localStorage.setItem(PREFS, JSON.stringify(p)); }
