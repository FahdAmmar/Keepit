import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KeepitError, LIMITS, OPS, bodyKey, countItems, emptyData, fingerprint, isHttpUrl, locateUrl, parseFile,
  searchData, serialize, sortCollections, urlKey,
} from '../core/model.js';

// A file written by the previous Keepit version: no ids, no revision, extra field on a site.
const LEGACY = JSON.stringify({
  app: 'keepit',
  formatVersion: 1,
  exportedAt: 1790000000000,
  collectionView: 'manual',
  collections: [
    {
      name: 'Dev', color: 'violet', pinned: true, createdAt: 100,
      items: [
        { url: 'https://example.com/a', title: 'A', faviconUrl: 'data:image/png;base64,AAA', createdAt: 1 },
        { url: 'https://example.com/b', title: 'B', note: 'hello', createdAt: 2 },
      ],
    },
    { name: 'Empty', color: 'nope', pinned: false, createdAt: 200, items: [] },
  ],
});

const at = 1_800_000_000_000;
const withCollection = () => {
  const data = parseFile(LEGACY, at);
  return { data, devId: data.collections[0].id };
};

test('legacy files load with stable ids and survive a round trip unchanged', () => {
  const first = parseFile(LEGACY, at);
  const second = parseFile(LEGACY, at);
  assert.equal(bodyKey(first), bodyKey(second), 'ids must not change between loads');
  assert.equal(first.collections.length, 2);
  assert.equal(first.collections[1].color, 'indigo', 'unknown colour falls back');

  const again = parseFile(serialize(first), at);
  assert.equal(bodyKey(again), bodyKey(first));
  assert.equal(again.collections[0].items[0].faviconUrl, 'data:image/png;base64,AAA', 'unknown fields are preserved');
});

test('serialized file keeps the original export layout', () => {
  const json = JSON.parse(serialize(parseFile(LEGACY, at)));
  assert.equal(json.app, 'keepit');
  assert.equal(json.formatVersion, 1);
  assert.equal(json.collectionView, 'manual');
  assert.deepEqual(Object.keys(json.collections[0]).slice(0, 6), ['id', 'name', 'color', 'pinned', 'createdAt', 'items']);
});

test('invalid input is rejected, blank is empty, newer schema is refused', () => {
  assert.deepEqual(parseFile('  \n').collections, []);
  assert.throws(() => parseFile('{nope'), { code: 'FILE_INVALID' });
  assert.throws(() => parseFile('{"hello":1}'), { code: 'FILE_INVALID' });
  assert.throws(() => parseFile('[1,2]'), { code: 'FILE_INVALID' });
  assert.throws(() => parseFile('{"app":"keepit","schemaVersion":99,"collections":[]}'), { code: 'FILE_NEWER' });
});

test('hostile content is neutralised on load', () => {
  const data = parseFile(JSON.stringify({
    collections: [{ name: 'x'.repeat(500), items: [{ url: 'javascript:alert(1)', title: '<img onerror=x>' }, { nope: true }, { url: 42 }] }],
    __proto__: { polluted: true },
  }), at);
  assert.equal(data.collections[0].name.length, LIMITS.name);
  assert.equal(data.collections[0].items.length, 1, 'entries without a string url are dropped');
  assert.equal({}.polluted, undefined);
});

test('url helpers', () => {
  assert.ok(isHttpUrl('https://a.com'));
  assert.ok(!isHttpUrl('javascript:alert(1)'));
  assert.ok(!isHttpUrl('chrome://extensions'));
  assert.equal(urlKey('https://www.a.com/x/?utm_source=z&b=2&a=1#top'), urlKey('https://a.com/x?a=1&b=2'));
  assert.notEqual(urlKey('https://youtube.com/watch?v=AbC'), urlKey('https://youtube.com/watch?v=abc'));
});

test('collections: create, rename, colour, pin, duplicate name, order', () => {
  const data = emptyData();
  OPS.createCollection(data, { id: 'a', name: ' Alpha ', color: 'rose', at });
  OPS.createCollection(data, { id: 'b', name: 'Beta', color: 'bad', at });
  assert.equal(data.collections[0].name, 'Alpha');
  assert.equal(data.collections[1].color, 'indigo');
  assert.throws(() => OPS.createCollection(data, { id: 'c', name: 'alpha', color: 'sky', at }), { code: 'NAME_DUPLICATE' });
  assert.throws(() => OPS.createCollection(data, { id: 'c', name: '   ', color: 'sky', at }), { code: 'NAME_EMPTY' });

  OPS.updateCollection(data, { id: 'b', name: 'Bravo', color: 'amber' });
  OPS.setPinned(data, { id: 'b', pinned: true });
  assert.deepEqual([data.collections[1].name, data.collections[1].color, data.collections[1].pinned], ['Bravo', 'amber', true]);

  OPS.reorderCollections(data, { ids: ['b', 'a', 'ghost'] });
  assert.deepEqual(data.collections.map((c) => c.id), ['b', 'a']);
  assert.throws(() => OPS.setPinned(data, { id: 'ghost', pinned: true }), { code: 'NOT_FOUND' });
});

