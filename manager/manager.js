// Manager page: all collections and sites, button-based ordering, import/export, trash and file setup.

import { start, statusInfo, store } from '../core/app.js';
import { chooseCollectionDialog, collectionDialog, confirmDialog, editSiteDialog, moveItemDialog, preferenceControls } from '../core/dialogs.js';
import { countLabel, t } from '../core/i18n.js';
import {
  KeepitError, OPS, SORT_MODES, countItems, hostOf, isHttpUrl, newId, parseFile, searchData, serialize, sortCollections,
} from '../core/model.js';
import { findDuplicates, parseBookmarks, stepResults, toBookmarksHtml, toMarkdown } from '../core/features.js';
import { makeSortable } from '../core/sortable.js';
import { chooseFile as choose, fileDetails } from '../core/file-actions.js';
import { createRefreshButton, createSaveButton } from '../core/file-buttons.js';
import {
  canPickFiles, colorTile, copyText, debounce, downloadJson, errorMessage, formatAgo, formatTime, h, icon,
  modal, popover, siteIcon, toast,
} from '../core/ui.js';

// A collection may hold up to 2000 sites and each row is about 35 DOM nodes, so long lists are drawn in pages. The rest
// of the list stays in the data and costs no memory in the page until "Show more" is pressed.
const PAGE_SIZE = 150;

const state = {
  selectedId: null,
  query: '',
  checked: new Set(), // ids of selected sites (bulk actions)
  shown: new Map(), // collection id -> how many rows are drawn
};

const els = {};
const collectionById = (id) => store.data.collections.find((c) => c.id === id) ?? null;
const shownCollections = () => sortCollections(store.data.collections, store.data.sortMode, document.documentElement.lang);

