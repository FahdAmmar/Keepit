// The icon buttons shared by the popup and the manager page.
//
//  Refresh: reads the data from the JSON file again, right now.
//  Save:    a checkpoint. Keepit writes every change the moment it is made, so this does not rewrite anything from
//           memory (see FileStore.saveNow): it makes sure the file on disk holds every change.
//
// Both ask for file access again when the browser took it away (the click is the permission gesture) and tell the
// person the result. The run* functions never throw: the outcome is always shown as a message.

import { store } from './app.js';
import { t } from './i18n.js';
import { errorMessage, h, icon, toast } from './ui.js';

function reportWaiting(waiting) {
  toast(t('toast.saveNowWaiting', { count: waiting }), { kind: 'error' });
}

export async function runRefresh() {
  try {
    const { revision, waiting } = await store.reload();
    if (waiting) reportWaiting(waiting);
    else toast(t('toast.refreshed', { file: store.fileName, n: revision }));
    return true;
  } catch (error) {
    toast(errorMessage(error), { kind: 'error' });
    return false;
  }
}

export async function runSave() {
  try {
    const { revision, written, waiting } = await store.saveNow();
    const file = store.fileName;
    if (waiting) reportWaiting(waiting);
    else if (written) toast(t('toast.saveNowQueued', { count: written, file, n: revision }));
    else toast(t('toast.saveNow', { file, n: revision }));
    return true;
  } catch (error) {
    toast(errorMessage(error), { kind: 'error' });
    return false;
  }
}

/** `onDone` runs after every attempt (success or not), so the page can refresh things such as the "waiting" counter. */
function iconButton({ label, glyph, className, task, onDone }) {
  const button = h('button', { type: 'button', class: `icon-btn ${className}`, 'aria-label': label, title: label }, icon(glyph));
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      await task();
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      try {
        await onDone?.();
      } catch (error) {
        console.error('[Keepit] after-action refresh failed', error);
      }
    }
  });
  return button;
}

export const createSaveButton = ({ onDone } = {}) =>
  iconButton({ label: t('file.saveNow'), glyph: 'save', className: 'save-btn', task: runSave, onDone });

export const createRefreshButton = ({ onDone } = {}) =>
  iconButton({ label: t('file.refresh'), glyph: 'refresh', className: 'refresh-btn', task: runRefresh, onDone });
