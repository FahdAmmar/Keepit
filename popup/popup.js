// Popup: save the current page, browse collections, and fix file access with one click.

import { start, statusInfo, store } from '../core/app.js';
import { chooseCollectionDialog, collectionDialog, moveItemDialog, preferenceControls } from '../core/dialogs.js';
import { countLabel, t } from '../core/i18n.js';
import { locateUrl, searchData, sortCollections, isHttpUrl, hostOf } from '../core/model.js';
import { stepResults } from '../core/features.js';
import { makeSortable } from '../core/sortable.js';
import { loadRecent, pushRecent } from '../core/prefs.js';
import { createSaveButton, runRefresh } from '../core/file-buttons.js';
import { colorTile, copyText, debounce, errorMessage, h, icon, joinNames, popover, siteIcon, toast } from '../core/ui.js';

const state = {
  view: 'home', // home | collection
  collectionId: null,
  filter: 'all', // all | pinned
  query: '',
  targetId: null, // collection chosen for saving the current page
  tab: null, // { url, title } of the active tab, or null when it can't be saved
  tabUnsupported: false, // the active tab is not an http(s) page (chrome://, new tab...)
  recent: [],
  waitingForPrompt: false,
  pending: 0,
  badgeCleared: false, // the toolbar badge is cleared once per opening, not on every redraw
};

const els = {};
const SHORTCUT = /mac/i.test(navigator.platform) ? '⌘⇧S' : 'Ctrl+Shift+S';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Runs an action that writes to the file and reports a failure as a toast. */
async function run(action) {
  try {
    return await action();
  } catch (error) {
    toast(errorMessage(error), { kind: 'error' });
    return undefined;
  }
}

const collectionById = (id) => store.data.collections.find((c) => c.id === id) ?? null;
const orderedCollections = () => sortCollections(store.data.collections, store.data.sortMode);

async function openPage(hash = '') {
  await chrome.tabs.create({ url: chrome.runtime.getURL(`manager/index.html${hash}`) });
  window.close();
}

function currentTarget() {
  const { collections } = store.data;
  const explicit = collectionById(state.targetId);
  if (explicit) return explicit;
  const places = state.tab ? locateUrl(store.data, state.tab.url) : [];
  if (places.length) return places[0].collection;
  const recent = state.recent.map(collectionById).find(Boolean);
  return recent ?? orderedCollections()[0] ?? (collections[0] ?? null);
}

// ---------------------------------------------------------------------------
// Shell (header + search + view + footer). Built once, so typing in the search box is never interrupted.
// ---------------------------------------------------------------------------

function mountShell() {
  const dot = h('span', { class: 'status-dot dot' });
  els.menuButton = h('button', {
    type: 'button', class: 'icon-btn', 'aria-label': t('menu.more'), 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    onClick: () => openMenu(),
  }, icon('more'), dot);
  els.dot = dot;

  // After a refresh or save, the "waiting" counter (queued saves) is recounted so the toolbar badge can clear.
  const afterFileAction = async () => { state.pending = await store.pendingCount(); render(); };
  els.save = createSaveButton({ onDone: afterFileAction });

  els.search = h('input', {
    class: 'input', type: 'search', id: 'search', value: state.query, autocomplete: 'off',
    placeholder: t('search.placeholder'), 'aria-label': t('search.placeholder'),
    onInput: debounce((event) => { state.query = event.target.value; render(); }, 120),
    onKeydown: (event) => {
      stepResults(event, els.view, '.site__link');
      if (event.key === 'Escape' && state.query) { state.query = ''; els.search.value = ''; render(); event.stopPropagation(); }
    },
  });
  els.searchRow = h('div', { class: 'search-row' },
    h('div', { class: 'search' }, icon('search', 16), els.search, h('kbd', null, 'Ctrl K')));

  els.view = h('main', { class: 'view' });
  els.foot = h('footer', { class: 'foot' },
    h('button', { type: 'button', class: 'btn btn--dashed btn--block', onClick: () => newCollection() }, icon('plus', 16), t('collection.new')));

  const app = document.getElementById('app');
  app.replaceChildren(
    h('header', { class: 'top' },
      h('div', { class: 'brand' }, h('img', { src: '../icons/icon48.png', alt: '' }), 'Keepit'),
      els.save,
      chrome.sidePanel ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('panel.open'), title: t('panel.open'), onClick: () => chrome.sidePanel.open({ windowId }).then(() => window.close()) }, icon('folder')) : null,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('menu.manager'), title: t('menu.manager'), onClick: () => chrome.runtime.openOptionsPage().then(() => window.close()) }, icon('external')),
      h('div', { class: 'menu-anchor' }, els.menuButton)),
    els.searchRow, els.view, els.foot);
}

