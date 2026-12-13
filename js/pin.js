// Kannan's approval PIN: salted SHA-256 hash in localStorage. Set on first use.
import { $ } from './util.js';
const KEY = 'ted.pin.v1';
const hex = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
async function sha(s) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }
export const hasPin = () => !!localStorage.getItem(KEY);
export async function setPin(pin) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await sha(salt + ':' + pin) }));
}
export async function checkPin(pin) {
  try { const { salt, hash } = JSON.parse(localStorage.getItem(KEY)); return (await sha(salt + ':' + pin)) === hash; } catch { return false; }
}
let until = 0;
let forgotHandler = null;
export const setForgotHandler = (fn) => { forgotHandler = fn; };
// Used after a fresh Dropbox sign-in: forget the old PIN and set a new one.
export function resetPin() { localStorage.removeItem(KEY); until = 0; return askPin('set your new approval PIN', { force: true }); }
const unlocked = () => Date.now() < until;

// Opens the PIN dialog. Resolves true when Kannan's PIN is verified (or newly set).
export function askPin(reason = 'approve this paragraph', { force = false } = {}) {
  if (unlocked() && !force) return Promise.resolve(true);
  const dlg = $('#ted-pin');
  const input = $('#ted-pin-input', dlg), title = $('#ted-pin-title', dlg), sub = $('#ted-pin-sub', dlg), err = $('#ted-pin-err', dlg);
  const dots = $('#ted-pin-dots', dlg);
  let forgot = $('#ted-pin-forgot', dlg);
  if (!forgot) { forgot = document.createElement('button'); forgot.type = 'button'; forgot.id = 'ted-pin-forgot'; forgot.className = 'ted-pin-forgot'; forgot.textContent = 'Forgot PIN?'; $('.ted-dlg-actions', dlg).prepend(forgot); }
  let stage = hasPin() ? 'check' : 'new', first = '';
  const paint = () => {
    title.textContent = stage === 'check' ? "Kannan's PIN" : stage === 'new' ? 'Set your approval PIN' : 'Confirm your PIN';
    sub.textContent = stage === 'check' ? 'Enter your 4-digit PIN to ' + reason + '.' : stage === 'new' ? 'Only you can approve. Choose a 4-digit PIN.' : 'Type the same 4 digits again.';
    input.value = ''; dots.dataset.n = '0'; forgot.hidden = stage !== 'check' || !forgotHandler;
  };
  paint(); err.textContent = '';
  return new Promise((resolve) => {
    const done = (ok) => { input.oninput = null; dlg.onclose = null; if (dlg.open) dlg.close(); resolve(ok); };
    input.oninput = async () => {
      input.value = input.value.replace(/\D/g, '').slice(0, 4);
      dots.dataset.n = String(input.value.length);
      if (input.value.length < 4) return;
      const v = input.value;
      if (stage === 'check') {
        if (await checkPin(v)) { until = Date.now() + 5 * 60e3; done(true); }
        else { err.textContent = 'That PIN is not right. Try again.'; dlg.classList.remove('is-shake'); void dlg.offsetWidth; dlg.classList.add('is-shake'); paint(); }
      } else if (stage === 'new') { first = v; stage = 'confirm'; err.textContent = ''; paint(); }
      else if (v === first) { await setPin(v); until = Date.now() + 5 * 60e3; done(true); }
      else { err.textContent = 'The two PINs did not match. Start again.'; stage = 'new'; paint(); }
    };
    $('#ted-pin-cancel', dlg).onclick = () => done(false);
    forgot.onclick = () => { done(false); forgotHandler?.(); };
    dlg.onclose = () => resolve(false);
    dlg.showModal();
    setTimeout(() => input.focus(), 30);
  });
}
