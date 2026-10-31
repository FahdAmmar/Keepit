import test from 'node:test';
import assert from 'node:assert/strict';
import { FileStore } from '../core/file-store.js';
import { fingerprint, parseFile } from '../core/model.js';
import { FakeDisk, memoryHandles, memoryStorage } from './fake-disk.js';

// Each call creates one "browser": its own handle store and storage, sharing the disk with the others.
async function browser(disk, { link = true } = {}) {
  const handle = disk.handle();
  const storage = memoryStorage();
  const store = new FileStore({ handles: memoryHandles(link ? handle : null), storage, channelName: null });
  await store.init();
  return { store, storage, handle };
}

const onDisk = (disk) => parseFile(disk.text);
const names = (data) => data.collections.map((c) => c.name);

test('linking an empty file gives it a Keepit header; every change is written immediately', async () => {
  const disk = new FakeDisk('');
  const { store, handle } = await browser(disk, { link: false });
  assert.equal(store.status, 'unlinked');

  await store.link(handle);
  assert.equal(store.status, 'ready');
  assert.equal(JSON.parse(disk.text).app, 'keepit');

  const writesBefore = disk.writes;
  const id = await store.createCollection({ name: 'Work', color: 'sky' });
  assert.equal(disk.writes, writesBefore + 1, 'one write per change, no debounce');
  assert.deepEqual(names(onDisk(disk)), ['Work']);

  await store.addItem(id, { url: 'https://example.com', title: 'Example' });
  await store.setPinned(id, true);
  await store.updateCollection(id, { name: 'Work!', color: 'rose' });
  const saved = onDisk(disk).collections[0];
  assert.deepEqual([saved.name, saved.color, saved.pinned, saved.items.length], ['Work!', 'rose', true, 1]);

  const trashId = await store.deleteItem(id, saved.items[0].id);
  assert.equal(onDisk(disk).collections[0].items.length, 0);
  assert.equal(onDisk(disk).trash.length, 1);
  await store.restoreTrash(trashId);
  assert.equal(onDisk(disk).collections[0].items.length, 1);
});

test('a no-op change does not touch the file', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'A', color: 'sky' });
  const writes = disk.writes;
  await store.setPinned(id, false); // already unpinned
  assert.equal(disk.writes, writes);
});

test('a second browser sees changes made by the first one on its next check', async () => {
  const disk = new FakeDisk('');
  const a = await browser(disk, { link: false });
  await a.store.link(a.handle);
  const b = await browser(disk);
  assert.equal(b.store.status, 'ready');

  let notified = 0;
  b.store.subscribe(() => notified++);
  const id = await a.store.createCollection({ name: 'Shared', color: 'emerald' });
  await a.store.addItem(id, { url: 'https://a.com', title: 'A' });
  assert.deepEqual(names(b.store.data), [], 'not yet checked');

  await b.store.refresh();
  assert.deepEqual(names(b.store.data), ['Shared']);
  assert.equal(b.store.data.collections[0].items.length, 1);
  assert.ok(notified > 0);

  const quiet = notified;
  await b.store.refresh();
  assert.equal(notified, quiet, 'nothing changed: no re-render');

  await b.store.setPinned(id, true);
  await a.store.refresh();
  assert.equal(a.store.data.collections[0].pinned, true, 'works in both directions');
});

test('a change made by hand in a text editor is picked up', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const data = onDisk(disk);
  data.collections.push({ id: 'h1', name: 'Typed by hand', color: 'amber', pinned: false, createdAt: 1, items: [] });
  disk.edit(JSON.stringify({ app: 'keepit', collections: data.collections }));
  await store.refresh();
  assert.deepEqual(names(store.data), ['Typed by hand']);
});

test('a broken file is reported and never overwritten; fixing it recovers automatically', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Keep me', color: 'sky' });

  disk.edit('{ this is not json');
  await store.refresh();
  assert.equal(store.status, 'error');
  assert.equal(store.error.code, 'FILE_INVALID');
  const writes = disk.writes;
  await assert.rejects(store.setPinned(id, true), { code: 'FILE_INVALID' });
  assert.equal(disk.writes, writes, 'the broken file is left alone');
  assert.equal(disk.text, '{ this is not json');

  disk.edit(JSON.stringify({ app: 'keepit', collections: [{ id: 'z', name: 'Fixed', items: [] }] }));
  await store.refresh();
  assert.equal(store.status, 'ready');
  assert.deepEqual(names(store.data), ['Fixed']);
});

