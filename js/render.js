// Page renderers. Each returns an HTML string for #ted-page.
import { esc, inlineMd } from './util.js';
import { STAGE_LABEL, TYPES, best, stats, totals, isDivider, isMatter, srcKind, sourceKinds } from './model.js';

const romanish = (n) => 'Chapter ' + n;

export function cover(book) {
  return '<div class="ted-cover">' +
    '<button type="button" class="ted-cover-book" data-go="toc" aria-label="Open the book"><img src="assets/cover.jpg" alt="' + esc(book.book.title) + ' by ' + esc(book.book.author) + '" width="288" height="512" decoding="async"><i class="ted-cover-spine" aria-hidden="true"></i></button>' +
    '<button type="button" class="ted-cover-open" data-go="toc">Open the book</button>' +
    '<p class="ted-cover-desk"><img src="assets/logo.svg" alt="" width="18" height="16"> Editor Desk</p></div>';
}

export function toc(book, pages) {
  const items = book.chapters.filter((c) => !isMatter(c)).map((c) => '<li><a href="#/' + c.id + '" data-go="' + c.id + '"><span class="ted-toc-num">' + c.number + '</span><span class="ted-toc-t">' + esc(c.title) + '</span><span class="ted-toc-lead"></span><span class="ted-toc-pg">' + (pages.indexOf(c.id) + 1) + '</span></a></li>').join('');
  return '<header class="ted-ph"><img class="ted-toc-logo" src="assets/logo.svg" alt="The Tesseract logo" width="64" height="57"><p class="ted-kicker">' + esc(book.book.title) + '</p><h1 class="ted-h1">Contents</h1></header><ol class="ted-toc">' + items + '</ol>';
}

const bar = (s) => s.total ? '<div class="ted-bar3" aria-hidden="true"><i class="ted-b-a" style="width:' + (s.approved / s.total * 100) + '%"></i><i class="ted-b-p" style="width:' + (s.polished / s.total * 100) + '%"></i><i class="ted-b-r" style="width:' + (s.raw / s.total * 100) + '%"></i></div>' : '<div class="ted-bar3 is-empty" aria-hidden="true"></div>';

export function dashboard(book, src = 'all') {
  const t = totals(book, src);
  const kinds = sourceKinds(book);
  if (src !== 'all' && !kinds.some((k) => k[0] === src)) src = 'all';
  const rows = book.chapters.map((c) => { const s = stats(c, src); return '<li><a href="#/' + c.id + '" data-go="' + c.id + '" class="ted-dash-row"><span class="ted-dash-name"><b>' + (isMatter(c) ? '+' : c.number) + '</b> ' + esc(c.title) + '</span>' + bar(s) +
    '<span class="ted-dash-nums"><span class="ted-n-r" title="Raw">' + s.raw + '</span><span class="ted-n-p" title="Polished">' + s.polished + '</span><span class="ted-n-a" title="Approved">' + s.approved + '</span><span class="ted-n-pend" title="Pending">' + s.pending + '</span><span class="ted-n-notes" title="Open red-pen notes">' + s.notes + '</span><span class="ted-n-pct">' + (s.total ? s.pct + '%' : '–') + '</span></span>' +
    '<span class="ted-dash-mini">' + (s.total ? s.pct + '% done · ' + s.pending + ' pending · Raw ' + s.raw + ' · Polished ' + s.polished + ' · Approved ' + s.approved + (s.notes ? ' · <em>' + s.notes + ' notes</em>' : '') : 'Nothing here') + '</span></a></li>'; }).join('');
  const opts = '<option value="all"' + (src === 'all' ? ' selected' : '') + '>All sources (' + kinds.reduce((n, k) => n + k[1], 0) + ')</option>' + kinds.map(([k, n]) => '<option value="' + esc(k) + '"' + (k === src ? ' selected' : '') + '>' + esc(k) + ' (' + n + ')</option>').join('');
  return '<header class="ted-ph"><p class="ted-kicker">Progress</p><h1 class="ted-h1">Dashboard</h1></header>' +
    '<label class="ted-srcsel">Count paragraphs from <select data-srcfilter>' + opts + '</select></label>' +
    '<div class="ted-dash-top">' +
    '<div class="ted-stat"><b>' + t.pct + '%</b><span>approved</span></div>' +
    '<div class="ted-stat"><b>' + t.pending + '</b><span>pending</span></div>' +
    '<div class="ted-stat"><b>' + t.notes + '</b><span>open notes</span></div>' +
    '<div class="ted-stat"><b>' + t.total + '</b><span>paragraphs</span></div></div>' +
    bar(t) +
    '<p class="ted-legend"><span class="ted-lg ted-lg-a">Approved ' + t.approved + '</span><span class="ted-lg ted-lg-p">Polished ' + t.polished + '</span><span class="ted-lg ted-lg-r">Raw ' + t.raw + '</span></p>' +
    '<div class="ted-dash-head"><span>Chapter</span><span class="ted-dash-nums"><span>Raw</span><span>Polished</span><span>Approved</span><span>Pending</span><span>Notes</span><span>Done</span></span></div>' +
    '<ol class="ted-dash">' + rows + '</ol>' +
    '<p class="ted-fine">Counts include sub-headings but not source markers.' + (t.cnotes ? ' ' + t.cnotes + ' blueprint notes from Notion are open at chapter level.' : '') + ' Tap a chapter to open it.</p>';
}

