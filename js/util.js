// Small DOM and text helpers. No app state lives here.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export function inlineMd(s) {
  let t = esc(s);
  t = t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*\w])\*(?!\s)([^*]+?)\*(?!\*)/g, '$1<em>$2</em>');
  return t.replace(/\n/g, '<br>');
}
export const uid = (p = 'b') => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const pad2 = (n) => String(n).padStart(2, '0');
let toastTimer;
export function toast(msg, action) {
  const el = $('#ted-toast');
  el.innerHTML = '<span>' + esc(msg) + '</span>' + (action ? '<button type="button" class="ted-toast-btn">' + esc(action.label) + '</button>' : '');
  if (action) el.querySelector('button').onclick = () => { el.classList.remove('is-on'); action.run(); };
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), action ? 8000 : 2600);
}
export function autosize(ta) {
  if (CSS.supports('field-sizing', 'content')) return;
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 2 + 'px';
}
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