/** Runs an action that writes to the file and reports a failure as a toast. */
async function run(action) {
  try {
    return await action();
  } catch (error) {
    toast(errorMessage(error), { kind: 'error' });
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Ordering helpers: deterministic, one-step moves with one file write.
// ---------------------------------------------------------------------------
function moveCollection(collections, index, delta) {
  const to = index + delta;
  if (to < 0 || to >= collections.length) return;
  const ids = collections.map((collection) => collection.id);
  [ids[index], ids[to]] = [ids[to], ids[index]];
  return run(() => store.reorderCollections(ids));
}
function moveItem(collection, item, delta) {
  const index = collection.items.findIndex((entry) => entry.id === item.id);
  const to = index + delta;
  if (index < 0 || to < 0 || to >= collection.items.length) return;
  const ids = collection.items.map((entry) => entry.id);
  [ids[index], ids[to]] = [ids[to], ids[index]];
  return run(() => store.reorderItems(collection.id, ids));
}
// ---------------------------------------------------------------------------
// Shell: built once, so the search box and the add-site form are never wiped by a refresh
// ---------------------------------------------------------------------------

function mountShell() {
  lastContentRenderKey = '';
  els.dot = h('span', { class: 'dot' });
  els.statusText = h('span', { class: 'status__text' });
  els.status = h('button', { type: 'button', class: 'status', onClick: () => fileDialog() }, els.dot, els.statusText);
  els.refresh = createRefreshButton();
  els.save = createSaveButton();

  els.trashCount = h('span', { class: 'badge', hidden: true });
  els.trashButton = h('button', { type: 'button', class: 'btn btn--ghost', onClick: () => trashDialog(), title: t('trash.title') },
    icon('trash', 16), h('span', { class: 'btn__label' }, t('trash.title')), els.trashCount);

  els.menuButton = h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('menu.more'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onClick: () => openMenu() }, icon('more'));

  els.tools = h('div', { class: 'tools' },
    h('button', { type: 'button', class: 'btn btn--ghost', onClick: () => importDialog() }, icon('upload', 16), h('span', { class: 'btn__label' }, t('import.title'))),
    h('button', { type: 'button', class: 'btn btn--ghost', onClick: () => exportAll() }, icon('download', 16), h('span', { class: 'btn__label' }, t('export.all'))),
    els.trashButton);

  // sidebar
  els.search = h('input', {
    class: 'input', type: 'search', id: 'search', autocomplete: 'off', value: state.query,
    placeholder: t('search.placeholder'), 'aria-label': t('search.placeholder'),
    onInput: debounce((event) => { state.query = event.target.value; render(); }, 180),
    onKeydown: (event) => {
      stepResults(event, els.list, '.item__main');
      if (event.key === 'Escape' && state.query) { state.query = ''; els.search.value = ''; render(); }
    },
  });
  els.sort = h('select', { class: 'input input--small', 'aria-label': t('sort.label'), onChange: (event) => run(() => store.setSortMode(event.target.value)) },
    ...SORT_MODES.map((mode) => h('option', { value: mode }, t(`sort.${mode}`))));
  els.sortHint = h('p', { class: 'hint' }, t('sort.manualHint'));
  els.clist = h('ul', { class: 'clist', 'aria-label': t('collection.list') });

  els.sidebar = h('aside', { class: 'sidebar' },
    h('div', { class: 'sidebar__top' },
      h('div', { class: 'search' }, icon('search', 16), els.search, h('kbd', null, 'Ctrl K')),
      h('label', { class: 'sortbar' }, h('span', null, t('sort.label')), els.sort),
      els.sortHint),
    els.clist,
    h('div', { class: 'sidebar__foot' },
      h('button', { type: 'button', class: 'btn btn--dashed btn--block', onClick: () => newCollection() }, icon('plus', 16), t('collection.new'))));

  // main
  els.head = h('div', { class: 'chead' });
  els.addUrl = h('input', { class: 'input', type: 'text', id: 'add-url', dir: 'ltr', autocomplete: 'off', placeholder: t('site.urlPlaceholder'), 'aria-label': t('site.url') });
  els.addTitle = h('input', { class: 'input', type: 'text', id: 'add-title', autocomplete: 'off', placeholder: t('site.titlePlaceholder'), 'aria-label': t('site.title') });
  els.addError = h('p', { class: 'field__error', role: 'alert' });
  els.add = h('form', { class: 'addform', novalidate: true, onSubmit: addSite },
    h('div', { class: 'addform__row' }, els.addUrl, els.addTitle,
      h('button', { type: 'submit', class: 'btn btn--primary' }, icon('plus', 16), t('site.add'))),
    els.addError);
  els.bulk = h('div', { class: 'bulk', role: 'toolbar', hidden: true });
  els.list = h('ul', { class: 'items' });
  els.main = h('main', { class: 'main' }, els.head, els.add, els.bulk, els.list);

  els.gate = h('main', { class: 'gate', hidden: true });

  els.shell = h('div', { class: 'shell' }, els.sidebar, els.main, els.gate);

  document.getElementById('app').replaceChildren(
    h('header', { class: 'topbar' },
      h('div', { class: 'brand' }, h('img', { src: '../icons/icon48.png', alt: '' }), h('span', null, 'Keepit')),
      els.status,
      els.refresh,
      els.save,
      els.tools,
      h('div', { class: 'menu-anchor' }, els.menuButton)),
    els.shell);
  document.title = t('manage.title');
  enableSorting();
}

function openMenu() {
  popover(els.menuButton, h('div', null,
    h('button', { type: 'button', class: 'menu__item', role: 'menuitem', onClick: () => chrome.tabs.create({ url: chrome.runtime.getURL('settings/index.html') }) },
      icon('settings', 16), t('menu.settings')),
    store.status === 'ready' ? h('button', { type: 'button', class: 'menu__item', role: 'menuitem', onClick: duplicatesDialog }, icon('copy', 16), t('dup.title')) : null,
    h('div', { class: 'menu__sep' }),
    ...preferenceControls()));
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

let frame = 0;
let lastContentRenderKey = '';
const scheduleRender = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(render);
};

function renderStatus() {
  const { state: dot, text } = statusInfo();
  els.dot.dataset.state = dot;
  els.statusText.textContent = text;
  els.status.title = store.fileName;
  els.refresh.hidden = els.save.hidden = !store.fileName; // nothing to refresh or save until a file is chosen
}

function render() {
  const active = document.activeElement;
  const focusKey = active?.closest?.('[data-id]') ? { id: active.closest('[data-id]').dataset.id, cls: active.classList[0] } : null;

  renderStatus();
  const ready = store.status === 'ready';
  els.shell.dataset.state = store.status;
  els.tools.hidden = !ready;
  els.sidebar.hidden = els.main.hidden = !ready;
  els.gate.hidden = ready;

  if (!ready) {
    lastContentRenderKey = '';
    renderGate();
    return;
  }

  const all = sortCollections(store.data.collections, store.data.sortMode, document.documentElement.lang);
  if (!collectionById(state.selectedId)) state.selectedId = all[0]?.id ?? null;
  for (const id of [...state.checked]) {
    if (!collectionById(state.selectedId)?.items.some((i) => i.id === id)) state.checked.delete(id);
  }

  // Status changes (saving, permission checks, timestamps) do not require rebuilding
  // hundreds of rows. Only redraw the data view when its inputs changed.
  const contentRenderKey = [
    store.contentKey,
    state.selectedId ?? '',
    state.query,
    state.shown.get(state.selectedId) ?? '', // "Show more" changes how many rows are drawn
    [...state.checked].sort().join(','),
  ].join('|');
  if (contentRenderKey === lastContentRenderKey) return;
  lastContentRenderKey = contentRenderKey;

  const trashCount = store.data.trash.length;
  els.trashCount.hidden = !trashCount;
  els.trashCount.textContent = String(trashCount);

  els.sort.value = store.data.sortMode;
  els.sortHint.hidden = store.data.sortMode === 'manual';

  renderSidebar(all);
  if (state.query.trim()) renderSearch();
  else renderCollection(collectionById(state.selectedId), all.length);

  if (focusKey) document.querySelector(`[data-id="${CSS.escape(focusKey.id)}"] .${CSS.escape(focusKey.cls)}`)?.focus({ preventScroll: true });
}

// ----- sidebar --------------------------------------------------------------------

function renderSidebar(collections) {
  els.clist.replaceChildren(...collections.map((c, index) => {
    const pinLabel = c.pinned ? t('collection.unpin') : t('collection.pin');
    const canMove = !state.query.trim();
    return h('li', {
      class: 'crow', draggable: canMove, dataset: { id: c.id, color: c.color },
      'aria-current': c.id === state.selectedId && !state.query.trim() ? 'true' : null,
    },
    canMove ? h('span', { class: 'grip', 'aria-hidden': 'true', title: t('drag.handle') }, icon('grip', 14)) : null,
    h('button', { type: 'button', class: 'crow__main', onClick: () => selectCollection(c.id) },
      colorTile(c.color),
      h('span', { class: 'crow__name', dir: 'auto' }, c.name),
      h('span', { class: 'count' }, c.items.length)),
    canMove ? h('div', { class: 'reorder-tools' },
      h('button', { type: 'button', class: 'icon-btn', disabled: index === 0, 'aria-label': t('collection.moveUp'), title: t('collection.moveUp'), onClick: () => moveCollection(collections, index, -1) }, icon('up', 14)),
      h('button', { type: 'button', class: 'icon-btn', disabled: index === collections.length - 1, 'aria-label': t('collection.moveDown'), title: t('collection.moveDown'), onClick: () => moveCollection(collections, index, 1) }, icon('down', 14))) : null,
    h('button', {
      type: 'button', class: 'icon-btn pin', 'aria-pressed': String(c.pinned), 'aria-label': pinLabel, title: pinLabel,
      onClick: () => run(() => store.setPinned(c.id, !c.pinned)),
    }, icon('pin', 15)));
  }));
}

function selectCollection(id) {
  state.selectedId = id;
  state.checked.clear();
  if (state.query) { state.query = ''; els.search.value = ''; }
  render();
}

// ----- one collection -------------------------------------------------------------

function renderCollection(collection, totalCollections) {
  els.add.hidden = !collection;
  els.list.dataset.sortable = 'true';

  if (!collection) {
    els.head.replaceChildren();
    els.bulk.hidden = true;
    els.list.replaceChildren(h('li', null, emptyState({
      art: 'bookmark',
      title: totalCollections ? t('collection.selectTitle') : t('collection.noneTitle'),
      text: totalCollections ? '' : t('collection.noneText'),
      actions: totalCollections ? [] : [h('button', { type: 'button', class: 'btn btn--primary', onClick: () => newCollection() }, icon('plus', 16), t('collection.new'))],
    })));
    return;
  }

  const pinLabel = collection.pinned ? t('collection.unpin') : t('collection.pin');
  els.head.dataset.color = collection.color;
  els.head.replaceChildren(
    colorTile(collection.color, 'tile--big'),
    h('div', { class: 'chead__text' },
      h('h1', { class: 'chead__name', dir: 'auto' }, collection.name),
      h('p', { class: 'chead__meta' }, countLabel(collection.items.length))),
    h('div', { class: 'chead__actions', role: 'group', 'aria-label': t('collection.actions') },
      h('button', { type: 'button', class: 'btn btn--small', onClick: () => openAll(collection), disabled: !collection.items.length }, icon('external', 15), t('collection.openAll')),
      h('button', { type: 'button', class: 'btn btn--small', onClick: () => exportCollection(collection), disabled: !collection.items.length }, icon('download', 15), t('collection.export')),
      h('button', { type: 'button', class: 'icon-btn pin', 'aria-pressed': String(collection.pinned), 'aria-label': pinLabel, title: pinLabel, onClick: () => run(() => store.setPinned(collection.id, !collection.pinned)) }, icon('pin', 17)),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('collection.edit'), title: t('collection.edit'), onClick: () => collectionDialog({ collection }) }, icon('edit', 17)),
      h('button', { type: 'button', class: 'icon-btn', onClick: () => copyCollectionUrls(collection), disabled: !collection.items.length, 'aria-label': t('collection.copyUrls'), title: t('collection.copyUrls') }, icon('copy', 17)),
      h('button', { type: 'button', class: 'icon-btn icon-btn--danger', 'aria-label': t('collection.delete'), title: t('collection.delete'), onClick: () => deleteCollection(collection) }, icon('trash', 17))));

  renderBulk(collection);

  const limit = state.shown.get(collection.id) ?? PAGE_SIZE;
  const rest = collection.items.length - limit;
  els.list.replaceChildren(...(collection.items.length
    ? [
      ...collection.items.slice(0, limit).map((item) => itemRow(collection, item)),
      rest > 0
        ? h('li', { class: 'more' },
          h('button', { type: 'button', class: 'btn btn--dashed btn--block', onClick: () => { state.shown.set(collection.id, limit + 300); render(); } },
            t('site.showMore', { n: rest })))
        : null,
    ].filter(Boolean)
    : [h('li', null, emptyState({ art: 'bookmark', title: t('site.emptyTitle'), text: t('site.emptyText'), actions: [] }))]));
}

