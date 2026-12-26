// v1.7.0 Back notes: one plain editable note page per chapter, with a single Red pen highlight.
// v1.10.0: plus the four manuscript highlighters (yellow, green, blue, pink).
// v1.12.0: plus Italic and Quote.
// Stored as plain text in chapter.backNotes. A red-pen highlight is written as {{r}}...{{/r}};
// a colour highlight as {{y}}...{{/y}}, {{g}}...{{/g}}, {{b}}...{{/b}} or {{p}}...{{/p}} (the manuscript codes);
// italic as {{i}}...{{/i}}. A quoted line starts with "> " (the same marker the manuscript uses for a quotation).
// Red pen and a colour may overlap: {{r}}{{y}}...{{/y}}{{/r}}.
// a literal \ { or } typed by the user is stored with a backslash in front. Nothing is stored as HTML.
import { esc } from './util.js';
import { cleanText } from './fmt.js';

const OPEN = { r: '{{r}}', y: '{{y}}', g: '{{g}}', b: '{{b}}', p: '{{p}}', i: '{{i}}' };
const CLOSE = { r: '{{/r}}', y: '{{/y}}', g: '{{/g}}', b: '{{/b}}', p: '{{/p}}', i: '{{/i}}' };
const isColour = (k) => k === 'y' || k === 'g' || k === 'b' || k === 'p';

// codes -> [{text, r, hl, i}]  (hl is null or 'y' | 'g' | 'b' | 'p')
export function bnRuns(src) {
  const t = cleanText(src), n = t.length, runs = [];
  const push = (text, r, hl, i) => { if (!text) return; const l = runs[runs.length - 1]; if (l && l.r === r && l.hl === hl && l.i === i) l.text += text; else runs.push({ text, r, hl, i }); };
  let k = 0, red = false, hl = null, it = false, buf = '';
  const flush = () => { push(buf, red, hl, it); buf = ''; };
  // A closing code only counts when its mark is open; otherwise it is literal text.
  const closesLater = (kind, from) => t.indexOf(CLOSE[kind], from) > from;
  while (k < n) {
    const c = t[k], nx = t[k + 1];
    if (c === '\\' && k + 1 < n && '\\{}'.includes(nx)) { buf += nx; k += 2; continue; }
    if (c === '{') {
      const m = /^\{\{([rygbpi])\}\}/.exec(t.slice(k, k + 5));
      if (m) {
        const kind = m[1];
        if (kind === 'r' && !red && closesLater('r', k + 5)) { flush(); red = true; k += 5; continue; }
        if (kind === 'i' && !it && closesLater('i', k + 5)) { flush(); it = true; k += 5; continue; }
        if (isColour(kind) && !hl && closesLater(kind, k + 5)) { flush(); hl = kind; k += 5; continue; }
      }
      const e = /^\{\{\/([rygbpi])\}\}/.exec(t.slice(k, k + 6));
      if (e) {
        const kind = e[1];
        if (kind === 'r' && red) { flush(); red = false; k += 6; continue; }
        if (kind === 'i' && it) { flush(); it = false; k += 6; continue; }
        if (isColour(kind) && hl === kind) { flush(); hl = null; k += 6; continue; }
      }
    }
    buf += c; k++;
  }
  flush();
  return runs;
}
export const bnPlain = (src) => bnRuns(src).map((x) => x.text).join('');
const runHtml = (x) => {
  let h = esc(x.text).replace(/\n/g, '<br>');
  if (x.i) h = '<i>' + h + '</i>';
  const cls = [x.r ? 'hl-r' : '', x.hl ? 'hl-' + x.hl : ''].filter(Boolean).join(' ');
  return cls ? '<mark class="' + cls + '">' + h + '</mark>' : h;
};
// v1.12.0: lines that start with "> " are shown as quotations. The marker itself is not shown.
const QUOTE_LINE = /^>(?: |$)/;
export function bnHtml(src) {
  const codes = cleanText(src);
  const lines = codes.split('\n');
  const out = [];
  let k = 0;
  while (k < lines.length) {
    if (QUOTE_LINE.test(lines[k])) {
      const q = [];
      while (k < lines.length && QUOTE_LINE.test(lines[k])) q.push(lines[k++].replace(QUOTE_LINE, ''));
      out.push('<blockquote class="ted-bn-quote">' + bnRuns(q.join('\n')).map(runHtml).join('') + '</blockquote>');
    } else {
      const p = [];
      while (k < lines.length && !QUOTE_LINE.test(lines[k])) p.push(lines[k++]);
      // keep the line break that leads into the next quotation or follows the previous one as part of the flow
      out.push({ plain: bnRuns(p.join('\n')).map(runHtml).join(''), endsNl: k < lines.length });
    }
  }
  // Join: a plain stretch followed by a quotation needs no <br> (the block starts a new line);
  // a quotation followed by a plain stretch likewise. Plain stretches that were split only by quotations are separate.
  let html = '';
  out.forEach((part, idx) => {
    if (typeof part === 'string') { html += part; return; }
    let h = part.plain;
    const next = out[idx + 1];
    if (next !== undefined && part.endsNl) h += '<br>';
    html += h;
  });
  return html;
}

