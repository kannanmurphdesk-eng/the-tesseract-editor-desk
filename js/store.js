// Storage. localStorage is the working copy on this device. sync.js plugs into syncAdapter to keep Dropbox in step.
import { emptyBook, normalise } from './model.js';
const KEY = 'ted.book.v1';
const PREFS = 'ted.prefs.v1';

// Seam for cloud sync. sync.js replaces push(); it must never throw into the editor.
export const syncAdapter = { name: 'none', push(_book) {} };

let book = null;
let timer = 0;
export function load() {
  try { const raw = localStorage.getItem(KEY); book = raw ? normalise(JSON.parse(raw)) : emptyBook(); }
  catch (e) { console.warn('Could not read saved book, starting fresh', e); book = emptyBook(); }
  return book;
}
export const get = () => book;
export function replace(next) { book = next; flush(); return book; }
// Used by sync: store the merged book without telling sync to run again.
export function replaceSilent(next) { book = next; write(); return book; }
export function save() { clearTimeout(timer); timer = setTimeout(flush, 300); }
function write() {
  try { localStorage.setItem(KEY, JSON.stringify(book)); } catch (e) { console.error(e); alert('Could not save on this device. Storage may be full.'); }
}
export function flush() {
  clearTimeout(timer);
  if (!book) return;
  write();
  try { syncAdapter.push(book); } catch (e) { console.warn(e); }
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

const DEF_PREFS = { mode: 'view', pen: 'both', src: 'all' };
export function prefs() { try { return { ...DEF_PREFS, ...JSON.parse(localStorage.getItem(PREFS) || '{}') }; } catch { return { ...DEF_PREFS }; } }
export function setPrefs(p) { localStorage.setItem(PREFS, JSON.stringify(p)); }
