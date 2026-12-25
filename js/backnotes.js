// v1.7.0 Back notes: one plain editable note page per chapter, with a single Red pen highlight.
// v1.10.0: plus the four manuscript highlighters (yellow, green, blue, pink).
// Stored as plain text in chapter.backNotes. A red-pen highlight is written as {{r}}...{{/r}};
// a colour highlight as {{y}}...{{/y}}, {{g}}...{{/g}}, {{b}}...{{/b}} or {{p}}...{{/p}} (the manuscript codes).
// Red pen and a colour may overlap: {{r}}{{y}}...{{/y}}{{/r}}.
// a literal \ { or } typed by the user is stored with a backslash in front. Nothing is stored as HTML.
import { esc } from './util.js';
import { cleanText } from './fmt.js';

const OPEN = { r: '{{r}}', y: '{{y}}', g: '{{g}}', b: '{{b}}', p: '{{p}}' };
const CLOSE = { r: '{{/r}}', y: '{{/y}}', g: '{{/g}}', b: '{{/b}}', p: '{{/p}}' };
const isColour = (k) => k === 'y' || k === 'g' || k === 'b' || k === 'p';

// codes -> [{text, r, hl}]  (hl is null or 'y' | 'g' | 'b' | 'p')
export function bnRuns(src) {
  const t = cleanText(src), n = t.length, runs = [];
  const push = (text, r, hl) => { if (!text) return; const l = runs[runs.length - 1]; if (l && l.r === r && l.hl === hl) l.text += text; else runs.push({ text, r, hl }); };
  let k = 0, red = false, hl = null, buf = '';
  const flush = () => { push(buf, red, hl); buf = ''; };
  // A closing code only counts when its mark is open; otherwise it is literal text.
  const closesLater = (kind, from) => t.indexOf(CLOSE[kind], from) > from;
  while (k < n) {
    const c = t[k], nx = t[k + 1];
    if (c === '\\' && k + 1 < n && '\\{}'.includes(nx)) { buf += nx; k += 2; continue; }
    if (c === '{') {
      const m = /^\{\{([rygbp])\}\}/.exec(t.slice(k, k + 5));
      if (m) {
        const kind = m[1];
        if (kind === 'r' && !red && closesLater('r', k + 5)) { flush(); red = true; k += 5; continue; }
        if (isColour(kind) && !hl && closesLater(kind, k + 5)) { flush(); hl = kind; k += 5; continue; }
      }
      const e = /^\{\{\/([rygbp])\}\}/.exec(t.slice(k, k + 6));
      if (e) {
        const kind = e[1];
        if (kind === 'r' && red) { flush(); red = false; k += 6; continue; }
        if (isColour(kind) && hl === kind) { flush(); hl = null; k += 6; continue; }
      }
    }
    buf += c; k++;
  }
  flush();
  return runs;
}
export const bnPlain = (src) => bnRuns(src).map((x) => x.text).join('');
export const bnHtml = (src) => bnRuns(src).map((x) => {
  const h = esc(x.text).replace(/\n/g, '<br>');
  const cls = [x.r ? 'hl-r' : '', x.hl ? 'hl-' + x.hl : ''].filter(Boolean).join(' ');
  return cls ? '<mark class="' + cls + '">' + h + '</mark>' : h;
}).join('');

const BLOCK = new Set(['DIV', 'P', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4']);
// editor DOM -> runs. A <mark> may carry hl-r, one colour, or both; nested marks combine.
export function bnRunsFromDom(root) {
  const runs = [];
  let seen = false;
  const push = (text, r, hl) => { if (!text) return; const l = runs[runs.length - 1]; if (l && l.r === r && l.hl === hl) l.text += text; else runs.push({ text, r, hl }); seen = true; };
  const walk = (node, r, hl) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { push(ch.nodeValue.replace(/\u00a0/g, ' ').replace(/\r/g, ''), r, hl); continue; }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      if (tag === 'BR') { if (ch.nextSibling || !(BLOCK.has(node.tagName) || node === root)) push('\n', r, hl); continue; }
      let nr = r, nhl = hl;
      if (tag === 'MARK') {
        const cls = ch.className || '';
        if (/\bhl-r\b/.test(cls)) nr = true;
        const m = /\bhl-([ygbp])\b/.exec(cls);
        if (m) nhl = m[1];
      }
      if (BLOCK.has(tag) && seen && !(runs.length && runs[runs.length - 1].text.endsWith('\n'))) push('\n', r, hl);
      // an empty line (<div><br></div>) is a blank line
      if (BLOCK.has(tag) && ch.childNodes.length === 1 && ch.firstChild.nodeName === 'BR') { push('\n', r, hl); continue; }
      walk(ch, nr, nhl);
    }
  };
  walk(root, false, null);
  return runs;
}
const escLit = (s) => s.replace(/[\\{}]/g, (c) => '\\' + c);
// One line of a marked run: colour inside, red pen outside.
const wrapPart = (p, x) => {
  if (!p) return '';
  let s = escLit(p);
  if (x.hl) s = OPEN[x.hl] + s + CLOSE[x.hl];
  if (x.r) s = OPEN.r + s + CLOSE.r;
  return s;
};
export function bnCodesFromDom(root) {
  // a marked run that spans line breaks is closed and reopened on each line
  return bnRunsFromDom(root).map((x) => (x.r || x.hl) ? x.text.split('\n').map((p) => wrapPart(p, x)).join('\n') : escLit(x.text)).join('').replace(/\n+$/, (m) => (root.lastChild && root.lastChild.nodeName === 'BR' && !root.lastChild.nextSibling ? m.slice(1) : m));
}

export function backNotesPage(ch) {
  const codes = typeof ch.backNotes === 'string' ? ch.backNotes : '';
  const hl = (k, name) => '<button type="button" class="ted-fmt-hl ted-bnp-hl hl-' + k + '" data-act="bn-hl" data-hl="' + k + '" aria-pressed="false" aria-label="Highlight ' + name + '" title="Highlight ' + name + '"></button>';
  return '<div class="ted-bnp">' +
    '<div class="ted-bnp-bar" role="toolbar" aria-label="Back notes"><button type="button" class="ted-bnp-red" data-act="bn-red" aria-pressed="false" title="Red pen highlight">Red pen</button>' +
    hl('y', 'yellow') + hl('g', 'green') + hl('b', 'blue') + hl('p', 'pink') + '</div>' +
    '<div class="ted-bnp-ed" id="ted-bn-ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Back notes for this chapter" data-placeholder="Write your notes for this chapter…" spellcheck="true">' + bnHtml(codes) + '</div>' +
    '</div>';
}