// Read ahead: opening the panel must happen directly inside the click.
let windowId;
chrome.windows.getCurrent().then((current) => { windowId = current.id; });

function openMenu() {
  const { state: dotState, text } = statusInfo();
  const item = (glyph, label, onClick) =>
    h('button', { type: 'button', class: 'menu__item', role: 'menuitem', onClick }, icon(glyph, 16), label);

  const menu = h('div', null,
    h('div', { class: 'menu__status' }, h('span', { class: 'dot', dataset: { state: dotState } }), h('span', null, text)),
    h('div', { class: 'menu__sep' }),
    item('external', t('menu.manager'), () => chrome.runtime.openOptionsPage().then(() => window.close())),
    item('file', t('menu.file'), () => openPage('#file')),
    store.fileName ? item('refresh', t('file.refresh'), async () => { await runRefresh(); state.pending = await store.pendingCount(); render(); }) : null,
    item('settings', t('menu.settings'), () => chrome.tabs.create({ url: chrome.runtime.getURL('settings/index.html') }).then(() => window.close())),
    h('div', { class: 'menu__sep' }),
    ...preferenceControls());

  popover(els.menuButton, menu);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function render() {
  const { state: dotState } = statusInfo();
  els.dot.dataset.state = dotState;
  els.save.hidden = !store.fileName; // nothing to save until a file is chosen

  const ready = store.status === 'ready';
  els.searchRow.hidden = !ready || !store.data.collections.length;
  els.foot.hidden = !(ready && state.view === 'home' && !state.query);

  const scroll = els.view.scrollTop;
  els.view.replaceChildren(...buildView().filter(Boolean));
  els.view.scrollTop = scroll;

  if (ready && !state.pending && !state.badgeCleared) {
    state.badgeCleared = true;
    chrome.action.setBadgeText({ text: '' }).catch(() => {});
  }
}

function buildView() {
  switch (store.status) {
    case 'ready': break;
    case 'unlinked': return [unlinkedState()];
    case 'locked': return [lockedState()];
    case 'error': return [errorState()];
    default: return [];
  }
  if (state.query.trim()) return [searchResults()];
  if (state.view === 'collection' && collectionById(state.collectionId)) return [collectionDetail(collectionById(state.collectionId))];
  state.view = 'home';
  return homeView();
}

// ----- states that need the user ------------------------------------------------

function stateCard({ tone, art, title, text, note, detail, actions }) {
  return h('section', { class: 'state', dataset: { tone } },
    h('div', { class: 'state__art' }, icon(art, 28)),
    h('h2', { class: 'state__title' }, title),
    h('p', { class: 'state__text' }, text),
    note ? h('p', { class: 'state__note' }, note) : null,
    detail ? h('p', { class: 'state__detail' }, detail) : null,
    h('div', { class: 'state__actions' }, ...actions));
}

function unlinkedState() {
  return stateCard({
    art: 'file', title: t('unlinked.title'), text: t('unlinked.text'),
    // The file picker is a native window that would close this popup, so it lives in the full page.
    actions: [h('button', { type: 'button', class: 'btn btn--primary', onClick: () => openPage('#setup') }, icon('folder', 16), t('unlinked.cta'))],
  });
}

function lockedState() {
  return stateCard({
    tone: 'warning', art: 'lock', title: t('locked.title'), text: t('locked.text', { file: store.fileName }),
    note: state.pending ? t('locked.pending', { n: state.pending }) : (state.waitingForPrompt ? t('locked.waiting') : ''),
    detail: t('locked.scope'),
    actions: [
      h('button', { type: 'button', class: 'btn btn--primary', onClick: () => openPage('#file') }, icon('external', 16), t('locked.openFull')),
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', disabled: state.waitingForPrompt, onClick: grantAccess }, icon('check', 16), t('locked.grant')),
    ],
  });
}

function errorState() {
  const code = store.error?.code;
  return stateCard({
    tone: 'danger', art: 'alert', title: t('error.title'), text: errorMessage(store.error),
    actions: [
      h('button', { type: 'button', class: 'btn btn--primary', onClick: () => store.refresh() }, icon('refresh', 16), t('retry')),
      h('button', { type: 'button', class: 'btn', onClick: () => openPage('#file') }, code === 'FILE_MISSING' ? t('unlinked.cta') : t('menu.file')),
    ],
  });
}

async function grantAccess() {
  state.waitingForPrompt = true;
  render();
  try {
    await store.grantAccess();
    state.pending = await store.pendingCount();
    toast(t('toast.granted'));
  } catch (error) {
    toast(errorMessage(error), { kind: 'error' });
  } finally {
    state.waitingForPrompt = false;
    render();
  }
}

// ----- home -----------------------------------------------------------------------

function unsupportedHint() {
  return state.tabUnsupported ? h('p', { class: 'hint hint--card' }, icon('alert', 15), t('save.unsupported')) : null;
}

function homeView() {
  const all = orderedCollections();
  if (!all.length) {
    return [
      state.tab ? saveCard() : unsupportedHint(),
      stateCard({ art: 'bookmark', title: t('collection.noneTitle'), text: t('collection.noneText'), actions: [] }),
    ];
  }

  const pinned = all.filter((c) => c.pinned);
  const shown = state.filter === 'pinned' ? pinned : all;
  return [
    state.tab ? saveCard() : unsupportedHint(),
    h('div', { class: 'section-head' },
      h('div', { class: 'tabs', role: 'group' },
        tab('all', t('filter.all'), all.length),
        tab('pinned', t('filter.pinned'), pinned.length))),
    shown.length
      ? sortableCollections(shown)
      : h('p', { class: 'hint', style: 'padding:12px 4px' }, t('filter.pinnedEmpty')),
  ];
}

function tab(name, label, count) {
  return h('button', { type: 'button', class: 'tab', 'aria-pressed': String(state.filter === name), onClick: () => { state.filter = name; render(); } },
    label, h('small', null, count));
}

function copyCollectionUrls(collection) {
  return run(async () => {
    await copyText(collection.items.map((item) => item.url).filter(isHttpUrl).join('\n'));
    toast(t('collection.copyUrls'));
  });
}
function sortableCollections(shown) {
  const list = h('ul', { class: 'rows' }, ...shown.map(collectionRow));
  makeSortable(list, { kind: 'collection', ids: () => orderedCollections().map((c) => c.id), onReorder: (ids) => run(() => store.reorderCollections(ids)) });
  return list;
}

function sortableSites(collection) {
  const list = h('ul', { class: 'sites' }, ...collection.items.map((item) => siteRow(collection, item)));
  makeSortable(list, { kind: 'site', ids: () => collectionById(collection.id)?.items.map((i) => i.id) ?? [], onReorder: (ids) => run(() => store.reorderItems(collection.id, ids)) });
  return list;
}

function collectionRow(collection) {
  const copyLabel = t('collection.copyUrls');
  return h('li', { class: 'row', draggable: true, dataset: { id: collection.id, color: collection.color } },
    h('span', { class: 'grip', 'aria-hidden': 'true', title: t('drag.handle') }, icon('grip', 14)),
    h('button', { type: 'button', class: 'row__main', onClick: () => { state.view = 'collection'; state.collectionId = collection.id; render(); } },
      colorTile(collection.color),
      h('span', { class: 'row__text' },
        h('strong', { class: 'row__name', dir: 'auto' }, collection.name),
        h('span', { class: 'row__meta' }, countLabel(collection.items.length))),
      icon('chevron', 16)),
    h('button', { type: 'button', class: 'icon-btn row__copy', disabled: !collection.items.length, 'aria-label': copyLabel, title: copyLabel, onClick: () => copyCollectionUrls(collection) }, icon('copy', 16)),
    pinButton(collection));
}

function pinButton(collection) {
  const label = collection.pinned ? t('collection.unpin') : t('collection.pin');
  return h('button', {
    type: 'button', class: 'icon-btn pin', 'aria-pressed': String(collection.pinned), 'aria-label': label, title: label,
    onClick: () => run(() => store.setPinned(collection.id, !collection.pinned)),
  }, icon('pin', 16));
}

// ----- save card ------------------------------------------------------------------

function saveCard() {
  const { tab: page } = state;
  const { collections } = store.data;
  const target = currentTarget();
  const places = locateUrl(store.data, page.url);
  const here = target ? places.find((p) => p.collection.id === target.id) : null;
  const elsewhere = places.filter((p) => p !== here);

  const header = h('div', { class: 'page' },
    siteIcon({ url: page.url }),
    h('div', { class: 'page__text' },
      h('div', { class: 'page__title', title: page.title, dir: 'auto' }, page.title),
      h('div', { class: 'page__host' }, hostOf(page.url))));

  if (!collections.length) {
    return h('section', { class: 'card' }, header,
      h('button', { type: 'button', class: 'btn btn--primary btn--block', onClick: () => newCollection({ saveAfter: true }) }, icon('plus', 16), t('save.createFirst')));
  }

  if (here) {
    const move = () => moveItemDialog({ collectionId: target.id, item: here.item, onDone: (to) => toast(t('toast.moved', { name: collectionById(to)?.name ?? '' })) });
    return h('section', { class: 'card card--saved', dataset: { color: target.color } },
      h('div', { class: 'saved__head' }, header,
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('move'), title: t('move'), onClick: move }, icon('move', 16)),
        h('button', { type: 'button', class: 'icon-btn icon-btn--danger', 'aria-label': t('remove'), title: t('remove'), onClick: () => removeItem(target.id, here.item.id) }, icon('trash', 16))),
      h('div', { class: 'saved__line' }, icon('check', 16), h('span', { class: 'saved__text', dir: 'auto' }, t('save.savedIn', { name: target.name }))),
      chipsRow(target));
  }

  return h('section', { class: 'card', dataset: { color: target?.color } }, header,
    chipsRow(target),
    h('button', { type: 'button', class: 'btn btn--primary btn--block', title: `${t('save.to', { name: target.name })} (${SHORTCUT})`, onClick: () => saveCurrent(target) },
      icon('plus', 16), h('span', { dir: 'auto' }, t('save.to', { name: target.name }))),
    elsewhere.length ? h('p', { class: 'hint' }, t('save.alsoIn', { name: joinNames(elsewhere.map((p) => p.collection.name)) })) : null);
}

