// Keeps the browser's access to the data file alive while the popup is closed.
//
// Chromium browsers drop access to a chosen file when the last page of the extension that holds it is closed. The
// popup is a page that lives only while it is open, so every opening used to ask again. A hidden "offscreen" page that
// keeps the file handle open is such a page: while it exists, the access granted in the popup is still there the next
// time the popup opens. It does not survive a browser restart (only "Allow on every visit" does that).
//
// Pages call requestKeepAlive(); the service worker (which owns chrome.offscreen) calls applyKeepAlive().

export const KEEPALIVE_URL = 'offscreen/keepalive.html';
export const KEEPALIVE_MESSAGE = 'keepalive';
export const KEEPALIVE_RELOAD = 'keepalive:reload';

const JUSTIFICATION = 'Holds the chosen data file open so the browser keeps file access between popup openings.';

/** From a popup, manager or settings page: start (enabled) or stop (disabled) the hidden page. Never throws. */
export async function requestKeepAlive(enabled = true) {
  try {
    await chrome.runtime.sendMessage({ type: KEEPALIVE_MESSAGE, enabled });
  } catch {
    /* no worker listening yet, or the extension is reloading: the next page open asks again */
  }
}

/** In the service worker. `api` is injectable for tests. Resolves to what it did. */
export async function applyKeepAlive(enabled, api = chrome) {
  if (!api.offscreen?.createDocument || !api.runtime?.getContexts) return 'unsupported';

  const open = async () => (await api.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0;

  if (!enabled) {
    if (await open()) await api.offscreen.closeDocument();
    return 'stopped';
  }
  if (await open()) {
    api.runtime.sendMessage({ type: KEEPALIVE_RELOAD }).catch(() => {}); // the chosen file may have changed
    return 'running';
  }
  try {
    await api.offscreen.createDocument({ url: KEEPALIVE_URL, reasons: ['LOCAL_STORAGE'], justification: JUSTIFICATION });
    return 'started';
  } catch (error) {
    if (/single offscreen document|already exists/i.test(String(error?.message))) return 'running'; // lost a race: fine
    throw error;
  }
}