test('linking refuses a file that is not Keepit data', async () => {
  const disk = new FakeDisk('{"name":"package.json","version":"1.0.0"}');
  const { store, handle } = await browser(disk, { link: false });
  await assert.rejects(store.link(handle), { code: 'FILE_INVALID' });
  assert.equal(store.status, 'unlinked');
  assert.equal(disk.writes, 0);
});

test('linking an existing legacy file keeps all of its data', async () => {
  const legacy = JSON.stringify({ app: 'keepit', formatVersion: 1, collectionView: 'alpha', collections: [
    { name: 'Old', color: 'rose', pinned: true, createdAt: 5, items: [{ url: 'https://old.com', title: 'Old', createdAt: 6 }] }] });
  const disk = new FakeDisk(legacy);
  const { store, handle } = await browser(disk, { link: false });
  await store.link(handle);
  assert.equal(disk.writes, 0, 'opening an existing file does not rewrite it');
  assert.equal(store.data.collections[0].items[0].url, 'https://old.com');
  assert.equal(store.data.sortMode, 'alpha');

  await store.setSortMode('newest');
  const after = onDisk(disk);
  assert.equal(after.sortMode, 'newest');
  assert.equal(after.collections[0].pinned, true);
  assert.equal(after.collections[0].items[0].createdAt, 6);
});

test('lost permission: writes are refused, queued and replayed after access is granted', async () => {
  const disk = new FakeDisk('');
  const { store, storage } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Inbox', color: 'sky' });

  disk.permission = 'prompt';
  await store.refresh();
  assert.equal(store.status, 'locked');

  const args = { collectionId: id, id: 'queued-1', url: 'https://later.com', title: 'Later', at: 1 };
  await assert.rejects(store.run('addItem', args), { code: 'PERMISSION' });
  await store.queue('addItem', args);
  assert.equal(await store.pendingCount(), 1);
  assert.equal(onDisk(disk).collections[0].items.length, 0);

  disk.permission = 'granted'; // the user clicked "Grant access"
  await store.grantAccess();
  assert.equal(store.status, 'ready');
  assert.equal(onDisk(disk).collections[0].items[0].url, 'https://later.com');
  assert.equal(storage.dump().pending.length, 0);

  await store.flushPending(); // replaying again must not duplicate
  assert.equal(onDisk(disk).collections[0].items.length, 1);
});

test('access granted from another window is noticed by the polling step', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  disk.permission = 'prompt';
  await store.refresh();
  assert.equal(store.status, 'locked');
  disk.permission = 'granted';
  await store.refresh();
  assert.equal(store.status, 'ready');
});

test('two browsers saving at the same moment: neither change is lost (write lands between read and write)', async () => {
  const disk = new FakeDisk('');
  const a = await browser(disk, { link: false });
  await a.store.link(a.handle);
  const b = await browser(disk);
  const id = await a.store.createCollection({ name: 'Race', color: 'sky' });
  await b.store.refresh();

  // While A is working, B sneaks its own save in (the file changes after A read it).
  let injected = false;
  disk.onRead = () => {
    if (injected || !a.store.saving) return;
    injected = true;
    disk.onRead = null;
    const data = onDisk(disk);
    data.collections[0].items.push({ id: 'from-b', url: 'https://b.com', title: 'B', createdAt: 1 });
    data.meta.revision += 1;
    data.meta.writerId = 'browser-b';
    disk.edit(JSON.stringify({ app: 'keepit', schemaVersion: 2, revision: data.meta.revision, writerId: 'browser-b',
      collections: data.collections, trash: [], collectionView: 'manual' }));
  };

  await a.store.addItem(id, { url: 'https://a.com', title: 'A' });
  const urls = onDisk(disk).collections[0].items.map((i) => i.url).sort();
  assert.deepEqual(urls, ['https://a.com', 'https://b.com']);
});

