// Settings page: where the data file lives, file access, the extension's permissions (what each one is for, and the
// two optional ones that can be turned on or off here), appearance and language.
// Choosing another file here does not delete the old one; Keepit simply starts using the new one.

import { getPrefs, setPrefs, start, statusInfo, store } from '../core/app.js';
import { preferenceControls } from '../core/dialogs.js';
import { chooseFile, fileDetails } from '../core/file-actions.js';
import { runRefresh } from '../core/file-buttons.js';
import { t } from '../core/i18n.js';
import { requestKeepAlive } from '../core/keepalive.js';
import { OPTIONAL, REQUIRED, dropPermission, hasPermission, requestPermission } from '../core/permissions.js';
import { canPickFiles, errorMessage, h, icon, setBrowserIcons, toast } from '../core/ui.js';

const els = {};
// Node.replaceChildren turns a null argument into the text "null"; this drops empty slots first.
const fill = (element, ...children) => element.replaceChildren(...children.filter((child) => child != null && child !== false));

function mount() {
  document.title = t('settings.title');
  els.file = h('section', { class: 'card' });
  els.access = h('section', { class: 'card' });
  els.perms = h('section', { class: 'card' });
  els.prefs = h('section', { class: 'card' });
  document.getElementById('app').replaceChildren(
    h('header', { class: 'topbar' },
      h('div', { class: 'brand' }, h('img', { src: '../icons/icon48.png', alt: '' }), h('span', null, t('settings.title'))),
      h('a', { class: 'btn btn--ghost', href: '../manager/index.html' }, icon('external', 16), t('settings.back'))),
    h('main', { class: 'page' }, els.file, els.access, els.perms, els.prefs));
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

// An optional permission can only be requested from a click, so each switch asks the browser straight away and puts
// itself back if the person says no. Turning one off takes the permission back, so nothing stays granted unused.
async function toggleKeep(event) {
  const input = event.target;
  if (input.checked) {
    if (!(await requestPermission(OPTIONAL.keepAccess))) {
      input.checked = false;
      toast(t('perm.denied'), { kind: 'error' });
      return;
    }
    await setPrefs({ keepAccess: true });
    await requestKeepAlive(true);
  } else {
    await setPrefs({ keepAccess: false });
    await requestKeepAlive(false); // close the hidden page first: afterwards the worker can no longer reach it
    await dropPermission(OPTIONAL.keepAccess);
  }
  renderPermissions();
}

async function toggleIcons(event) {
  const input = event.target;
  if (input.checked) {
    if (!(await requestPermission(OPTIONAL.icons))) {
      input.checked = false;
      toast(t('perm.denied'), { kind: 'error' });
      return;
    }
  } else {
    await dropPermission(OPTIONAL.icons);
  }
  setBrowserIcons(await hasPermission(OPTIONAL.icons));
  renderPermissions();
}

function permissionRow(id, { optional = false, checked = false, onChange } = {}) {
  const control = optional
    ? h('input', { type: 'checkbox', role: 'switch', class: 'toggle', checked, onChange, 'aria-label': t(`perm.${id}`) })
    : h('span', { class: 'perm__always' }, icon('check', 14), t('perm.required'));
  return h('li', { class: 'perm' },
    h('div', { class: 'perm__text' },
      h('strong', { class: 'perm__name' }, t(`perm.${id}`)),
      h('span', { class: 'perm__why' }, t(`perm.${id}.why`))),
    control);
}

async function renderPermissions() {
  const [icons, keep] = await Promise.all([hasPermission(OPTIONAL.icons), hasPermission(OPTIONAL.keepAccess)]);
  els.perms.replaceChildren(
    h('h2', { class: 'card__title' }, t('perm.title')),
    h('p', { class: 'hint' }, t('perm.intro')),
    h('ul', { class: 'perm-list' }, ...REQUIRED.map((id) => permissionRow(id))),
    h('h3', { class: 'perm-heading' }, t('perm.optional')),
    h('ul', { class: 'perm-list' },
      permissionRow('icons', { optional: true, checked: icons, onChange: toggleIcons }),
      h('li', { class: 'perm' },
        h('div', { class: 'perm__text' },
          h('strong', { class: 'perm__name' }, t('settings.keep')),
          h('span', { class: 'perm__why' }, t('settings.keepHint'))),
        h('input', { type: 'checkbox', role: 'switch', class: 'toggle', checked: keep && Boolean(getPrefs().keepAccess), onChange: toggleKeep, 'aria-label': t('settings.keep') }))),
    h('p', { class: 'hint hint--plain' }, icon('lock', 15), t('perm.never')));
}

function render() {
  const { state: dot, text } = statusInfo();
  const linked = Boolean(store.fileName);

  fill(els.file,
    h('h2', { class: 'card__title' }, t('settings.fileTitle')),
    h('div', { class: 'filecard' },
      h('div', { class: 'filecard__icon' }, icon('file', 22)),
      h('div', { class: 'filecard__text' },
        h('strong', { dir: 'ltr' }, store.fileName || t('file.none')),
        h('span', { class: 'status status--static' }, h('span', { class: 'dot', dataset: { state: dot } }), text),
        store.status === 'ready' ? fileDetails() : null)),
    canPickFiles()
      ? h('div', { class: 'actions' },
        // Nothing linked yet: creating a file is the obvious first step. Once linked, switching files is a quiet action.
        h('button', { type: 'button', class: `btn${linked ? '' : ' btn--primary'}`, onClick: () => chooseFile('create') }, icon('file', 16), t('file.create')),
        h('button', { type: 'button', class: 'btn', onClick: () => chooseFile('open') }, icon('folder', 16), t('file.open')),
        linked ? h('button', { type: 'button', class: 'btn', onClick: runRefresh }, icon('refresh', 16), t('file.refresh')) : null)
      : h('p', { class: 'field__error' }, t('err.UNSUPPORTED')),
    h('p', { class: 'hint' }, t('settings.fileText')),
    linked
      ? h('div', { class: 'danger-zone' },
        h('button', { type: 'button', class: 'btn btn--small btn--danger', onClick: unlink }, t('file.unlink')),
        h('small', null, t('file.unlinkNote')))
      : null);

  const locked = store.status === 'locked';
  fill(els.access,
    h('h2', { class: 'card__title' }, t('settings.accessTitle')),
    h('p', { class: 'hint' }, !linked ? t('settings.accessNone') : (locked ? t('settings.accessNeeded') : t('settings.accessOk'))),
    h('p', { class: 'hint hint--card' }, icon('lock', 15), t('settings.permissionScope')),
    locked ? h('button', { type: 'button', class: 'btn btn--primary', onClick: grantAccess }, icon('check', 16), t('file.grant')) : null,
    h('p', { class: 'hint' }, t('settings.persistHint')));
}

async function boot() {
  await start({ mount, onPrefsChange: () => { mount(); render(); renderPermissions(); } });
  store.subscribe(render); // file events never redraw the permissions card, so a switch is never replaced under the cursor
  render();
  renderPermissions();
}

boot();
