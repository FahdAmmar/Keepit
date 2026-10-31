import test from 'node:test';
import assert from 'node:assert/strict';
import { FileStore } from '../core/file-store.js';
import { parseFile } from '../core/model.js';
import { FakeDisk, memoryHandles, memoryStorage } from './fake-disk.js';

// Deterministic pseudo-random numbers, so a failure can be reproduced with the same seed.
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const noLock = (_name, task) => task(); // separate browsers share no lock

/** A disk whose reads and writes take a random few milliseconds, so the writers really interleave. */
function slowDisk(rand) {
  const disk = new FakeDisk('');
  const handle = disk.handle();
  const lag = () => sleep(rand() * 4);
  const { getFile, createWritable } = handle;
  handle.getFile = async function () { await lag(); const file = await getFile.call(this); await lag(); return file; };
  handle.createWritable = async function () {
    await lag();
    const writable = await createWritable.call(this);
    const close = writable.close;
    writable.close = async () => { await lag(); await close(); };
    return writable;
  };
  return { disk, handle };
}

async function runScenario(seed, { writers, perWriter }) {
  const rand = random(seed);
  const { disk, handle } = slowDisk(rand);
  const stores = [];
  for (let i = 0; i < writers; i++) {
    const store = new FileStore({ handles: memoryHandles(handle), storage: memoryStorage(), channelName: null, lock: noLock });
    await store.init();
    stores.push(store);
  }
  const collectionId = await stores[0].createCollection({ name: 'Shared', color: 'sky' });
  await Promise.all(stores.map((s) => s.refresh()));

  const acknowledged = [];
  const failures = [];
  await Promise.all(stores.map(async (store, w) => {
    for (let n = 0; n < perWriter; n++) {
      await sleep(rand() * 6);
      const url = `https://w${w}.example/item-${n}`;
      try {
        await store.addItem(collectionId, { url, title: `${w}-${n}` });
        acknowledged.push(url);
      } catch (error) {
        failures.push(error.code);
      }
    }
  }));

  // Every open page polls twice a second; give them a few ticks to notice and repair anything that was overwritten.
  for (let round = 0; round < 4; round++) {
    await sleep(15);
    for (const store of stores) await store.refresh();
  }
  const finalUrls = parseFile(disk.text).collections[0].items.map((i) => i.url);
  const missing = acknowledged.filter((url) => !finalUrls.includes(url));
  return { acknowledged, failures, finalUrls, missing, duplicates: finalUrls.length - new Set(finalUrls).size };
}

test('stress: 3 browsers saving at the same time never lose an acknowledged change', async () => {
  let totalAcked = 0;
  const allMissing = [];
  for (let seed = 1; seed <= 12; seed++) {
    const result = await runScenario(seed, { writers: 3, perWriter: 8 });
    totalAcked += result.acknowledged.length;
    assert.equal(result.duplicates, 0, `seed ${seed}: duplicated sites`);
    assert.ok(result.failures.every((code) => code === 'CONFLICT'), `seed ${seed}: unexpected errors ${result.failures}`);
    allMissing.push(...result.missing.map((url) => `seed ${seed}: ${url}`));
  }
  assert.ok(totalAcked > 200, `only ${totalAcked} changes were acknowledged`);
  assert.deepEqual(allMissing, [], `${allMissing.length} of ${totalAcked} acknowledged changes were lost`);
});