function chipsRow(target) {
  const ids = [target.id, ...state.recent, ...orderedCollections().map((c) => c.id)];
  const shownIds = [...new Set(ids)].filter(collectionById).slice(0, 2);
  return h('div', { class: 'chips' },
    ...shownIds.map((id) => {
      const c = collectionById(id);
      return h('button', {
        type: 'button', class: 'chip', dataset: { color: c.color }, 'aria-pressed': String(id === target.id),
        onClick: () => { state.targetId = id; render(); },
      }, h('span', { class: 'chip__label', dir: 'auto' }, c.name));
    }),
    store.data.collections.length > shownIds.length
      ? h('button', { type: 'button', class: 'chip chip--more', onClick: () => chooseCollectionDialog({ title: t('save.chooseTitle'), onPick: (id) => { state.targetId = id; render(); } }) }, t('save.more'))
      : null);
}

async function saveCurrent(target) {
  if (!state.tab || !target) return;
  const itemId = await run(() => store.addItem(target.id, { url: state.tab.url, title: state.tab.title }));
  if (!itemId) return;
  state.targetId = target.id;
  await pushRecent(target.id);
  state.recent = await loadRecent();
  toast(t('toast.added', { name: target.name }), { action: t('undo'), onAction: () => run(() => store.deleteItem(target.id, itemId)) });
}