test('two browsers saving at the same moment: the overwritten change is re-applied (write lands right after ours)', async () => {
  const disk = new FakeDisk('');
  const a = await browser(disk, { link: false });
  await a.store.link(a.handle);
  const id = await a.store.createCollection({ name: 'Race2', color: 'sky' });
  const staleBase = disk.text; // what browser B had read before A wrote

  let injected = false;
  disk.onClose = () => {
    if (injected || !a.store.saving) return;
    injected = true;
    disk.onClose = null;
    // B finishes its write based on the OLD content and replaces A's version.
    const stale = parseFile(staleBase);
    stale.collections[0].items.push({ id: 'from-b', url: 'https://b.com', title: 'B', createdAt: 1 });
    disk.edit(JSON.stringify({ app: 'keepit', schemaVersion: 2, revision: stale.meta.revision + 1, writerId: 'browser-b',
      collections: stale.collections, trash: [], collectionView: 'manual' }));
  };

  await a.store.addItem(id, { url: 'https://a.com', title: 'A' });
  const urls = onDisk(disk).collections[0].items.map((i) => i.url).sort();
  assert.deepEqual(urls, ['https://a.com', 'https://b.com'], 'A noticed the overwrite and applied its change again');
});

test('many quick changes from one browser are all saved, in order', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Bulk', color: 'sky' });
  await Promise.all(Array.from({ length: 25 }, (_, i) => store.addItem(id, { url: `https://s${i}.com`, title: `S${i}` })));
  assert.equal(onDisk(disk).collections[0].items.length, 25);
});

test('the right-click menu cache follows the collections', async () => {
  const disk = new FakeDisk('');
  const { store, storage } = await browser(disk);
  await store.link(disk.handle());
  await store.createCollection({ name: 'One', color: 'sky' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(storage.dump().menu.map((c) => c.name), ['One']);
});

test('unlink forgets the file but never deletes it', async () => {
  const disk = new FakeDisk('');
  const { store, handle } = await browser(disk, { link: false });
  await store.link(handle);
  await store.createCollection({ name: 'Stay', color: 'sky' });
  await store.unlink();
  assert.equal(store.status, 'unlinked');
  assert.deepEqual(names(onDisk(disk)), ['Stay']);
});

// ---------------------------------------------------------------------------
// Overwrite detection: two browsers that write in the same instant
// ---------------------------------------------------------------------------

/** What browser B writes when it started from `base` (an older version of the file) and saved after us. */
function staleWrite(base, edit) {
  const data = parseFile(base);
  edit(data);
  return JSON.stringify({
    app: 'keepit', schemaVersion: 2, revision: data.meta.revision + 1, writerId: 'browser-b',
    recent: [...data.meta.recent, 'bbbbbbbb'], collectionView: 'manual', collections: data.collections, trash: [],
  });
}

test('a change replaced by another browser right after we verified it is put back on the next check', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Race', color: 'sky' });
  const base = disk.text;

  await store.addItem(id, { url: 'https://mine.example', title: 'Mine' });
  assert.equal(onDisk(disk).collections[0].items.length, 1);

  // Browser B read `base` before our save and writes now: our site is gone from the file.
  disk.edit(staleWrite(base, (data) => data.collections[0].items.push({ id: 'b-1', url: 'https://theirs.example', title: 'Theirs', createdAt: 1 })));
  assert.deepEqual(onDisk(disk).collections[0].items.map((i) => i.title), ['Theirs']);

  await store.refresh();
  assert.deepEqual(onDisk(disk).collections[0].items.map((i) => i.title).sort(), ['Mine', 'Theirs'], 'both survive');
  assert.deepEqual(store.data.collections[0].items.map((i) => i.title).sort(), ['Mine', 'Theirs']);
  await store.refresh();
  assert.equal(onDisk(disk).collections[0].items.length, 2, 'repairing twice does not duplicate');
});

test('a change replaced by another browser is also put back by our next save, without waiting for a check', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Race', color: 'sky' });
  const base = disk.text;
  await store.addItem(id, { url: 'https://mine.example', title: 'Mine' });
  disk.edit(staleWrite(base, () => {}));

  await store.addItem(id, { url: 'https://next.example', title: 'Next' });
  assert.deepEqual(onDisk(disk).collections[0].items.map((i) => i.title).sort(), ['Mine', 'Next']);
});

test('a file edited by hand (no change history) is never "repaired"', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Mine', color: 'sky' });
  await store.addItem(id, { url: 'https://kept-for-now.example', title: 'Will be deleted by hand' });

  // The user opens the file in an editor, deletes the site and saves: the history field is gone.
  const edited = onDisk(disk);
  edited.collections[0].items = [];
  disk.edit(JSON.stringify({ app: 'keepit', collections: edited.collections }));

  await store.refresh();
  assert.equal(onDisk(disk).collections[0].items.length, 0, 'the manual deletion is respected');
  assert.equal(store.data.collections[0].items.length, 0);
});