function renderBulk(collection) {
  const count = state.checked.size;
  els.bulk.hidden = !count;
  if (!count) return;
  els.bulk.replaceChildren(
    h('strong', null, t('bulk.selected', { n: count })),
    h('button', { type: 'button', class: 'btn btn--small', onClick: () => bulkMove(collection) }, icon('move', 15), t('move')),
    h('button', { type: 'button', class: 'btn btn--small btn--danger', onClick: () => bulkDelete(collection) }, icon('trash', 15), t('delete')),
    h('button', { type: 'button', class: 'btn btn--small btn--ghost', onClick: () => { state.checked.clear(); render(); } }, t('bulk.clear')));
}

function itemRow(collection, item, { searching = false } = {}) {
  const safe = isHttpUrl(item.url);
  const text = h('span', { class: 'item__text' },
    h('span', { class: 'item__title', title: item.title, dir: 'auto' }, item.title),
    h('span', { class: 'item__host', title: safe ? item.url : t('site.unsafe') }, hostOf(item.url) || item.url),
    item.note ? h('span', { class: 'item__note', dir: 'auto' }, item.note) : null);

  const main = safe
    ? h('a', { class: 'item__main', href: item.url, target: '_blank', rel: 'noopener noreferrer' }, siteIcon(item), text)
    : h('div', { class: 'item__main', tabindex: 0 }, siteIcon(item), text);

  return h('li', { class: 'item', draggable: !searching, dataset: { id: item.id, color: collection.color } },
    searching ? null : h('span', { class: 'grip', 'aria-hidden': 'true', title: t('drag.handle') }, icon('grip', 14)),
    searching ? null : h('input', {
      type: 'checkbox', class: 'item__check', checked: state.checked.has(item.id), 'aria-label': t('site.select', { title: item.title }),
      onChange: (event) => { state.checked[event.target.checked ? 'add' : 'delete'](item.id); render(); },
    }),
    main,
    searching ? h('button', { type: 'button', class: 'tag', dataset: { color: collection.color }, onClick: () => selectCollection(collection.id) }, collection.name) : null,
    !searching ? h('div', { class: 'reorder-tools item__reorder' },
      h('button', { type: 'button', class: 'icon-btn', disabled: collection.items[0]?.id === item.id, 'aria-label': t('site.moveUp'), title: t('site.moveUp'), onClick: () => moveItem(collection, item, -1) }, icon('up', 14)),
      h('button', { type: 'button', class: 'icon-btn', disabled: collection.items.at(-1)?.id === item.id, 'aria-label': t('site.moveDown'), title: t('site.moveDown'), onClick: () => moveItem(collection, item, 1) }, icon('down', 14))) : null,
    h('div', { class: 'item__tools' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('edit'), title: t('edit'), onClick: () => editSiteDialog({ collectionId: collection.id, item }) }, icon('edit', 16)),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('site.move'), title: t('site.move'), onClick: () => moveItemDialog({ collectionId: collection.id, item, onDone: (to) => toast(t('toast.moved', { name: collectionById(to)?.name ?? '' })) }) }, icon('move', 16)),
      h('button', { type: 'button', class: 'icon-btn icon-btn--danger', 'aria-label': t('delete'), title: t('delete'), onClick: () => deleteSite(collection, item) }, icon('trash', 16))));
}

