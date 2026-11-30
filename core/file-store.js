// The JSON file is the only database. This module reads and writes it and keeps every open
// Keepit window (and every browser pointing at the same file) in sync.
//
// How it stays correct without a server or a background process:
//  * Every change is a transaction: read the file -> apply the operation -> write -> read back.
//    The operation always runs on top of what is on disk right now, so edits made by another
//    browser a moment ago are never overwritten with stale data.
//  * Writes inside one browser are serialised with a Web Lock; across browsers the read-back
//    check detects a lost race and the (idempotent) operation is simply applied again.
//  * Live updates: while a Keepit page is visible it checks the file's size + modified time every
//    10 seconds, with immediate checks on focus/return. Nothing runs when no page is open.

import { KeepitError, LIMITS, OPS, bodyKey, emptyData, newId, parseFile, serialize } from './model.js';

// File Access API has no external-change event. Keep live updates, but avoid waking
// the page twice a second; visibility/focus events still provide an immediate check.
export const POLL_MS = 10000;
const MAX_TRIES = 4;
const REPLAY_WINDOW_MS = 20_000; // how long a saved change is double-checked against overwrites by another browser
const LOCK_NAME = 'keepit-file-write';
const PERMISSION = { mode: 'readwrite' };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sigOf = (file) => `${file.lastModified}:${file.size}`;

// ---------------------------------------------------------------------------
// Storage adapters (replaced by fakes in tests)
// ---------------------------------------------------------------------------

