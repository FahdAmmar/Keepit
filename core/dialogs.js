// Dialogs used by both the popup and the manager page.

import { getPrefs, setPrefs, store } from './app.js';
import { t } from './i18n.js';
import { LIMITS, sortCollections, urlKey } from './model.js';
import { colorPicker, colorTile, errorMessage, h, icon, modal } from './ui.js';

/** Runs `save()`; shows the error under the form and re-enables the button when it fails. */
async function submitWith(event, button, errorEl, save) {
  event.preventDefault();
  button.disabled = true;
  errorEl.textContent = '';
  try {
    await save();
  } catch (error) {
    errorEl.textContent = errorMessage(error);
    button.disabled = false;
    return false;
  }
  return true;
}

const actionsRow = (...buttons) => h('div', { class: 'dialog__actions' }, ...buttons);

/** Create (no `collection`) or edit a collection. `onDone(id)` runs after it was saved to the file. */
export function collectionDialog({ collection = null, onDone } = {}) {
  let color = collection?.color ?? 'indigo';
  const name = h('input', {
    class: 'input', id: 'dlg-name', type: 'text', maxLength: LIMITS.name, required: true, autocomplete: 'off',
    value: collection?.name ?? '', placeholder: t('collection.namePlaceholder'),
  });
  const error = h('p', { class: 'field__error', role: 'alert' });
  const submit = h('button', { class: 'btn btn--primary', type: 'submit' }, collection ? t('save') : t('create'));

  const form = h('form', {
    class: 'dialog__body',
    novalidate: true,
    onSubmit: async (event) => {
      const saved = await submitWith(event, submit, error, async () => {
        let id = collection?.id;
        if (collection) await store.updateCollection(id, { name: name.value, color });
        else id = await store.createCollection({ name: name.value, color });
        dialog.close();
        onDone?.(id);
      });
      if (!saved) name.focus();
    },
  },
  h('div', { class: 'field' },
    h('label', { class: 'field__label', for: 'dlg-name' }, t('collection.name')),
    name,
    error),
  h('div', { class: 'field' },
    h('span', { class: 'field__label' }, t('collection.color')),
    colorPicker(color, (picked) => { color = picked; })),
  actionsRow(
    h('button', { class: 'btn', type: 'button', onClick: () => dialog.close() }, t('cancel')),
    submit));

  const { dialog } = modal(collection ? t('collection.edit') : t('collection.new'), form);
  name.focus();
  name.select();
}

/** Move one site to another collection. */
export function moveItemDialog({ collectionId, item, onDone }) {
  const others = store.data.collections.filter((c) => c.id !== collectionId);
  if (!others.length) {
    modal(t('site.move'), h('p', { class: 'state__text' }, t('site.moveNone')));
    return;
  }

  const key = urlKey(item.url);
  const select = h('select', { class: 'input', id: 'dlg-move' },
    ...others.map((c) => {
      const has = c.items.some((i) => urlKey(i.url) === key);
      return h('option', { value: c.id, disabled: has }, has ? `${c.name} — ${t('site.alreadyThere')}` : c.name);
    }));
  select.value = others.find((c) => !c.items.some((i) => urlKey(i.url) === key))?.id ?? '';

  const error = h('p', { class: 'field__error', role: 'alert' });
  const submit = h('button', { class: 'btn btn--primary', type: 'submit', disabled: !select.value }, t('move'));
  const form = h('form', {
    class: 'dialog__body',
    onSubmit: async (event) => {
      await submitWith(event, submit, error, async () => {
        await store.moveItem(collectionId, item.id, select.value);
        dialog.close();
        onDone?.(select.value);
      });
    },
  },
  h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'dlg-move' }, t('site.moveTo')), select, error),
  actionsRow(h('button', { class: 'btn', type: 'button', onClick: () => dialog.close() }, t('cancel')), submit));

  const { dialog } = modal(t('site.move'), form);
  select.focus();
}

