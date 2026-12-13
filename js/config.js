// Public Dropbox settings. The app key is public by design (PKCE needs no secret). Never add secrets here.
// This is the key of the "Tesseract Editor Desk" Dropbox app only (App folder access).
export const DROPBOX_APP_KEY = '9iivpx5yyf1yb8b';
const LIVE_HOST = 'kannanmurphdesk-eng.github.io';
const LIVE_URI = 'https://' + LIVE_HOST + '/the-tesseract-editor-desk/';
// Must match the redirect URI registered in the Dropbox app exactly, including the trailing slash.
export const REDIRECT_URI = location.hostname === LIVE_HOST ? LIVE_URI : location.origin + location.pathname.replace(/index\.html$/, '');