function removeItem(collectionId, itemId) {
  return run(async () => {
    const trashId = await store.deleteItem(collectionId, itemId);
    toast(t('toast.removed'), { action: t('undo'), onAction: () => run(() => store.restoreTrash(trashId)) });
  });
}

async function newCollection({ saveAfter = false } = {}) {
  collectionDialog({
    onDone: async (id) => {
      state.targetId = id;
      if (saveAfter && state.tab) await saveCurrent(collectionById(id));
      else toast(t('toast.collectionCreated'));
    },
  });
}

// ----- one collection ---------------------------------------------------------------

function collectionDetail(collection) {
  const alreadyHere = state.tab && locateUrl(store.data, state.tab.url).some((p) => p.collection.id === collection.id);
  const head = h('div', { class: 'detail-head', dataset: { color: collection.color } },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('collection.back'), title: t('collection.back'), onClick: () => { state.view = 'home'; render(); } }, icon('back')),
    colorTile(collection.color),
    h('div', { class: 'detail-head__text' },
      h('div', { class: 'detail-head__name', dir: 'auto' }, collection.name),
      h('div', { class: 'detail-head__meta' }, countLabel(collection.items.length))),
    h('button', { type: 'button', class: 'icon-btn', disabled: !collection.items.length, 'aria-label': t('collection.copyUrls'), title: t('collection.copyUrls'), onClick: () => copyCollectionUrls(collection) }, icon('copy', 16)),
    pinButton(collection),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('collection.edit'), title: t('collection.edit'), onClick: () => collectionDialog({ collection }) }, icon('edit', 16)),
    h('button', { type: 'button', class: 'icon-btn icon-btn--danger', 'aria-label': t('collection.delete'), title: t('collection.delete'), onClick: () => deleteCollection(collection) }, icon('trash', 16)));

  return h('div', null,
    head,
    state.tab && !alreadyHere
      ? h('button', { type: 'button', class: 'btn btn--primary btn--block', onClick: () => saveCurrent(collection) }, icon('plus', 16), t('save'))
      : null,
    collection.items.length
      ? sortableSites(collection)
      : h('p', { class: 'hint', style: 'padding:16px 4px' }, t('site.emptyText')));
}