const BLOCK = new Set(['DIV', 'P', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4']);
// editor DOM -> lines [{q, runs:[{text, r, hl, i}]}]. A <mark> may carry hl-r, one colour, or both; nested marks combine.
// <i>, <em> and italic styles are italic. Lines inside a <blockquote> are quoted lines.
export function bnLinesFromDom(root) {
  const lines = [{ q: false, runs: [] }];
  let seen = false;
  const cur = () => lines[lines.length - 1];
  const newLine = (q) => { lines.push({ q, runs: [] }); };
  const push = (text, r, hl, i, q) => {
    if (!text) return;
    const parts = text.split('\n');
    parts.forEach((p, idx) => {
      if (idx) newLine(q);
      if (!p) return;
      const L = cur(); if (!L.runs.length) L.q = q;
      const l = L.runs[L.runs.length - 1];
      if (l && l.r === r && l.hl === hl && l.i === i) l.text += p; else L.runs.push({ text: p, r, hl, i });
      seen = true;
    });
  };
  const endsNl = () => { const L = cur(); return !L.runs.length; };
  const walk = (node, r, hl, i, q) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { push(ch.nodeValue.replace(/\u00a0/g, ' ').replace(/\r/g, ''), r, hl, i, q); continue; }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      if (tag === 'BR') { if (ch.nextSibling || !(BLOCK.has(node.tagName) || node === root)) { newLine(q); seen = true; } continue; }
      let nr = r, nhl = hl, ni = i, nq = q;
      const style = ch.getAttribute('style') || '';
      if (tag === 'MARK') {
        const cls = ch.className || '';
        if (/\bhl-r\b/.test(cls)) nr = true;
        const m = /\bhl-([ygbp])\b/.exec(cls);
        if (m) nhl = m[1];
      }
      if (tag === 'I' || tag === 'EM' || /font-style:\s*italic/i.test(style)) ni = true;
      if (tag === 'BLOCKQUOTE') nq = true;
      const block = BLOCK.has(tag);
      if (block && seen && !endsNl()) { newLine(nq); }
      // an empty line (<div><br></div>) is a blank line
      if (block && ch.childNodes.length === 1 && ch.firstChild.nodeName === 'BR') { if (!cur().runs.length) cur().q = nq; newLine(q); seen = true; continue; }
      if (block && !ch.childNodes.length) { continue; }
      walk(ch, nr, nhl, ni, nq);
      if (block && ch.nextSibling && !endsNl()) newLine(q);
    }
  };
  walk(root, false, null, false, false);
  return lines;
}
export function bnRunsFromDom(root) {
  const runs = [];
  bnLinesFromDom(root).forEach((L, idx) => {
    if (idx) runs.push({ text: '\n', r: false, hl: null, i: false });
    for (const x of L.runs) runs.push({ ...x });
  });
  return runs;
}
const escLit = (s) => s.replace(/[\\{}]/g, (c) => '\\' + c);
// One run of a marked line: colour inside, italic around it, red pen outside.
const wrapPart = (p, x) => {
  if (!p) return '';
  let s = escLit(p);
  if (x.hl) s = OPEN[x.hl] + s + CLOSE[x.hl];
  if (x.i) s = OPEN.i + s + CLOSE.i;
  if (x.r) s = OPEN.r + s + CLOSE.r;
  return s;
};
export function bnCodesFromDom(root) {
  const lines = bnLinesFromDom(root);
  // drop one trailing empty line that is only the editor's placeholder <br>
  if (lines.length > 1 && !lines[lines.length - 1].runs.length && root.lastChild && root.lastChild.nodeName === 'BR' && !root.lastChild.nextSibling) lines.pop();
  return lines.map((L) => (L.q ? '> ' : '') + L.runs.map((x) => wrapPart(x.text, x)).join('')).join('\n');
}

export function backNotesPage(ch) {
  const codes = typeof ch.backNotes === 'string' ? ch.backNotes : '';
  const hl = (k, name) => '<button type="button" class="ted-fmt-hl ted-bnp-hl hl-' + k + '" data-act="bn-hl" data-hl="' + k + '" aria-pressed="false" aria-label="Highlight ' + name + '" title="Highlight ' + name + '"></button>';
  return '<div class="ted-bnp">' +
    '<div class="ted-bnp-bar" role="toolbar" aria-label="Back notes"><button type="button" class="ted-bnp-red" data-act="bn-red" aria-pressed="false" title="Red pen highlight">Red pen</button>' +
    hl('y', 'yellow') + hl('g', 'green') + hl('b', 'blue') + hl('p', 'pink') +
    // v1.12.0: Italic and Quote.
    '<span class="ted-fmt-sep"></span><button type="button" class="ted-bnp-fmt" data-act="bn-italic" aria-pressed="false" aria-label="Italic" title="Italic"><i>I</i></button>' +
    '<button type="button" class="ted-bnp-fmt ted-bnp-quote" data-act="bn-quote" aria-pressed="false" aria-label="Quote" title="Quote">&#10077; Quote</button></div>' +
    '<div class="ted-bnp-ed" id="ted-bn-ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Back notes for this chapter" data-placeholder="Write your notes for this chapter…" spellcheck="true">' + bnHtml(codes) + '</div>' +
    '</div>';
}
