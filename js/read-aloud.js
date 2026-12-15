// Read aloud: reads a chapter paragraph by paragraph with the browser's built-in speech (Web Speech API). No external services.
import { $, $$, toast } from './util.js';
import { best, isDivider } from './model.js';
import { plainText } from './fmt.js';

const K_RATE = 'ted.read.rate', K_VOICE = 'ted.read.voice';
const RATES = [0.75, 1, 1.25, 1.5];
const synth = () => window.speechSynthesis;
export const supported = () => 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

let ctx = null;          // { getChapter(), isReader() }
let bar = null, list = [], pos = -1, state = 'idle', chapId = null, seq = 0, startedAt = 0, pausedByHide = false;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const rate = () => { const r = +load(K_RATE, 1); return RATES.includes(r) ? r : 1; };

// ---------- text ----------
function plain(md) {
  return String(md || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[*_`~#]+/g, '')
    .replace(/\\([*\[\]])/g, '$1')
    .replace(/\s+/g, ' ').trim();
}
function readable(b) {
  if (isDivider(b) || b.type === 'image') return '';
  const t = best(b);
  if (/^\s*(\*\s*){3}$/.test(t) || /^\s*<i>\s*<\/i>\s*\\?\*\s*$/.test(t)) return '';   // scene break
  const p = plain(plainText(t));
  return /[\p{L}\p{N}]/u.test(p) ? p : '';
}

// ---------- voices ----------
function voices() { try { return synth().getVoices() || []; } catch { return []; } }
function pickVoice() {
  const vs = voices(); if (!vs.length) return null;
  const saved = load(K_VOICE, '');
  return vs.find((v) => v.voiceURI === saved) || vs.find((v) => /^en[-_]IN/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
}
function fillVoices() {
  const sel = bar?.querySelector('.ted-read-voice'); if (!sel) return;
  const vs = voices().slice().sort((a, b) => (/^en/i.test(b.lang) - /^en/i.test(a.lang)) || a.name.localeCompare(b.name));
  const cur = pickVoice();
  sel.innerHTML = vs.length ? vs.map((v) => '<option value="' + v.voiceURI.replace(/"/g, '&quot;') + '"' + (cur && v.voiceURI === cur.voiceURI ? ' selected' : '') + '>' + v.name.replace(/[<>&]/g, '') + ' (' + v.lang + ')</option>').join('') : '<option>Default voice</option>';
  sel.disabled = !vs.length;
}

// ---------- ui ----------
function mountBar() {
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'css/read-aloud.css'; document.head.append(link);
  bar = document.createElement('div');
  bar.className = 'ted-read-bar'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Read aloud');
  bar.innerHTML = '<button type="button" class="ted-read-play" aria-label="Pause"></button>' +
    '<span class="ted-read-pos" aria-live="off"></span>' +
    '<select class="ted-read-rate" aria-label="Speed">' + RATES.map((r) => '<option value="' + r + '"' + (r === rate() ? ' selected' : '') + '>' + r + 'x</option>').join('') + '</select>' +
    '<select class="ted-read-voice" aria-label="Voice"></select>' +
    '<button type="button" class="ted-read-stop" aria-label="Stop reading">&#9632;</button>';
  document.body.append(bar);
  bar.addEventListener('click', (e) => {
    if (e.target.closest('.ted-read-play')) toggle();
    if (e.target.closest('.ted-read-stop')) stop();
  });
  bar.querySelector('.ted-read-rate').addEventListener('change', (e) => { localStorage.setItem(K_RATE, JSON.stringify(+e.target.value)); if (state !== 'idle') restartCurrent(); });
  bar.querySelector('.ted-read-voice').addEventListener('change', (e) => { localStorage.setItem(K_VOICE, JSON.stringify(e.target.value)); if (state !== 'idle') restartCurrent(); });
  fillVoices();
  try { synth().addEventListener('voiceschanged', fillVoices); } catch { /* older browsers */ }
}
const ICON_PLAY = '&#9654;', ICON_PAUSE = '&#10074;&#10074;';
function paintBar() {
  if (!bar) return;
  bar.hidden = state === 'idle';
  const p = bar.querySelector('.ted-read-play');
  p.innerHTML = state === 'paused' ? ICON_PLAY : ICON_PAUSE;
  p.setAttribute('aria-label', state === 'paused' ? 'Resume reading' : 'Pause reading');
  bar.querySelector('.ted-read-pos').textContent = list.length ? (pos + 1) + ' / ' + list.length : '';
  document.body.classList.toggle('ted-reading-aloud', state !== 'idle');
}
function clearHighlight() { $$('.ted-read-now').forEach((el) => el.classList.remove('ted-read-now')); }
function highlight(id, scroll = true) {
  clearHighlight();
  const el = document.getElementById('b-' + id); if (!el) return;
  el.classList.add('ted-read-now');
  if (scroll) { const r = el.getBoundingClientRect(); if (r.top < 70 || r.bottom > innerHeight - 90) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
}

// ---------- playback ----------
function buildList(ch) { return ch.blocks.map((b) => ({ id: b.id, text: readable(b) })).filter((x) => x.text); }
function speakCurrent() {
  const my = ++seq;
  const s = synth();
  try { s.cancel(); } catch { /* ignore */ }
  if (pos < 0 || pos >= list.length) { stop(); return; }
  const u = new SpeechSynthesisUtterance(list[pos].text);
  const v = pickVoice(); u.lang = v ? v.lang : 'en-IN';
  if (v) { try { u.voice = v; } catch { /* voice not usable: the browser picks one */ } }
  u.rate = rate();
  u.onend = () => { if (my !== seq || state !== 'playing') return; if (Date.now() - startedAt < 60 && !list[pos].text.length) return; pos++; if (pos >= list.length) { stop(); toast('Finished reading this chapter.'); } else speakCurrent(); };
  u.onerror = (e) => { if (my !== seq) return; if (e.error === 'interrupted' || e.error === 'canceled') return; stop(); toast('Could not read aloud on this device.'); };
  startedAt = Date.now();
  highlight(list[pos].id);
  paintBar();
  s.speak(u);
}
export function start(fromId) {
  if (!supported() || !ctx) return;
  const ch = ctx.getChapter(); if (!ch) return;
  list = buildList(ch); chapId = ch.id;
  if (!list.length) { toast('There is nothing to read in this chapter.'); return; }
  let i = fromId ? list.findIndex((x) => x.id === fromId) : -1;
  if (fromId && i < 0) { // tapped a block that is not read (image or divider): start from the next readable one
    const ids = ch.blocks.map((b) => b.id), at = ids.indexOf(fromId);
    i = list.findIndex((x) => ids.indexOf(x.id) > at);
  }
  pos = i < 0 ? 0 : i;
  state = 'playing'; pausedByHide = false;
  speakCurrent();
}
function toggle() {
  const s = synth();
  if (state === 'playing') { state = 'paused'; try { s.pause(); } catch { /* ignore */ } paintBar(); }
  else if (state === 'paused') { state = 'playing'; try { s.resume(); } catch { /* ignore */ } paintBar(); if (!s.speaking) speakCurrent(); }
}
export function stop() {
  seq++;
  try { synth()?.cancel(); } catch { /* ignore */ }
  state = 'idle'; pos = -1; list = []; chapId = null; pausedByHide = false;
  clearHighlight(); paintBar();
}
function restartCurrent() { if (state === 'idle') return; state = 'playing'; speakCurrent(); }

// Called by app.js after every render. Stops when the chapter changes or the reader is left.
export function rendered(id) {
  if (!supported()) return;
  const ch = ctx.getChapter();
  if (state !== 'idle') {
    if (!ch || ch.id !== chapId) stop();
    if (pos >= 0 && list[pos]) highlight(list[pos].id, false);   // the page was redrawn: restore the highlight
  }
  if (ch) {
    const head = document.querySelector('#ted-page .ted-ch-head');
    if (head && !head.querySelector('.ted-read-start')) head.insertAdjacentHTML('beforeend', '<p class="ted-read-row"><button type="button" class="ted-read-start" data-read="start"><span aria-hidden="true">&#128266;</span> Read aloud</button></p>');
  }
}
export function init(c) {
  ctx = c;
  if (!supported()) return;
  mountBar();
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-read="start"]')) { if (state === 'idle') start(); else stop(); return; }
    if (!ctx.isReader()) return;   // while reading, a tap jumps there; while idle, a tap starts reading from that paragraph
    if (t.closest('button, a, textarea, input, select, summary, .ted-note, .ted-cnote')) return;
    if (getSelection().toString()) return;
    const blk = t.closest('.ted-blk'); if (!blk) return;
    if (state === 'idle') { start(blk.dataset.id); return; }   // start reading from the tapped paragraph
    const i = list.findIndex((x) => x.id === blk.dataset.id);
    if (i < 0) return;                     // not a readable block
    pos = i; state = 'playing'; speakCurrent();
  });
  document.addEventListener('visibilitychange', () => {
    if (state === 'idle') return;
    const s = synth();
    if (document.visibilityState === 'hidden') { if (state === 'playing') { pausedByHide = true; try { s.pause(); } catch { /* ignore */ } } }
    else if (pausedByHide) { pausedByHide = false; if (state === 'playing') { try { s.resume(); } catch { /* ignore */ } setTimeout(() => { if (state === 'playing' && !s.speaking) speakCurrent(); }, 400); } }
  });
  addEventListener('pagehide', () => stop());
}
export const debug = () => ({ state, pos, total: list.length, id: list[pos]?.id, rate: rate() });
