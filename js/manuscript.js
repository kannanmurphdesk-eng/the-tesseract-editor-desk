// Chapter page with two tabs: Manuscript (the book text, editable and approvable) and Back notes (all notes for the chapter).
import { esc, inlineMd } from './util.js';
import { best, stats, isDivider, isMatter } from './model.js';
import { fmtHtml, plainText } from './fmt.js';
import { backNotesPage } from './backnotes.js';

export const isScene = (t) => /^\s*(\*\s*){3}$/.test(t) || /^\s*<i>\s*<\/i>\s*\\?\*\s*$/.test(t);
export const isImageBlock = (b) => b.type === 'image';
const romanish = (n) => 'Chapter ' + n;
const approved = (b) => b.stage === 'approved';

// ---------- manuscript ----------
function imgFigure(b) {
  if (b.imagePath) return '<figure class="ted-fig ted-ms-fig"><img data-imgpath="' + esc(b.imagePath) + '" alt="' + esc(plainText(b.caption || '')) + '"></figure>';
  if (b.image) return '<figure class="ted-fig ted-ms-fig"><img data-img="' + esc(b.image) + '" alt=""></figure>';
  return '';
}
function bodyHtml(b) {
  const txt = best(b);
  if (b.type === 'subheading') return '<h2 class="ted-h2">' + fmtHtml(txt) + '</h2>';
  if (b.type === 'subsub') return '<h3 class="ted-h3">' + fmtHtml(txt) + '</h3>';
  if (isScene(txt)) return '<div class="ted-scene" role="separator"><span>* * *</span></div>';
  if (/^>\s?/.test(txt)) return '<blockquote class="ted-quote">' + fmtHtml(txt.replace(/^>\s?/gm, '')) + '</blockquote>';
  return '<p class="ted-p">' + fmtHtml(txt) + '</p>';
}
export function footHtml(b, noteCount) {
  const ok = approved(b);
  return '<div class="ted-ms-foot">' +
    '<span class="ted-ms-status' + (ok ? ' is-approved' : '') + '">' + (ok ? '&#10003; Approved' : 'Not approved') + '</span>' +
    '<span class="ted-sp"></span>' +
    (isImageBlock(b) ? '<button type="button" class="ted-ms-btn" data-act="img-caption">Caption</button><button type="button" class="ted-ms-btn" data-act="img-remove">Remove</button>'
      : '<button type="button" class="ted-ms-btn" data-act="ms-edit">Edit</button><button type="button" class="ted-ms-btn" data-act="ms-image">Image</button>') +
    (ok ? '' : '<button type="button" class="ted-ms-btn ted-ms-approve" data-act="approve">Approve</button>') +
    '<button type="button" class="ted-ms-btn ted-ms-add" data-act="ms-add-para" title="Add a paragraph after this one">+ Paragraph</button>' +
    // v1.10.0: Delete a paragraph or sub-heading (asks first; an approved one also needs the PIN). Images keep Remove.
    (isImageBlock(b) ? '' : '<button type="button" class="ted-ms-btn ted-ms-del" data-act="ms-del" title="Delete this ' + (b.type === 'para' ? 'paragraph' : 'sub-heading') + '">Delete</button>') +
    '</div>';
}
function paraHtml(b) {
  const txt = best(b);
  if (isImageBlock(b)) {
    return '<div class="ted-blk ted-ms-blk ted-ms-imgblk' + (approved(b) ? ' is-approved' : '') + '" id="b-' + b.id + '" data-id="' + b.id + '">' + imgFigure(b) +
      (b.caption ? '<p class="ted-ms-caption">' + fmtHtml(b.caption) + '</p>' : '') + footHtml(b, b.notes.length) + '</div>';
  }
  if (!txt.trim() && !b.image && !b.imagePath) {
    return '<div class="ted-blk ted-ms-blk ted-ms-emptyblk" id="b-' + b.id + '" data-id="' + b.id + '"><p class="ted-ms-placeholder">Empty paragraph</p>' + footHtml(b, b.notes.length) + '</div>';
  }
  return '<div class="ted-blk ted-ms-blk' + (approved(b) ? ' is-approved' : '') + '" id="b-' + b.id + '" data-id="' + b.id + '">' +
    (b.image || b.imagePath ? imgFigure(b) : '') + bodyHtml(b) + (isScene(txt) ? '' : footHtml(b, b.notes.length)) + '</div>';
}
export function editorHtml(b, isNew = false) {
  const field = b.polished && b.polished.trim() ? 'polished' : 'raw';
  // v1.12.0: a paragraph stored with "> " at the start of its lines is a quotation. The marker is not shown in the editor.
  const quoted = /^>\s?/.test(b[field] || '');
  const hl = (k, name) => '<button type="button" class="ted-fmt-hl hl-' + k[1] + '" data-fmt="' + k + '" aria-label="Highlight ' + name + '" title="Highlight ' + name + '"></button>';
  return '<div class="ted-fmt" role="toolbar" aria-label="Formatting">' +
    '<button type="button" data-fmt="b" aria-label="Bold" title="Bold"><b>B</b></button>' +
    '<button type="button" data-fmt="i" aria-label="Italic" title="Italic"><i>I</i></button>' +
    // v1.12.0: Quote turns the paragraph being edited into a quotation, and back again.
    '<button type="button" class="ted-fmt-quote" data-fmt="q" aria-pressed="' + quoted + '" aria-label="Quote" title="Quote">&#10077; Quote</button>' +
    '<button type="button" data-fmt="s" aria-label="Strikethrough" title="Strikethrough"><s>S</s></button>' +
    '<span class="ted-fmt-sep"></span>' + hl('hy', 'yellow') + hl('hg', 'green') + hl('hb', 'blue') + hl('hp', 'pink') +
    '<button type="button" class="ted-fmt-clear" data-fmt="clear" title="Clear formatting">Clear</button></div>' +
    '<div class="ted-ms-ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Paragraph text" data-field="' + field + '" data-quote="' + (quoted ? '1' : '0') + '" spellcheck="true">' + (fmtHtml(quoted ? b[field].replace(/^>\s?/gm, '') : b[field]) || '<br>') + '</div>' +
    '<div class="ted-ms-editfoot"><span class="ted-ms-hint">Select words, then tap a format.</span><span class="ted-ms-editbtns"><button type="button" class="ted-ms-btn" data-act="ms-cancel">Cancel</button><button type="button" class="ted-ms-btn ted-ms-done" data-act="ms-done">' + (isNew ? 'Save' : 'Done') + '</button></span></div>';
}

