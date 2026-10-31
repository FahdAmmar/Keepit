// The "Save" icon button shared by the popup and the manager page.
//
// Keepit writes every change to the file as soon as it is made. This button does not rewrite anything from memory
// (see FileStore.saveNow): it makes sure the file on disk really holds every change, asks for file access again if
// the browser took it away, writes any save that was waiting for that access, and tells the person the result.

import { store } from './app.js';
import { t } from './i18n.js';
import { errorMessage, h, icon, toast } from './ui.js';

/** `onDone` runs after every attempt (success or not), so the page can refresh things such as the "waiting" counter. */
export function createSaveButton({ onDone } = {}) {
  const label = t('file.saveNow');
  const button = h('button', { type: 'button', class: 'icon-btn save-btn', 'aria-label': label, title: label }, icon('save'));

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      const { revision, written, waiting } = await store.saveNow();
      const file = store.fileName;
      if (waiting) toast(t('toast.saveNowWaiting', { count: waiting }), { kind: 'error' });
      else if (written) toast(t('toast.saveNowQueued', { count: written, file, n: revision }));
      else toast(t('toast.saveNow', { file, n: revision }));
    } catch (error) {
      toast(errorMessage(error), { kind: 'error' });
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      try {
        await onDone?.();
      } catch (error) {
        console.error('[Keepit] after-save refresh failed', error);
      }
    }
  });

  return button;
}