/** Edit title, link and note of a saved site. */
export function editSiteDialog({ collectionId, item }) {
  const title = h('input', { class: 'input', id: 'dlg-title', type: 'text', maxLength: LIMITS.title, value: item.title, autocomplete: 'off' });
  const url = h('input', { class: 'input', id: 'dlg-url', type: 'url', value: item.url, autocomplete: 'off', dir: 'ltr' });
  const note = h('textarea', { class: 'input', id: 'dlg-note', maxLength: LIMITS.note, value: item.note ?? '' });
  const error = h('p', { class: 'field__error', role: 'alert' });
  const submit = h('button', { class: 'btn btn--primary', type: 'submit' }, t('save'));

  const field = (id, label, control) => h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, label), control);
  const form = h('form', {
    class: 'dialog__body',
    novalidate: true,
    onSubmit: async (event) => {
      await submitWith(event, submit, error, async () => {
        await store.updateItem(collectionId, item.id, { title: title.value, url: url.value, note: note.value });
        dialog.close();
      });
    },
  },
  field('dlg-title', t('site.title'), title),
  field('dlg-url', t('site.url'), url),
  field('dlg-note', t('site.note'), note),
  error,
  actionsRow(h('button', { class: 'btn', type: 'button', onClick: () => dialog.close() }, t('cancel')), submit));

  const { dialog } = modal(t('site.edit'), form);
  title.focus();
}

/** Searchable list of all collections. `onPick(id)` runs when one is chosen. */
export function chooseCollectionDialog({ title, onPick, exclude = null }) {
  const list = h('ul', { class: 'pick-list' });
  const filter = h('input', { class: 'input', type: 'search', placeholder: t('search.placeholder'), 'aria-label': t('search.placeholder') });
  const sorted = sortCollections(store.data.collections, store.data.sortMode);

  const draw = () => {
    const q = filter.value.trim().toLocaleLowerCase();
    list.replaceChildren(...sorted
      .filter((c) => c.id !== exclude && c.name.toLocaleLowerCase().includes(q))
      .map((c) => h('li', null,
        h('button', { type: 'button', class: 'pick', dataset: { color: c.color }, onClick: () => { dialog.close(); onPick(c.id); } },
          colorTile(c.color),
          h('span', { class: 'pick__name', dir: 'auto' }, c.name),
          h('span', { class: 'count' }, c.items.length),
          c.pinned ? icon('pin', 14) : null))));
  };
  filter.addEventListener('input', draw);
  draw();

  const { dialog } = modal(title, h('div', { class: 'dialog__body dialog__body--flush' }, filter, list));
  filter.focus();
}

/** Asks before something that is hard to undo. `onConfirm` runs only when the user agrees. */
export function confirmDialog({ title, message, confirmLabel = t('confirm.yes'), danger = false, onConfirm }) {
  const yes = h('button', { class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`, type: 'button', onClick: async () => { dialog.close(); await onConfirm(); } }, confirmLabel);
  const { dialog } = modal(title, h('div', { class: 'dialog__body' },
    h('p', { class: 'state__text', style: 'max-width:none' }, message),
    actionsRow(h('button', { class: 'btn', type: 'button', onClick: () => dialog.close() }, t('cancel')), yes)));
  yes.focus();
}

/** Theme and language switches, used inside a popover menu. */
const PALETTES = { graphite: ['#ffd84d', '#303036'], ink: ['#ffd84d', '#2b3250'], pine: ['#f4d35e', '#1c4a3e'], ocean: ['#4fc3f7', '#12304a'], iris: ['#a78bfa', '#2e2650'], sand: ['#f59e0b', '#3b342a'] };

export function preferenceControls() {
  const prefs = getPrefs();
  const choice = (label, pressed, onClick, glyph) =>
    h('button', { type: 'button', 'aria-pressed': String(pressed), onClick }, glyph, label);
  const themeIcons = { system: 'monitor', light: 'sun', dark: 'moon' };

  return [
    h('div', { class: 'menu__label' }, t('menu.theme')),
    h('div', { class: 'segmented', 'data-keep-open': true },
      ...['system', 'light', 'dark'].map((theme) =>
        choice(t(`theme.${theme}`), prefs.theme === theme, () => setPrefs({ theme }), icon(themeIcons[theme], 16)))),
    h('div', { class: 'menu__label' }, t('menu.palette')),
    h('div', { class: 'segmented segmented--palette', 'data-keep-open': true },
      ...Object.entries(PALETTES).map(([palette, [a, b]]) =>
        choice(t(`palette.${palette}`), prefs.palette === palette, () => setPrefs({ palette }),
          h('span', { class: 'swatch', style: `background: linear-gradient(135deg, ${a} 50%, ${b} 50%)` })))),
    h('div', { class: 'menu__label' }, t('menu.language')),
    h('div', { class: 'segmented', 'data-keep-open': true },
      choice('العربية', prefs.locale === 'ar', () => setPrefs({ locale: 'ar' })),
      choice('English', prefs.locale === 'en', () => setPrefs({ locale: 'en' })),
      choice(t('theme.system'), prefs.locale === 'system', () => setPrefs({ locale: 'system' }))),
  ];
}