test('a change that was deleted later by the other browser is not resurrected', async () => {
  const disk = new FakeDisk('');
  const a = await browser(disk, { link: false });
  await a.store.link(a.handle);
  const b = await browser(disk);
  const id = await a.store.createCollection({ name: 'Shared', color: 'sky' });
  const itemId = await a.store.addItem(id, { url: 'https://x.example', title: 'X' });

  await b.store.refresh(); // B saw our save (so its next write includes our change in the history)
  await b.store.deleteItem(id, itemId);
  await a.store.refresh();
  assert.equal(onDisk(disk).collections[0].items.length, 0);
  assert.equal(a.store.data.collections[0].items.length, 0);
});

test('the change history inside the file stays short', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Many', color: 'sky' });
  for (let i = 0; i < 40; i++) await store.addItem(id, { url: `https://s${i}.example`, title: `S${i}` });
  const { recent } = onDisk(disk).meta;
  assert.equal(recent.length, 32);
  assert.ok(recent.every((entry) => entry.length === 8));
});

// ---------------------------------------------------------------------------
// Save button (saveNow)
// ---------------------------------------------------------------------------

test('Save with nothing to do does not rewrite the file, and reports the current revision', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  await store.createCollection({ name: 'A', color: 'sky' });
  const writes = disk.writes;

  const result = await store.saveNow();
  assert.equal(disk.writes, writes, 'no change, no write');
  assert.deepEqual(result, { revision: onDisk(disk).meta.revision, written: 0, waiting: 0 });
  assert.ok(store.lastSavedAt > 0);
});

test('Save shows what another browser wrote, without losing anything', async () => {
  const disk = new FakeDisk('');
  const a = await browser(disk, { link: false });
  await a.store.link(a.handle);
  const b = await browser(disk);

  const id = await a.store.createCollection({ name: 'From A', color: 'rose' });
  await a.store.addItem(id, { url: 'https://a.example', title: 'Site from A' });
  assert.deepEqual(names(b.store.data), [], 'B has not checked the file yet');

  const result = await b.store.saveNow();
  assert.deepEqual(names(b.store.data), ['From A']);
  assert.equal(b.store.data.collections[0].items[0].title, 'Site from A');
  assert.equal(result.revision, onDisk(disk).meta.revision);
  assert.deepEqual(names(onDisk(disk)), ['From A'], 'the file keeps A\'s work');
});

test('Save puts back a change another browser overwrote', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Race', color: 'sky' });
  const base = disk.text;
  await store.addItem(id, { url: 'https://mine.example', title: 'Mine' });
  disk.edit(staleWrite(base, () => {})); // browser B saved from an older version: our site is gone

  assert.equal(onDisk(disk).collections[0].items.length, 0);
  await store.saveNow();
  assert.deepEqual(onDisk(disk).collections[0].items.map((i) => i.title), ['Mine']);
});

test('Save after the browser dropped file access: asks again, then writes the saves that were waiting', async () => {
  const disk = new FakeDisk('');
  const { store, storage } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Inbox', color: 'sky' });

  disk.permission = 'prompt';
  await store.refresh();
  assert.equal(store.status, 'locked');
  await store.queue('addItem', { collectionId: id, id: 'queued-1', url: 'https://later.com', title: 'Later', at: 1 });
  assert.equal(onDisk(disk).collections[0].items.length, 0);

  disk.permission = 'granted'; // the user accepted the browser's prompt
  const result = await store.saveNow();
  assert.equal(store.status, 'ready');
  assert.equal(result.written, 1);
  assert.equal(result.waiting, 0);
  assert.equal(onDisk(disk).collections[0].items[0].url, 'https://later.com');
  assert.equal(storage.dump().pending.length, 0);
});

test('Save when access is refused fails with PERMISSION and keeps the waiting saves', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Inbox', color: 'sky' });
  disk.permission = 'prompt';
  await store.refresh();
  await store.queue('addItem', { collectionId: id, id: 'queued-1', url: 'https://later.com', title: 'Later', at: 1 });

  await assert.rejects(store.saveNow(), { code: 'PERMISSION' });
  assert.equal(store.status, 'locked');
  assert.equal(await store.pendingCount(), 1, 'nothing was dropped');
});