function renderSearch() {
  const hits = searchData(store.data, state.query) ?? [];
  els.add.hidden = true;
  els.bulk.hidden = true;
  els.list.dataset.sortable = 'false';
  els.head.removeAttribute('data-color');
  els.head.replaceChildren(
    h('div', { class: 'chead__text' }, h('h1', { class: 'chead__name' }, t('search.results', { n: hits.length }))));
  els.list.replaceChildren(...(hits.length
    ? hits.slice(0, 300).map(({ collection, item }) => itemRow(collection, item, { searching: true }))
    : [h('li', null, emptyState({ art: 'search', title: t('search.emptyTitle'), text: t('search.emptyText', { q: state.query.trim() }), actions: [] }))]));
}

function emptyState({ art, title, text, actions }) {
  return h('section', { class: 'state' },
    h('div', { class: 'state__art' }, icon(art, 28)),
    h('h2', { class: 'state__title' }, title),
    text ? h('p', { class: 'state__text' }, text) : null,
    actions.length ? h('div', { class: 'state__actions' }, ...actions) : null);
}

// ----- file not ready ---------------------------------------------------------------

function renderGate() {
  // First run: "Create a new file" is the one obvious action. When access was lost or the file failed, the
  // primary button is the fix (grant or retry), so both file buttons stay secondary.
  const pickerButtons = ({ firstRun = false } = {}) => (canPickFiles()
    ? [
      h('button', { type: 'button', class: `btn${firstRun ? ' btn--primary' : ''}`, onClick: () => choose('create') }, icon('file', 16), t('file.create')),
      h('button', { type: 'button', class: 'btn', onClick: () => choose('open') }, icon('folder', 16), t('file.open')),
    ]
    : []);

  let card;
  switch (store.status) {
    case 'unlinked':
      card = gateCard({
        art: 'file', title: t('unlinked.title'), text: t('unlinked.text'),
        note: canPickFiles() ? t('file.otherBrowser') : t('err.UNSUPPORTED'),
        actions: pickerButtons({ firstRun: true }),
      });
      break;
    case 'locked':
      card = gateCard({
        tone: 'warning', art: 'lock', title: t('locked.title'), text: t('locked.text', { file: store.fileName }),
        actions: [
          h('button', { type: 'button', class: 'btn btn--primary', onClick: grantAccess }, icon('check', 16), t('locked.grant')),
          ...pickerButtons(),
        ],
      });
      break;
    case 'error':
      card = gateCard({
        tone: 'danger', art: 'alert', title: t('error.title'), text: errorMessage(store.error),
        actions: [
          h('button', { type: 'button', class: 'btn btn--primary', onClick: () => store.refresh() }, icon('refresh', 16), t('retry')),
          ...pickerButtons(),
        ],
      });
      break;
    default:
      card = gateCard({ art: 'refresh', title: t('status.loading'), text: '', actions: [] });
  }
  els.gate.replaceChildren(card);
}

