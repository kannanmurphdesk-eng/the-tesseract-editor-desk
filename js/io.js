// Export and import, so any AI (or person) can read the manuscript.
import { best, STAGE_LABEL, normalise, isDivider, isMatter } from './model.js';
import { allImages, putImage } from './images.js';

function blockMd(b, withMeta) {
  if (isDivider(b)) return '<!-- Source: ' + b.raw.replace(/-->/g, '--&gt;') + ' -->';
  const t = best(b).trim();
  let out = b.type === 'subheading' ? '## ' + t : b.type === 'subsub' ? '### ' + t : t;
  if (withMeta) {
    const notes = b.notes.filter((n) => !n.resolved).map((n) => (n.by === 'kannan' ? 'Kannan' : 'Zendya') + ': ' + n.text.replace(/-->/g, '--&gt;')).join(' | ');
    out = '<!-- ' + STAGE_LABEL[b.stage] + (notes ? ' | notes: ' + notes : '') + ' -->\n' + out;
  }
  return out;
}
export function chapterMd(ch, withMeta = true) {
  const parts = [isMatter(ch) ? '# ' + ch.title : '# Chapter ' + ch.number + ': ' + ch.title];
  const cn = (ch.notes || []).filter((n) => !n.resolved);
  if (withMeta && cn.length) parts.push('<!-- Chapter notes (Zendya, open):\n' + cn.map((n) => '[' + n.label + ']\n' + n.text.replace(/-->/g, '--&gt;')).join('\n\n') + '\n-->');
  for (const b of ch.blocks) if (best(b).trim()) parts.push(blockMd(b, withMeta));
  return parts.join('\n\n') + '\n';
}
export function bookMd(book) {
  return '# ' + book.book.title + '\n\n' + book.book.author + '\n\n' +
    '<!-- Exported from The Tesseract Editor Desk on ' + new Date().toISOString() + '. Each block carries an HTML comment with its stage (Raw, Polished, Approved) and open red-pen notes. Text shown is the best version: Polished if written, else Raw. -->\n\n' +
    book.chapters.map((c) => chapterMd(c).replace(/^# /, '# ')).join('\n');
}
export async function bookJson(book) {
  return JSON.stringify({ ...book, exportedAt: Date.now(), images: await allImages().catch(() => ({})) }, null, 1);
}
export async function parseImport(text) {
  const data = JSON.parse(text);
  const book = normalise(data);
  if (data.images && typeof data.images === 'object') for (const [k, v] of Object.entries(data.images)) if (typeof v === 'string' && v.startsWith('data:image/')) await putImage(k, v);
  return book;
}
export function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; }
}