function notesHtml(b, ctx) {
  if (ctx.pen === 'none') return '';
  const list = b.notes.filter((n) => (ctx.pen === 'both' || ctx.pen === n.by) && (ctx.mode === 'edit' || !n.resolved));
  if (!list.length) return '';
  return '<aside class="ted-notes">' + list.map((n) => '<div class="ted-note ted-note-' + n.by + (n.resolved ? ' is-resolved' : '') + '" data-note="' + n.id + '"><span class="ted-note-by">' + (n.by === 'kannan' ? 'Kannan' : 'Zendya') + '</span>' +
    (ctx.mode === 'edit'
      ? '<textarea class="ted-note-ta" data-notefield rows="1" placeholder="Write a note">' + esc(n.text) + '</textarea><span class="ted-note-act"><button type="button" data-act="note-resolve">' + (n.resolved ? 'Reopen' : 'Resolve') + '</button><button type="button" data-act="note-del">Delete</button></span>'
      : '<span class="ted-note-text">' + inlineMd(n.text) + '</span>') + '</div>').join('') + '</aside>';
}
const imgHtml = (id, cls) => id ? '<figure class="' + cls + '"><img data-img="' + esc(id) + '" alt=""></figure>' : '';

function viewBlock(b, ctx) {
  if (isDivider(b)) return '';
  const txt = best(b);
  if (!txt.trim() && !b.image) return '';
  let body;
  const mark = '<span class="ted-mark" title="' + STAGE_LABEL[b.stage] + '" aria-label="' + STAGE_LABEL[b.stage] + '"></span>';
  if (b.type === 'subheading') body = '<h2 class="ted-h2">' + mark + inlineMd(txt) + '</h2>';
  else if (b.type === 'subsub') body = '<h3 class="ted-h3">' + mark + inlineMd(txt) + '</h3>';
  else if (/^\s*(\*\s*){3}$/.test(txt) || /^\s*<i>\s*<\/i>\s*\\?\*\s*$/.test(txt)) body = '<div class="ted-scene" role="separator">' + mark + '<span>* * *</span></div>';
  else if (/^>\s?/.test(txt)) body = '<blockquote class="ted-quote">' + mark + inlineMd(txt.replace(/^>\s?/gm, '')) + '</blockquote>';
  else body = '<p class="ted-p">' + mark + inlineMd(txt) + '</p>';
  return '<div class="ted-blk ted-st-' + b.stage + '" id="b-' + b.id + '" data-id="' + b.id + '"><div class="ted-blk-main">' + imgHtml(b.image, 'ted-fig') + body + '</div>' + notesHtml(b, ctx) + '</div>';
}

export function actionsHtml(b) {
  const st = b.stage;
  return (st === 'approved'
    ? '<span class="ted-approved-tag">Approved</span><button type="button" data-act="reopen">Reopen</button>'
    : '<button type="button" class="ted-btn-approve" data-act="approve">Approve</button>') +
    '<button type="button" class="ted-btn-k" data-act="note" data-by="kannan">+ Kannan note</button>' +
    '<button type="button" class="ted-btn-z" data-act="note" data-by="zendya">+ Zendya note</button>' +
    '<button type="button" class="ted-btn-more" data-act="more">More</button>';
}
export const pillHtml = (b) => '<button type="button" class="ted-pill ted-pill-' + b.stage + '" data-act="stage" title="' + (b.stage === 'approved' ? 'Approved by Kannan' : 'Tap to switch Raw / Polished') + '">' + STAGE_LABEL[b.stage] + '</button>';

