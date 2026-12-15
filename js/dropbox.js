// Minimal Dropbox client for the "Tesseract Editor Desk" app (App folder access).
// Sign-in is OAuth2 with PKCE straight from the browser. There is no server and no secret.
import { DROPBOX_APP_KEY, REDIRECT_URI } from './config.js';

const K_TOK = 'ted.dbx.v1', K_AUTH = 'ted.dbx.auth';
export class DbxError extends Error {
  constructor(status, summary) { super(summary || 'Dropbox error ' + status); this.status = status; this.summary = summary || ''; }
}
export const isNotFound = (e) => e instanceof DbxError && e.status === 409 && /not_found/.test(e.summary);
export const isConflict = (e) => e instanceof DbxError && e.status === 409 && /conflict/.test(e.summary);

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rnd = (n) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const tok = () => { try { return JSON.parse(localStorage.getItem(K_TOK)); } catch { return null; } };
export const connected = () => !!tok()?.refresh;
export function clearTokens() { localStorage.removeItem(K_TOK); }

// ---------- sign-in ----------
export const makeChallenge = async (verifier) => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
export function buildAuthUrl({ challenge, state, forceReauth = false, redirectUri = REDIRECT_URI, clientId = DROPBOX_APP_KEY }) {
  const p = new URLSearchParams({ client_id: clientId, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', redirect_uri: redirectUri, token_access_type: 'offline', state });
  if (forceReauth) p.set('force_reauthentication', 'true');
  return 'https://www.dropbox.com/oauth2/authorize?' + p;
}
export async function startAuth({ forceReauth = false, after = '' } = {}) {
  const verifier = rnd(48), state = rnd(16);
  localStorage.setItem(K_AUTH, JSON.stringify({ verifier, state, after, hash: location.hash, t: Date.now() }));
  location.assign(buildAuthUrl({ challenge: await makeChallenge(verifier), state, forceReauth }));
}
// Call once at start. If we have just come back from Dropbox, finish sign-in and clean the address bar.
export async function finishAuthFromUrl() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  const auth = (() => { try { return JSON.parse(localStorage.getItem(K_AUTH)); } catch { return null; } })();
  history.replaceState(null, '', location.pathname + (auth?.hash || '')); // strip ?code= and ?state= straight away
  localStorage.removeItem(K_AUTH);
  if (q.has('error')) return { ok: false, error: q.get('error_description') || q.get('error') };
  if (!auth || auth.state !== q.get('state')) return { ok: false, error: 'Sign-in could not be verified. Please try again.' };
  const res = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ code: q.get('code'), grant_type: 'authorization_code', code_verifier: auth.verifier, client_id: DROPBOX_APP_KEY, redirect_uri: REDIRECT_URI }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.refresh_token) return { ok: false, error: j.error_description || j.error || 'Dropbox did not accept the sign-in.' };
  localStorage.setItem(K_TOK, JSON.stringify({ refresh: j.refresh_token, access: j.access_token, exp: Date.now() + (j.expires_in || 14400) * 1000, account: j.account_id || '' }));
  return { ok: true, after: auth.after || '' };
}
export async function disconnect() {
  try { const t = await access(); await fetch('https://api.dropboxapi.com/2/auth/token/revoke', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }); } catch { /* best effort */ }
  clearTokens();
}

// ---------- tokens ----------
async function access(force = false) {
  const t = tok();
  if (!t?.refresh) throw new DbxError(401, 'not_connected');
  if (!force && t.access && t.exp - 60000 > Date.now()) return t.access;
  const res = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: DROPBOX_APP_KEY }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new DbxError(res.status === 400 ? 401 : res.status, j.error || 'token_refresh_failed');
  localStorage.setItem(K_TOK, JSON.stringify({ ...t, access: j.access_token, exp: Date.now() + (j.expires_in || 14400) * 1000 }));
  return j.access_token;
}
async function errorOf(res) {
  const txt = await res.text().catch(() => '');
  let j = null; try { j = JSON.parse(txt); } catch { /* plain text */ }
  return new DbxError(res.status, (j && (j.error_summary || j.error)) || txt.slice(0, 200));
}
async function call(make, retried = false) {
  let res = await make(await access());
  if (res.status === 401 && !retried) res = await make(await access(true));
  if (res.status === 429 && !retried) { const w = Math.min(10, +res.headers.get('retry-after') || 2); await new Promise((r) => setTimeout(r, w * 1000)); return call(make, true); }
  if (!res.ok) throw await errorOf(res);
  return res;
}
const safeArg = (o) => JSON.stringify(o).replace(/[\u007f-\uffff]/g, (c) => '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4));
const rpc = async (path, body) => (await call((t) => fetch('https://api.dropboxapi.com/2/' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))).json();

// ---------- files ----------
export async function getMetadata(path) {
  try { return await rpc('files/get_metadata', { path }); } catch (e) { if (isNotFound(e)) return null; throw e; }
}
export async function download(path) {
  const res = await call((t) => fetch('https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Dropbox-API-Arg': safeArg({ path }) } }));
  return res.blob();
}
export const downloadText = async (path) => (await download(path)).text();
// mode: 'add' | 'overwrite' | { '.tag': 'update', update: rev }
export async function upload(path, data, mode = 'overwrite') {
  const body = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return (await call((t) => fetch('https://content.dropboxapi.com/2/files/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Dropbox-API-Arg': safeArg({ path, mode, mute: true, autorename: false }), 'Content-Type': 'application/octet-stream' }, body }))).json();
}
export async function listFolder(path) {
  let r = await rpc('files/list_folder', { path, recursive: false, limit: 500 });
  const entries = [...r.entries];
  while (r.has_more) { r = await rpc('files/list_folder/continue', { cursor: r.cursor }); entries.push(...r.entries); }
  return entries;
}
export async function createFolder(path) { try { await rpc('files/create_folder_v2', { path, autorename: false }); } catch (e) { if (!isConflict(e)) throw e; } }
export const move = (from, to) => rpc('files/move_v2', { from_path: from, to_path: to, autorename: true });
export const remove = (path) => rpc('files/delete_v2', { path });

// Download a file as a Blob (used for images referenced by path). Returns null when the file is missing.
export async function downloadOrNull(path) { try { return await download(path); } catch (e) { if (isNotFound(e)) return null; throw e; } }