function gateCard({ tone, art, title, text, note, actions }) {
  return h('section', { class: 'state state--gate', dataset: { tone } },
    h('div', { class: 'state__art' }, icon(art, 30)),
    h('h1', { class: 'state__title' }, title),
    text ? h('p', { class: 'state__text' }, text) : null,
    h('div', { class: 'state__actions state__actions--row' }, ...actions),
    note ? h('p', { class: 'state__note' }, note) : null);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function grantAccess() {
  await run(async () => {
    await store.grantAccess();
    toast(t('toast.granted'));
  });
}

function newCollection() {
  collectionDialog({
    onDone: (id) => {
      state.selectedId = id;
      state.query = '';
      els.search.value = '';
      render();
      toast(t('toast.collectionCreated'));
      els.addUrl.focus();
    },
  });
}

function deleteCollection(collection) {
  return run(async () => {
    const trashId = await store.deleteCollection(collection.id);
    toast(t('toast.trashed'), { action: t('undo'), onAction: () => run(() => store.restoreTrash(trashId)) });
  });
}


function deleteSite(collection, item) {
  return run(async () => {
    const trashId = await store.deleteItem(collection.id, item.id);
    toast(t('toast.removed'), { action: t('undo'), onAction: () => run(() => store.restoreTrash(trashId)) });
  });
}

async function addSite(event) {
  event.preventDefault();
  const collection = collectionById(state.selectedId);
  const raw = els.addUrl.value.trim();
  if (!collection || !raw) { els.addUrl.focus(); return; }

  els.addError.textContent = '';
  const url = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`; // "example.com" is accepted too
  const title = els.addTitle.value;
  // Clear the form right away so the next link can be typed while this one is being written.
  els.addUrl.value = '';
  els.addTitle.value = '';
  try {
    await store.addItem(collection.id, { url, title });
    state.shown.set(collection.id, Infinity); // new sites go to the end of the list: make sure the new row is drawn
  } catch (error) {
    if (!els.addUrl.value) {
      els.addUrl.value = raw;
      els.addTitle.value = title;
    }
    els.addError.textContent = errorMessage(error);
  }
  els.addUrl.focus();
}

function copyCollectionUrls(collection) {
  return run(async () => {
    await copyText(collection.items.map((item) => item.url).filter(isHttpUrl).join('\n'));
    toast(t('collection.copyUrls'));
  });
}
function openAll(collection) {
  const urls = collection.items.map((i) => i.url).filter(isHttpUrl);
  const open = () => urls.forEach((url) => chrome.tabs.create({ url, active: false }));
  if (urls.length > 10) {
    confirmDialog({ title: t('collection.openAll'), message: t('collection.openAllConfirm', { n: urls.length }), onConfirm: open });
  } else {
    open();
  }
}

function moveSites(fromId, ids, toId) {
  return run(async () => {
    // One write for the whole selection; sites the target already has are skipped.
    const moved = await store.transact((draft) => {
      let count = 0;
      for (const itemId of ids) {
        try {
          OPS.moveItem(draft, { fromId, itemId, toId });
          count++;
        } catch (error) {
          if (!(error instanceof KeepitError) || error.code !== 'URL_DUPLICATE') throw error;
        }
      }
      return count;
    });
    state.checked.clear();
    toast(t('toast.bulkMoved', { n: moved, name: collectionById(toId)?.name ?? '' }));
  });
}

function bulkMove(collection) {
  const ids = [...state.checked];
  chooseCollectionDialog({ title: t('site.move'), exclude: collection.id, onPick: (toId) => moveSites(collection.id, ids, toId) });
}

function bulkDelete(collection) {
  const at = Date.now();
  const operations = [...state.checked].map((itemId) => ['deleteItem', { collectionId: collection.id, itemId, trashId: newId(), at }]);
  return run(async () => {
    await store.runMany(operations);
    state.checked.clear();
    toast(t('toast.bulkTrashed', { n: operations.length }), {
      action: t('undo'),
      onAction: () => run(() => store.runMany(operations.map(([, { trashId }]) => ['restoreTrash', { trashId }]))),
    });
  });
}

// ----- export / import ----------------------------------------------------------------

const today = () => new Date().toISOString().slice(0, 10);

function exportText(collections) {
  return serialize({ ...store.data, collections, trash: [], meta: { ...store.data.meta, extra: {} } });
}

function exportDialog(collections, base) {
  const formats = [
    ['Keepit JSON', 'json', 'application/json', exportText],
    ['HTML', 'html', 'text/html', toBookmarksHtml],
    ['Markdown', 'md', 'text/markdown', toMarkdown],
  ];
  const { dialog } = modal(t('export.title'), h('div', { class: 'dialog__body' }, ...formats.map(([label, ext, type, make]) =>
    h('button', { type: 'button', class: 'btn', onClick: () => { downloadJson(`${base}.${ext}`, make(collections), type); dialog.close(); toast(t('toast.exported')); } }, label))));
}

function exportAll() {
  exportDialog(store.data.collections, `keepit-${today()}`);
}

function exportCollection(collection) {
  exportDialog([collection], `keepit-${collection.name.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40) || 'collection'}`);
}

// Keeping one copy moves the others to the trash, in one write.
function duplicatesDialog() {
  const body = h('div', { class: 'dialog__body' });
  const keepOnly = (copies, kept) => run(() => store.transact((draft) => {
    for (const { collection, item } of copies) {
      if (item !== kept) OPS.deleteItem(draft, { collectionId: collection.id, itemId: item.id, trashId: newId(), at: Date.now() });
    }
  }));
  const draw = () => {
    const groups = findDuplicates(store.data.collections);
    body.replaceChildren(...(groups.length
      ? groups.slice(0, 50).map((copies) => h('div', { class: 'dup' },
        h('strong', { dir: 'auto' }, copies[0].item.title),
        h('span', { class: 'hint' }, hostOf(copies[0].item.url)),
        h('div', null, ...copies.map(({ collection, item }) =>
          h('button', { type: 'button', class: 'btn btn--small', onClick: () => keepOnly(copies, item).then(draw) }, t('dup.keep', { name: collection.name }))))))
      : [h('p', { class: 'hint' }, t('dup.none'))]));
  };
  draw();
  modal(t('dup.title'), body);
}

function importDialog() {
  let parsed = null;
  const summary = h('p', { class: 'state__text', style: 'max-width:none' });
  const error = h('p', { class: 'field__error', role: 'alert' });
  const submit = h('button', { type: 'submit', class: 'btn btn--primary', disabled: true }, t('import.action'));
  const radio = (value, label, description, checked) => h('label', { class: 'choice' },
    h('input', { type: 'radio', name: 'mode', value, checked }),
    h('span', null, h('strong', null, label), h('small', null, description)));

  const file = h('input', {
    type: 'file', class: 'input', accept: '.json,.html,.htm,application/json,text/html', id: 'import-file',
    onChange: async () => {
      parsed = null;
      submit.disabled = true;
      summary.textContent = '';
      error.textContent = '';
      const [chosen] = file.files;
      if (!chosen) return;
      try {
        if (chosen.size > 20 * 1024 * 1024) throw new KeepitError('IMPORT_INVALID');
        const text = await chosen.text();
        if (!text.trim()) throw new KeepitError('IMPORT_INVALID');
        parsed = text.trimStart().startsWith('<')
          ? parseFile(JSON.stringify({ app: 'keepit', schemaVersion: 2, collections: parseBookmarks(text) }))
          : parseFile(text);
        summary.textContent = t('import.summary', { c: parsed.collections.length, s: countItems(parsed) });
        submit.disabled = !parsed.collections.length;
      } catch {
        error.textContent = t('err.IMPORT_INVALID');
      }
    },
  });

  const form = h('form', {
    class: 'dialog__body',
    onSubmit: async (event) => {
      event.preventDefault();
      if (!parsed) return;
      const mode = form.elements.mode.value;
      submit.disabled = true;
      try {
        await store.importCollections(parsed.collections, mode);
        dialog.close();
        toast(t('toast.imported'));
      } catch (failure) {
        error.textContent = errorMessage(failure);
        submit.disabled = false;
      }
    },
  },
  h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'import-file' }, t('import.choose')), file),
  summary,
  radio('merge', t('import.merge'), t('import.mergeText'), true),
  radio('replace', t('import.replace'), t('import.replaceText'), false),
  error,
  h('div', { class: 'dialog__actions' }, h('button', { type: 'button', class: 'btn', onClick: () => dialog.close() }, t('cancel')), submit));

  const { dialog } = modal(t('import.title'), form);
  file.focus();
}

// ----- trash -----------------------------------------------------------------------

function trashDialog() {
  const body = h('div', { class: 'dialog__body' });
  const { dialog } = modal(t('trash.title'), body, { wide: true });

  const draw = () => {
    const entries = store.data.trash;
    if (!entries.length) {
      body.replaceChildren(emptyState({ art: 'trash', title: t('trash.emptyTitle'), text: t('trash.emptyText'), actions: [] }));
      return;
    }
    body.replaceChildren(
      h('ul', { class: 'trash-list' }, ...entries.map((entry) => trashRow(entry))),
      h('div', { class: 'dialog__actions' },
        h('button', {
          type: 'button', class: 'btn btn--danger',
          onClick: () => confirmDialog({ title: t('trash.emptyAll'), message: t('trash.confirmEmpty'), danger: true, onConfirm: () => run(() => store.emptyTrash()) }),
        }, icon('trash', 15), t('trash.emptyAll'))));
  };

  const stop = store.subscribe(draw);
  dialog.addEventListener('close', stop);
  draw();
}

function trashRow(entry) {
  const isCollection = entry.kind === 'collection';
  const title = isCollection ? entry.collection.name : entry.item.title;
  const detail = isCollection
    ? t('trash.collection', { n: entry.collection.items.length })
    : t('trash.from', { name: entry.collectionName });
  return h('li', { class: 'trash-row', dataset: { color: isCollection ? entry.collection.color : entry.collectionColor } },
    isCollection ? colorTile(entry.collection.color) : siteIcon(entry.item),
    h('div', { class: 'trash-row__text' },
      h('div', { class: 'trash-row__title', title, dir: 'auto' }, title),
      h('div', { class: 'trash-row__meta' }, `${detail} · ${t('trash.deleted', { when: formatAgo(entry.deletedAt) })}`)),
    h('button', { type: 'button', class: 'btn btn--small', onClick: () => run(async () => { await store.restoreTrash(entry.id); toast(t('toast.restored')); }) }, icon('restore', 15), t('restore')),
    h('button', { type: 'button', class: 'icon-btn icon-btn--danger', 'aria-label': t('trash.deleteForever'), title: t('trash.deleteForever'), onClick: () => run(() => store.purgeTrash(entry.id)) }, icon('x', 16)));
}

// ----- data file ---------------------------------------------------------------------

async function readLegacyState() {
  try {
    const stored = (await chrome.storage.local.get('keepit:state'))['keepit:state'];
    const collections = Array.isArray(stored?.collections) ? stored.collections : [];
    return collections.length ? collections : null;
  } catch {
    return null;
  }
}

async function fileDialog() {
  const legacy = await readLegacyState();
  const body = h('div', { class: 'dialog__body' });
  const { dialog } = modal(t('file.title'), body);

  const draw = () => {
    const { state: dot, text } = statusInfo();
    const pick = (kind) => async () => { await choose(kind); if (store.status === 'ready') dialog.close(); };

    body.replaceChildren(...[
      h('div', { class: 'filecard' },
        h('div', { class: 'filecard__icon' }, icon('file', 22)),
        h('div', { class: 'filecard__text' },
          h('strong', { dir: 'ltr' }, store.fileName || t('file.none')),
          h('span', { class: 'status status--static' }, h('span', { class: 'dot', dataset: { state: dot } }), text),
          store.status === 'ready'
            ? h('small', null, [
              t('file.revision', { n: store.data.meta.revision }),
              store.lastSavedAt ? t('file.lastSaved', { time: formatTime(store.lastSavedAt) }) : null,
            ].filter(Boolean).join(' · '))
            : null,
          store.status === 'ready' ? fileDetails() : null)),
      store.status === 'locked'
        ? h('button', { type: 'button', class: 'btn btn--primary', onClick: grantAccess }, icon('check', 16), t('file.grant'))
        : null,
      canPickFiles()
        ? h('div', { class: 'dialog__actions dialog__actions--start' },
          h('button', { type: 'button', class: 'btn', onClick: pick('open') }, icon('folder', 16), t('file.open')),
          h('button', { type: 'button', class: 'btn', onClick: pick('create') }, icon('file', 16), t('file.create')))
        : h('p', { class: 'field__error' }, t('err.UNSUPPORTED')),
      store.status === 'ready' && legacy
        ? h('div', { class: 'notice' },
          h('span', null, t('file.legacy', { n: legacy.length })),
          h('button', { type: 'button', class: 'btn btn--small', onClick: () => importLegacy(legacy, dialog) }, t('file.legacyImport')))
        : null,
      h('p', { class: 'hint' }, t('file.live')),
      h('p', { class: 'hint' }, t('file.otherBrowser')),
      store.fileName
        ? h('div', { class: 'danger-zone' },
          h('button', { type: 'button', class: 'btn btn--small btn--danger', onClick: () => run(async () => { await store.unlink(); dialog.close(); }) }, t('file.unlink')),
          h('small', null, t('file.unlinkNote')))
        : null,
    ].filter(Boolean));
  };

  const stop = store.subscribe(draw);
  dialog.addEventListener('close', stop);
  draw();
}

/** Brings over data saved by the previous Keepit version (it lived in chrome.storage). Merge only: nothing is removed. */
async function importLegacy(legacy, dialog) {
  await run(async () => {
    const collections = legacy.map((c) => ({
      name: c.name, color: c.color, pinned: c.pinned, createdAt: c.createdAt,
      items: [...(c.items ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map(({ url, title, faviconUrl, note, createdAt }) => ({ url, title, faviconUrl, note, createdAt })),
    }));
    const parsed = parseFile(JSON.stringify({ app: 'keepit', collections }));
    await store.importCollections(parsed.collections, 'merge');
    dialog.close();
    toast(t('toast.imported'));
  });
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

document.addEventListener('keydown', (event) => {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if ((event.key === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !typing)) {
    event.preventDefault();
    els.search.focus();
    els.search.select();
  }
});

// The two lists are built once by mountShell, so their listeners are attached once.
function enableSorting() {
  makeSortable(els.clist, {
    kind: 'collection',
    ids: () => shownCollections().map((c) => c.id),
    onReorder: (ids) => run(() => store.reorderCollections(ids)),
    accepts: (drag, toId) => drag.kind === 'site' && toId !== state.selectedId,
    onDropInto: ({ id }, toId) => moveSites(state.selectedId, state.checked.has(id) ? [...state.checked] : [id], toId),
  });
  makeSortable(els.list, {
    kind: 'site',
    ids: () => collectionById(state.selectedId)?.items.map((i) => i.id) ?? [],
    onReorder: (ids) => run(() => store.reorderItems(state.selectedId, ids)),
  });
}

async function boot() {
  await start({ mount: mountShell, onPrefsChange: () => { mountShell(); render(); } });
  let externalTimer = 0;
  store.subscribe(() => {
    scheduleRender();
    // "Updated from the file" disappears again after a few seconds.
    clearTimeout(externalTimer);
    if (Date.now() - store.lastExternalAt < 3000) externalTimer = setTimeout(renderStatus, 3100);
  });
  render();

  if (['#file', '#setup'].includes(location.hash)) {
    history.replaceState(null, '', location.pathname);
    fileDialog();
  }
}

boot();