function editBlock(b, ctx) {
  if (isDivider(b)) return '<div class="ted-divider" id="b-' + b.id + '" data-id="' + b.id + '" role="separator"><span>Source: ' + esc(b.raw) + '</span></div>';
  const typeOpts = Object.entries(TYPES).map(([k, v]) => '<option value="' + k + '"' + (k === b.type ? ' selected' : '') + '>' + v + '</option>').join('');
  return '<div class="ted-blk ted-eblk ted-st-' + b.stage + ' ted-t-' + b.type + '" id="b-' + b.id + '" data-id="' + b.id + '"><div class="ted-blk-main">' +
    '<div class="ted-eb-head">' + pillHtml(b) + '<span class="ted-eb-type">' + TYPES[b.type] + '</span>' + (b.source ? '<span class="ted-src" title="' + esc(b.source) + '">' + esc(b.source) + '</span>' : '') + '<span class="ted-sp"></span>' +
    '<button type="button" class="ted-ib" data-act="up" aria-label="Move up">&#8593;</button><button type="button" class="ted-ib" data-act="down" aria-label="Move down">&#8595;</button></div>' +
    imgHtml(b.image, 'ted-fig ted-fig-edit') +
    '<label class="ted-lbl">Raw</label><textarea class="ted-ta ted-ta-raw" data-field="raw" rows="1" spellcheck="true">' + esc(b.raw) + '</textarea>' +
    '<label class="ted-lbl">Polished</label><textarea class="ted-ta ted-ta-pol" data-field="polished" rows="1" spellcheck="true" placeholder="Write the polished version here">' + esc(b.polished) + '</textarea>' +
    '<div class="ted-eb-actions">' + actionsHtml(b) + '</div>' +
    '<div class="ted-eb-more" hidden>' +
    '<label class="ted-mini">Type <select data-act="type">' + typeOpts + '</select></label>' +
    '<label class="ted-mini ted-mini-grow">Index terms <input type="text" data-terms value="' + esc(b.indexTerms.join(', ')) + '" placeholder="e.g. Murphy\'s Law, system"></label>' +
    (b.image ? '<button type="button" data-act="img-del">Remove image</button>' : '<button type="button" data-act="img-add">Add image</button>') +
    '<button type="button" class="ted-danger" data-act="del">Delete</button></div>' +
    '</div>' + notesHtml(b, ctx) + '</div>' + (isDivider(b) ? '' : insertBar(b.id));
}
const insertBar = (after) => '<div class="ted-ins" data-after="' + after + '"><button type="button" data-act="add" data-type="para">+ Paragraph</button><button type="button" data-act="add" data-type="subheading">+ Sub-heading</button></div>';
export const blockHtml = (b, ctx) => (ctx.mode === 'edit' ? editBlock(b, ctx) : viewBlock(b, ctx));

function chapterNotes(ch, ctx) {
  const list = (ch.notes || []).filter((n) => (ctx.pen === 'both' || ctx.pen === n.by) && ctx.pen !== 'none' && (ctx.mode === 'edit' || !n.resolved));
  if (!list.length) return '';
  const open = list.filter((n) => !n.resolved).length;
  return '<details class="ted-cnotes"><summary>Zendya\'s notes, ' + list.length + (open !== list.length ? ' (' + open + ' open)' : '') + '</summary>' + list.map((n) =>
    '<div class="ted-cnote ted-note-' + n.by + (n.resolved ? ' is-resolved' : '') + '" data-cnote="' + n.id + '"><span class="ted-note-by">' + esc(n.label || (n.by === 'kannan' ? 'Kannan' : 'Zendya')) + '</span><div class="ted-cnote-text">' + inlineMd(n.text) + '</div>' +
    (ctx.mode === 'edit' ? '<span class="ted-note-act"><button type="button" data-act="cnote-resolve">' + (n.resolved ? 'Reopen' : 'Resolve') + '</button></span>' : '') + '</div>').join('') + '</details>';
}

