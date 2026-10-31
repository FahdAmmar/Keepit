// Settings page: where the data file lives, whether the browser keeps access to it, appearance and language.
// Choosing another file here does not delete the old one; Keepit simply starts using the new one.

import { getPrefs, setPrefs, start, statusInfo, store } from '../core/app.js';
import { preferenceControls } from '../core/dialogs.js';
import { chooseFile, fileDetails } from '../core/file-actions.js';
import { runRefresh } from '../core/file-buttons.js';
import { t } from '../core/i18n.js';
import { requestKeepAlive } from '../core/keepalive.js';
import { canPickFiles, errorMessage, h, icon, toast } from '../core/ui.js';

const els = {};

function mount() {
  document.title = t('settings.title');
  els.file = h('section', { class: 'card' });
  els.access = h('section', { class: 'card' });
  els.prefs = h('section', { class: 'card' });
  document.getElementById('app').replaceChildren(
    h('header', { class: 'topbar' },
      h('div', { class: 'brand' }, h('img', { src: '../icons/icon48.png', alt: '' }), h('span', null, t('settings.title'))),
      h('a', { class: 'btn btn--ghost', href: '../manager/index.html' }, icon('external', 16), t('settings.back'))),
    h('main', { class: 'page' }, els.file, els.access, els.prefs));
  els.prefs.replaceChildren(h('h2', { class: 'card__title' }, t('settings.appearance')), ...preferenceControls());
}

async function grantAccess() {
  try {
    await store.grantAccess();
    toast(t('toast.granted'));
  } catch (error) {
    toast(errorMessage(error), { kind: 'error' });
  }
}

async function unlink() {
  try {
    await store.unlink();
  } catch (error) {
    toast(errorMessage(error), { kind: 'error' });
  }
}

async function toggleKeep(event) {
  const enabled = event.target.checked;
  await setPrefs({ keepAccess: enabled });
  requestKeepAlive(enabled);
}

function render() {
  const { state: dot, text } = statusInfo();
  const linked = Boolean(store.fileName);

  els.file.replaceChildren(
    h('h2', { class: 'card__title' }, t('settings.fileTitle')),
    h('div', { class: 'filecard' },
      h('div', { class: 'filecard__icon' }, icon('file', 22)),
      h('div', { class: 'filecard__text' },
        h('strong', { dir: 'ltr' }, store.fileName || t('file.none')),
        h('span', { class: 'status status--static' }, h('span', { class: 'dot', dataset: { state: dot } }), text),
        store.status === 'ready' ? fileDetails() : null)),
    canPickFiles()
      ? h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn btn--primary', onClick: () => chooseFile('open') }, icon('folder', 16), t('file.open')),
        h('button', { type: 'button', class: 'btn', onClick: () => chooseFile('create') }, icon('file', 16), t('file.create')),
        linked ? h('button', { type: 'button', class: 'btn', onClick: runRefresh }, icon('refresh', 16), t('file.refresh')) : null)
      : h('p', { class: 'field__error' }, t('err.UNSUPPORTED')),
    h('p', { class: 'hint' }, t('settings.fileText')),
    linked
      ? h('div', { class: 'danger-zone' },
        h('button', { type: 'button', class: 'btn btn--small btn--danger', onClick: unlink }, t('file.unlink')),
        h('small', null, t('file.unlinkNote')))
      : null);

  const locked = store.status === 'locked';
  els.access.replaceChildren(
    h('h2', { class: 'card__title' }, t('settings.accessTitle')),
    h('p', { class: 'hint' }, !linked ? t('settings.accessNone') : (locked ? t('settings.accessNeeded') : t('settings.accessOk'))),
    locked ? h('button', { type: 'button', class: 'btn btn--primary', onClick: grantAccess }, icon('check', 16), t('file.grant')) : null,
    h('label', { class: 'switch' },
      h('input', { type: 'checkbox', checked: getPrefs().keepAccess !== false, onChange: toggleKeep }), t('settings.keep')),
    h('p', { class: 'hint' }, t('settings.keepHint')),
    h('p', { class: 'hint' }, t('settings.persistHint')));
}

async function boot() {
  await start({ mount, onPrefsChange: () => { mount(); render(); } });
  store.subscribe(render);
  render();
}

boot();
