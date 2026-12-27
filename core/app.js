// Shared start-up for the popup and the manager page: one store, preferences, live updates.

import { FileStore } from './file-store.js';
import { applyDocumentPrefs, t } from './i18n.js';
import { requestKeepAlive } from './keepalive.js';
import { OPTIONAL, hasPermission, watchPermissions } from './permissions.js';
import { PREFS_STORAGE_KEY, loadPrefs, savePrefs } from './prefs.js';
import { formatTime, setBrowserIcons } from './ui.js';

export const store = new FileStore();

// Everything optional is off until the person turns it on: no hidden page, no icon cache, nothing in the background.
let prefs = { theme: 'system', locale: 'system', keepAccess: false };
export const getPrefs = () => prefs;

/**
 * Loads preferences, builds the page with `mount` (so every label is already in the right language), then loads the
 * file and starts live updates. `onPrefsChange` runs when the theme, the language or an optional permission changes
 * anywhere (another Keepit page, or the browser's extensions page).
 */
export async function start({ mount, onPrefsChange }) {
  prefs = await loadPrefs();
  applyDocumentPrefs(prefs);
  mount(); // paint the shell before anything else is awaited
  setBrowserIcons(await hasPermission(OPTIONAL.icons));

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[PREFS_STORAGE_KEY]) return;
    prefs = { ...prefs, ...changes[PREFS_STORAGE_KEY].newValue };
    applyDocumentPrefs(prefs);
    onPrefsChange?.();
  });

  watchPermissions(async () => {
    setBrowserIcons(await hasPermission(OPTIONAL.icons));
    onPrefsChange?.();
  });

  // Only when the person opted in: tell the service worker to keep the hidden page that stops the browser forgetting
  // file access. With the option off nothing is sent at all, so opening the popup no longer wakes the worker.
  let asked = '';
  store.subscribe(() => {
    if (!prefs.keepAccess || store.status !== 'ready' || !store.fileName || store.fileName === asked) return;
    asked = store.fileName;
    requestKeepAlive(true);
  });

  await store.init();
  store.startLive();
}

export async function setPrefs(patch) {
  prefs = await savePrefs(patch);
  applyDocumentPrefs(prefs);
}

/** What the status dot and label should say right now. */
export function statusInfo() {
  if (store.saving) return { state: 'saving', text: t('status.saving') };
  switch (store.status) {
    case 'ready': {
      const recentlyChanged = Date.now() - store.lastExternalAt < 3000;
      if (recentlyChanged) return { state: 'ready', text: t('status.updated') };
      const saved = store.lastSavedAt ? ` · ${t('status.saved', { time: formatTime(store.lastSavedAt) })}` : '';
      return { state: 'ready', text: t('status.live', { file: store.fileName }) + saved };
    }
    case 'locked': return { state: 'locked', text: t('status.locked') };
    case 'error': return { state: 'error', text: t('status.error') };
    case 'unlinked': return { state: 'unlinked', text: t('status.unlinked') };
    default: return { state: 'loading', text: t('status.loading') };
  }
}