function deleteCollection(collection) {
  return run(async () => {
    const trashId = await store.deleteCollection(collection.id);
    state.view = 'home';
    toast(t('toast.trashed'), { action: t('undo'), onAction: () => run(() => store.restoreTrash(trashId)) });
  });
}

function siteRow(collection, item, { showCollection = false } = {}) {
  const safe = isHttpUrl(item.url);
  const text = h('span', { class: 'site__text' },
    h('div', { class: 'site__title', title: item.title, dir: 'auto' },
      item.title,
      showCollection ? h('span', { class: 'tag', dataset: { color: collection.color } }, collection.name) : null),
    h('div', { class: 'site__host', title: safe ? item.url : t('site.unsafe') }, hostOf(item.url) || item.url));
  const body = safe
    ? h('a', { class: 'site__link', href: item.url, target: '_blank', rel: 'noopener noreferrer' }, siteIcon(item), text)
    : h('div', { class: 'site__link' }, siteIcon(item), text);

  return h('li', { class: 'site', draggable: !showCollection, dataset: { id: item.id, color: collection.color } },
    showCollection ? null : h('span', { class: 'grip', 'aria-hidden': 'true', title: t('drag.handle') }, icon('grip', 14)),
    body,
    h('div', { class: 'site__tools' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('site.move'), title: t('site.move'), onClick: () => moveItemDialog({ collectionId: collection.id, item, onDone: (to) => toast(t('toast.moved', { name: collectionById(to)?.name ?? '' })) }) }, icon('move', 16)),
      h('button', { type: 'button', class: 'icon-btn icon-btn--danger', 'aria-label': t('remove'), title: t('remove'), onClick: () => removeItem(collection.id, item.id) }, icon('trash', 16))));
}

// ----- search -----------------------------------------------------------------------

function searchResults() {
  const hits = searchData(store.data, state.query) ?? [];
  if (!hits.length) {
    return stateCard({ art: 'search', title: t('search.emptyTitle'), text: t('search.emptyText', { q: state.query.trim() }), actions: [] });
  }
  return h('ul', { class: 'sites' }, ...hits.slice(0, 200).map(({ collection, item }) => siteRow(collection, item, { showCollection: true })));
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function loadActiveTab() {
  try {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (active && isHttpUrl(active.url)) state.tab = { url: active.url, title: active.title || hostOf(active.url) };
    else state.tabUnsupported = true;
  } catch {
    state.tab = null;
  }
}

document.addEventListener('keydown', (event) => {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if ((event.key === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !typing)) {
    event.preventDefault();
    els.search.focus();
    els.search.select();
  }
});

async function boot() {
  await Promise.all([
    start({ mount: mountShell, onPrefsChange: () => { mountShell(); render(); } }),
    loadActiveTab(),
    loadRecent().then((recent) => { state.recent = recent; }),
  ]);
  state.pending = await store.pendingCount();
  store.subscribe(async () => {
    if (store.status === 'locked') state.pending = await store.pendingCount();
    render();
  });
  render();
}

// Last resort: a failure before the normal UI exists must never leave a blank popup.
function showFatal(error) {
  console.error('Keepit popup failed to start', error);
  const ar = document.documentElement.lang === 'ar';
  const app = document.getElementById('app');
  app.replaceChildren(
    h('div', { class: 'view', role: 'alert' },
      h('div', { class: 'card' },
        h('strong', null, ar ? 'تعذّر تشغيل Keepit' : 'Keepit could not start'),
        h('p', { class: 'hint' },String(error?.message ?? error).slice(0, 200)),
        h('button', { type: 'button', class: 'btn btn--primary', onClick: () => chrome.runtime.openOptionsPage().then(() => window.close()) },
          ar ? 'فتح الصفحة الكاملة' : 'Open the full page'))));
}

boot().catch(showFatal);
