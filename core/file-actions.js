// File actions shared by the manager and the settings page.

import { store } from './app.js';
import { t } from './i18n.js';
import { fingerprint } from './model.js';
import { errorMessage, formatDateTime, h, isAbort, pickExistingFile, pickNewFile, toast } from './ui.js';

/** Picks (or creates) the data file and starts using it. The picker has to be the first thing that happens in the click. */
export async function chooseFile(kind) {
  try {
    const handle = kind === 'open' ? await pickExistingFile() : await pickNewFile();
    await store.link(handle);
    toast(t('toast.saved'));
  } catch (error) {
    if (!isAbort(error)) toast(errorMessage(error), { kind: 'error' });
  }
}

/**
 * One line that lets the person check, in two browsers, whether they are looking at the same file: the extension
 * version, when the FILE last changed (read from the file itself), its size, and a fingerprint of its content.
 * Same fingerprint in both browsers = identical content; different = they are not reading the same file (or one is stale).
 */
export function fileDetails() {
  const params = {
    version: chrome.runtime.getManifest().version,
    time: store.data.meta.updatedAt ? formatDateTime(store.data.meta.updatedAt) : '—',
    size: (store.fileSize / 1024).toFixed(1),
  };
  const line = h('small', { class: 'file-details', dir: 'auto' }, t('file.details', { ...params, fp: '…' }));
  fingerprint(store.contentKey).then((fp) => { line.textContent = t('file.details', { ...params, fp }); }, () => {});
  return line;
}
