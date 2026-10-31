// Service worker. It runs only when the browser wakes it for an event (shortcut, right-click menu,
// install) and goes back to sleep afterwards: no timers, no polling, no offscreen document.

import { FileStore } from './core/file-store.js';
import { resolveLocale, setLocale, t } from './core/i18n.js';
import { isHttpUrl, newId } from './core/model.js';
import { KEEPALIVE_MESSAGE, applyKeepAlive } from './core/keepalive.js';
import { loadRecent, pushRecent } from './core/prefs.js';

const store = new FileStore({ listen: false }); // the worker only writes; open pages do the watching

const MENU_ROOT = 'keepit-root';
const MENU_COLLECTION = 'keepit-c:';
const MENU_OPEN = 'keepit-open';
const MAX_MENU_ENTRIES = 20;
const RECHECK_MS = 700;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Toolbar badge: ✓ saved, ! needs attention
// ---------------------------------------------------------------------------

const BADGE = { ok: '#1f9d6b', warn: '#d98e04', bad: '#d64545' };

async function setBadge(text, color) {
  await chrome.action.setBadgeBackgroundColor({ color });
  await chrome.action.setBadgeText({ text });
}

/** Shows the badge briefly, then goes back to "!" if saves are still waiting for file access. */
async function flash(text, color) {
  await setBadge(text, color);
  await sleep(1500);
  await restoreBadge();
}

async function restoreBadge() {
  const waiting = await store.pendingCount();
  await setBadge(waiting ? '!' : '', BADGE.warn);
  await chrome.action.setTitle({ title: waiting ? t('badge.pending', { n: waiting }) : 'Keepit' });
}

// ---------------------------------------------------------------------------
// Right-click menu. Built from the small collection list the pages keep in chrome.storage.
// ---------------------------------------------------------------------------

let menuQueue = Promise.resolve();
const rebuildMenu = () => (menuQueue = menuQueue.then(buildMenu).catch((error) => console.error('[Keepit] menu', error)));

function createMenuItem(properties) {
  return new Promise((resolve) => chrome.contextMenus.create(properties, () => { void chrome.runtime.lastError; resolve(); }));
}

async function buildMenu() {
  const { menu = [], prefs } = await chrome.storage.local.get(['menu', 'prefs']);
  setLocale(resolveLocale(prefs?.locale));
  const contexts = ['page', 'link'];

  await chrome.contextMenus.removeAll();
  await createMenuItem({ id: MENU_ROOT, title: t('ctx.root'), contexts });

  const entries = [...menu].sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, MAX_MENU_ENTRIES);
  if (!entries.length) {
    await createMenuItem({ id: `${MENU_COLLECTION}none`, parentId: MENU_ROOT, title: t('ctx.none'), enabled: false, contexts });
  }
  for (const { id, name } of entries) {
    await createMenuItem({ id: `${MENU_COLLECTION}${id}`, parentId: MENU_ROOT, title: name.replaceAll('&', '&&'), contexts });
  }
  await createMenuItem({ id: 'keepit-sep', parentId: MENU_ROOT, type: 'separator', contexts });
  await createMenuItem({ id: MENU_OPEN, parentId: MENU_ROOT, title: t('ctx.open'), contexts });
}

chrome.runtime.onInstalled.addListener(rebuildMenu);
chrome.runtime.onStartup.addListener(rebuildMenu);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.menu || changes.prefs)) rebuildMenu();
});

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

async function saveToCollection(collectionId, { url, title }) {
  if (!isHttpUrl(url)) {
    await flash('!', BADGE.bad);
    return;
  }

  const args = { collectionId, id: newId(), url, title, at: Date.now() };
  try {
    await store.init();
    await store.run('addItem', args);
    await pushRecent(collectionId);
    await setBadge('✓', BADGE.ok);
    await sleep(RECHECK_MS);
    await store.refresh(); // repairs the save if another browser wrote at the very same moment
    await restoreBadge();
  } catch (error) {
    if (error.code === 'URL_DUPLICATE') {
      await flash('✓', BADGE.ok); // already saved there
    } else if (error.code === 'PERMISSION' || error.code === 'NO_FILE') {
      // The browser dropped its access to the file: keep the save and write it once access is granted.
      await store.queue('addItem', args);
      await restoreBadge();
    } else {
      console.error('[Keepit] save failed', error);
      await flash('!', BADGE.bad);
    }
  }
}

// Pages ask for the hidden page that keeps file access alive (see core/keepalive.js). One request at a time.
let keepAliveQueue = Promise.resolve();
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== KEEPALIVE_MESSAGE) return;
  keepAliveQueue = keepAliveQueue
    .then(() => applyKeepAlive(message.enabled !== false))
    .catch((error) => console.error('[Keepit] keep-alive', error));
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'save-current-tab') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { menu = [] } = await chrome.storage.local.get('menu');
  const known = new Set(menu.map((c) => c.id));
  const target = (await loadRecent()).find((id) => known.has(id)) ?? menu[0]?.id;
  if (!tab?.url || !target) {
    await flash('!', BADGE.bad);
    return;
  }
  await saveToCollection(target, { url: tab.url, title: tab.title });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId);
  if (id === MENU_OPEN) {
    await chrome.runtime.openOptionsPage();
    return;
  }
  if (!id.startsWith(MENU_COLLECTION)) return;

  const url = info.linkUrl ?? info.pageUrl ?? tab?.url;
  const title = info.linkUrl ? (info.selectionText?.trim() || info.linkUrl) : tab?.title;
  await saveToCollection(id.slice(MENU_COLLECTION.length), { url, title });
});
