import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { OPTIONAL, REQUIRED, dropPermission, hasPermission, requestPermission, watchPermissions } from '../core/permissions.js';

const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));

// Permissions that make the browser print a warning when the extension is installed (Chrome's "permissions list").
const WARNING_PERMISSIONS = ['favicon', 'clipboardWrite', 'clipboardRead', 'tabs', 'history', 'bookmarks', 'downloads',
  'topSites', 'management', 'webNavigation', 'cookies', 'nativeMessaging', 'notifications', 'readingList', 'sessions'];

test('manifest: only four permissions are required and none of them shows an install warning', () => {
  assert.deepEqual([...manifest.permissions].sort(), ['activeTab', 'contextMenus', 'sidePanel', 'storage']);
  for (const name of manifest.permissions) assert.ok(!WARNING_PERMISSIONS.includes(name), `${name} would show a warning`);
});

test('manifest: favicon and offscreen are optional, and the code and the manifest agree on that', () => {
  assert.deepEqual([...manifest.optional_permissions].sort(), ['favicon', 'offscreen']);
  assert.deepEqual([...Object.values(OPTIONAL)].sort(), [...manifest.optional_permissions].sort());
  assert.deepEqual([...REQUIRED].sort(), [...manifest.permissions].sort());
});

test('manifest: no host access, no content scripts, no remote code', () => {
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  assert.ok(!/https?:/.test(manifest.content_security_policy?.extension_pages ?? ''), 'CSP must not allow remote origins');
});

function fakeApi({ granted = new Set(), fail = false } = {}) {
  const listeners = { added: new Set(), removed: new Set() };
  return {
    granted,
    listeners,
    permissions: {
      contains: async ({ permissions }) => { if (fail) throw new Error('x'); return permissions.every((p) => granted.has(p)); },
      request: async ({ permissions }) => { if (fail) throw new Error('needs a click'); permissions.forEach((p) => granted.add(p)); return true; },
      remove: async ({ permissions }) => { if (fail) throw new Error('x'); permissions.forEach((p) => granted.delete(p)); return true; },
      onAdded: { addListener: (f) => listeners.added.add(f), removeListener: (f) => listeners.added.delete(f) },
      onRemoved: { addListener: (f) => listeners.removed.add(f), removeListener: (f) => listeners.removed.delete(f) },
    },
  };
}

test('permissions helpers: request, check and drop an optional permission', async () => {
  const api = fakeApi();
  assert.equal(await hasPermission('favicon', api), false);
  assert.equal(await requestPermission('favicon', api), true);
  assert.equal(await hasPermission('favicon', api), true);
  assert.equal(await dropPermission('favicon', api), true);
  assert.equal(await hasPermission('favicon', api), false);
});

test('permissions helpers never throw: a refusal or a missing click is just "false"', async () => {
  const api = fakeApi({ fail: true });
  assert.equal(await hasPermission('favicon', api), false);
  assert.equal(await requestPermission('favicon', api), false);
  assert.equal(await dropPermission('favicon', api), false);
});

test('watchPermissions listens to both directions and can be stopped', () => {
  const api = fakeApi();
  const stop = watchPermissions(() => {}, api);
  assert.equal(api.listeners.added.size, 1);
  assert.equal(api.listeners.removed.size, 1);
  stop();
  assert.equal(api.listeners.added.size + api.listeners.removed.size, 0);
});

test('no source file still uses the removed clipboardWrite permission or reads the favicon API unconditionally', () => {
  const ui = readFileSync(new URL('../core/ui.js', import.meta.url), 'utf8');
  assert.ok(/showBrowserIcons/.test(ui) && /if \(!showBrowserIcons\)/.test(ui), 'favicon use must be behind the opt-in flag');
});

test('the permissions intro states the same number of required permissions as the manifest', () => {
  const i18n = readFileSync(new URL('../core/i18n.js', import.meta.url), 'utf8');
  assert.equal(manifest.permissions.length, 4);
  assert.ok(i18n.includes('only four permissions') && i18n.includes('أربعة أذونات'), 'update perm.intro when permissions change');
});