export function chapter(ch, ctx) {
  const s = stats(ch);
  const head = '<header class="ted-ch-head"><p class="ted-kicker">' + (isMatter(ch) ? 'Extras' : romanish(ch.number)) + '</p><h1 class="ted-h1 ted-ch-title">' + esc(ch.title) + '</h1>' +
    (ctx.mode === 'edit' ? '<p class="ted-ch-meta">' + s.total + ' paragraphs · ' + s.approved + ' approved · ' + s.pending + ' pending · ' + s.notes + ' open notes' +
      ' · <button type="button" class="ted-link" data-act="' + (ch.image ? 'chimg-del' : 'chimg-add') + '">' + (ch.image ? 'Remove chapter image' : 'Add chapter image') + '</button></p>' : '') +
    '</header>' + chapterNotes(ch, ctx) + imgHtml(ch.image, 'ted-fig ted-fig-ch');
  let body = ch.blocks.map((b) => blockHtml(b, ctx)).join('');
  const first = ch.blocks.find((b) => !isDivider(b) && best(b).trim());
  if (ctx.mode === 'view' && !isMatter(ch) && first && first.type === 'para' && /^[A-Za-z]/.test(best(first).trim())) body = body.replace('class="ted-p"', 'class="ted-p ted-dropcap"');
  if (ctx.mode === 'edit') body = insertBar('') + body;
  if (!ch.blocks.length) body += '<p class="ted-empty">' + (ctx.mode === 'edit' ? 'This chapter is empty. Add the first paragraph above.' : 'This chapter is waiting for its first words.') + '</p>';
  return head + '<div class="ted-ch-body">' + body + '</div>';
}

export function index(book) {
  const secs = book.chapters.map((c) => {
    const subs = c.blocks.filter((b) => b.type !== 'para' && !isDivider(b) && best(b).trim()).slice(0, 80);
    return '<li><a href="#/' + c.id + '" data-go="' + c.id + '"><b>' + (isMatter(c) ? '+' : c.number) + '</b> ' + esc(c.title) + '</a>' +
      (subs.length ? '<ul class="ted-ix-subs">' + subs.map((b) => '<li class="ted-ix-' + b.type + '"><a data-go="' + c.id + '" data-blk="' + b.id + '">' + inlineMd(best(b)) + '</a></li>').join('') + '</ul>' : '') + '</li>';
  }).join('');
  const terms = new Map();
  for (const c of book.chapters) {
    let pn = 0;
    for (const b of c.blocks) {
      if (b.type === 'para') pn++;
      for (const t of b.indexTerms) {
        const k = t.trim(); if (!k) continue;
        const key = k.toLowerCase();
        if (!terms.has(key)) terms.set(key, { label: k, refs: [] });
        terms.get(key).refs.push({ c, b, pn });
      }
    }
  }
  const sorted = [...terms.values()].sort((a, b) => a.label.localeCompare(b.label, 'en-IN', { sensitivity: 'base' }));
  let ix = '', letter = '';
  for (const t of sorted) {
    const L = t.label[0].toUpperCase();
    if (L !== letter) { ix += (letter ? '</ul>' : '') + '<h3 class="ted-ix-letter">' + esc(L) + '</h3><ul class="ted-ix">'; letter = L; }
    ix += '<li><span class="ted-ix-term">' + esc(t.label) + '</span> ' + t.refs.map((r) => '<a data-go="' + r.c.id + '" data-blk="' + r.b.id + '">Ch ' + r.c.number + (r.b.type === 'para' ? ', ¶' + r.pn : '') + '</a>').join(', ') + '</li>';
  }
  if (ix) ix += '</ul>';
  return '<header class="ted-ph"><p class="ted-kicker">' + esc(book.book.title) + '</p><h1 class="ted-h1">Index</h1></header>' +
    '<h2 class="ted-h2 ted-h2-plain">Chapters and sections</h2><ol class="ted-ix-ch">' + secs + '</ol>' +
    '<h2 class="ted-h2 ted-h2-plain">Index of terms</h2>' + (ix || '<p class="ted-empty">No index terms yet. In Edit mode, open More under a paragraph and add terms.</p>');
}