test('operations are idempotent: replaying them changes nothing', () => {
  const { data, devId } = withCollection();
  const ops = [
    ['addItem', { collectionId: devId, id: 'n1', url: 'https://new.com', title: 'New', at }],
    ['createCollection', { id: 'nc', name: 'Fresh', color: 'sky', at }],
    ['deleteItem', { collectionId: devId, itemId: data.collections[0].items[0].id, trashId: 't1', at }],
    ['duplicateCollection', { id: devId, newId: 'dup', name: 'Dev copy', at }],
    ['setPinned', { id: devId, pinned: false }],
  ];
  for (const [name, args] of ops) OPS[name](data, args);
  const once = bodyKey(data);
  for (const [name, args] of ops) OPS[name](data, args);
  assert.equal(bodyKey(data), once);
});

test('sites: add, duplicates, validation, edit, note, move, reorder', () => {
  const { data, devId } = withCollection();
  const emptyId = data.collections[1].id;

  OPS.addItem(data, { collectionId: devId, id: 'x', url: 'https://c.com/page', title: '', at });
  const added = data.collections[0].items.at(-1);
  assert.equal(added.title, 'c.com', 'empty title falls back to the host');

  assert.throws(() => OPS.addItem(data, { collectionId: devId, id: 'y', url: 'https://www.c.com/page/#frag', title: 'dup', at }),
    (e) => e.code === 'URL_DUPLICATE' && e.detail === 'x');
  assert.throws(() => OPS.addItem(data, { collectionId: devId, id: 'z', url: 'file:///etc/passwd', title: 't', at }), { code: 'URL_INVALID' });
  assert.throws(() => OPS.addItem(data, { collectionId: 'ghost', id: 'z', url: 'https://q.com', title: 't', at }), { code: 'NOT_FOUND' });

  OPS.updateItem(data, { collectionId: devId, itemId: 'x', title: 'Changed', note: 'a note', url: 'https://c.com/other' });
  assert.deepEqual([added.title, added.note, added.url], ['Changed', 'a note', 'https://c.com/other']);
  OPS.updateItem(data, { collectionId: devId, itemId: 'x', note: '' });
  assert.equal('note' in added, false);

  OPS.moveItem(data, { fromId: devId, itemId: 'x', toId: emptyId });
  assert.equal(data.collections[1].items[0].id, 'x');
  assert.ok(!data.collections[0].items.some((i) => i.id === 'x'));

  const ids = data.collections[0].items.map((i) => i.id).reverse();
  OPS.reorderItems(data, { collectionId: devId, ids });
  assert.deepEqual(data.collections[0].items.map((i) => i.id), ids);
});

test('moving onto a collection that already has the link is refused', () => {
  const { data, devId } = withCollection();
  const emptyId = data.collections[1].id;
  OPS.addItem(data, { collectionId: emptyId, id: 'dupe', url: 'https://example.com/a', title: 'A again', at });
  const itemId = data.collections[0].items[0].id;
  assert.throws(() => OPS.moveItem(data, { fromId: devId, itemId, toId: emptyId }), { code: 'URL_DUPLICATE' });
});

test('trash: delete and restore a site, a collection, and a site whose collection is gone', () => {
  const { data, devId } = withCollection();
  const itemId = data.collections[0].items[0].id;

  OPS.deleteItem(data, { collectionId: devId, itemId, trashId: 't1', at });
  assert.equal(data.collections[0].items.length, 1);
  assert.equal(data.trash[0].kind, 'item');
  OPS.restoreTrash(data, { trashId: 't1' });
  assert.equal(data.collections[0].items.length, 2);
  assert.equal(data.trash.length, 0);

  OPS.deleteCollection(data, { id: devId, trashId: 't2', at });
  assert.equal(data.collections.length, 1);
  OPS.restoreTrash(data, { trashId: 't2' });
  assert.equal(data.collections.at(-1).name, 'Dev');
  assert.equal(data.collections.at(-1).items.length, 2);

  OPS.deleteItem(data, { collectionId: devId, itemId, trashId: 't3', at });
  OPS.deleteCollection(data, { id: devId, trashId: 't4', at });
  OPS.restoreTrash(data, { trashId: 't3' });
  assert.equal(data.collections.find((c) => c.name === 'Dev').items.length, 1, 'the collection is recreated for the site');
});