test('Save never overwrites a file Keepit does not understand', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  await store.createCollection({ name: 'Keep me', color: 'sky' });

  disk.edit('{ this is not json');
  const writes = disk.writes;
  await assert.rejects(store.saveNow(), { code: 'FILE_INVALID' });
  assert.equal(disk.writes, writes);
  assert.equal(disk.text, '{ this is not json');
});

test('Save without a chosen file fails with NO_FILE', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk, { link: false });
  await assert.rejects(store.saveNow(), { code: 'NO_FILE' });
});

test('fileSize follows the file on disk, and two browsers on one file show the same fingerprint', async () => {
  const disk = new FakeDisk('');
  const a = await browser(disk, { link: false });
  await a.store.link(a.handle);
  const id = await a.store.createCollection({ name: 'Work', color: 'sky' });
  const b = await browser(disk);

  assert.equal(a.store.fileSize, disk.text.length, 'size of what was written');
  assert.equal(await fingerprint(b.store.contentKey), await fingerprint(a.store.contentKey));

  await a.store.updateCollection(id, { name: 'Home', color: 'sky' }); // same-length rename in browser A
  await b.store.refresh();
  assert.equal(b.store.data.collections[0].name, 'Home');
  assert.equal(await fingerprint(b.store.contentKey), await fingerprint(a.store.contentKey));
  assert.equal(b.store.fileSize, a.store.fileSize);
});

// ---------------------------------------------------------------------------
// Refresh button (reload)
// ---------------------------------------------------------------------------

test('Refresh shows what is in the file right now, and writes nothing', async () => {
  const disk = new FakeDisk('');
  const a = await browser(disk, { link: false });
  await a.store.link(a.handle);
  const b = await browser(disk);
  const id = await a.store.createCollection({ name: 'Work', color: 'sky' });
  await a.store.updateCollection(id, { name: 'Home', color: 'sky' }); // same-length rename
  assert.equal(b.store.data.collections[0]?.name, undefined, 'B has not looked yet');

  const writes = disk.writes;
  const result = await b.store.reload();
  assert.equal(b.store.data.collections[0].name, 'Home');
  assert.equal(result.revision, onDisk(disk).meta.revision);
  assert.equal(result.waiting, 0);
  assert.equal(disk.writes, writes, 'Refresh is read-only');
});

test('Refresh also picks up a file that was edited by hand', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  await store.createCollection({ name: 'Before', color: 'sky' });

  const edited = JSON.parse(disk.text);
  edited.collections[0].name = 'After';
  edited.revision += 1;
  disk.edit(`${JSON.stringify(edited, null, 2)}\n`);

  await store.reload();
  assert.equal(store.data.collections[0].name, 'After');
});

test('Refresh after the browser dropped file access: asks again, then writes the saves that were waiting', async () => {
  const disk = new FakeDisk('');
  const { store, storage } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Inbox', color: 'sky' });
  disk.permission = 'prompt';
  await store.refresh();
  await store.queue('addItem', { collectionId: id, id: 'queued-1', url: 'https://later.com', title: 'Later', at: 1 });

  disk.permission = 'granted';
  const result = await store.reload();
  assert.equal(store.status, 'ready');
  assert.equal(result.waiting, 0);
  assert.equal(onDisk(disk).collections[0].items[0].url, 'https://later.com');
  assert.equal(storage.dump().pending.length, 0);
});

test('Refresh with a file Keepit does not understand reports it and leaves the file alone', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  await store.createCollection({ name: 'Keep me', color: 'sky' });

  disk.edit('{ this is not json');
  const writes = disk.writes;
  await assert.rejects(store.reload(), { code: 'FILE_INVALID' });
  assert.equal(store.status, 'error');
  assert.equal(disk.writes, writes);
  assert.equal(disk.text, '{ this is not json');
});

test('Refresh when access is refused fails with PERMISSION and keeps the waiting saves', async () => {
  const disk = new FakeDisk('');
  const { store } = await browser(disk);
  await store.link(disk.handle());
  const id = await store.createCollection({ name: 'Inbox', color: 'sky' });
  disk.permission = 'prompt';
  await store.refresh();
  await store.queue('addItem', { collectionId: id, id: 'queued-1', url: 'https://later.com', title: 'Later', at: 1 });

  await assert.rejects(store.reload(), { code: 'PERMISSION' });
  assert.equal(await store.pendingCount(), 1);
});

test('Refresh without a chosen file fails with NO_FILE', async () => {
  const { store } = await browser(new FakeDisk(''), { link: false });
  await assert.rejects(store.reload(), { code: 'NO_FILE' });
});
