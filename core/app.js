// Shared start-up for the popup and the manager page: one store, preferences, live updates.

import { FileStore } from './file-store.js';
import { applyDocumentPrefs, t } from './i18n.js';
import { requestKeepAlive } from './keepalive.js';
import { PREFS_STORAGE_KEY, loadPrefs, savePrefs } from './prefs.js';
import { formatTime } from './ui.js';

export const store = new FileStore();

let prefs = { theme: 'system', locale: 'system', keepAccess: true };
export const getPrefs = () => prefs;

/**
 * Loads preferences, builds the page with `mount` (so every label is already in the right language), then loads the
 * file and starts live updates. `onPrefsChange` runs when the theme or language changes anywhere.
 */
export async function start({ mount, onPrefsChange }) {
  prefs = await loadPrefs();
  applyDocumentPrefs(prefs);
  mount();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[PREFS_STORAGE_KEY]) return;
    prefs = { ...prefs, ...changes[PREFS_STORAGE_KEY].newValue };
    applyDocumentPrefs(prefs);
    onPrefsChange?.();
  });

  // Once the file can be used (access granted), keep the hidden page that stops the browser forgetting that access.
  let asked = '';
  store.subscribe(() => {
    if (store.status !== 'ready' || !store.fileName) return;
    const key = `${prefs.keepAccess !== false}:${store.fileName}`;
    if (key === asked) return;
    asked = key;
    requestKeepAlive(prefs.keepAccess !== false);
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
