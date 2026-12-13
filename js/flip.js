// Page-turn transition with CSS 3D transforms, driven by the Web Animations API (compositor only, 60fps).
// Forward: the old page turns away to the left. Backward: the previous page turns back in from the left.
import { reducedMotion } from './util.js';
let busy = null;
const EASE = 'cubic-bezier(.45,.05,.22,1)'; // gentle lift, smooth settle

function snapshot(page, top) {
  const leaf = document.createElement('div');
  leaf.className = 'ted-leaf';
  const r = page.getBoundingClientRect();
  leaf.style.left = r.left + 'px'; leaf.style.width = r.width + 'px';
  // Long chapters hold hundreds of blocks: keep only those near the viewport and swap the rest for same-height spacers.
  const blocks = Array.from(page.querySelectorAll('.ted-ch-body > *'));
  const rects = blocks.map((n) => n.getBoundingClientRect());
  const clone = page.cloneNode(true);
  const cblocks = clone.querySelectorAll('.ted-ch-body > *');
  rects.forEach((rc, i) => { if (rc.bottom < -150 || rc.top > innerHeight + 150) { const c = cblocks[i]; c.replaceChildren(); c.style.cssText = 'height:' + rc.height + 'px;display:block'; c.className = ''; } });
  clone.removeAttribute('id');
  clone.classList.add('ted-page-clone');
  clone.style.top = (top ?? r.top) + 'px';
  clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  leaf.appendChild(clone);
  const back = document.createElement('div'); back.className = 'ted-leaf-back';
  const bt = Math.max(top ?? r.top, 0); back.style.top = bt + 'px'; back.style.height = Math.max(0, Math.min((top ?? r.top) + r.height, innerHeight) - bt) + 'px';
  leaf.appendChild(back);
  const shade = document.createElement('i'); shade.className = 'ted-leaf-shade'; leaf.appendChild(shade);
  return leaf;
}

export async function flip(dir, swap, { quick = false } = {}) {
  if (busy) await busy;
  const page = document.getElementById('ted-page');
  const layer = document.getElementById('ted-fliplayer');
  if (reducedMotion() || !page.animate) {
    if (page.animate) await page.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out' }).finished;
    swap(); scrollTo(0, 0);
    page.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-in' });
    return;
  }
  const dur = quick ? 260 : 680;
  let run;
  busy = new Promise((r) => (run = r));
  const old = snapshot(page);
  if (dir > 0) {
    layer.appendChild(old);
    swap(); scrollTo(0, 0);
    old.style.transformOrigin = 'left center';
    const a = old.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }], { duration: dur, easing: EASE });
    old.lastChild.animate([{ opacity: 0 }, { opacity: .55, offset: .45 }, { opacity: .2 }], { duration: dur, easing: 'linear' });
    page.animate([{ filter: 'brightness(.9)' }, { filter: 'brightness(1)' }], { duration: dur, easing: 'ease-out' });
    await a.finished.catch(() => {});
    old.remove();
  } else {
    old.classList.add('ted-leaf-under');
    layer.appendChild(old);
    swap(); scrollTo(0, 0);
    const neu = snapshot(page, page.getBoundingClientRect().top);
    neu.style.transformOrigin = 'left center';
    layer.appendChild(neu);
    page.style.visibility = 'hidden';
    const a = neu.animate([{ transform: 'rotateY(-180deg)' }, { transform: 'rotateY(0deg)' }], { duration: dur, easing: EASE });
    neu.lastChild.animate([{ opacity: .2 }, { opacity: .55, offset: .55 }, { opacity: 0 }], { duration: dur, easing: 'linear' });
    old.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(.85)' }], { duration: dur, easing: 'ease-in' });
    await a.finished.catch(() => {});
    page.style.visibility = '';
    neu.remove(); old.remove();
  }
  busy = null; run();
}
