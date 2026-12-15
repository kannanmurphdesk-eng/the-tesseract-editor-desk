// Inline formatting for manuscript text. Stored as a small, safe markup inside the text fields:
//   **bold**   *italic*   ~~strike~~   {{y}}yellow{{/y}} {{g}}green{{/g}} {{b}}blue{{/b}} {{p}}pink{{/p}}
// A literal *, ~, {, } or \ in the text is stored with a backslash in front (\*) when it was typed in the editor.
// Old text without markup renders exactly as before. Nothing is ever stored as HTML.
import { esc } from './util.js';

export const HL = { y: 'yellow', g: 'green', b: 'blue', p: 'pink' };
const TAG = /<\/?[a-zA-Z!][^>]*>/g;
// Remove any HTML tags (pasted or injected) and stray control characters. Markup markers are plain text and stay.
export function cleanText(s) {
  return String(s ?? '').replace(/\r\n?/g, '\n').replace(TAG, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

// ---------- codes -> runs ----------
// A run is {text, b, i, s, hl}. Escapes are resolved here, so runs hold the literal text.
export function parseRuns(src) {
  const t = cleanText(src);
  const n = t.length;
  const isSpace = (c) => c === undefined || /\s/.test(c);
  const esc = (k) => t[k] === '\\' && k + 1 < n && '\\*~{}'.includes(t[k + 1]);
  const find = (from, test) => { for (let k = from; k < n; k++) { if (esc(k)) { k++; continue; } if (test(k)) return k; } return -1; };
  const runs = [];
  const rec = (from, to, st) => {
    let buf = '';
    const flush = () => { if (buf) { const l = runs[runs.length - 1]; if (l && l.b === st.b && l.i === st.i && l.s === st.s && l.hl === st.hl) l.text += buf; else runs.push({ text: buf, b: st.b, i: st.i, s: st.s, hl: st.hl }); buf = ''; } };
    let k = from;
    while (k < to) {
      const c = t[k], nx = t[k + 1], p = k > 0 ? t[k - 1] : undefined;
      if (esc(k)) { buf += nx; k += 2; continue; }
      if (c === '{' && !st.hl) {
        const m = /^\{\{([ygbp])\}\}/.exec(t.slice(k, k + 5));
        if (m) {
          const e = t.indexOf('{{/' + m[1] + '}}', k + 5);
          if (e >= 0 && e < to && e > k + 5) { flush(); rec(k + 5, e, { ...st, hl: m[1] }); k = e + 6; continue; }
        }
      }
      if (c === '~' && nx === '~' && !st.s && !isSpace(t[k + 2])) {
        const e = find(k + 2, (j) => t[j] === '~' && t[j + 1] === '~' && !isSpace(t[j - 1]));
        if (e > k + 2 && e < to) { flush(); rec(k + 2, e, { ...st, s: true }); k = e + 2; continue; }
      }
      if (c === '*' && nx === '*' && !st.b && !isSpace(t[k + 2])) {
        const e = find(k + 2, (j) => t[j] === '*' && t[j + 1] === '*' && !isSpace(t[j - 1]));
        if (e > k + 2 && e < to) { flush(); rec(k + 2, e, { ...st, b: true }); k = e + 2; continue; }
        buf += '**'; k += 2; continue;
      }
      if (c === '*' && !st.i && (p === undefined || !/[\w*]/.test(p)) && !isSpace(nx) && nx !== '*') {
        const e = find(k + 1, (j) => t[j] === '*' && t[j + 1] !== '*' && t[j - 1] !== '*' && !isSpace(t[j - 1]));
        if (e > k + 1 && e < to) { flush(); rec(k + 1, e, { ...st, i: true }); k = e + 1; continue; }
      }
      buf += c; k++;
    }
    flush();
  };
  rec(0, n, { b: false, i: false, s: false, hl: null });
  return runs;
}
const escLit = (s) => s.replace(/[\\*~{}]/g, (c) => '\\' + c);
const same = (a, b) => a.b === b.b && a.i === b.i && a.s === b.s && a.hl === b.hl;

export function plainText(s) {
  return parseRuns(s).map((r) => r.text).join('');
}
// Markup -> safe HTML. Everything is escaped, then only our own marks become tags.
export function fmtHtml(src) {
  return parseRuns(src).map((r) => {
    let h = esc(r.text).replace(/\n/g, '<br>');
    if (r.i) h = '<i>' + h + '</i>';
    if (r.b) h = '<b>' + h + '</b>';
    if (r.s) h = '<s>' + h + '</s>';
    if (r.hl) h = '<mark class="hl-' + r.hl + '">' + h + '</mark>';
    return h;
  }).join('');
}
// Editor HTML -> runs. Only b/strong, i/em, s/strike/del, mark.hl-*, and spans/fonts with matching inline styles count.
// Everything else contributes plain text only. <br> and block breaks become newlines.
const BLOCK = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'PRE']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'IMG', 'svg', 'SVG', 'IFRAME', 'OBJECT']);
function colourHl(v) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v || ''); if (!m) return null;
  const [r, g, b] = m.slice(1).map(Number);
  for (const [k, hex] of Object.entries({ y: [255, 241, 163], g: [201, 236, 196], b: [198, 226, 245], p: [248, 207, 224] })) if (hex[0] === r && hex[1] === g && hex[2] === b) return k;
  return null;
}
function rgbOf(el) { try { return getComputedStyle(el).backgroundColor; } catch { return ''; } }
export function runsFromDom(root) {
  const runs = [];
  let seen = false;
  const push = (text, f) => { if (!text) return; const last = runs[runs.length - 1]; if (last && same(last, f)) last.text += text; else runs.push({ text, ...f }); seen = true; };
  const walk = (node, f) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { push(ch.nodeValue.replace(/\u00a0/g, ' ').replace(/\r/g, ''), f); continue; }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName;
      if (SKIP.has(tag)) continue;
      if (tag === 'BR') { // a trailing <br> in a block is only a placeholder
        if (ch.nextSibling || !(BLOCK.has(node.tagName) || node === root)) push('\n', f);
        continue;
      }
      const nf = { ...f };
      const style = ch.getAttribute('style') || '';
      if (tag === 'B' || tag === 'STRONG' || /font-weight:\s*(bold|[6-9]00)/i.test(style)) nf.b = true;
      if (tag === 'I' || tag === 'EM' || /font-style:\s*italic/i.test(style)) nf.i = true;
      if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || /line-through/i.test(style)) nf.s = true;
      if (tag === 'MARK') { const m = /\bhl-([ygbp])\b/.exec(ch.className || ''); nf.hl = m ? m[1] : (nf.hl || 'y'); }
      const bg = /background(?:-color)?:\s*([^;]+)/i.exec(style);
      if (bg) { const k = colourHl(bg[1].trim()) || colourHl(rgbOf(ch)); if (k) nf.hl = k; }
      const block = BLOCK.has(tag);
      if (block && seen && !(runs.length && runs[runs.length - 1].text.endsWith('\n'))) push('\n', f);
      walk(ch, nf);
    }
  };
  walk(root, { b: false, i: false, s: false, hl: null });
  return runs;
}
export function htmlToCodes(root) { return runsToCodes(runsFromDom(root)); }
// runs -> codes. Marks that continue across a line break are closed and reopened on the next line.
const MARKS = { s: ['~~', '~~'], b: ['**', '**'], i: ['*', '*'] };
const openOf = (f) => (f[0] === 'h' ? '{{' + f[1] + '}}' : MARKS[f][0]);
const closeOf = (f) => (f[0] === 'h' ? '{{/' + f[1] + '}}' : MARKS[f][1]);
const fmtsOf = (r) => { const o = []; if (r.hl) o.push('h' + r.hl); if (r.s) o.push('s'); if (r.b) o.push('b'); if (r.i) o.push('i'); return o; };
// Write one line of runs, keeping marks open across neighbouring runs that share them (so nesting survives).
function writeLine(runs) {
  const stack = [];
  let out = '';
  const closeTo = (depth) => { while (stack.length > depth) out += closeOf(stack.pop()); };
  for (const r of runs) {
    const want = fmtsOf(r);
    // longest prefix of the stack that is still wanted
    let keep = stack.length;
    while (keep > 0 && !want.includes(stack[keep - 1])) keep--;
    if (stack.slice(0, keep).some((f) => !want.includes(f))) keep = 0;
    // marks on the stack that stay open but sit above a closed one must be closed and reopened
    closeTo(keep);
    let text = r.text;
    const ld = /^\s*/.exec(text)[0];
    if (ld && stack.length === 0) { out += escLit(ld); text = text.slice(ld.length); }
    for (const f of want) if (!stack.includes(f)) { stack.push(f); out += openOf(f); }
    out += escLit(text);
  }
  closeTo(0);
  return out;
}
export function runsToCodes(runs) {
  const merged = [];
  for (const r of runs) { const l = merged[merged.length - 1]; if (l && same(l, r)) l.text += r.text; else merged.push({ ...r }); }
  const lines = [[]];
  for (const r of merged) r.text.split('\n').forEach((part, i) => { if (i) lines.push([]); if (part) lines[lines.length - 1].push({ ...r, text: part }); });
  return lines.map((rs) => {
    if (!rs.length) return '';
    // move trailing spaces of the line outside the marks
    const all = rs.map((r) => r.text).join('');
    const tail = /\s*$/.exec(all)[0];
    let z = tail.length; const cut = rs.map((r) => ({ ...r }));
    for (let q = cut.length - 1; q >= 0 && z; q--) { const m = Math.min(z, cut[q].text.length); cut[q].text = cut[q].text.slice(0, cut[q].text.length - m); z -= m; }
    return writeLine(cut.filter((r) => r.text)) + escLit(tail);
  }).join('\n');
}
export const canonCodes = (s) => runsToCodes(parseRuns(s));