const DB_NAME = 'keepit';
const DB_STORE = 'kv';
const HANDLE_KEY = 'file-handle';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withDb(mode, run) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, mode);
      const request = run(tx.objectStore(DB_STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** The file handle lives in IndexedDB: handles cannot be stored as JSON. */
export const handleStore = {
  get: () => withDb('readonly', (store) => store.get(HANDLE_KEY)),
  set: (handle) => withDb('readwrite', (store) => store.put(handle, HANDLE_KEY)),
  clear: () => withDb('readwrite', (store) => store.delete(HANDLE_KEY)),
};

export const chromeStorage = {
  get: async (key) => (await chrome.storage.local.get(key))[key],
  set: (key, value) => chrome.storage.local.set({ [key]: value }),
};

// ---------------------------------------------------------------------------
// Low-level file access
// ---------------------------------------------------------------------------

async function readDisk(handle) {
  for (let attempt = 0; ; attempt++) {
    try {
      const file = await handle.getFile();
      return { text: await file.text(), sig: sigOf(file) };
    } catch (error) {
      // "NotReadableError" = the file changed while we were reading it: just read again.
      if (error?.name !== 'NotReadableError' || attempt >= 2) throw error;
      await sleep(30);
    }
  }
}

async function writeDisk(handle, text) {
  for (let attempt = 0; ; attempt++) {
    let writable;
    try {
      // createWritable() writes to a temporary file and swaps it in on close(),
      // so a crash can never leave a half-written JSON file behind.
      writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return;
    } catch (error) {
      try { await writable?.abort(); } catch { /* already closed */ }
      // Another program (antivirus, cloud-sync client) may hold the file for a moment.
      if (error?.name !== 'NoModificationAllowedError' || attempt >= 2) throw error;
      await sleep(60 * (attempt + 1));
    }
  }
}

function replay(apply, draft) {
  try {
    apply(draft);
  } catch (error) {
    if (!(error instanceof KeepitError)) throw error; // e.g. the collection was deleted meanwhile: nothing to put back
  }
}

const tryParse = (text, now) => {
  try { return parseFile(text, now); } catch { return null; }
};

function mapError(error) {
  if (error instanceof KeepitError) return error;
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError': return new KeepitError('PERMISSION');
    case 'NotFoundError': return new KeepitError('FILE_MISSING');
    case 'NoModificationAllowedError':
    case 'NotReadableError': return new KeepitError('FILE_BUSY');
    case 'QuotaExceededError': return new KeepitError('DISK_FULL');
    default: return new KeepitError('IO', error?.message);
  }
}

const withMutex = (() => {
  const tails = new Map();
  return (name, task) => {
    if (globalThis.navigator?.locks) return navigator.locks.request(name, task); // shared by popup, manager and service worker
    const run = (tails.get(name) ?? Promise.resolve()).then(task, task);
    tails.set(name, run.catch(() => {}));
    return run;
  };
})();

// ---------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------

export class FileStore {
  constructor({ handles = handleStore, storage = chromeStorage, now = Date.now, channelName = 'keepit-sync', listen = true, lock = withMutex } = {}) {
    this.lock = lock; // tests pass a no-op to simulate separate browsers, which never share a lock
    this.handles = handles;
    this.storage = storage;
    this.now = now;
    this.writerId = newId();

    this.handle = null;
    this.fileName = '';
    this.status = 'loading'; // loading | unlinked | locked | ready | error
    this.error = null;
    this.data = emptyData();
    this.saving = 0;
    this.lastSavedAt = 0;
    this.lastExternalAt = 0; // last time the file was changed by someone else (another browser or program)
    this.recentWrites = []; // changes this store saved a moment ago: [{ txId, apply, at }]

    this.sig = '';
    this.contentKey = '';
    this.menuKey = '';
    this.refreshing = false;
    this.listeners = new Set();
    this.timer = null;
    this.liveCleanup = null;

    this.channel = channelName && typeof BroadcastChannel === 'function' ? new BroadcastChannel(channelName) : null;
    if (this.channel && listen) {
      this.channel.onmessage = ({ data }) => {
        if (data?.from === this.writerId) return;
        if (data?.type === 'handle') this.init();
        else this.refresh();
      };
    }
  }

  // ----- subscriptions -----------------------------------------------------

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  #emit() {
    for (const listener of this.listeners) {
      try { listener(this); } catch (error) { console.error('[Keepit] listener failed', error); }
    }
  }

  #setStatus(status, error = null) {
    if (this.status === status && this.error?.code === error?.code) return;
    this.status = status;
    this.error = error;
    this.#emit();
  }

  #fail(error) {
    if (error.code === 'PERMISSION') this.#setStatus('locked');
    else this.#setStatus('error', error);
  }

  // ----- loading -----------------------------------------------------------

  /** Finds the saved file handle and loads it. Safe to call again at any time. */
  async init() {
    try {
      this.handle = (await this.handles.get()) ?? null;
    } catch {
      this.handle = null;
    }
    this.sig = '';
    this.fileName = this.handle?.name ?? '';
    if (!this.handle) {
      this.data = emptyData();
      this.contentKey = '';
      this.#setStatus('unlinked');
      return;
    }
    await this.#loadIfAllowed();
  }

  async #hasAccess() {
    try {
      return (await this.handle.queryPermission(PERMISSION)) === 'granted';
    } catch {
      return false;
    }
  }

  async #loadIfAllowed() {
    if (!(await this.#hasAccess())) {
      this.#setStatus('locked');
      return;
    }
    await this.#load();
  }

  async #load() {
    let disk;
    try {
      disk = await readDisk(this.handle);
    } catch (error) {
      this.sig = '';
      this.#fail(mapError(error));
      return;
    }
    this.sig = disk.sig; // remembered even if parsing fails, so a broken file is not re-parsed every tick
    try {
      this.#adopt(parseFile(disk.text, this.now()));
    } catch (error) {
      this.#fail(mapError(error));
    }
  }

  #adopt(data, { external = false } = {}) {
    const key = bodyKey(data);
    const changed = this.status !== 'ready' || key !== this.contentKey;
    if (external && changed && this.status === 'ready') this.lastExternalAt = this.now();
    this.data = data;
    this.contentKey = key;
    this.status = 'ready';
    this.error = null;
    if (changed) {
      this.#publishMenu();
      this.#emit();
    }
  }

  // The service worker builds its right-click menu from this small cache, because it cannot poll.
  #publishMenu() {
    const menu = this.data.collections.map(({ id, name, pinned }) => ({ id, name, pinned }));
    const key = JSON.stringify(menu);
    if (key === this.menuKey) return;
    this.menuKey = key;
    Promise.resolve(this.storage.set('menu', menu)).catch(() => {});
  }

  // ----- live updates ------------------------------------------------------

  /** One polling step: cheap stat of the file; reads and parses it only when it changed. */
  async refresh() {
    if (this.refreshing || this.saving) return;
    this.refreshing = true;
    try {
      if (!this.handle) {
        const handle = await this.handles.get().catch(() => null);
        if (handle) await this.init(); // another window just linked a file
        return;
      }
      if (this.status === 'locked') {
        await this.#loadIfAllowed(); // access may have been granted from another window
        return;
      }
      const file = await this.handle.getFile();
      const sig = sigOf(file);
      if (sig === this.sig) return;
      const text = await file.text();
      if (this.saving) return; // our own write is in flight: its result will be adopted by the transaction
      this.sig = sig;
      const data = parseFile(text, this.now());
      this.#adopt(data, { external: true });
      await this.#repairOverwritten(data);
    } catch (error) {
      const mapped = mapError(error);
      if (mapped.code !== 'FILE_BUSY') this.#fail(mapped); // FILE_BUSY: try again on the next tick
    } finally {
      this.refreshing = false;
    }
  }

  /** A change we saved a moment ago is missing from this version of the file: write one more version that puts it back. */
  async #repairOverwritten(data) {
    if (!this.#overwrittenIn(data).length) return;
    try {
      await this.transact(() => {}); // the transaction itself re-applies what is missing (see #transactLocked)
    } catch (error) {
      console.error('[Keepit] could not re-apply an overwritten change', error);
    }
  }

  /**
   * Two browsers can write in the same instant, and the second write silently replaces the first (the file system has
   * no compare-and-swap). Every write adds its id to a short history kept in the file, and whoever writes next copies
   * that history, so a change of ours that is missing from it was replaced. A file without history was edited by hand
   * and is never "repaired".
   */
  #overwrittenIn(data) {
    const cutoff = this.now() - REPLAY_WINDOW_MS;
    this.recentWrites = this.recentWrites.filter((write) => write.at > cutoff);
    if (!data.meta.recent.length) return [];
    return this.recentWrites.filter((write) => !data.meta.recent.includes(write.txId));
  }

  /** Call from a page: starts checking the file while the page is visible. */
  startLive() {
    if (this.liveCleanup) return;
    let stopped = false;
    const schedule = () => {
      if (stopped || document.hidden) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(check, POLL_MS);
    };
    const check = () => {
      if (stopped || document.hidden) return;
      void this.refresh();
      schedule();
    };
    const onVisibility = () => {
      clearTimeout(this.timer);
      this.timer = null;
      if (!document.hidden) check();
    };
    const onFocus = () => {
      if (!document.hidden) {
        void this.refresh();
        schedule();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    check();
    this.liveCleanup = () => {
      stopped = true;
      clearTimeout(this.timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }

  stopLive() {
    this.liveCleanup?.();
    this.liveCleanup = null;
    this.timer = null;
  }

  close() {
    this.stopLive();
    this.channel?.close();
  }

  // ----- linking the file --------------------------------------------------

  /** Must be called right after the user picked the file (it asks for write access). */
  async link(handle) {
    const granted = (await handle.queryPermission(PERMISSION)) === 'granted'
      || (await handle.requestPermission(PERMISSION)) === 'granted';
    if (!granted) throw new KeepitError('PERMISSION');
    const { text } = await readDisk(handle);
    parseFile(text, this.now()); // refuses files that are not Keepit data
    await this.handles.set(handle);
    this.handle = handle;
    this.fileName = handle.name;
    await this.#load();
    if (!text.trim()) await this.transact(() => {}); // give a new, empty file its Keepit header
    this.channel?.postMessage({ from: this.writerId, type: 'handle' });
    await this.flushPending();
  }

  async unlink() {
    await this.handles.clear();
    this.channel?.postMessage({ from: this.writerId, type: 'handle' });
    await this.init();
  }

  /** Must be called from a click: re-asks the browser for access to the already chosen file. */
  async grantAccess() {
    if (!this.handle) throw new KeepitError('NO_FILE');
    let permission;
    try {
      permission = await this.handle.requestPermission(PERMISSION);
    } catch (error) {
      throw mapError(error);
    }
    if (permission !== 'granted') throw new KeepitError('PERMISSION');
    await this.#load();
    await this.flushPending();
  }

  // ----- writing -----------------------------------------------------------

  /** Runs `apply(draft)` on the data currently on disk and saves the result. */
  async transact(apply) {
    if (!this.handle) throw new KeepitError('NO_FILE');
    this.saving++;
    this.#emit();
    try {
      return await this.lock(LOCK_NAME, () => this.#transactLocked(apply));
    } catch (error) {
      const mapped = mapError(error);
      if (['PERMISSION', 'FILE_MISSING', 'FILE_INVALID', 'FILE_NEWER'].includes(mapped.code)) this.#fail(mapped);
      throw mapped;
    } finally {
      this.saving--;
      this.#emit();
    }
  }

  async #transactLocked(apply) {
    if (!(await this.#hasAccess())) throw new KeepitError('PERMISSION');

    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const disk = await readDisk(this.handle);
      const draft = parseFile(disk.text, this.now()); // throws for a foreign or newer file: never overwritten
      const before = bodyKey(draft);

      // Operations are idempotent, so putting back what another browser replaced can never duplicate anything.
      const replaced = this.#overwrittenIn(draft);
      const applyAll = (target) => {
        for (const write of replaced) replay(write.apply, target);
        return apply(target); // throws KeepitError for invalid input: nothing is written
      };
      const result = applyAll(draft);
      const settle = () => { this.recentWrites = this.recentWrites.filter((write) => !replaced.includes(write)); };

      if (disk.text.trim() && bodyKey(draft) === before) {
        settle();
        this.sig = disk.sig;
        this.#adopt(draft);
        return result; // nothing changed: no write
      }

      // Every write adds its own id to a short history kept inside the file (see #overwrittenIn).
      const txId = newId().slice(0, 8);
      draft.meta = {
        ...draft.meta,
        revision: draft.meta.revision + 1,
        writerId: this.writerId,
        updatedAt: this.now(),
        recent: [...draft.meta.recent, txId].slice(-LIMITS.recentChanges),
      };

      // Last-moment check: if another browser saved while we were working, redo on top of its version.
      if (sigOf(await this.handle.getFile()) !== disk.sig) continue;

      await writeDisk(this.handle, serialize(draft));

      const written = await readDisk(this.handle);
      const check = tryParse(written.text, this.now());
      if (check?.meta.recent.includes(txId)) {
        settle();
        this.sig = written.sig;
        this.lastSavedAt = this.now();
        this.recentWrites.push({ txId, apply: applyAll, at: this.now() });
        this.#adopt(check);
        this.channel?.postMessage({ from: this.writerId, type: 'changed' });
        return result;
      }
      // Someone else replaced our version: loop and apply the operation again on top of theirs.
    }
    throw new KeepitError('CONFLICT');
  }

  run(name, args) {
    return this.transact((draft) => OPS[name](draft, args));
  }

  /** Several operations in ONE write, e.g. moving ten selected sites. */
  runMany(operations) {
    return this.transact((draft) => operations.map(([name, args]) => OPS[name](draft, args)));
  }

  /**
   * The Refresh button: reads the file again right now, without the "nothing changed" shortcut that live updates use,
   * and shows exactly what is in it. It writes nothing of its own, except saves that were waiting for file access.
   */
  async reload() {
    if (!this.handle) throw new KeepitError('NO_FILE');
    if (this.status === 'locked' || !(await this.#hasAccess())) {
      await this.grantAccess(); // needs the click that called this; loads the file and writes the waiting saves
    } else {
      await this.lock(LOCK_NAME, () => this.#load()); // same lock as writes: never reads half-way through one
      if (this.status === 'error') throw this.error ?? new KeepitError('IO');
      if (this.status === 'locked') throw new KeepitError('PERMISSION');
      await this.flushPending();
    }
    return { revision: this.data.meta.revision, waiting: await this.pendingCount() };
  }

  /** Size in bytes of the file as last read or written (0 when unknown). */
  get fileSize() {
    return Number(this.sig.split(':')[1]) || 0;
  }

  /**
   * The Save button. Every change is already written the moment it is made, so this must NOT rewrite the file from
   * what this window remembers: that copy can be older than an edit another browser just made. Instead it makes sure
   * nothing is left waiting and that the file on disk is the current truth:
   *  1. asks the browser for access again if it was taken away (needs the click that called this),
   *  2. reads the file as it is now, puts back a change another browser overwrote, and writes only if something was missing,
   *  3. writes the saves that were queued while access was missing.
   * Returns what the interface needs for its message.
   */
  async saveNow() {
    if (!this.handle) throw new KeepitError('NO_FILE');
    const waitingBefore = await this.pendingCount();
    if (this.status === 'locked' || !(await this.#hasAccess())) await this.grantAccess();
    await this.transact(() => {});
    await this.flushPending();
    const waitingAfter = await this.pendingCount();
    this.lastSavedAt = this.now();
    this.#emit();
    return { revision: this.data.meta.revision, written: Math.max(0, waitingBefore - waitingAfter), waiting: waitingAfter };
  }

  // ----- operations used by the interface (each returns what the UI needs) -------------

  async createCollection({ name, color }) {
    const id = newId();
    await this.run('createCollection', { id, name, color, at: this.now() });
    return id;
  }

  updateCollection(id, patch) { return this.run('updateCollection', { id, ...patch }); }
  setPinned(id, pinned) { return this.run('setPinned', { id, pinned }); }
  reorderCollections(ids) { return this.run('reorderCollections', { ids }); }
  setSortMode(mode) { return this.run('setSortMode', { mode }); }

  async deleteCollection(id) {
    const trashId = newId();
    await this.run('deleteCollection', { id, trashId, at: this.now() });
    return trashId;
  }

  async duplicateCollection(id, name) {
    const copyId = newId();
    await this.run('duplicateCollection', { id, newId: copyId, name, at: this.now() });
    return copyId;
  }

  async addItem(collectionId, { url, title, note }) {
    const id = newId();
    await this.run('addItem', { collectionId, id, url, title, note, at: this.now() });
    return id;
  }

  updateItem(collectionId, itemId, patch) { return this.run('updateItem', { collectionId, itemId, ...patch }); }
  moveItem(fromId, itemId, toId) { return this.run('moveItem', { fromId, itemId, toId }); }
  reorderItems(collectionId, ids) { return this.run('reorderItems', { collectionId, ids }); }

  async deleteItem(collectionId, itemId) {
    const trashId = newId();
    await this.run('deleteItem', { collectionId, itemId, trashId, at: this.now() });
    return trashId;
  }

  restoreTrash(trashId) { return this.run('restoreTrash', { trashId }); }
  purgeTrash(trashId) { return this.run('purgeTrash', { trashId }); }
  emptyTrash() { return this.run('emptyTrash', {}); }

  importCollections(collections, mode) {
    return this.run('importCollections', { collections, mode, at: this.now(), trashPrefix: newId() });
  }

  // ----- operations saved while access was missing -----------------------------------

  /** Used by the service worker when a save arrives while the browser has revoked file access. */
  async queue(name, args) {
    const pending = (await this.storage.get('pending')) ?? [];
    pending.push({ name, args });
    await this.storage.set('pending', pending.slice(-100));
    this.#emit();
  }

  async pendingCount() {
    return ((await this.storage.get('pending')) ?? []).length;
  }

  /** Replays queued operations (they are idempotent, so a double replay is harmless). */
  async flushPending() {
    if (this.status !== 'ready') return 0;
    const pending = (await this.storage.get('pending')) ?? [];
    if (!pending.length) return 0;
    await this.storage.set('pending', []);

    let saved = 0;
    for (const [index, { name, args }] of pending.entries()) {
      try {
        await this.run(name, args);
        saved++;
      } catch (error) {
        if (error.code === 'PERMISSION' || error.code === 'IO' || error.code === 'FILE_BUSY') {
          for (const rest of pending.slice(index)) await this.queue(rest.name, rest.args); // try again later
          break;
        }
        // Anything else (collection deleted meanwhile, duplicate link...) can never succeed: drop it.
      }
    }
    return saved;
  }
}

export const createStore = (options) => new FileStore(options);
