// Side panel: every collection on one screen, folded. Rows are built only for open collections, so it stays light.
import { start, store } from '../core/app.js';
import { stepResults } from '../core/features.js';
import { t } from '../core/i18n.js';
import { icon } from '../core/icons.js';
import { isHttpUrl, searchData, sortCollections } from '../core/model.js';
import { makeSortable } from '../core/sortable.js';
import { colorTile, debounce, errorMessage, h, siteIcon, toast } from '../core/ui.js';

const run = (task) => Promise.resolve().then(task).catch((error) => toast(errorMessage(error), { kind: 'error' }));
const opened = new Set();
const els = {};
let query = '';

const shown = () => sortCollections(store.data.collections, store.data.sortMode, document.documentElement.lang);
const isLink = ({ dataTransfer: { types } }) => types.includes('text/uri-list') && !types.includes('application/x-keepit');

function siteRow(collection, item) {
  return h('li', { class: 'p-row', draggable: !query, dataset: { id: item.id } },
    h('a', { class: 'p-site', href: isHttpUrl(item.url) ? item.url : '#', target: '_blank', rel: 'noopener noreferrer', title: item.url },
      siteIcon(item, 16), h('span', { dir: 'auto' }, item.title)),
    h('button', { type: 'button', class: 'icon-btn icon-btn--danger', 'aria-label': t('remove'), title: t('remove'), onClick: () => run(() => store.deleteItem(collection.id, item.id)) }, icon('trash', 14)));
}

function group(collection, items) {
  const rows = h('ul', { class: 'p-sites' });
  const fill = () => rows.replaceChildren(...items.map((item) => siteRow(collection, item)));
  makeSortable(rows, { kind: 'site', ids: () => collection.items.map((item) => item.id), onReorder: (ids) => run(() => store.reorderItems(collection.id, ids)) });
  const details = h('details', {
    open: Boolean(query) || opened.has(collection.id),
    onToggle: () => {
      if (details.open) { opened.add(collection.id); fill(); } else { opened.delete(collection.id); rows.replaceChildren(); }
    },
  },
  h('summary', null, colorTile(collection.color), h('span', { class: 'p-name', dir: 'auto' }, collection.name), h('span', { class: 'hint' }, String(collection.items.length))),
  rows);
  if (details.open) fill();
  return h('li', { class: 'p-group', draggable: !query, dataset: { id: collection.id, color: collection.color } }, details);
}

function render() {
  if (!els.list) return;
  if (store.status !== 'ready') {
    const locked = store.status === 'locked';
    els.list.replaceChildren(h('li', { class: 'p-state' },
      locked ? h('p', null, t('locked.title')) : null,
      h('button', { type: 'button', class: 'btn btn--primary', onClick: () => (locked ? run(() => store.grantAccess()) : chrome.runtime.openOptionsPage()) },
        t(locked ? 'locked.title' : 'menu.manager'))));
    return;
  }
  const hits = searchData(store.data, query);
  els.list.replaceChildren(...shown()
    .map((collection) => [collection, hits ? hits.filter((hit) => hit.collection.id === collection.id).map((hit) => hit.item) : collection.items])
    .filter(([, items]) => !hits || items.length)
    .map(([collection, items]) => group(collection, items)));
}

// A link dragged from the address bar or a page is saved into the collection it is dropped on. No tab permission needed.
function acceptLinks(list) {
  const groupOf = (event) => event.target.closest?.('.p-group');
  list.addEventListener('dragover', (event) => {
    const target = groupOf(event);
    if (!target || !isLink(event)) return;
    event.preventDefault();
    list.querySelectorAll('[data-drop]').forEach((row) => delete row.dataset.drop);
    target.dataset.drop = 'into';
  });
  list.addEventListener('drop', (event) => {
    const target = groupOf(event);
    if (!target || !isLink(event)) return;
    event.preventDefault();
    delete target.dataset.drop;
    const url = event.dataTransfer.getData('text/uri-list').split(/\r?\n/).find((line) => line && !line.startsWith('#'));
    if (url && isHttpUrl(url)) run(async () => { await store.addItem(target.dataset.id, { url }); toast(t('panel.added')); });
  });
}

function mount() {
  const search = h('input', {
    class: 'input', type: 'search', value: query, autocomplete: 'off', placeholder: t('search.placeholder'), 'aria-label': t('search.placeholder'),
    onInput: debounce((event) => { query = event.target.value.trim(); render(); }, 100),
    onKeydown: (event) => stepResults(event, els.list, '.p-site'),
  });
  els.list = h('ul', { class: 'p-groups' });
  makeSortable(els.list, { kind: 'collection', ids: () => shown().map((c) => c.id), onReorder: (ids) => run(() => store.reorderCollections(ids)),
    accepts: (drag) => drag.kind === 'site',
    onDropInto: ({ id }, toId) => {
      const from = store.data.collections.find((c) => c.items.some((item) => item.id === id));
      if (from && from.id !== toId) run(() => store.moveItem(from.id, id, toId));
    },
  });
  acceptLinks(els.list);
  document.getElementById('app').replaceChildren(search, h('p', { class: 'hint' }, t('panel.hint')), els.list);
}

await start({ mount, onPrefsChange: () => { mount(); render(); } });
store.subscribe(render);
render();