// Legacy helpers kept for the old textarea toolbar (no longer shown).
export function wrapSelection(value, start, end, kind) {
  const [open, close] = kind === 'b' ? ['**', '**'] : kind === 'i' ? ['*', '*'] : kind === 's' ? ['~~', '~~'] : ['{{' + kind.slice(-1) + '}}', '{{/' + kind.slice(-1) + '}}'];
  let a = start, z = end;
  while (a < z && /\s/.test(value[a])) a++;
  while (z > a && /\s/.test(value[z - 1])) z--;
  if (a === z) return { value: value.slice(0, a) + open + close + value.slice(a), start: a + open.length, end: a + open.length };
  const sel = value.slice(a, z);
  if (sel.startsWith(open) && sel.endsWith(close) && sel.length >= open.length + close.length) {
    const inner = sel.slice(open.length, sel.length - close.length);
    return { value: value.slice(0, a) + inner + value.slice(z), start: a, end: a + inner.length };
  }
  if (value.slice(a - open.length, a) === open && value.slice(z, z + close.length) === close && !(kind === 'i' && value[a - 2] === '*')) {
    return { value: value.slice(0, a - open.length) + sel + value.slice(z + close.length), start: a - open.length, end: z - open.length };
  }
  return { value: value.slice(0, a) + open + sel + close + value.slice(z), start: a + open.length, end: z + open.length };
}
export function clearFormatting(value, start, end) {
  const all = start === end;
  const a = all ? 0 : start, z = all ? value.length : end;
  const seg = value.slice(a, z).replace(/\{\{\/?[ygbp]\}\}/g, '').replace(/~~/g, '').replace(/\*\*/g, '').replace(/\*/g, '');
  return { value: value.slice(0, a) + seg + value.slice(z), start: a, end: a + seg.length };
}