test('trash entries expire after 30 days', () => {
  const { data, devId } = withCollection();
  OPS.deleteItem(data, { collectionId: devId, itemId: data.collections[0].items[0].id, trashId: 't', at });
  const text = serialize(data);
  assert.equal(parseFile(text, at + 29 * 86_400_000).trash.length, 1);
  assert.equal(parseFile(text, at + 31 * 86_400_000).trash.length, 0);
});

test('import merge adds only what is new; import replace is recoverable', () => {
  const { data } = withCollection();
  const incoming = parseFile(JSON.stringify({
    app: 'keepit',
    collections: [
      { name: 'dev', color: 'sky', items: [{ url: 'https://example.com/a?utm_source=x', title: 'dup' }, { url: 'https://example.com/new', title: 'New' }] },
      { name: 'Brand new', color: 'rose', items: [{ url: 'https://z.com', title: 'Z' }] },
    ],
  }), at).collections;

  OPS.importCollections(data, { collections: incoming, mode: 'merge', at, trashPrefix: 'p' });
  assert.equal(data.collections.length, 3);
  assert.equal(data.collections[0].items.length, 3, 'only the genuinely new site was added');
  const merged = bodyKey(data);
  OPS.importCollections(data, { collections: incoming, mode: 'merge', at, trashPrefix: 'p' });
  assert.equal(bodyKey(data), merged, 'importing twice changes nothing');

  OPS.importCollections(data, { collections: incoming, mode: 'replace', at, trashPrefix: 'q' });
  assert.deepEqual(data.collections.map((c) => c.name), ['dev', 'Brand new']);
  assert.equal(data.trash.length, 3, 'old collections are in the trash');
  const replaced = bodyKey(data);
  OPS.importCollections(data, { collections: incoming, mode: 'replace', at, trashPrefix: 'q' });
  assert.equal(bodyKey(data), replaced, 'replaying a replace does not trash the new data');
});

test('duplicate collection gets a unique name and new ids', () => {
  const { data, devId } = withCollection();
  OPS.duplicateCollection(data, { id: devId, newId: 'd1', name: 'Dev', at });
  const copy = data.collections.find((c) => c.id === 'd1');
  assert.equal(copy.name, 'Dev (2)');
  assert.equal(copy.pinned, false);
  assert.equal(copy.items.length, 2);
  assert.notEqual(copy.items[0].id, data.collections[0].items[0].id);
});

test('search, sorting and lookup helpers', () => {
  const { data } = withCollection();
  assert.equal(searchData(data, ''), null);
  assert.equal(searchData(data, 'hello').length, 1, 'matches notes');
  assert.equal(searchData(data, 'dev').length, 2, 'a collection-name match returns all its sites');
  assert.equal(searchData(data, 'dev nothing').length, 0, 'every term must match');
  assert.equal(locateUrl(data, 'https://www.example.com/a#x').length, 1);

  assert.deepEqual(sortCollections(data.collections, 'alpha').map((c) => c.name), ['Dev', 'Empty']);
  assert.deepEqual(sortCollections(data.collections, 'newest').map((c) => c.name), ['Empty', 'Dev']);
  assert.deepEqual(sortCollections(data.collections, 'manual').map((c) => c.name), ['Dev', 'Empty']);
  assert.equal(countItems(data), 2);
});

test('KeepitError carries a code', () => {
  const error = new KeepitError('X', 1);
  assert.equal(error.code, 'X');
  assert.equal(error.detail, 1);
});

test('fingerprint: same content gives the same eight hex characters, any change gives another', async () => {
  const a = emptyData();
  const id = OPS.createCollection(a, { name: 'Work', color: 'sky' });
  const first = await fingerprint(bodyKey(a));
  assert.match(first, /^[0-9a-f]{8}$/);
  assert.equal(await fingerprint(bodyKey(a)), first, 'stable');

  OPS.updateCollection(a, { id, name: 'Home' }); // a rename, same length
  assert.notEqual(await fingerprint(bodyKey(a)), first);
});
