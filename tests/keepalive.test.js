import test from 'node:test';
import assert from 'node:assert/strict';
import { KEEPALIVE_RELOAD, KEEPALIVE_URL, applyKeepAlive } from '../core/keepalive.js';

/** A tiny stand-in for chrome.offscreen / chrome.runtime. */
function fakeChrome({ open = false, failCreateWith = null, noOffscreen = false } = {}) {
  const calls = [];
  let isOpen = open;
  return {
    calls,
    offscreen: noOffscreen ? undefined : {
      async createDocument(options) {
        calls.push(['create', options]);
        if (failCreateWith) throw new Error(failCreateWith);
        isOpen = true;
      },
      async closeDocument() { calls.push(['close']); isOpen = false; },
    },
    runtime: {
      async getContexts() { return isOpen ? [{ contextType: 'OFFSCREEN_DOCUMENT' }] : []; },
      async sendMessage(message) { calls.push(['message', message]); },
    },
  };
}

test('keep-alive starts the hidden page once and describes why', async () => {
  const api = fakeChrome();
  assert.equal(await applyKeepAlive(true, api), 'started');
  const [kind, options] = api.calls[0];
  assert.equal(kind, 'create');
  assert.equal(options.url, KEEPALIVE_URL);
  assert.deepEqual(options.reasons, ['LOCAL_STORAGE']);
  assert.ok(options.justification.length > 20);
});

test('keep-alive does not create a second page; it tells the open one to re-read the chosen file', async () => {
  const api = fakeChrome({ open: true });
  assert.equal(await applyKeepAlive(true, api), 'running');
  assert.deepEqual(api.calls, [['message', { type: KEEPALIVE_RELOAD }]]);
});

test('keep-alive turned off closes the page, and does nothing when there is none', async () => {
  const api = fakeChrome({ open: true });
  assert.equal(await applyKeepAlive(false, api), 'stopped');
  assert.deepEqual(api.calls, [['close']]);

  const none = fakeChrome();
  assert.equal(await applyKeepAlive(false, none), 'stopped');
  assert.deepEqual(none.calls, []);
});

test('keep-alive treats "only a single offscreen document" (a lost race) as already running, other errors still surface', async () => {
  const race = fakeChrome({ failCreateWith: 'Only a single offscreen document may be created.' });
  assert.equal(await applyKeepAlive(true, race), 'running');

  const broken = fakeChrome({ failCreateWith: 'Extension context invalidated' });
  await assert.rejects(applyKeepAlive(true, broken), /invalidated/);
});

test('keep-alive is skipped quietly in a browser without the offscreen API', async () => {
  assert.equal(await applyKeepAlive(true, fakeChrome({ noOffscreen: true })), 'unsupported');
});