// ---------- back notes ----------
function noteCard(n, ch, blk, paraNo) {
  const who = n.by === 'kannan' ? 'Kannan' : 'Zendya';
  const label = n.label ? n.label : who;
  const link = blk ? '<button type="button" class="ted-bn-link" data-act="bn-jump" data-blk="' + esc(blk.id) + '">Paragraph ' + paraNo + ': ' + esc(plainText(best(blk)).slice(0, 70)) + (plainText(best(blk)).length > 70 ? '...' : '') + '</button>'
    : '<span class="ted-bn-link is-chapter">Whole chapter</span>';
  return '<li class="ted-bn-item ted-note-' + n.by + (n.resolved ? ' is-resolved' : '') + '" data-bn="' + esc(n.id) + '">' +
    '<div class="ted-bn-top"><span class="ted-bn-by">' + esc(label) + '</span>' + (n.resolved ? '<span class="ted-bn-done">Resolved</span>' : '') + '</div>' +
    (blk ? '<textarea class="ted-bn-ta" data-bnfield rows="2" placeholder="Write a note">' + esc(n.text) + '</textarea>' : '<div class="ted-bn-text">' + inlineMd(n.text) + '</div>') + link +
    '<div class="ted-bn-act"><button type="button" data-act="bn-resolve" data-note="' + esc(n.id) + '">' + (n.resolved ? 'Reopen' : 'Resolve') + '</button>' +
    (blk ? '<button type="button" data-act="bn-del" data-note="' + esc(n.id) + '">Delete</button>' : '') + '</div></li>';
}
export function backNotes(ch) {
  const para = [], redpen = [], chapter = [];
  let no = 0; const num = new Map();
  for (const b of ch.blocks) { if (!isDivider(b) && (best(b).trim() || isImageBlock(b))) { no++; num.set(b.id, no); } }
  for (const b of ch.blocks) for (const n of b.notes) (n.by === 'kannan' ? redpen : para).push([n, b]);
  for (const n of ch.notes || []) chapter.push(n);
  const openCount = (arr) => arr.filter((x) => !(Array.isArray(x) ? x[0] : x).resolved).length;
  const sect = (title, items, empty) => '<section class="ted-bn-sec"><h2 class="ted-bn-h">' + title + ' <span>' + items.length + '</span></h2>' +
    (items.length ? '<ul class="ted-bn-list">' + items.map((x) => (Array.isArray(x) ? noteCard(x[0], ch, x[1], num.get(x[1].id) || '') : noteCard(x, ch, null, ''))).join('') + '</ul>' : '<p class="ted-bn-empty">' + empty + '</p>') + '</section>';
  return '<div class="ted-bn">' +
    sect('Notes on paragraphs', para, 'No notes on paragraphs yet.') +
    sect('Red pen', redpen, 'No red pen notes yet.') +
    sect('Chapter notes', chapter, 'No chapter notes.') + '</div>';
}

// ---------- chapter ----------
export function chapter(ch, ctx) {
  const s = stats(ch);
  const tab = ctx.tab === 'notes' ? 'notes' : 'ms';
  const head = '<header class="ted-ch-head"><p class="ted-kicker">' + (isMatter(ch) ? 'Extras' : romanish(ch.number)) + '</p><h1 class="ted-h1 ted-ch-title">' + esc(ch.title) + '</h1>' +
    '<div class="ted-tabs" role="tablist"><button type="button" role="tab" data-tab="ms" aria-selected="' + (tab === 'ms') + '">Manuscript</button><button type="button" role="tab" data-tab="notes" aria-selected="' + (tab === 'notes') + '">Back notes</button></div>' +
    (tab === 'ms' ? '<p class="ted-ch-meta ted-ms-count">' + s.approved + ' of ' + s.total + ' approved</p>' : '') + '</header>';
  if (tab === 'notes') return head + backNotesPage(ch);   // v1.7.0: one plain editable note page
  let body = ch.blocks.filter((b) => !isDivider(b)).map(paraHtml).join('');
  const first = ch.blocks.find((b) => !isDivider(b) && best(b).trim());
  if (!isMatter(ch) && first && first.type === 'para' && /^[A-Za-z]/.test(plainText(best(first)).trim())) body = body.replace('class="ted-p"', 'class="ted-p ted-dropcap"');
  if (!body) body = '<div class="ted-empty ted-ms-emptych">This chapter is waiting for its first words.<br><button type="button" class="ted-ms-btn ted-ms-add" data-act="ms-add-para" data-first="1">+ Paragraph</button></div>';
  const chImg = ch.image ? '<figure class="ted-fig ted-fig-ch"><img data-img="' + esc(ch.image) + '" alt=""></figure>' : '';
  return head + chImg + '<div class="ted-ch-body ted-ms-body">' + body + '</div>';
}
