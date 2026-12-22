// v1.7.0 Back notes: one plain editable note page per chapter, with a single Red pen highlight.
// Stored as plain text in chapter.backNotes. A red-pen highlight is written as {{r}}...{{/r}};
// a literal \ { or } typed by the user is stored with a backslash in front. Nothing is stored as HTML.
import { esc } from './util.js';
import { cleanText } from './fmt.js';

// codes -> [{text, r}]
export function bnRuns(src) {
  const t = cleanText(src), n = t.length, runs = [];
  const push = (text, r) => { if (!text) return; const l = runs[runs.length - 1]; if (l && l.r === r) l.text += text; else runs.push({ text, r }); };
  let k = 0, red = false, buf = '';
  while (k < n) {
    const c = t[k], nx = t[k + 1];
    if (c === '\\' && k + 1 < n && '\\{}'.includes(nx)) { buf += nx; k += 2; continue; }
    if (!red && t.startsWith('{{r}}', k)) {
      const e = t.indexOf('{{/r}}', k + 5);
      if (e > k + 5) { push(buf, false); buf = ''; red = true; k += 5; continue; }
    }
    if (red && t.startsWith('{{/r}}', k)) { push(buf, true); buf = ''; red = false; k += 6; continue; }
    buf += c; k++;
  }
  push(buf, red);
  return runs;
}
export const bnPlain = (src) => bnRuns(src).map((x) => x.text).join('');
export const bnHtml = (src) => bnRuns(src).map((x) => { const h = esc(x.text).replace(/\n/g, '<br>'); return x.r ? '<mark class="hl-r">' + h + '</mark>' : h; }).join('');

const BLOCK = new Set(['DIV', 'P', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4']);
// editor DOM -> runs
export function bnRunsFromDom(root) {
  const runs = [];
  let seen = false;
  const push = (text, r) => { if (!text) return; const l = runs[runs.length - 1]; if (l && l.r === r) l.text += text; else runs.push({ text, r }); seen = true; };
  const walk = (node, r) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { push(ch.nodeValue.replace(/\u00a0/g, ' ').replace(/\r/g, ''), r); continue; }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      if (tag === 'BR') { if (ch.nextSibling || !(BLOCK.has(node.tagName) || node === root)) push('\n', r); continue; }
      const nr = r || tag === 'MARK' && /\bhl-r\b/.test(ch.className || '');
      if (BLOCK.has(tag) && seen && !(runs.length && runs[runs.length - 1].text.endsWith('\n'))) push('\n', r);
      // an empty line (<div><br></div>) is a blank line
      if (BLOCK.has(tag) && ch.childNodes.length === 1 && ch.firstChild.nodeName === 'BR') { push('\n', r); continue; }
      walk(ch, nr);
    }
  };
  walk(root, false);
  return runs;
}
const escLit = (s) => s.replace(/[\\{}]/g, (c) => '\\' + c);
export function bnCodesFromDom(root) {
  // a red-pen run that spans line breaks is closed and reopened on each line
  return bnRunsFromDom(root).map((x) => x.r ? x.text.split('\n').map((p) => (p ? '{{r}}' + escLit(p) + '{{/r}}' : '')).join('\n') : escLit(x.text)).join('').replace(/\n+$/, (m, off, s) => (root.lastChild && root.lastChild.nodeName === 'BR' && !root.lastChild.nextSibling ? m.slice(1) : m));
}

export function backNotesPage(ch) {
  const codes = typeof ch.backNotes === 'string' ? ch.backNotes : '';
  return '<div class="ted-bnp">' +
    '<div class="ted-bnp-bar" role="toolbar" aria-label="Back notes"><button type="button" class="ted-bnp-red" data-act="bn-red" aria-pressed="false" title="Red pen highlight">Red pen</button></div>' +
    '<div class="ted-bnp-ed" id="ted-bn-ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Back notes for this chapter" data-placeholder="Write your notes for this chapter…" spellcheck="true">' + bnHtml(codes) + '</div>' +
    '</div>';
}
