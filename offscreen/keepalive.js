// A page nobody sees. It holds the data file's handle, which is what makes the browser keep file access while the
// popup is closed. It reads and writes nothing: all the real work stays in the popup, manager and service worker.

import { handleStore } from '../core/file-store.js';
import { KEEPALIVE_RELOAD } from '../core/keepalive.js';

let held = null; // keeping this reference is the whole point of this page

async function hold() {
  try {
    held = (await handleStore.get()) ?? null;
    await held?.queryPermission({ mode: 'readwrite' });
  } catch {
    held = null;
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === KEEPALIVE_RELOAD) hold(); // another file was chosen (or the link was removed)
});

hold();
