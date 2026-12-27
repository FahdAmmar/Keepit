import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OPS, emptyData } from '../core/model.js';
import { dropOrder, keyOrder } from '../core/sortable.js';

test('drop places a row before or after the target', () => {
  assert.deepEqual(dropOrder(['a', 'b', 'c'], 'a', 'c', true), ['b', 'c', 'a']);
  assert.deepEqual(dropOrder(['a', 'b', 'c'], 'c', 'a', false), ['c', 'a', 'b']);
  assert.deepEqual(dropOrder(['a', 'b'], 'gone', 'a', false), ['a', 'b']);
});

test('Alt+arrows move one step or to an end, and stop at the edges', () => {
  assert.deepEqual(keyOrder(['a', 'b', 'c'], 'b', 'ArrowUp'), ['b', 'a', 'c']);
  assert.deepEqual(keyOrder(['a', 'b', 'c'], 'a', 'End'), ['b', 'c', 'a']);
  assert.equal(keyOrder(['a', 'b'], 'a', 'ArrowUp'), null);
  assert.equal(keyOrder(['a', 'b'], 'a', 'Home'), null);
});

test('reordering collections switches to manual order', () => {
  const data = { ...emptyData(), sortMode: 'alpha', collections: [{ id: 'a' }, { id: 'b' }] };
  OPS.reorderCollections(data, { ids: ['b', 'a'] });
  assert.equal(data.sortMode, 'manual');
  assert.deepEqual(data.collections.map((c) => c.id), ['b', 'a']);
});
